/**
 * Conteúdo do gEdition Slides (JSON, schemaVersion 4). No computador o arquivo é .pptx;
 * este é o formato que o editor, a cópia local e a sala usam.
 * Regras puras: leitura com conferência e montagem do que será gravado.
 *
 * Diferenças da versão 3 (gEdition): cada imagem aparece uma vez em `media`, o título
 * saiu (vale o nome do arquivo) e existe o tipo `locked`.
 */
import {
  DEFAULT_PAD,
  DEFAULT_TRANSITION,
  LAYOUTS,
  THEMES,
  newPresentation,
} from "./model.js";
import { DASHES, SHAPE_BY_ID } from "./shapes.js";
import { cleanText, isColor, isFontName, isNumber } from "./slidesText.logic.js";

export const SCHEMA_VERSION = 4;
export const LIMITS = {
  slides: 1000,
  elements: 2000,
  notes: 100_000,
  position: 200_000,
  // O que o PowerPoint aceita: de 1 a 56 polegadas
  size: { min: 96, max: 5376 },
};
export const TRANSITIONS = [
  "none", "fade", "slideLeft", "slideRight", "slideUp", "zoom", "flip",
];

/** O arquivo não pode ser aberto. A mensagem já serve para a pessoa. */
export class SlidesFormatError extends Error {
  constructor(message) {
    super(message);
    this.name = "SlidesFormatError";
  }
}
const damaged = () => {
  throw new SlidesFormatError(
    "O arquivo da apresentação está danificado e não pôde ser aberto. Ele não foi alterado."
  );
};

const isObject = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);
// Sem "_" no começo: o identificador vira chave de objeto (__proto__)
export const isId = (v) => typeof v === "string" && /^[A-Za-z0-9][\w-]{0,63}$/.test(v);
const IMAGE = /^data:image\/(png|jpe?g|gif|webp|bmp|svg\+xml);base64,[A-Za-z0-9+/=\s]+$/;
export const isImageData = (v) => typeof v === "string" && IMAGE.test(v);
export const isExternalImage = (v) =>
  typeof v === "string" && v.length <= 2048 && /^https?:\/\/[^\s]+$/i.test(v);

const FILE_KEYS = new Set([
  "type", "schemaVersion", "title", "size", "theme", "media", "backdrops", "slides",
  // Só na memória, quando o conteúdo veio de um .pptx
  "losses", "problems",
]);
const SLIDE_KEYS = new Set([
  "id", "layout", "bg", "bgMedia", "bgImage", "backdrop", "notes", "hidden", "transition", "elements",
]);
const COMMON = ["id", "type"];
const BOX = ["x", "y", "w", "h", "rot"];
const FLIP = ["flipH", "flipV"];
const STROKE = ["stroke", "strokeWidth"];
const ELEMENT_KEYS = {
  shape: new Set([
    ...COMMON, ...BOX, ...FLIP, ...STROKE,
    "shape", "geom", "fill", "dash", "text", "font", "valign", "pad", "ph", "autoHeight",
  ]),
  image: new Set([...COMMON, ...BOX, ...FLIP, ...STROKE, "media", "external", "src", "alt", "crop"]),
  line: new Set([
    ...COMMON, ...STROKE, "x1", "y1", "x2", "y2", "dash", "arrowStart", "arrowEnd",
  ]),
  locked: new Set([...COMMON, ...BOX, "kind", "label"]),
};
const DASH_IDS = new Set(DASHES.map((d) => d.id));
const LAYOUT_IDS = new Set(LAYOUTS.map((l) => l.id));

const noteUnknown = (raw, known, where, issues) => {
  for (const name of Object.keys(raw))
    if (!known.has(name)) issues.push(`campo "${name}" desconhecido ${where}`);
};
/** Valor aceito, ou o padrão. Ausente não é problema; inválido é. */
const pick = (value, ok, fallback, what, issues) => {
  if (value == null) return fallback;
  if (ok(value)) return value;
  issues.push(what);
  return fallback;
};
const oneOf = (set) => (v) => set.has(v);
const text = (max) => (v) => typeof v === "string" && v.length <= max;
const VALIGN = new Set(["top", "middle", "bottom"]);
const PLACEHOLDERS = new Set(["title", "subtitle", "body"]);

export function cleanFont(font, issues = []) {
  if (font == null) return null;
  if (!isObject(font)) {
    issues.push("fonte inválida");
    return null;
  }
  const out = {};
  const family = pick(font.family, isFontName, null, "fonte inválida", issues);
  const size = pick(font.size, (v) => isNumber(v, 0.5, 999), null, "tamanho de fonte inválido", issues);
  const color = pick(font.color, isColor, null, "cor inválida", issues);
  if (family != null) out.family = family;
  if (size != null) out.size = size;
  if (color != null) out.color = color;
  return Object.keys(out).length ? out : null;
}

/** Contorno de forma livre: só curvas e retas, em coordenadas próprias (w × h). */
const PATH = /^M[MLCZ\d\s.-]*$/;
function cleanGeom(raw, issues) {
  const ok = (list) =>
    Array.isArray(list) &&
    list.length > 0 &&
    list.length <= 200 &&
    list.every(
      (p) =>
        isObject(p) &&
        isNumber(p.w, 0, 1e12) &&
        isNumber(p.h, 0, 1e12) &&
        typeof p.d === "string" &&
        p.d.length <= 500_000 &&
        PATH.test(p.d)
    );
  const list = pick(raw, ok, null, "contorno inválido", issues);
  return (
    list &&
    list.map(({ w, h, d, fill, stroke }) => ({ w, h, d, fill: fill !== false, stroke: stroke !== false }))
  );
}

/** Quanto sai de cada lado (cima, direita, baixo, esquerda), de 0 a 1. */
function cleanCrop(raw, issues) {
  const ok = (v) =>
    Array.isArray(v) &&
    v.length === 4 &&
    v.every((n) => isNumber(n, 0, 0.999)) &&
    v[0] + v[2] < 1 &&
    v[1] + v[3] < 1;
  const crop = pick(raw, ok, null, "recorte inválido", issues);
  return crop?.some(Boolean) ? crop : null;
}

export function cleanTransition(raw, issues = []) {
  if (raw == null) return DEFAULT_TRANSITION;
  if (!isObject(raw) || !TRANSITIONS.includes(raw.type)) {
    issues.push("transição desconhecida");
    return DEFAULT_TRANSITION;
  }
  return {
    type: raw.type,
    duration: pick(raw.duration, (v) => isNumber(v, 0, 60), 0.5, "duração inválida", issues),
  };
}

/** Objeto completo e conferido, ou null quando não dá para mostrar. O id é de quem chama. */
export function cleanElement(raw, issues = [], links = []) {
  const known = isObject(raw) && Object.hasOwn(ELEMENT_KEYS, raw.type) && ELEMENT_KEYS[raw.type];
  if (!known) {
    issues.push("objeto desconhecido");
    return null;
  }
  noteUnknown(raw, known, "num objeto", issues);
  const { id, type } = raw;
  const at = (v) =>
    pick(v, (n) => isNumber(n, -LIMITS.position, LIMITS.position), 0, "posição inválida", issues);
  const length = (v) =>
    pick(v, (n) => isNumber(n, 0, LIMITS.position), 0, "tamanho inválido", issues);
  const color = (v) => pick(v, isColor, null, "cor inválida", issues);
  const width = () =>
    pick(raw.strokeWidth, (n) => isNumber(n, 0, 1000), 1, "espessura inválida", issues);
  const dash = () => pick(raw.dash, oneOf(DASH_IDS), "solid", "tracejado desconhecido", issues);

  if (type === "line")
    return {
      id, type,
      x1: at(raw.x1), y1: at(raw.y1), x2: at(raw.x2), y2: at(raw.y2),
      stroke: color(raw.stroke), strokeWidth: width(), dash: dash(),
      arrowStart: Boolean(raw.arrowStart), arrowEnd: Boolean(raw.arrowEnd),
    };

  const box = {
    id, type,
    x: at(raw.x), y: at(raw.y), w: length(raw.w), h: length(raw.h),
    rot: pick(raw.rot, (n) => isNumber(n, -36000, 36000), 0, "giro inválido", issues),
  };
  if (type === "locked")
    return {
      ...box,
      kind: pick(raw.kind, text(40), "object", "objeto desconhecido", issues),
      label: pick(raw.label, text(300), "", "nome de objeto inválido", issues),
    };

  Object.assign(box, {
    flipH: Boolean(raw.flipH), flipV: Boolean(raw.flipV),
    stroke: color(raw.stroke), strokeWidth: width(),
  });
  if (type === "image")
    return {
      ...box,
      media: pick(raw.media, isId, null, "imagem inválida", issues),
      external: pick(raw.external, isExternalImage, null, "endereço de imagem inválido", issues),
      crop: cleanCrop(raw.crop, issues),
      alt: pick(raw.alt, text(2000), "", "texto alternativo inválido", issues),
    };
  return {
    ...box,
    shape: pick(raw.shape, (v) => Object.hasOwn(SHAPE_BY_ID, v), "rect", "forma desconhecida", issues),
    geom: cleanGeom(raw.geom, issues),
    fill: color(raw.fill),
    dash: dash(),
    text: cleanText(raw.text, issues, links),
    font: cleanFont(raw.font, issues),
    valign: pick(raw.valign, oneOf(VALIGN), "top", "alinhamento desconhecido", issues),
    pad: pick(
      raw.pad,
      (v) => Array.isArray(v) && v.length === 4 && v.every((n) => isNumber(n, 0, 5000)),
      DEFAULT_PAD, "margem inválida", issues
    ),
    ph: pick(raw.ph, oneOf(PLACEHOLDERS), null, "espaço reservado desconhecido", issues),
    autoHeight: Boolean(raw.autoHeight),
  };
}

/** O que o slide tem além dos objetos. */
export function cleanSlideProps(raw, issues = []) {
  return {
    layout: pick(raw.layout, oneOf(LAYOUT_IDS), "blank", "layout desconhecido", issues),
    bg: pick(raw.bg, isColor, null, "cor inválida", issues),
    bgMedia: pick(raw.bgMedia, isId, null, "imagem inválida", issues),
    backdrop: pick(raw.backdrop, isId, null, "fundo inválido", issues),
    notes: pick(raw.notes, text(LIMITS.notes), "", "notas inválidas", issues),
    hidden: Boolean(raw.hidden),
    transition: cleanTransition(raw.transition, issues),
  };
}

export function cleanSize(raw, issues = []) {
  const ok = (v) => isNumber(v, LIMITS.size.min, LIMITS.size.max);
  if (isObject(raw) && ok(raw.w) && ok(raw.h)) return { w: raw.w, h: raw.h };
  if (raw != null) issues.push("tamanho de slide inválido");
  return { w: 960, h: 540 };
}
const THEME_IDS = new Set(THEMES.map((t) => t.id));
export const cleanTheme = (raw, issues = []) =>
  pick(raw, oneOf(THEME_IDS), "simples", "tema desconhecido", issues);

/** Identificador do arquivo ou, se faltar ou repetir, um que sai da posição: igual para todos. */
const settleId = (id, fallback, used, issues) => {
  let out = id;
  if (!isId(id) || used.has(id)) {
    if (id != null) issues.push("identificador inválido ou repetido");
    out = fallback;
    for (let n = 2; used.has(out); n++) out = `${fallback}-${n}`;
  }
  used.add(out);
  return out;
};

/**
 * Lê o conteúdo já convertido do .pptx (ou da cópia local).
 * Devolve { pres, readOnly, notices: [{ code, message }] }.
 * - vazio: apresentação em branco;
 * - danificado: SlidesFormatError, para nunca gravar por cima;
 * - versão mais nova, ou algo que não foi entendido: abre só para leitura.
 */
export function readSlidesContent(raw) {
  if (raw == null) return { pres: newPresentation(), readOnly: false, notices: [] };
  if (!isObject(raw)) damaged();
  if (raw.type != null && raw.type !== "mslide") damaged();
  const version = raw.schemaVersion ?? 3;
  if (!Number.isInteger(version) || version < 3) damaged();
  if (raw.slides == null) {
    const extra = Object.keys(raw).some((k) => k !== "type" && k !== "schemaVersion");
    if (extra || version > SCHEMA_VERSION) damaged();
    return { pres: newPresentation(), readOnly: false, notices: [] };
  }
  if (!Array.isArray(raw.slides) || !raw.slides.length) damaged();
  if (raw.media != null && !isObject(raw.media)) damaged();
  if (raw.backdrops != null && !isObject(raw.backdrops)) damaged();
  if (raw.slides.length > LIMITS.slides)
    throw new SlidesFormatError(`A apresentação passa do limite de ${LIMITS.slides} slides.`);

  const issues = Array.isArray(raw.problems) ? raw.problems.map(String) : [];
  const links = [];
  noteUnknown(raw, FILE_KEYS, "no arquivo", issues);

  const size = cleanSize(raw.size, issues);
  const theme = cleanTheme(raw.theme, issues);
  const media = {};
  const byData = new Map();
  for (const [id, data] of Object.entries(raw.media || {})) {
    if (!isId(id) || !isImageData(data)) {
      issues.push("imagem inválida");
      continue;
    }
    media[id] = data;
    if (!byData.has(data)) byData.set(data, id);
  }
  /** Imagem que veio dentro do objeto (versão 3): vai para a lista única. */
  const store = (data) => {
    let id = byData.get(data);
    if (!id) {
      let n = Object.keys(media).length + 1;
      while (Object.hasOwn(media, `m${n}`)) n += 1;
      id = `m${n}`;
      media[id] = data;
      byData.set(data, id);
    }
    return id;
  };
  const known = (id) => {
    if (id == null || Object.hasOwn(media, id)) return id ?? null;
    issues.push("imagem que não está no arquivo");
    return null;
  };

  /** Objetos de um slide ou de um fundo; `where` dá nome a quem não tem identificador. */
  const readElements = (list, where) => {
    const used = new Set();
    const elements = [];
    list.forEach((source, k) => {
      let el = cleanElement(source, issues, links);
      if (!el) return;
      if (el.type === "image") {
        if (source.src != null) {
          if (isImageData(source.src)) el = { ...el, media: store(source.src) };
          else if (isExternalImage(source.src)) el = { ...el, external: source.src };
          else issues.push("imagem inválida");
        }
        el.media = known(el.media);
      }
      el.id = settleId(source.id, `${where}e${k + 1}`, used, issues);
      elements.push(el);
    });
    return elements;
  };
  const backdrops = {};
  for (const [id, list] of Object.entries(raw.backdrops || {})) {
    if (isId(id) && Array.isArray(list)) backdrops[id] = readElements(list, id);
    else issues.push("fundo inválido");
  }

  const slideIds = new Set();
  const slides = raw.slides.map((item, i) => {
    if (!isObject(item) || !Array.isArray(item.elements ?? [])) damaged();
    if ((item.elements?.length ?? 0) > LIMITS.elements)
      throw new SlidesFormatError(
        `O slide ${i + 1} passa do limite de ${LIMITS.elements} objetos.`
      );
    noteUnknown(item, SLIDE_KEYS, "no slide", issues);
    const props = cleanSlideProps(item, issues);
    if (item.bgImage != null) {
      if (isImageData(item.bgImage)) props.bgMedia = store(item.bgImage);
      else issues.push("imagem de fundo inválida");
    }
    props.bgMedia = known(props.bgMedia);
    if (props.backdrop && !Object.hasOwn(backdrops, props.backdrop)) {
      issues.push("fundo que não está no arquivo");
      props.backdrop = null;
    }
    const elements = readElements(item.elements || [], `s${i + 1}`);
    return { id: settleId(item.id, `s${i + 1}`, slideIds, issues), ...props, elements };
  });

  const notices = [];
  if (version > SCHEMA_VERSION)
    notices.push({
      code: "newer",
      message:
        "Este arquivo foi salvo por uma versão mais nova do gEdition Slides e abriu só para leitura. Atualize o gEdition para editar.",
    });
  else if (issues.length)
    notices.push({
      code: "partial",
      message: `Parte do arquivo não pôde ser lida (${[...new Set(issues)]
        .slice(0, 3)
        .join("; ")}). Ele abriu só para leitura, para nada se perder.`,
    });
  if (links.length)
    notices.push({
      code: "links",
      message: `${
        links.length === 1
          ? "1 link não permitido foi retirado"
          : `${links.length} links não permitidos foram retirados`
      }. São aceitos http, https e mailto.`,
    });
  return {
    pres: { size, theme, media, backdrops, slides },
    readOnly: version > SCHEMA_VERSION || issues.length > 0,
    notices,
  };
}

const opened = new WeakMap();
/** Mesma leitura, feita uma vez por conteúdo: quem abre confere e o editor usa. */
export function openSlides(raw) {
  if (raw == null || typeof raw !== "object") return readSlidesContent(raw);
  let result = opened.get(raw);
  if (!result) {
    result = readSlidesContent(raw);
    opened.set(raw, result);
  }
  return result;
}

/** Imagens que algum slide ainda usa. */
export function usedMedia(pres) {
  const ids = new Set();
  const collect = (elements) => {
    for (const el of elements) if (el.media) ids.add(el.media);
  };
  for (const slide of pres.slides) {
    if (slide.bgMedia) ids.add(slide.bgMedia);
    collect(slide.elements);
    collect(pres.backdrops[slide.backdrop] || []);
  }
  return ids;
}

/** Conteúdo a gravar: só vão as imagens em uso. */
export function buildSlidesPayload(pres) {
  const media = {};
  for (const id of usedMedia(pres))
    if (Object.hasOwn(pres.media, id)) media[id] = pres.media[id];
  const backdrops = {};
  for (const { backdrop } of pres.slides)
    if (backdrop && Object.hasOwn(pres.backdrops, backdrop))
      backdrops[backdrop] = pres.backdrops[backdrop];
  return {
    type: "mslide",
    schemaVersion: SCHEMA_VERSION,
    size: pres.size,
    theme: pres.theme,
    media,
    backdrops,
    slides: pres.slides,
  };
}
