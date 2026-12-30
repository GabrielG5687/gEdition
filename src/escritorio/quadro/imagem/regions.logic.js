/**
 * Textos de uma imagem do gQuadro. A imagem original nunca muda: o que a pessoa altera fica em
 *   element.edit = { w, h, regions: [], patches: { idDaRegião: { media, x, y, w, h } } }
 * w e h são os pixels da imagem. Cada região é um texto independente, em pixels da imagem:
 *   box      onde o texto estava ({ cx, cy, w, h, angle }); null num texto adicionado
 *   read     o que o OCR leu; confidence de 0 a 1
 *   changed  só então o original é apagado (patch) e o texto é desenhado de novo
 */
export const TEXT_LINE = 1.25;
export const IMAGE_FONTS = [
  "Segoe UI", "Arial", "Arial Black", "Bahnschrift", "Bahnschrift Condensed", "Calibri", "Cambria", "Comic Sans MS", "Courier New",
  "Georgia", "Impact", "Tahoma", "Times New Roman", "Trebuchet MS", "Verdana",
];
const STYLE = {
  text: "", font: "Segoe UI", size: 40, color: "#111827", bold: false, italic: false, align: "left", spacing: 0,
};
const REGION = {
  ...STYLE, x: 0, y: 0, w: 100, h: 50, rotation: 0, wrap: false, box: null, read: null, confidence: null,
  complex: false, changed: false, deleted: false,
};

const newId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
export const createRegion = (props) => ({ ...REGION, ...props, id: props.id || newId() });

const turn = (x, y, deg) => {
  const c = Math.cos((deg * Math.PI) / 180);
  const s = Math.sin((deg * Math.PI) / 180);
  return { x: x * c - y * s, y: x * s + y * c };
};

export const regionFont = (r, size = r.size) =>
  `${r.italic ? "italic " : ""}${r.bold ? 700 : 400} ${size}px "${r.font}", "Segoe UI", sans-serif`;

/** measure(texto, fonte) → { width, up, down }: up e down são a altura da fonte. */
const lineWidth = (line, r, measure) =>
  measure(line, regionFont(r)).width + r.spacing * Math.max(0, [...line].length - 1);

function wrap(text, r, measure) {
  return text.split("\n").flatMap((paragraph) => {
    const lines = [];
    let line = "";
    for (const word of paragraph.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (line && lineWidth(next, r, measure) > r.w + 0.5) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    return [...lines, line];
  });
}

/** Onde cada linha é desenhada, a partir do canto da região sem giro. */
export function layoutRegion(r, measure) {
  const lines = r.wrap ? wrap(r.text, r, measure) : r.text.split("\n");
  const { up, down } = measure("x", regionFont(r));
  const step = r.size * TEXT_LINE;
  const baseline = (step - up - down) / 2 + up;
  const placed = lines.map((text, i) => {
    const width = lineWidth(text, r, measure);
    const x = r.align === "center" ? (r.w - width) / 2 : r.align === "right" ? r.w - width : 0;
    return { text, width, x, y: i * step + baseline };
  });
  return { lines: placed, width: Math.max(...placed.map((l) => l.width)), height: lines.length * step };
}

/**
 * Aplica mudanças de texto ou estilo. A área acompanha o conteúdo sem sair do lugar: parado
 * fica o lado do alinhamento (ou o centro) e, em altura, o topo quando muda o número de linhas.
 */
export function restyle(r, changes, measure) {
  const next = { ...r, ...changes, changed: true };
  const { width, height } = layoutRegion(next, measure);
  const w = next.wrap ? next.w : Math.max(1, width);
  const sameLines = Math.abs(height / next.size - r.h / r.size) < 0.01;
  const dx = next.align === "left" ? (w - r.w) / 2 : next.align === "right" ? (r.w - w) / 2 : 0;
  const dy = sameLines ? 0 : (height - r.h) / 2;
  const shift = turn(dx, dy, r.rotation);
  return {
    ...next, w, h: height,
    x: r.x + r.w / 2 + shift.x - w / 2,
    y: r.y + r.h / 2 + shift.y - height / 2,
  };
}

/** Letra menor para caber na largura que o texto original ocupava. */
export function fitToOriginal(r, measure) {
  if (!r.box) return r;
  const { width } = layoutRegion({ ...r, wrap: false }, measure);
  if (width <= r.box.w) return r;
  const k = r.box.w / width;
  return restyle(r, { size: Math.max(4, r.size * k), spacing: r.spacing * k, wrap: false }, measure);
}

/** Alinhamento provável de cada texto, comparando com os outros e com o meio da imagem. */
export function guessAligns(regions, imageWidth) {
  return regions.map((r) => {
    const near = (a, b) => Math.abs(a - b) < Math.max(4, r.size * 0.25);
    const others = regions.filter(
      (o) => o !== r && Math.abs(o.rotation - r.rotation) < 3 && Math.abs(o.y - r.y) < Math.max(o.size, r.size) * 6
    );
    const count = (edge) => others.filter((o) => near(edge(o), edge(r))).length;
    const left = count((o) => o.x);
    const center = count((o) => o.x + o.w / 2) + (near(r.x + r.w / 2, imageWidth / 2) ? 1 : 0);
    const right = count((o) => o.x + o.w);
    if (left >= center && left >= right) return "left";
    return center >= right ? "center" : "right";
  });
}

/** Volta ao que estava na imagem: some o remendo e o texto redesenhado. */
export const restoreRegion = (r) => (r.original ? { ...r, ...r.original, changed: false, deleted: false } : r);

/** O que o leitor encontrou → região, guardando o estado inicial para poder voltar. */
export function regionFromReading(props) {
  const region = createRegion(props);
  const { text, font, size, color, bold, italic, align, spacing, x, y, w, h, rotation } = region;
  return { ...region, read: text, original: { text, font, size, color, bold, italic, align, spacing, x, y, w, h, rotation, wrap: false } };
}

// ---------------- leitura do arquivo
const isObject = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const number = (v, fallback, min = -1e6, max = 1e6) =>
  Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
function cleanStyle(raw, defaults) {
  const out = {};
  for (const [key, fallback] of Object.entries(defaults)) {
    const value = raw[key];
    if (key === "color") out[key] = /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
    else if (key === "align") out[key] = ["left", "center", "right"].includes(value) ? value : fallback;
    else if (typeof fallback === "number") out[key] = number(value, fallback, key === "size" || key === "w" || key === "h" ? 1 : undefined);
    else out[key] = typeof value === typeof fallback ? value : fallback;
  }
  return out;
}
const PLACE = { x: 0, y: 0, w: 100, h: 50, rotation: 0, wrap: false };

/** element.edit vindo de um arquivo, conferido; null quando não dá para usar. */
export function cleanEdit(raw) {
  if (!isObject(raw) || !Array.isArray(raw.regions) || !(raw.w > 0) || !(raw.h > 0)) return null;
  const regions = raw.regions.filter((r) => isObject(r) && typeof r.id === "string").map((r) => {
    const box = isObject(r.box) && ["cx", "cy", "w", "h", "angle"].every((k) => Number.isFinite(r.box[k])) && r.box.w > 0 && r.box.h > 0
      ? { cx: r.box.cx, cy: r.box.cy, w: r.box.w, h: r.box.h, angle: r.box.angle } : null;
    return {
      ...cleanStyle(r, { ...STYLE, ...PLACE, complex: false, changed: false, deleted: false }),
      id: r.id,
      box,
      read: typeof r.read === "string" ? r.read : null,
      confidence: Number.isFinite(r.confidence) ? number(r.confidence, 0, 0, 1) : null,
      ...(isObject(r.original) ? { original: cleanStyle(r.original, { ...STYLE, ...PLACE }) } : {}),
    };
  });
  const ids = new Set(regions.map((r) => r.id));
  const patches = Object.fromEntries(
    Object.entries(isObject(raw.patches) ? raw.patches : {})
      .filter(([id, p]) => ids.has(id) && isObject(p) && typeof p.media === "string" && Number.isFinite(p.x) && Number.isFinite(p.y))
  );
  return { w: number(raw.w, 1, 1), h: number(raw.h, 1, 1), regions, patches };
}

/** Imagens que a edição usa, para irem junto no arquivo. */
export const editMedia = (edit) => (edit ? Object.values(edit.patches).map((p) => p.media) : []);
/** Ficam só os remendos de textos que mudaram. */
export function trimEdit(edit) {
  const used = new Set(edit.regions.filter((r) => r.changed || r.deleted).map((r) => r.id));
  return { ...edit, patches: Object.fromEntries(Object.entries(edit.patches).filter(([id]) => used.has(id))) };
}
