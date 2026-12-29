/**
 * Alterações da apresentação, sem tela e sem sala.
 * applyOperation(pres, op) devolve { pres, slideId, selection }: a apresentação recebida
 * nunca é alterada, e o que não mudou continua sendo o mesmo objeto. Gravar na sala e
 * desfazer são de slidesCollab.logic.js.
 *
 * Slides (slideIds: lista; "all" = todos):
 *   addSlide      { layout, after }          after: id do slide anterior; null = no começo
 *   duplicateSlides { slideIds }             removeSlides { slideIds }
 *   moveSlides    { slideIds, index }        index: posição entre os que ficam
 *   slideProps    { slideIds, props: { bg, bgMedia, hidden, transition, notes }, media }
 *   layout        { slideId, layout }
 *   theme         { theme }                  size { size }
 * Objetos de um slide (slideId, ids):
 *   addElements   { elements, media }        media: { id: imagem } usada por eles
 *   duplicate     { offset }                 remove
 *   patch         { patch, media }           patch pode ser função(objeto) → propriedades
 *   box           { box }                    x, y, w, h; também aceita função
 *   move          { dx, dy }                 order { to: front | back | forward | backward }
 *   align         { to: left | center | right | top | middle | bottom, page }
 *   distribute    { axis: "h" | "v" }
 */
import {
  LAYOUTS,
  applyLayout,
  bbox,
  cloneEl,
  moveEl,
  newSlide,
  setBox,
  uid,
} from "./model.js";
import {
  LIMITS,
  cleanElement,
  cleanSize,
  cleanSlideProps,
  cleanTheme,
  isId,
  isImageData,
} from "./slidesDocument.logic.js";

/** A alteração não pode ser feita. A mensagem já serve para a pessoa. */
export class SlidesOperationError extends Error {
  constructor(message) {
    super(message);
    this.name = "SlidesOperationError";
  }
}
const refuse = (message) => {
  throw new SlidesOperationError(message);
};
/** Roda a limpeza e recusa a operação no primeiro problema. */
const strict = (fn) => {
  const issues = [];
  const out = fn(issues);
  if (issues.length) refuse(`Alteração não aceita: ${issues[0]}.`);
  return out;
};
const insertAt = (list, at, ...items) => [...list.slice(0, at), ...items, ...list.slice(at)];
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const checked = (el) => {
  if (!isId(el?.id)) refuse("Alteração não aceita: objeto sem identificador.");
  return strict((issues) => cleanElement(el, issues));
};

/** Junta imagens novas; as que já existem com o mesmo conteúdo são reaproveitadas. */
function withMedia(pres, media) {
  const rename = new Map();
  if (!media) return { media: pres.media, rename };
  const byData = new Map(Object.entries(pres.media).map(([id, data]) => [data, id]));
  const next = { ...pres.media };
  let added = false;
  for (const [id, data] of Object.entries(media)) {
    if (!isId(id) || !isImageData(data)) refuse("Esta imagem não pode ser usada.");
    if (byData.has(data)) {
      rename.set(id, byData.get(data));
      continue;
    }
    const free = Object.hasOwn(next, id) ? uid("m") : id;
    if (free !== id) rename.set(id, free);
    next[free] = data;
    byData.set(data, free);
    added = true;
  }
  return { media: added ? next : pres.media, rename };
}
const needMedia = (media, id) => {
  if (id != null && !Object.hasOwn(media, id)) refuse("A imagem não está na apresentação.");
};

const find = (pres, id) =>
  pres.slides.find((s) => s.id === id) || refuse("Este slide não existe mais.");
const replaceSlide = (pres, slide) => ({
  ...pres,
  slides: pres.slides.map((s) => (s.id === slide.id ? slide : s)),
});
const idsOf = (pres, slideIds) => {
  if (slideIds === "all") return new Set(pres.slides.map((s) => s.id));
  const known = new Set(pres.slides.map((s) => s.id));
  const ids = new Set((slideIds || []).filter((id) => known.has(id)));
  return ids.size ? ids : refuse("Este slide não existe mais.");
};
const copySlide = (slide) => ({
  ...slide,
  id: uid("s"),
  elements: slide.elements.map((el) => cloneEl(el)),
});
const roomForSlides = (pres, count) => {
  if (pres.slides.length + count > LIMITS.slides)
    refuse(`A apresentação chegou ao limite de ${LIMITS.slides} slides.`);
};

// ---------------- slides
const SLIDE_OPS = {
  addSlide(pres, { layout = "titleBody", after }) {
    roomForSlides(pres, 1);
    if (!LAYOUTS.some((l) => l.id === layout)) refuse("Este layout não existe.");
    const slide = newSlide(layout, pres.size);
    slide.elements = slide.elements.map(checked);
    // O slide de referência saiu: vai para o fim. undefined também é o fim
    const found = pres.slides.findIndex((s) => s.id === after);
    // No modelo da empresa, o slide novo leva o mesmo fundo e os mesmos desenhos
    const near = pres.slides[found < 0 ? pres.slides.length - 1 : found];
    if (near.backdrop) {
      slide.backdrop = near.backdrop;
      slide.bg = near.bg;
      slide.bgMedia = near.bgMedia;
    }
    const at = after === null ? 0 : found < 0 ? pres.slides.length : found + 1;
    return { pres: { ...pres, slides: insertAt(pres.slides, at, slide) }, slideId: slide.id };
  },
  duplicateSlides(pres, { slideIds }) {
    const ids = idsOf(pres, slideIds);
    roomForSlides(pres, ids.size);
    const last = pres.slides.reduce((at, s, i) => (ids.has(s.id) ? i : at), -1);
    const copies = pres.slides.filter((s) => ids.has(s.id)).map(copySlide);
    return {
      pres: { ...pres, slides: insertAt(pres.slides, last + 1, ...copies) },
      slideId: copies[0].id,
    };
  },
  removeSlides(pres, { slideIds }) {
    const ids = idsOf(pres, slideIds);
    const slides = pres.slides.filter((s) => !ids.has(s.id));
    if (!slides.length) refuse("A apresentação precisa ter pelo menos um slide.");
    const at = pres.slides.findIndex((s) => ids.has(s.id));
    return { pres: { ...pres, slides }, slideId: slides[Math.min(at, slides.length - 1)].id };
  },
  moveSlides(pres, { slideIds, index }) {
    const ids = idsOf(pres, slideIds);
    const moved = pres.slides.filter((s) => ids.has(s.id));
    const rest = pres.slides.filter((s) => !ids.has(s.id));
    const at = Math.max(0, Math.min(rest.length, Math.trunc(index) || 0));
    const slides = insertAt(rest, at, ...moved);
    const still = slides.every((s, i) => s === pres.slides[i]);
    return { pres: still ? pres : { ...pres, slides }, slideId: moved[0].id };
  },
  slideProps(pres, { slideIds, props, media: extra }) {
    const ids = idsOf(pres, slideIds);
    const { media, rename } = withMedia(pres, extra);
    const patch = { ...props };
    if (rename.has(patch.bgMedia)) patch.bgMedia = rename.get(patch.bgMedia);
    needMedia(media, patch.bgMedia);
    let changed = media !== pres.media;
    const slides = pres.slides.map((slide) => {
      if (!ids.has(slide.id)) return slide;
      const clean = strict((issues) => cleanSlideProps({ ...slide, ...patch }, issues));
      if (Object.keys(clean).every((k) => same(clean[k], slide[k]))) return slide;
      changed = true;
      return { ...slide, ...clean };
    });
    return { pres: changed ? { ...pres, media, slides } : pres };
  },
  layout(pres, { slideId, layout }) {
    const slide = find(pres, slideId);
    if (!LAYOUTS.some((l) => l.id === layout)) refuse("Este layout não existe.");
    const next = applyLayout(slide, layout, pres.size);
    return {
      pres: replaceSlide(pres, { ...next, elements: next.elements.map(checked) }),
      slideId,
    };
  },
  /** Só muda o que vem do tema: fundo e fontes escolhidos pela pessoa continuam. */
  theme(pres, { theme }) {
    const id = strict((issues) => cleanTheme(theme, issues));
    return { pres: id === pres.theme ? pres : { ...pres, theme: id } };
  },
  size(pres, { size }) {
    const next = strict((issues) => cleanSize(size, issues));
    if (same(next, pres.size)) return { pres };
    const kx = next.w / pres.size.w;
    const ky = next.h / pres.size.h;
    const scale = (el) =>
      el.type === "line"
        ? { ...el, x1: el.x1 * kx, x2: el.x2 * kx, y1: el.y1 * ky, y2: el.y2 * ky }
        : { ...el, x: el.x * kx, y: el.y * ky, w: el.w * kx, h: el.h * ky };
    return {
      pres: {
        ...pres,
        size: next,
        slides: pres.slides.map((s) => ({ ...s, elements: s.elements.map(scale) })),
      },
    };
  },
};

// ---------------- objetos
/** Aplica `change` aos objetos escolhidos. Linha não gira nem inverte. */
function patchElements(slide, ids, change) {
  let changed = false;
  const elements = slide.elements.map((el) => {
    if (!ids.has(el.id)) return el;
    const next = checked({ ...change(el), id: el.id, type: el.type });
    if (same(next, el)) return el;
    changed = true;
    return next;
  });
  return changed ? { ...slide, elements } : slide;
}
const only = (el, patch) => {
  const out = {};
  for (const [k, value] of Object.entries(patch || {})) if (Object.hasOwn(el, k)) out[k] = value;
  return out;
};
const call = (value, el) => (typeof value === "function" ? value(el) : value);
/** Posição da caixa de vários objetos juntos. */
export function boundsOf(elements) {
  const boxes = elements.map(bbox);
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    w: Math.max(...boxes.map((b) => b.x + b.w)) - x,
    h: Math.max(...boxes.map((b) => b.y + b.h)) - y,
  };
}

const ELEMENT_OPS = {
  remove: (slide, ids) => ({
    slide: { ...slide, elements: slide.elements.filter((el) => !ids.has(el.id)) },
    selection: [],
  }),
  duplicate(slide, ids, { offset = 10 }) {
    const copies = slide.elements.filter((el) => ids.has(el.id)).map((el) => cloneEl(el, offset));
    return {
      slide: { ...slide, elements: [...slide.elements, ...copies] },
      selection: copies.map((el) => el.id),
    };
  },
  box: (slide, ids, { box }) => ({
    slide: patchElements(slide, ids, (el) => setBox(el, call(box, el))),
  }),
  move: (slide, ids, { dx = 0, dy = 0 }) => ({
    slide: patchElements(slide, ids, (el) => moveEl(el, dx, dy)),
  }),
  order(slide, ids, { to }) {
    const isIn = (el) => ids.has(el.id);
    let els = [...slide.elements];
    if (to === "front") els = [...els.filter((e) => !isIn(e)), ...els.filter(isIn)];
    else if (to === "back") els = [...els.filter(isIn), ...els.filter((e) => !isIn(e))];
    else if (to === "forward") {
      for (let i = els.length - 2; i >= 0; i--)
        if (isIn(els[i]) && !isIn(els[i + 1])) [els[i], els[i + 1]] = [els[i + 1], els[i]];
    } else if (to === "backward") {
      for (let i = 1; i < els.length; i++)
        if (isIn(els[i]) && !isIn(els[i - 1])) [els[i], els[i - 1]] = [els[i - 1], els[i]];
    } else refuse("Ordem desconhecida.");
    const still = els.every((el, i) => el === slide.elements[i]);
    return { slide: still ? slide : { ...slide, elements: els } };
  },
  /** Um objeto alinha ao slide; vários, entre si. page: sempre ao slide. */
  align(slide, ids, { to, page = false }, pres) {
    const chosen = slide.elements.filter((el) => ids.has(el.id));
    const ref =
      page || chosen.length === 1
        ? { x: 0, y: 0, w: pres.size.w, h: pres.size.h }
        : boundsOf(chosen);
    const target = {
      left: () => ({ x: ref.x }),
      center: (b) => ({ x: ref.x + (ref.w - b.w) / 2 }),
      right: (b) => ({ x: ref.x + ref.w - b.w }),
      top: () => ({ y: ref.y }),
      middle: (b) => ({ y: ref.y + (ref.h - b.h) / 2 }),
      bottom: (b) => ({ y: ref.y + ref.h - b.h }),
    };
    if (!Object.hasOwn(target, to)) refuse("Alinhamento desconhecido.");
    return { slide: patchElements(slide, ids, (el) => setBox(el, target[to](bbox(el)))) };
  },
  distribute(slide, ids, { axis }) {
    const [k, d] = axis === "h" ? ["x", "w"] : ["y", "h"];
    const sorted = slide.elements
      .filter((el) => ids.has(el.id))
      .sort((a, b) => bbox(a)[k] - bbox(b)[k]);
    if (sorted.length < 3) refuse("Escolha pelo menos três objetos para distribuir.");
    const all = boundsOf(sorted);
    const used = sorted.reduce((sum, el) => sum + bbox(el)[d], 0);
    const gap = (all[d] - used) / (sorted.length - 1);
    const at = new Map();
    let pos = all[k];
    for (const el of sorted) {
      at.set(el.id, pos);
      pos += bbox(el)[d] + gap;
    }
    return { slide: patchElements(slide, ids, (el) => setBox(el, { [k]: at.get(el.id) })) };
  },
};

function patchOp(pres, { slideId, ids, patch, media: extra }) {
  const slide = find(pres, slideId);
  const { media, rename } = withMedia(pres, extra);
  const next = patchElements(slide, new Set(ids), (el) => {
    const props = only(el, call(patch, el));
    if (rename.has(props.media)) props.media = rename.get(props.media);
    needMedia(media, props.media);
    return { ...el, ...props };
  });
  if (next === slide) return { pres, slideId };
  return { pres: { ...replaceSlide(pres, next), media }, slideId };
}

function addElements(pres, { slideId, elements, media: extra }) {
  const slide = find(pres, slideId);
  const { media, rename } = withMedia(pres, extra);
  const used = new Set(slide.elements.map((el) => el.id));
  const added = elements.map((raw) => {
    const el = checked({ ...raw, id: isId(raw.id) && !used.has(raw.id) ? raw.id : uid() });
    used.add(el.id);
    if (rename.has(el.media)) el.media = rename.get(el.media);
    needMedia(media, el.media);
    return el;
  });
  return {
    pres: {
      ...replaceSlide(pres, { ...slide, elements: [...slide.elements, ...added] }),
      media,
    },
    slideId,
    selection: added.map((el) => el.id),
  };
}

export function applyOperation(pres, op, { readOnly = false } = {}) {
  if (readOnly) refuse("Esta apresentação está aberta somente para leitura.");
  if (Object.hasOwn(SLIDE_OPS, op.type)) return SLIDE_OPS[op.type](pres, op);
  if (op.type === "addElements") return roomFor(pres, addElements(pres, op));
  if (op.type === "patch") return patchOp(pres, op);
  if (!Object.hasOwn(ELEMENT_OPS, op.type)) return refuse("Operação desconhecida.");
  const slide = find(pres, op.slideId);
  const present = new Set(slide.elements.map((el) => el.id));
  const ids = new Set((op.ids || []).filter((id) => present.has(id)));
  // Outra pessoa pode ter excluído o objeto um instante antes
  if (!ids.size) return { pres, slideId: slide.id, selection: [] };
  const out = ELEMENT_OPS[op.type](slide, ids, op, pres);
  return roomFor(pres, {
    pres: out.slide === slide ? pres : replaceSlide(pres, out.slide),
    slideId: slide.id,
    ...(out.selection ? { selection: out.selection } : {}),
  });
}
function roomFor(before, result) {
  const slide = result.pres.slides.find((s) => s.id === result.slideId);
  const was = before.slides.find((s) => s.id === result.slideId);
  if (slide.elements.length > LIMITS.elements && slide.elements.length > was.elements.length)
    refuse(`O slide chegou ao limite de ${LIMITS.elements} objetos.`);
  return result;
}
