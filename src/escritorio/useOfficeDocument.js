import { useCallback, useEffect, useRef, useState } from "react";
import {
  OFFICE_KINDS,
  draftDelay,
  officeDisplayName,
  officeKindForItem,
  officeRenameTarget,
} from "./officeFormats.logic.js";
import {
  clearLocalDraft,
  contentKey as mediaKey,
  readDraftMedia,
  readLocalDraft,
  saveLocalDraft,
  saveLocalDraftWithMedia,
} from "./officeLocalDraft.js";
import {
  decodeOfficeContent,
  encodeOfficeContent,
  inspectOfficeContent,
} from "./officeCodecs.js";
import {
  baseName,
  chooseSave,
  claimFile,
  readFile,
  renameFile,
  saveFile,
} from "./desktop/bridge.js";
import { convertFile, takeOldAutosave } from "./desktop/convert.js";

const MAX_DRAFTS = 20;

/** Conteúdo de uma cópia local, com as imagens de volta no lugar. */
async function draftContent(draft) {
  const content = JSON.parse(draft.content);
  return draft.media
    ? { ...content, media: await readDraftMedia(draft) }
    : content;
}

const fileItem = (path, name = baseName(path)) => ({ type: "file", path, name });
/** O mesmo arquivo com outra caixa de letras é o mesmo arquivo no Windows. */
const draftId = (id) => String(id).toLowerCase();

/**
 * Cópias locais de um documento. Uma edição nova nunca grava por cima de uma cópia que
 * a pessoa ainda não decidiu recuperar ou descartar: usa o próximo lugar livre.
 */
async function findDrafts(id) {
  const found = [];
  let free = null;
  for (let n = 1; n <= MAX_DRAFTS; n += 1) {
    const key = n === 1 ? draftId(id) : `${draftId(id)}~${n}`;
    const draft = await readLocalDraft(null, key);
    if (draft?.content) found.push({ ...draft, key });
    else free ??= key;
  }
  found.sort((a, b) => b.savedAt - a.savedAt);
  return { found, free: free ?? `${draftId(id)}~${MAX_DRAFTS}` };
}

/**
 * Um documento aberto a partir de um arquivo do computador.
 * source: {
 *   id        lugar da cópia local ("novo:docs:1") ou o caminho do arquivo
 *   kind      "docs" | "sheets" | "slides" | "draw" | "quadro"
 *   path      arquivo a abrir; null num documento novo
 *   name      nome sugerido para um documento novo, com extensão
 *   content   conteúdo já pronto (importação de CSV)
 * }
 * Só o botão Salvar (ou Ctrl+S) grava no arquivo; nada aqui salva sozinho.
 * O editor só precisa registrar getSnapshot e chamar notifyChange. Se tiver texto ainda
 * em digitação, registra também commitPending (false = o texto não pôde ser confirmado).
 */
export default function useOfficeDocument(source) {
  const [file, setFile] = useState(null);
  const [content, setContent] = useState(null);
  const [contentKey, setContentKey] = useState(0);
  const [loadError, setLoadError] = useState(null);
  const [status, setStatus] = useState("loading");
  const [savedAt, setSavedAt] = useState(null);
  const [conflict, setConflict] = useState(null); // { version }
  const [drafts, setDrafts] = useState([]);
  const [saveError, setSaveError] = useState(null); // { message, draftKept }
  // O que o editor não mantém e some se o arquivo for salvo por ele
  const [losses, setLosses] = useState([]);
  const [convertedFrom, setConvertedFrom] = useState(null);
  // Conteúdo que abre só para leitura (ex.: salvo por uma versão mais nova)
  const [readOnly, setReadOnly] = useState(false);

  const generationRef = useRef(0);
  const mountedRef = useRef(true);
  const fileRef = useRef(null);
  const snapshotRef = useRef(null);
  const commitRef = useRef(null);
  const readOnlyRef = useRef(false);
  const conflictRef = useRef(null);
  conflictRef.current = conflict;
  const versionRef = useRef(null); // versão do arquivo de onde saiu o conteúdo
  const writableRef = useRef(true);
  const dirtyRef = useRef(false);
  const changeCountRef = useRef(0);
  const savingRef = useRef(null);
  const draftKeyRef = useRef(null);
  const draftTimerRef = useRef(null);
  const draftCostRef = useRef(0); // quanto a última cópia local ocupou a tela, em ms
  const draftWriteRef = useRef(Promise.resolve());
  const mediaKeysRef = useRef(new Map()); // imagem → impressão digital, calculada uma vez

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const setPlace = (item) => {
    fileRef.current = item;
    setFile(item);
  };
  const applyContent = (next, info) => {
    readOnlyRef.current = info.readOnly;
    setReadOnly(info.readOnly);
    setContent(next);
    setContentKey((key) => key + 1);
  };

  const load = useCallback(async () => {
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    const stale = () => generation !== generationRef.current;
    clearTimeout(draftTimerRef.current);
    setStatus("loading");
    setLoadError(null);
    setConflict(null);
    setDrafts([]);
    setSaveError(null);
    setConvertedFrom(null);
    try {
      const native = OFFICE_KINDS[source.kind];
      let item;
      let parsed;
      let version = null;
      let writable = true;
      let fresh = true; // ainda não existe como arquivo no formato do programa
      if (source.content) {
        item = fileItem(null, source.name);
        parsed = source.content;
        setConvertedFrom(source.from || null);
      } else if (source.path) {
        const opened = await readFile(source.path);
        if (stale()) return;
        const kind = officeKindForItem(fileItem(source.path, opened.name));
        if (kind) {
          fresh = false;
          item = fileItem(source.path, opened.name);
          version = opened.version;
          writable = opened.writable;
          parsed = await decodeOfficeContent(kind, new Blob([opened.data]));
        } else {
          parsed = await convertFile(opened.name, opened.data);
          item = fileItem(
            null,
            `${opened.name.replace(/\.[^.]*$/, "")}.${native.extension}`
          );
          setConvertedFrom(opened.name);
        }
      } else {
        item = fileItem(null, source.name);
        parsed = {};
      }
      const info = await inspectOfficeContent(officeKindForItem(item), parsed);
      const { found, free } = await findDrafts(source.id);
      if (!source.path && !source.content && !found.length) {
        const old = await takeOldAutosave(source.kind);
        if (old?.content) {
          const key = `${draftId(source.id)}~anterior`;
          const text = JSON.stringify(old.content);
          await saveLocalDraft(null, key, { content: text, baseVersionId: null });
          found.push({ content: text, savedAt: null, baseVersionId: null, key });
        }
        old?.done();
      }
      if (stale()) return;

      versionRef.current = version;
      writableRef.current = writable;
      draftKeyRef.current = free;
      // Conteúdo convertido ainda não está salvo em lugar nenhum
      dirtyRef.current = fresh && Boolean(source.path || source.content);
      changeCountRef.current = 0;
      setPlace(item);
      setLosses(parsed?.losses || []);
      applyContent(parsed, info);
      setSavedAt(null);
      setDrafts(
        found.map((draft) => ({
          ...draft,
          outdated: !fresh && draft.baseVersionId !== version,
        }))
      );
      setStatus(dirtyRef.current ? "dirty" : fresh ? "new" : "saved");
    } catch (err) {
      if (stale()) return;
      setLoadError(err?.message || "Não foi possível abrir o arquivo.");
      setStatus("error");
    }
  }, [source]);

  useEffect(() => {
    load();
    return () => {
      generationRef.current += 1;
      clearTimeout(draftTimerRef.current);
    };
  }, [load]);

  const registerSnapshot = useCallback((getSnapshot, commitPending = null) => {
    snapshotRef.current = getSnapshot;
    commitRef.current = commitPending;
  }, []);
  /** O texto em digitação também conta. false: o editor não conseguiu confirmar. */
  const commitPending = () => commitRef.current?.() !== false;

  /** Guarda neste computador o que ainda não foi salvo no arquivo. */
  const storeDraft = useCallback(() => {
    const write = async () => {
      const started = performance.now();
      const snapshot = snapshotRef.current?.();
      const key = draftKeyRef.current;
      const kind = officeKindForItem(fileRef.current);
      if (snapshot == null || !kind || !key) return false;
      const baseVersionId = versionRef.current;
      if (kind.separateMedia) {
        // Imagens à parte: não entram no texto nem são regravadas a cada mudança
        const { media = {}, ...rest } = snapshot;
        const text = JSON.stringify(rest);
        const known = mediaKeysRef.current;
        const next = new Map();
        for (const value of Object.values(media))
          next.set(value, known.get(value) ?? mediaKey(value));
        mediaKeysRef.current = next;
        draftCostRef.current = performance.now() - started;
        const saved = await saveLocalDraftWithMedia(null, key, {
          content: text,
          media,
          baseVersionId,
          keyOf: (value) => next.get(value),
        });
        return saved != null;
      }
      const text = JSON.stringify(snapshot);
      draftCostRef.current = performance.now() - started;
      const saved = await saveLocalDraft(null, key, { content: text, baseVersionId });
      return saved != null;
    };
    // Uma de cada vez: apagar depois de salvar não pode ser atropelado por uma gravação antiga
    const run = draftWriteRef.current.then(write).catch(() => false);
    draftWriteRef.current = run;
    return run;
  }, []);

  const dropDraft = useCallback(async () => {
    clearTimeout(draftTimerRef.current);
    await draftWriteRef.current;
    if (draftKeyRef.current) await clearLocalDraft(null, draftKeyRef.current);
  }, []);

  /**
   * Grava no arquivo. as: pergunta onde (Salvar como). force: substitui o que está no
   * arquivo, mas só a versão que o aviso de conflito mostrou.
   * true = salvo; false = não salvou (cancelado, conflito ou sem nada a gravar).
   */
  const save = useCallback(
    ({ as = false, force = false } = {}) => {
      if (savingRef.current) return savingRef.current;
      const current = fileRef.current;
      const kind = officeKindForItem(current);
      if (!current || !kind || readOnlyRef.current) return Promise.resolve(false);
      if (!commitPending() || snapshotRef.current?.() == null)
        return Promise.resolve(false);

      const run = (async () => {
        const elsewhere = as || !current.path || !writableRef.current;
        let target = current.path;
        let targetKind = kind;
        try {
          if (elsewhere) {
            // Documento salvo em outro lugar sai no formato em que o tipo é criado
            targetKind = officeKindForItem(
              fileItem(null, `x.${OFFICE_KINDS[kind.kind].extension}`)
            );
            target = await chooseSave({
              name: `${officeDisplayName(current.name, kind)}.${targetKind.extension}`,
              from: current.path || source.path || null,
              label: targetKind.formatLabel || targetKind.product,
              extension: targetKind.extension,
            });
            if (!target) return false;
            if (officeKindForItem(fileItem(target))?.kind !== kind.kind)
              throw new Error(`O nome precisa terminar em .${targetKind.extension}.`);
            if (target !== current.path && !(await claimFile(target)))
              throw new Error("Este arquivo está aberto em outra janela do gEdition.");
          }
          if (mountedRef.current) setStatus("saving");
          clearTimeout(draftTimerRef.current);
          const snapshot = snapshotRef.current?.();
          if (snapshot == null) return false;
          const changeAtStart = changeCountRef.current;
          const blob = await encodeOfficeContent(targetKind, snapshot);
          const result = await saveFile(
            target,
            blob,
            elsewhere
              ? null
              : force
              ? conflictRef.current?.version ?? null
              : versionRef.current
          );
          if (result.conflict) {
            await storeDraft();
            if (mountedRef.current) {
              setConflict({ version: result.version });
              setStatus("conflict");
            }
            return false;
          }
          versionRef.current = result.version;
          writableRef.current = true;
          const stillDirty = changeCountRef.current !== changeAtStart;
          dirtyRef.current = stillDirty;
          if (!stillDirty) await dropDraft();
          if (target !== current.path) {
            await dropDraft();
            draftKeyRef.current = (await findDrafts(target)).free;
          }
          if (mountedRef.current) {
            setPlace(fileItem(target));
            setConvertedFrom(null);
            setConflict(null);
            setSaveError(null);
            setLosses([]); // o arquivo novo já não tem nada a perder
            setSavedAt(new Date());
            setStatus(stillDirty ? "dirty" : "saved");
          }
          if (stillDirty) storeDraft();
          return true;
        } catch (err) {
          // Falhou: o arquivo continua como estava e esta janela continua com o dela
          if (elsewhere && target !== current.path) await claimFile(current.path || null);
          dirtyRef.current = true;
          const draftKept = await storeDraft();
          if (mountedRef.current) {
            setSaveError({ message: err.message, draftKept });
            setStatus(conflictRef.current ? "conflict" : "error");
          }
          throw err;
        } finally {
          savingRef.current = null;
        }
      })();
      savingRef.current = run;
      return run;
    },
    [dropDraft, source.path, storeDraft]
  );

  const notifyChange = useCallback(() => {
    if (readOnlyRef.current || !fileRef.current) return;
    dirtyRef.current = true;
    changeCountRef.current += 1;
    setStatus((prev) =>
      prev === "conflict" || prev === "saving" ? prev : "dirty"
    );
    clearTimeout(draftTimerRef.current);
    draftTimerRef.current = setTimeout(
      storeDraft,
      draftDelay(draftCostRef.current)
    );
  }, [storeDraft]);

  const pendingDraft = drafts[0] || null;
  const restoreDraft = useCallback(async () => {
    if (!pendingDraft) return;
    const next = await draftContent(pendingDraft);
    const info = await inspectOfficeContent(
      officeKindForItem(fileRef.current),
      next
    );
    // O que estava aberto e já tinha sido alterado fica guardado como outra cópia
    if (dirtyRef.current && changeCountRef.current) await storeDraft();
    else await dropDraft();
    draftKeyRef.current = pendingDraft.key;
    applyContent(next, info);
    dirtyRef.current = true;
    changeCountRef.current += 1;
    // A cópia nasceu de uma versão antiga: o próximo salvar pede decisão
    if (pendingDraft.outdated) versionRef.current = pendingDraft.baseVersionId;
    setStatus("dirty");
    setDrafts((list) => list.slice(1));
  }, [dropDraft, pendingDraft, storeDraft]);

  const discardDraft = useCallback(async () => {
    if (!pendingDraft) return;
    await clearLocalDraft(null, pendingDraft.key);
    setDrafts((list) => list.slice(1));
  }, [pendingDraft]);

  /** Volta ao que está no arquivo e descarta o que não foi salvo. */
  const reload = useCallback(async () => {
    dirtyRef.current = false;
    await dropDraft();
    await load();
  }, [dropDraft, load]);

  const rename = useCallback(async (displayName) => {
    const current = fileRef.current;
    const kind = officeKindForItem(current);
    const target = officeRenameTarget(displayName, kind);
    if (!current || !target || target === current.name) return false;
    if (!current.path) {
      setPlace(fileItem(null, target));
      return true;
    }
    const { path } = await renameFile(current.path, target);
    setPlace(fileItem(path));
    // A cópia local acompanha o arquivo no nome novo
    const old = draftKeyRef.current;
    draftKeyRef.current = (await findDrafts(path)).free;
    if (dirtyRef.current) await storeDraft();
    await clearLocalDraft(null, old);
    return true;
  }, [storeDraft]);

  /** Há algo que se perderia ao sair? O texto em digitação também conta. */
  const hasUnsaved = useCallback(() => {
    if (readOnlyRef.current || !fileRef.current) return false;
    return !commitPending() || dirtyRef.current;
  }, []);

  /** Conflito: o que está na tela e o que está no arquivo, para comparar. */
  const readBothVersions = useCallback(async () => {
    if (!commitPending()) return null;
    const mine = snapshotRef.current?.();
    const { path } = fileRef.current;
    const opened = await readFile(path);
    const current = await decodeOfficeContent(
      officeKindForItem(fileRef.current),
      new Blob([opened.data])
    );
    // Daqui em diante, substituir vale para a versão que foi comparada
    if (conflictRef.current) setConflict({ version: opened.version });
    return { mine, current };
  }, []);

  return {
    file,
    config: officeKindForItem(file),
    content,
    contentKey,
    readOnly,
    loadError,
    status,
    savedAt,
    conflict,
    pendingDraft,
    saveError,
    losses,
    convertedFrom,
    registerSnapshot,
    readSnapshot: () => (commitPending() ? snapshotRef.current?.() : null),
    notifyChange,
    save,
    hasUnsaved,
    dropDraft,
    reload,
    retry: load,
    restoreDraft,
    discardDraft,
    readBothVersions,
    rename,
  };
}
