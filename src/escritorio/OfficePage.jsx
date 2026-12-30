import React, {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button, Modal, Spinner } from "react-bootstrap";
import { AlertTriangle, ArrowLeft, Info, RotateCcw } from "lucide-react";
import OfficeShell from "./OfficeShell.jsx";
import useOfficeDocument from "./useOfficeDocument.js";
import { OFFICE_KINDS, officeDisplayName } from "./officeFormats.logic.js";
import { extraExports } from "./desktop/convert.js";
import {
  closeWindow,
  guardClose,
  isDesktop,
  showInFolder,
} from "./desktop/bridge.js";
import { appNotify } from "./desktop/notify.js";
import "./office.css";
import "./officeChrome.css";

const EDITORS = {
  draw: lazy(() => import("./draw/DrawEditor.jsx")),
  docs: lazy(() => import("./docs/DocsEditor.jsx")),
  sheets: lazy(() => import("./sheets/SheetsEditor.jsx")),
  slides: lazy(() => import("./slides/SlidesEditor.jsx")),
  quadro: lazy(() => import("./quadro/QuadroEditor.jsx")),
};
const LossModal = lazy(() => import("./LossModal.jsx"));
const SheetsCompareModal = lazy(() => import("./sheets/SheetsCompareModal.jsx"));

const CONFIRM = {
  reload: {
    title: "Descartar as suas alterações?",
    text: "As alterações que você fez e ainda não salvou serão perdidas.",
    action: "Descartar e abrir o que está no arquivo",
  },
  overwrite: {
    title: "Substituir o arquivo?",
    text: "O seu conteúdo substitui o que está no arquivo agora, e não dá para voltar atrás.",
    action: "Substituir o arquivo",
  },
};

const formatWhen = (value) =>
  value
    ? new Date(value).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

export function EditorLoading({ text = "Abrindo editor…" }) {
  return (
    <div className="office-loading" role="status">
      <Spinner animation="border" size="sm" aria-hidden="true" />
      <span>{text}</span>
    </div>
  );
}

function Banner({ tone, icon: Icon, children, actions }) {
  return (
    <div
      className={`office-banner office-banner--${tone}`}
      role={tone === "warning" ? "alert" : "status"}
    >
      <Icon size={16} aria-hidden="true" />
      <span className="office-banner__text">{children}</span>
      <div className="office-banner__actions">
        {actions.map(({ label, variant = "outline-secondary", ...rest }) => (
          <Button key={label} size="sm" variant={variant} {...rest}>
            {label}
          </Button>
        ))}
      </div>
    </div>
  );
}

/** Um documento aberto na janela, no editor do tipo dele. */
function OfficeDocument({
  source,
  theme,
  author,
  onHome,
  onNew,
  onOpen,
  onToggleTheme,
  onPresent,
}) {
  const doc = useOfficeDocument(source);
  const { file, config, status, save, hasUnsaved, dropDraft } = doc;
  const [commands, setCommands] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(null); // "reload" | "overwrite"
  const [comparing, setComparing] = useState(false);
  const [losing, setLosing] = useState(null); // { force, resolve }: falta confirmar
  const [leaving, setLeaving] = useState(null); // resolve(true | false)
  const [infoClosed, setInfoClosed] = useState(false);

  const displayName = file ? officeDisplayName(file.name, config) : "";
  const product = OFFICE_KINDS[source.kind].product;
  useEffect(() => {
    document.title = displayName
      ? `${status === "dirty" ? "● " : ""}${displayName} - ${product}`
      : product;
  }, [displayName, product, status]);

  const hasLosses = doc.losses.length > 0;
  /** true quando gravou. as: pergunta onde; force: substitui no conflito. */
  const saveNow = useCallback(
    async ({ as = false, force = false } = {}) => {
      let elsewhere = as;
      // Primeiro salvamento de um arquivo com recursos que o editor não mantém: pergunta antes
      if (hasLosses && !elsewhere && file?.path) {
        const answer = await new Promise((resolve) => setLosing({ resolve }));
        setLosing(null);
        if (!answer) return false;
        elsewhere = answer === "copy";
      }
      try {
        const ok = await save({ as: elsewhere, force });
        if (ok) appNotify.success("Arquivo salvo");
        return ok;
      } catch (err) {
        appNotify.error("Não foi possível salvar", err.message);
        return false;
      }
    },
    [file?.path, hasLosses, save]
  );

  // ---------------- sair sem perder nada
  const askingRef = useRef(null);
  const canLeave = useCallback(() => {
    if (!hasUnsaved()) return Promise.resolve(true);
    askingRef.current ??= new Promise((resolve) => {
      setLeaving(() => (answer) => {
        setLeaving(null);
        askingRef.current = null;
        resolve(answer);
      });
    });
    return askingRef.current;
  }, [hasUnsaved]);
  useEffect(() => guardClose(canLeave, hasUnsaved), [canLeave, hasUnsaved]);
  const goHome = useMemo(
    () => onHome && (async () => (await canLeave()) && onHome()),
    [canLeave, onHome]
  );

  // ---------------- atalhos do programa, antes dos do editor
  const keys = useRef({});
  keys.current = { saveNow, onNew, onOpen, readOnly: doc.readOnly };
  const modalOpen = Boolean(leaving || losing || confirming || comparing);
  useEffect(() => {
    const onKey = (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const now = keys.current;
      const key = event.key.toLowerCase();
      let action = null;
      if (key === "s")
        action = () =>
          !now.readOnly && now.saveNow({ as: event.shiftKey });
      else if (key === "o" && !event.shiftKey) action = now.onOpen;
      else if (key === "n" && !event.shiftKey) action = now.onNew;
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat && !modalOpen) action();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [modalOpen]);

  const handleRename = useCallback(
    async (name) => {
      try {
        return await doc.rename(name);
      } catch (err) {
        appNotify.error("Não foi possível renomear", err.message);
        return false;
      }
    },
    [doc]
  );

  const guarded = async (action) => {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      appNotify.error("Não foi possível concluir", err.message);
    } finally {
      setBusy(false);
    }
  };

  const leavingModal = leaving && (
    <Modal show centered onHide={() => leaving(false)}>
      <Modal.Header closeButton closeLabel="Cancelar">
        <Modal.Title as="h2" className="fs-6 fw-bold">
          Salvar as alterações em “{displayName}”?
        </Modal.Title>
      </Modal.Header>
      <Modal.Body className="small">
        Se não salvar, o que você fez desde a última vez será perdido.
      </Modal.Body>
      <Modal.Footer>
        <Button variant="outline-secondary" onClick={() => leaving(false)}>
          Cancelar
        </Button>
        <Button
          variant="outline-danger"
          onClick={async () => {
            await dropDraft();
            leaving(true);
          }}
        >
          Não salvar
        </Button>
        <Button
          variant="primary"
          autoFocus
          disabled={status === "saving"}
          onClick={async () => leaving(await saveNow())}
        >
          Salvar
        </Button>
      </Modal.Footer>
    </Modal>
  );

  if (doc.loadError) {
    return (
      <div className="office-app office-app--error">
        <div className="office-empty" role="alert">
          <AlertTriangle size={28} aria-hidden="true" />
          <h1 className="office-empty__title">Não foi possível abrir o arquivo</h1>
          <p className="office-empty__text">{doc.loadError}</p>
          <div className="office-empty__actions">
            <Button variant="outline-secondary" onClick={onHome || closeWindow}>
              <ArrowLeft size={16} aria-hidden="true" />{" "}
              {onHome ? "Voltar ao início" : "Fechar"}
            </Button>
            <Button variant="outline-secondary" onClick={onOpen}>
              Abrir outro arquivo
            </Button>
            <Button variant="primary" onClick={doc.retry}>
              <RotateCcw size={16} aria-hidden="true" /> Tentar de novo
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!file || !config || doc.content == null) {
    return (
      <div className="office-app">
        <EditorLoading text="Abrindo arquivo…" />
      </div>
    );
  }

  let banner = null;
  if (status === "conflict") {
    banner = (
      <Banner
        tone="warning"
        icon={AlertTriangle}
        actions={[
          ...(config.kind === "sheets"
            ? [
                {
                  label: "Comparar",
                  variant: "primary",
                  disabled: busy,
                  onClick: () => setComparing(true),
                },
              ]
            : []),
          {
            label: "Descartar as minhas",
            disabled: busy,
            onClick: () => setConfirming("reload"),
          },
          {
            label: "Salvar como cópia",
            disabled: busy,
            onClick: () => saveNow({ as: true }),
          },
          {
            label: "Substituir o arquivo",
            variant: "warning",
            disabled: busy,
            onClick: () => setConfirming("overwrite"),
          },
        ]}
      >
        Este arquivo foi alterado por outro programa ou por outra pessoa depois que
        você o abriu. As suas alterações ainda não foram salvas.
      </Banner>
    );
  } else if (doc.saveError) {
    banner = (
      <Banner
        tone="warning"
        icon={AlertTriangle}
        actions={[
          { label: "Salvar como…", onClick: () => saveNow({ as: true }) },
          {
            label: "Tentar de novo",
            variant: "warning",
            disabled: status === "saving",
            onClick: () => saveNow(),
          },
        ]}
      >
        {doc.saveError.message}{" "}
        {doc.saveError.draftKept
          ? "As suas alterações estão guardadas neste computador."
          : "Não foi possível guardar uma cópia: não feche a janela antes de salvar."}
      </Banner>
    );
  } else if (doc.pendingDraft) {
    const when = formatWhen(doc.pendingDraft.savedAt);
    banner = (
      <Banner
        tone="info"
        icon={RotateCcw}
        actions={[
          { label: "Descartar", disabled: busy, onClick: () => guarded(doc.discardDraft) },
          {
            label: "Recuperar",
            variant: "primary",
            disabled: busy || doc.readOnly,
            onClick: () => guarded(doc.restoreDraft),
          },
        ]}
      >
        {doc.pendingDraft.outdated
          ? "Há alterações que não foram salvas, feitas sobre uma versão anterior deste arquivo"
          : file.path
          ? "Há alterações neste arquivo que não foram salvas"
          : `Há um trabalho no ${config.product} que não foi salvo`}
        {when ? ` (${when}).` : "."}
      </Banner>
    );
  } else if (doc.convertedFrom && !infoClosed) {
    banner = (
      <Banner
        tone="info"
        icon={Info}
        actions={[{ label: "Entendi", onClick: () => setInfoClosed(true) }]}
      >
        O conteúdo de “{doc.convertedFrom}” foi convertido. Ao salvar, o gEdition cria um
        arquivo .{config.extension} e não altera o original.
      </Banner>
    );
  }

  const Editor = EDITORS[config.kind];
  const themeItem = {
    label: theme === "dark" ? "Usar tema claro" : "Usar tema escuro",
    run: onToggleTheme,
  };
  const saveAs = {
    label: "Salvar como…",
    shortcut: "Ctrl+Shift+S",
    run: () => saveNow({ as: true }),
  };
  return (
    <OfficeShell
      file={file}
      config={config}
      readOnly={doc.readOnly}
      status={status}
      savedAt={doc.savedAt}
      menu={[
        {
          label: `Novo no ${config.product}`,
          shortcut: "Ctrl+N",
          run: onNew,
        },
        { label: "Abrir arquivo…", shortcut: "Ctrl+O", run: onOpen },
        "-",
        ...(isDesktop
          ? [
              {
                label: "Mostrar na pasta",
                disabled: !file.path,
                run: () => showInFolder(file.path),
              },
            ]
          : []),
        themeItem,
      ]}
      saveMenu={[saveAs]}
      exports={[
        ...(commands?.exports || []),
        ...(commands
          ? extraExports(config.kind, doc.readSnapshot, displayName)
          : []),
      ]}
      present={commands?.present || []}
      onBack={goHome}
      onSave={() => saveNow()}
      onRename={handleRename}
      banner={banner}
    >
      <Suspense fallback={<EditorLoading />}>
        <Editor
          key={doc.contentKey}
          content={doc.content}
          readOnly={doc.readOnly}
          theme={theme}
          fileName={file.name}
          registerSnapshot={doc.registerSnapshot}
          notifyChange={doc.notifyChange}
          registerCommands={setCommands}
          onPresent={onPresent}
          author={author}
          authorId={author || null}
        />
      </Suspense>

      {leavingModal}
      {confirming && (
        <Modal show centered onHide={() => setConfirming(null)}>
          <Modal.Header closeButton closeLabel="Fechar">
            <Modal.Title as="h2" className="fs-6 fw-bold">
              {CONFIRM[confirming].title}
            </Modal.Title>
          </Modal.Header>
          <Modal.Body className="small">{CONFIRM[confirming].text}</Modal.Body>
          <Modal.Footer>
            <Button
              variant="outline-secondary"
              autoFocus
              onClick={() => setConfirming(null)}
            >
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                const action = confirming;
                setConfirming(null);
                guarded(() =>
                  action === "reload" ? doc.reload() : saveNow({ force: true })
                );
              }}
            >
              {CONFIRM[confirming].action}
            </Button>
          </Modal.Footer>
        </Modal>
      )}
      {losing && (
        <Suspense fallback={null}>
          <LossModal
            config={config}
            losses={doc.losses}
            onHide={() => losing.resolve(null)}
            onCopy={() => losing.resolve("copy")}
            onSave={() => losing.resolve("save")}
          />
        </Suspense>
      )}
      {comparing && (
        <Suspense fallback={null}>
          <SheetsCompareModal
            readBoth={doc.readBothVersions}
            onHide={() => setComparing(false)}
          />
        </Suspense>
      )}
    </OfficeShell>
  );
}

/** A apresentação em curso fica fora do editor: continua na tela mesmo se ele recarregar. */
export default function OfficePage(props) {
  const [showing, setShowing] = useState(null);
  return (
    <>
      <OfficeDocument {...props} onPresent={setShowing} />
      {showing}
    </>
  );
}
