/**
 * Regras puras do gQuadro: o que é um quadro, como nasce cada elemento e como o arquivo
 * .gquadro é lido e gravado.
 *
 * Quadro: { page, background: { color, pattern }, elements: [], media: { id: "data:image/…" } }
 * page: tamanho do trabalho (pages.logic.js); null no quadro sem limite.
 * A ordem de elements é a ordem na tela: o último fica na frente.
 */
import { cleanEdit, editMedia } from "./imagem/regions.logic.js";
import { cleanPage } from "./pages.logic.js";

export const QUADRO_VERSION = 1;

export const PATTERNS = [
  { id: "dots", label: "Pontos" },
  { id: "grid", label: "Grade" },
  { id: "none", label: "Liso" },
];
export const FONTS = [
  "Segoe UI",
  "Arial",
  "Calibri",
  "Verdana",
  "Trebuchet MS",
  "Georgia",
  "Times New Roman",
  "Courier New",
  "Comic Sans MS",
  "Bahnschrift Condensed",
  "Impact",
];
export const NOTE_COLORS = [
  "#fde68a",
  "#fdba74",
  "#fda4af",
  "#f0abfc",
  "#c4b5fd",
  "#93c5fd",
  "#86efac",
  "#e5e7eb",
];
export const COLORS = [
  "#ffffff",
  "#d1d5db",
  "#9ca3af",
  "#4b5563",
  "#111827",
  "#ef4444",
  "#f97316",
  "#facc15",
  "#22c55e",
  "#14b8a6",
  "#0ea5e9",
  "#2563eb",
  "#7c3aed",
  "#d946ef",
  "#be185d",
  "#92400e",
  ...NOTE_COLORS,
];

export const newId = () =>
  `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const TEXT = {
  text: "",
  font: "Segoe UI",
  size: 24,
  color: "#111827",
  bold: false,
  italic: false,
  underline: false,
  align: "center",
};
const BASE = { x: 0, y: 0, w: 100, h: 100, rotation: 0, opacity: 1, locked: false, groupId: null };

/** Aparência de fábrica de cada tipo de elemento. */
export const DEFAULTS = {
  shape: { ...BASE, ...TEXT, w: 160, h: 120, shape: "rect", fill: "#93c5fd", stroke: "#2563eb", strokeWidth: 2, dash: "solid" },
  note: { ...BASE, ...TEXT, w: 200, h: 200, fill: NOTE_COLORS[0] },
  text: { ...BASE, ...TEXT, w: 280, h: 34, align: "left" },
  image: { ...BASE, w: 320, h: 240, mediaId: null, flipX: false, flipY: false, radius: 0, edit: null, foto: null },
  draw: { ...BASE, points: [], stroke: "#111827", strokeWidth: 4, marker: false },
  section: { ...BASE, ...TEXT, w: 800, h: 500, text: "Seção", size: 20, bold: true, align: "left", fill: "#ffffff", stroke: "#9ca3af", strokeWidth: 1 },
  table: { ...BASE, ...TEXT, w: 480, h: 200, rows: 4, cols: 3, cells: [], size: 16, fill: "#ffffff", stroke: "#9ca3af", strokeWidth: 1, header: "#e5e7eb" },
  line: { a: { x: 0, y: 0 }, b: { x: 160, y: 0 }, route: "straight", startArrow: false, endArrow: true, stroke: "#111827", strokeWidth: 3, dash: "solid", opacity: 1, locked: false, groupId: null },
};
export const TEXT_TYPES = ["shape", "note", "text", "section", "table"];

export const emptyCells = (rows, cols, from = []) =>
  Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (__, c) => String(from[r]?.[c] ?? ""))
  );

export function createElement(type, props = {}) {
  const el = { ...DEFAULTS[type], ...props, id: props.id || newId(), type };
  if (type === "table") el.cells = emptyCells(el.rows, el.cols, el.cells);
  return el;
}

export const emptyQuadro = (page = null) => ({
  page,
  background: { color: "#ffffff", pattern: page ? "none" : "dots" },
  elements: [],
  media: {},
});

// ---------------- leitura: o arquivo pode ter sido alterado à mão ou por outro programa
const isObject = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const isColor = (v) => typeof v === "string" && /^(#[0-9a-f]{3,8}|transparent)$/i.test(v);
const LIMIT = 1e7;
const POSITIVE = { w: 1, h: 1, size: 4, strokeWidth: 0, radius: 0, opacity: 0, rows: 1, cols: 1 };
const MAXIMUM = { opacity: 1, rows: 100, cols: 50, size: 2000, strokeWidth: 200 };
const COLOR_KEYS = new Set(["fill", "stroke", "color", "header"]);

/** Valor do arquivo se for do mesmo tipo que o de fábrica; senão, o de fábrica. */
function cleanValue(key, value, fallback) {
  if (COLOR_KEYS.has(key)) return isColor(value) ? value : fallback;
  if (typeof fallback === "number") {
    if (!Number.isFinite(value)) return fallback;
    const n = Math.min(MAXIMUM[key] ?? LIMIT, Math.max(POSITIVE[key] ?? -LIMIT, value));
    return key === "rows" || key === "cols" ? Math.round(n) : n;
  }
  if (typeof fallback === "boolean") return typeof value === "boolean" ? value : fallback;
  if (typeof fallback === "string") return typeof value === "string" ? value : fallback;
  if (fallback === null) return typeof value === "string" ? value : null;
  return value;
}

const SIDES = ["t", "r", "b", "l"];
function cleanEnd(end, fallback) {
  const src = isObject(end) ? end : {};
  const out = { x: cleanValue("x", src.x, fallback.x), y: cleanValue("y", src.y, fallback.y) };
  if (typeof src.ref === "string" && SIDES.includes(src.side)) {
    out.ref = src.ref;
    out.side = src.side;
  }
  return out;
}

function cleanElement(raw) {
  const defaults = isObject(raw) && Object.hasOwn(DEFAULTS, raw.type) ? DEFAULTS[raw.type] : null;
  if (!defaults) return null;
  const el = { id: typeof raw.id === "string" && raw.id ? raw.id : newId(), type: raw.type };
  for (const [key, fallback] of Object.entries(defaults)) el[key] = cleanValue(key, raw[key], fallback);
  if (el.type === "line") {
    el.a = cleanEnd(raw.a, defaults.a);
    el.b = cleanEnd(raw.b, defaults.b);
  }
  if (el.type === "image") el.edit = cleanEdit(raw.edit);
  if (el.type === "table") el.cells = emptyCells(el.rows, el.cols, Array.isArray(raw.cells) ? raw.cells : []);
  if (el.type === "draw") {
    el.points = (Array.isArray(raw.points) ? raw.points : []).filter(
      (p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])
    );
    if (!el.points.length) return null;
  }
  return el;
}

/** Conteúdo do arquivo → { doc, readOnly, notices }. Lança erro quando não é um quadro. */
export function openQuadro(content) {
  if (!isObject(content) || !Object.keys(content).length)
    return { doc: emptyQuadro(), readOnly: false, notices: [] };
  if (content.type !== "gquadro" || !Array.isArray(content.elements))
    throw new Error("Este arquivo não é um quadro do gQuadro ou está danificado. Ele não foi alterado.");
  const base = emptyQuadro();
  const media = {};
  for (const [id, value] of Object.entries(isObject(content.media) ? content.media : {}))
    if (typeof value === "string" && value.startsWith("data:image/")) media[id] = value;
  const seen = new Set();
  const elements = [];
  for (const raw of content.elements) {
    const el = cleanElement(raw);
    if (!el) continue;
    if (seen.has(el.id)) el.id = newId();
    seen.add(el.id);
    elements.push(el);
  }
  const { color, pattern } = isObject(content.background) ? content.background : {};
  return {
    doc: {
      page: cleanPage(content.page),
      background: {
        color: isColor(color) ? color : base.background.color,
        pattern: PATTERNS.some((p) => p.id === pattern) ? pattern : base.background.pattern,
      },
      elements,
      media,
    },
    // Feito por um gQuadro mais novo: gravar aqui perderia o que esta versão não conhece
    readOnly: Number(content.schemaVersion) > QUADRO_VERSION,
    notices: [],
  };
}

/** Quadro → conteúdo do arquivo, só com as imagens em uso. */
export function buildQuadroPayload(doc) {
  const used = new Set(doc.elements.flatMap((el) => [el.mediaId, el.foto, ...editMedia(el.edit)]).filter(Boolean));
  return {
    type: "gquadro",
    schemaVersion: QUADRO_VERSION,
    ...(doc.page ? { page: doc.page } : {}),
    background: doc.background,
    elements: doc.elements,
    media: Object.fromEntries(Object.entries(doc.media).filter(([id]) => used.has(id))),
  };
}

/** Cópias com ids novos; grupos e ligações entre as cópias continuam valendo. */
export function cloneElements(elements, dx = 0, dy = 0) {
  const ids = new Map(elements.map((el) => [el.id, newId()]));
  const groups = new Map();
  const groupFor = (id) => {
    if (!id) return null;
    if (!groups.has(id)) groups.set(id, newId());
    return groups.get(id);
  };
  const end = ({ ref, side, x, y }) => ({
    x: x + dx,
    y: y + dy,
    ...(ids.has(ref) ? { ref: ids.get(ref), side } : {}),
  });
  return elements.map((el) => {
    const copy = { ...el, id: ids.get(el.id), groupId: groupFor(el.groupId), locked: false };
    return el.type === "line"
      ? { ...copy, a: end(el.a), b: end(el.b) }
      : { ...copy, x: el.x + dx, y: el.y + dy };
  });
}
