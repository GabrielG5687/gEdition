/**
 * Modelo compartilhado da apresentação (Yjs). O editor sempre trabalha sobre ele,
 * com uma ou várias pessoas; sozinho, o documento só não está ligado a uma sala.
 *
 *   meta    v, size, theme
 *   media   id → imagem incluída nesta sala. As do arquivo e os
 *                 desenhos do modelo (backdrops) ficam na base, que todos baixam
 *   slides  id → { pos, gone, layout, bg, bgMedia, backdrop, notes: Y.Text, hidden, transition,
 *                  els: id → { pos, gone, type, x, y, …, "font.size", text: Y.XmlFragment } }
 *
 * - Cada propriedade é gravada à parte: uma pessoa move o objeto enquanto outra troca a cor.
 * - Excluir marca `gone`. O conteúdo fica na sala, e desfazer traz também o que os outros
 *   digitaram nesse meio tempo.
 * - O resto do editor enxerga um objeto imutável (deck); só o que mudou é refeito.
 */
import * as Y from "yjs";
import {
  updateYFragment,
  yXmlFragmentToProsemirrorJSON,
  ySyncPluginKey,
  defaultDeleteFilter,
} from "y-prosemirror";
import {
  cleanElement,
  cleanSize,
  cleanSlideProps,
  cleanTheme,
  isId,
  isImageData,
} from "./slidesDocument.logic.js";
import { arrange, isOrderKey } from "./slidesOrder.logic.js";
import { cleanText } from "./slidesText.logic.js";

export const LOCAL = "slides-local";
const PREPARE = "slides-prepare"; // não entra no desfazer
const SEED = "slides-seed";
const MODEL_VERSION = 1;
const GROUP_MS = 1000;
/** O servidor recusa envios acima de 8 MB; sobra espaço para o cabeçalho. */
export const MAX_MESSAGE = 7.5 * 1024 * 1024;

const FONT = ["family", "size", "color"];
const SLIDE_PROPS = ["layout", "bg", "bgMedia", "backdrop", "hidden", "transition"];

export class SlidesTooLargeError extends Error {
  constructor(message) {
    super(message);
    this.name = "SlidesTooLargeError";
  }
}

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const isMap = (v) => v instanceof Y.Map;

/** Propriedades simples do objeto, como ficam na sala. */
function flat(el) {
  const out = {};
  for (const [k, value] of Object.entries(el)) {
    if (k === "id" || k === "text" || k === "font") continue;
    out[k] = value;
  }
  if (el.type === "shape")
    for (const k of FONT) out[`font.${k}`] = el.font?.[k] ?? null;
  return out;
}

/** Troca só o trecho que mudou, para não apagar o que outra pessoa digita ao lado. */
function writeString(ytext, next) {
  const now = ytext.toString();
  if (now === next) return;
  const max = Math.min(now.length, next.length);
  let start = 0;
  while (start < max && now[start] === next[start]) start += 1;
  let end = 0;
  while (end < max - start && now[now.length - 1 - end] === next[next.length - 1 - end]) end += 1;
  // Não corta um emoji ao meio
  const high = (c) => c >= 0xd800 && c <= 0xdbff;
  const low = (c) => c >= 0xdc00 && c <= 0xdfff;
  if (start > 0 && high(now.charCodeAt(start - 1))) start -= 1;
  if (end > 0 && low(now.charCodeAt(now.length - end))) end -= 1;
  if (now.length - end > start) ytext.delete(start, now.length - end - start);
  if (next.length - end > start) ytext.insert(start, next.slice(start, next.length - end));
}

const TEXT_NODES = new Set(["paragraph", "bulletList", "orderedList", "listItem"]);

/**
 * base: apresentação aberta do arquivo (openSlides). schema: slideTextSchema().
 * onDeck(deck, { local }): o conteúdo mudou.
 * maxMessage: maior envio aceito. Sem sala não há envio: Infinity.
 */
export function createSharedDeck({
  ydoc,
  base,
  schema,
  onDeck = () => {},
  random = Math.random,
  maxMessage = MAX_MESSAGE,
}) {
  const meta = ydoc.getMap("meta");
  const media = ydoc.getMap("media");
  const slides = ydoc.getMap("slides");

  // ---------------- gravação
  const writeText = (fragment, doc) => {
    if (!doc) {
      if (fragment.length) fragment.delete(0, fragment.length);
      return;
    }
    updateYFragment(fragment.doc, fragment, schema.nodeFromJSON(doc), {
      mapping: new Map(),
      isOMark: new Map(),
    });
  };
  const putElement = (els, el, pos, gone) => {
    const map = new Y.Map();
    els.set(el.id, map);
    map.set("pos", pos);
    if (gone) map.set("gone", true);
    for (const [k, value] of Object.entries(flat(el))) if (value != null) map.set(k, value);
    if (el.type === "shape") {
      // Existe desde o começo: duas pessoas podem começar a digitar juntas na forma vazia
      const fragment = new Y.XmlFragment();
      map.set("text", fragment);
      writeText(fragment, el.text);
    }
  };
  const putSlide = (target, slide, pos, gone) => {
    const map = new Y.Map();
    target.set(slide.id, map);
    map.set("pos", pos);
    if (gone) map.set("gone", true);
    for (const k of SLIDE_PROPS) if (slide[k] != null) map.set(k, slide[k]);
    const notes = new Y.Text();
    map.set("notes", notes);
    if (slide.notes) notes.insert(0, slide.notes);
    const els = new Y.Map();
    map.set("els", els);
    const keys = arrange(slide.elements.map(() => null));
    slide.elements.forEach((el, i) => putElement(els, el, keys[i], false));
  };

  const isReady = () => meta.get("v") === MODEL_VERSION;

  /**
   * Primeiro a entrar: leva o conteúdo do arquivo para a sala, sem as imagens.
   * Tudo num envio só, para ninguém entrar numa sala pela metade.
   */
  const seed = () => {
    if (isReady()) return;
    const draft = new Y.Doc();
    draft.transact(() => {
      const head = draft.getMap("meta");
      head.set("size", base.size);
      head.set("theme", base.theme);
      head.set("v", MODEL_VERSION);
      const keys = arrange(base.slides.map(() => null));
      base.slides.forEach((slide, i) => putSlide(draft.getMap("slides"), slide, keys[i], false));
    });
    const update = Y.encodeStateAsUpdate(draft);
    draft.destroy();
    if (update.byteLength > maxMessage)
      throw new SlidesTooLargeError(
        "A apresentação tem texto e objetos demais para a edição em conjunto."
      );
    ydoc.isSeeding = true;
    try {
      Y.applyUpdate(ydoc, update, SEED);
    } finally {
      ydoc.isSeeding = false;
    }
  };

  // ---------------- leitura, refazendo só o que mudou
  const slideCache = new Map(); // id → slide
  const elementCache = new Map(); // id do slide → Map(id → objeto)
  let mediaCache = null;
  let listCache = null;
  let deck = null;

  /** Itens válidos de um mapa, na ordem. gone = quais: os vivos ou os excluídos. */
  const listed = (map, gone = false) => {
    const out = [];
    map.forEach((item, id) => {
      if (isId(id) && isMap(item) && Boolean(item.get("gone")) === gone)
        out.push({ id, item, pos: isOrderKey(item.get("pos")) ? item.get("pos") : "" });
    });
    return out.sort((a, b) =>
      a.pos === b.pos ? (a.id < b.id ? -1 : 1) : a.pos < b.pos ? -1 : 1
    );
  };
  /** Cada pessoa excluiu um slide e não sobrou nenhum: o primeiro excluído continua. */
  const aliveSlides = () => {
    const whole = ({ item }) => isMap(item.get("els"));
    const alive = listed(slides).filter(whole);
    return alive.length ? alive : listed(slides, true).filter(whole).slice(0, 1);
  };

  const readElement = (id, item) => {
    const raw = { id };
    const font = {};
    item.forEach((value, k) => {
      if (k === "pos" || k === "gone" || k === "text") return;
      if (k.startsWith("font.")) font[k.slice(5)] = value;
      else raw[k] = value;
    });
    if (raw.type === "shape") {
      const fragment = item.get("text");
      if (Object.keys(font).length) raw.font = font;
      if (fragment instanceof Y.XmlFragment && fragment.length)
        raw.text = yXmlFragmentToProsemirrorJSON(fragment);
    }
    return cleanElement(raw);
  };
  const readSlide = (id, item) => {
    if (!elementCache.has(id)) elementCache.set(id, new Map());
    const cache = elementCache.get(id);
    const els = item.get("els");
    const elements = [];
    for (const entry of isMap(els) ? listed(els) : []) {
      if (!cache.has(entry.id)) cache.set(entry.id, readElement(entry.id, entry.item));
      const el = cache.get(entry.id);
      if (el) elements.push(el);
    }
    const raw = { notes: item.get("notes")?.toString() };
    for (const k of SLIDE_PROPS) raw[k] = item.get(k);
    return { id, ...cleanSlideProps(raw), elements };
  };
  const read = () => {
    if (!mediaCache) {
      mediaCache = { ...base.media };
      media.forEach((data, id) => {
        if (isId(id) && isImageData(data)) mediaCache[id] = data;
      });
    }
    if (!listCache)
      listCache = aliveSlides().map(({ id, item }) => {
        if (!slideCache.has(id)) slideCache.set(id, readSlide(id, item));
        return slideCache.get(id);
      });
    const size = cleanSize(meta.get("size"));
    return {
      size: deck && same(deck.size, size) ? deck.size : size,
      theme: cleanTheme(meta.get("theme")),
      media: mediaCache,
      backdrops: base.backdrops,
      slides: listCache,
    };
  };

  let dirty = false;
  const onSlides = (events) => {
    dirty = true;
    listCache = null;
    for (const event of events) {
      const [slideId, , elementId] = event.path;
      if (slideId == null) {
        event.keys.forEach((_, id) => {
          slideCache.delete(id);
          elementCache.delete(id);
        });
        continue;
      }
      slideCache.delete(slideId);
      if (elementId != null) elementCache.get(slideId)?.delete(elementId);
      else if (event.path.length === 2)
        event.keys.forEach((_, id) => elementCache.get(slideId)?.delete(id));
      else if (event.keys.has("els")) elementCache.delete(slideId);
    }
  };
  const onMedia = () => {
    dirty = true;
    mediaCache = null;
  };
  const onMeta = () => {
    dirty = true;
  };
  slides.observeDeep(onSlides);
  media.observe(onMedia);
  meta.observe(onMeta);

  // ---------------- desfazer: só o que eu fiz, e só onde ninguém mexeu depois
  const undoManager = new Y.UndoManager([slides, meta], {
    trackedOrigins: new Set([LOCAL, ySyncPluginKey]),
    captureTimeout: GROUP_MS,
    // Desfazer o meu texto não leva junto o que outra pessoa escreveu no mesmo parágrafo
    deleteFilter: (item) => defaultDeleteFilter(item, TEXT_NODES),
  });
  let group = null;
  let place = null; // slide em que a pessoa está
  /** A próxima alteração começa um passo novo (trocou de caixa, de slide…). */
  const endGroup = () => {
    group = null;
    undoManager.stopCapturing();
  };
  const onBefore = (tr) => {
    // Texto digitado na caixa: vem direto do TipTap, sem passar por write
    if (tr.origin !== ySyncPluginKey || group === "typing") return;
    endGroup();
    group = "typing";
  };
  const onStack = ({ stackItem }) => {
    if (!stackItem.meta.has("slideId")) stackItem.meta.set("slideId", place);
  };
  undoManager.on("stack-item-added", onStack);
  ydoc.on("beforeTransaction", onBefore);

  const onAfter = (tr) => {
    if (!dirty || !deck || !isReady()) return;
    dirty = false;
    deck = read();
    onDeck(deck, { local: tr.origin === LOCAL || tr.origin === ySyncPluginKey });
  };
  ydoc.on("afterTransaction", onAfter);

  // ---------------- da tela para a sala
  /** Chaves de ordem que precisam mudar para a lista ficar como em `ids`. */
  const reorder = (map, ids) => {
    const now = ids.map((id) => map.get(id)?.get("pos") ?? null);
    const keys = arrange(now, random);
    return ids.flatMap((id, i) => (keys[i] === now[i] ? [] : [[id, keys[i]]]));
  };
  /** Cria já excluído, fora do desfazer; mostrar é que é a ação da pessoa. */
  const prepare = (next) => {
    const jobs = [];
    const before = new Map(deck.slides.map((s) => [s.id, s]));
    const order = new Map(reorder(slides, next.slides.map((s) => s.id)));
    for (const slide of next.slides) {
      if (!slides.has(slide.id)) {
        jobs.push(() => putSlide(slides, slide, order.get(slide.id), true));
        continue;
      }
      if (before.get(slide.id) === slide) continue;
      const els = slides.get(slide.id).get("els");
      const keys = new Map(reorder(els, slide.elements.map((e) => e.id)));
      for (const el of slide.elements)
        if (!els.has(el.id)) jobs.push(() => putElement(els, el, keys.get(el.id), true));
    }
    if (jobs.length) ydoc.transact(() => jobs.forEach((job) => job()), PREPARE);
  };
  const setProps = (map, before, after) => {
    for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (same(before[k] ?? null, after[k] ?? null)) continue;
      if (after[k] == null) map.delete(k);
      else map.set(k, after[k]);
    }
  };
  const show = (map) => map.get("gone") && map.delete("gone");
  const writeElements = (slide, prev) => {
    const els = slides.get(slide.id).get("els");
    const old = new Map((prev?.elements || []).map((e) => [e.id, e]));
    for (const el of slide.elements) {
      const map = els.get(el.id);
      const was = old.get(el.id);
      old.delete(el.id);
      show(map);
      if (!was || was === el) continue;
      setProps(map, flat(was), flat(el));
      if (el.type === "shape" && !same(cleanText(was.text), cleanText(el.text)))
        writeText(map.get("text"), cleanText(el.text));
    }
    for (const id of old.keys()) els.get(id)?.set("gone", true);
    for (const [id, pos] of reorder(els, slide.elements.map((e) => e.id)))
      els.get(id).set("pos", pos);
  };

  /** Imagens novas: uma por envio, antes dos objetos que as usam. */
  const writeMedia = (next) => {
    const fresh = Object.entries(next.media).filter(([id]) => !Object.hasOwn(deck.media, id));
    for (const [id, data] of fresh) {
      if (!isId(id) || !isImageData(data)) throw new TypeError("imagem inválida");
      if (data.length > maxMessage)
        throw new SlidesTooLargeError("A imagem é grande demais para a edição em conjunto.");
    }
    for (const [id, data] of fresh) ydoc.transact(() => media.set(id, data), PREPARE);
  };

  /**
   * Alteração minha: `next` é o deck atual com as mudanças (slidesOperations.logic.js).
   * Só as diferenças vão para a sala. group: junta ações seguidas num passo de desfazer.
   */
  const write = (next, { group: name = null, slideId = null } = {}) => {
    if (next === deck) return deck;
    writeMedia(next);
    if (name == null || name !== group) endGroup();
    group = name;
    place = slideId ?? place;
    const before = deck;
    prepare(next);
    ydoc.transact(() => {
      if (!same(before.size, next.size)) meta.set("size", next.size);
      if (before.theme !== next.theme) meta.set("theme", next.theme);
      const old = new Map(before.slides.map((s) => [s.id, s]));
      for (const slide of next.slides) {
        const map = slides.get(slide.id);
        const prev = old.get(slide.id);
        old.delete(slide.id);
        show(map);
        if (!prev || prev === slide) continue;
        for (const k of SLIDE_PROPS) {
          if (same(prev[k] ?? null, slide[k] ?? null)) continue;
          if (slide[k] == null) map.delete(k);
          else map.set(k, slide[k]);
        }
        if (prev.notes !== slide.notes) writeString(map.get("notes"), slide.notes);
        if (prev.elements !== slide.elements) writeElements(slide, prev);
      }
      for (const id of old.keys()) slides.get(id)?.set("gone", true);
      for (const [id, pos] of reorder(slides, next.slides.map((s) => s.id)))
        slides.get(id).set("pos", pos);
    }, LOCAL);
    return deck;
  };

  const travel = (direction) => {
    endGroup();
    const item = direction === "undo" ? undoManager.undo() : undoManager.redo();
    return item ? { slideId: item.meta.get("slideId") ?? null } : null;
  };

  return {
    isReady,
    seed,
    /** Lê a sala pela primeira vez. */
    open: () => {
      dirty = false;
      deck = read();
      return deck;
    },
    current: () => deck,
    write,
    endGroup,
    setPlace: (slideId) => {
      place = slideId;
    },
    /** Texto de uma caixa, para o TipTap editar direto na sala. */
    textOf: (slideId, elementId) => {
      const fragment = slides.get(slideId)?.get("els")?.get(elementId)?.get("text");
      return fragment instanceof Y.XmlFragment ? fragment : null;
    },
    canUndo: () => undoManager.canUndo(),
    canRedo: () => undoManager.canRedo(),
    /** "undo" | "redo". Devolve { slideId } do passo, ou null se não havia o que fazer. */
    travel,
    destroy: () => {
      slides.unobserveDeep(onSlides);
      media.unobserve(onMedia);
      meta.unobserve(onMeta);
      ydoc.off("afterTransaction", onAfter);
      ydoc.off("beforeTransaction", onBefore);
      undoManager.destroy();
    },
  };
}
