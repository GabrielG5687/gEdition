/**
 * Regras puras das imagens do gEdition Docs: tamanho, giro, posição na página,
 * ajustes de cor e recorte. Sem DOM, para poder testar.
 */

/** Posições da imagem na página ("left" é o padrão e não vai para o arquivo). */
export const IMAGE_LAYOUTS = Object.freeze([
  "left",
  "center",
  "right",
  "wrap-left",
  "wrap-right",
  "wrap",
  "break",
  "behind",
  "front",
]);

/** Ajustes de texto oferecidos no menu da imagem. */
export const IMAGE_MODES = Object.freeze([
  "inline",
  "wrap",
  "break",
  "behind",
  "front",
]);

export const MIN_IMAGE_SIZE = 24;

export const NEUTRAL_ADJUST = Object.freeze({
  brightness: 100,
  contrast: 100,
  saturation: 100,
});

export const FULL_CROP = Object.freeze({ x: 0, y: 0, w: 1, h: 1 });

export const normLayout = (value) =>
  IMAGE_LAYOUTS.includes(value) && value !== "left" ? value : null;

/** Borda: espessuras em pontos (0 = sem borda) e estilos. */
export const BORDER_WIDTHS = Object.freeze([0, 1, 2, 3, 4, 8, 12, 16, 24]);
export const BORDER_STYLES = Object.freeze(["solid", "dotted", "dashed"]);

/** Borda válida da imagem, ou null. */
export function borderOf({ borderWidth, borderColor, borderStyle } = {}) {
  const width = Math.min(50, Number(borderWidth) || 0);
  if (width <= 0) return null;
  return {
    width,
    color: /^#[0-9a-f]{6}$/i.test(borderColor || "") ? borderColor : "#000000",
    style: BORDER_STYLES.includes(borderStyle) ? borderStyle : "solid",
  };
}

/** Atributos ao mudar parte da borda (null remove); sem borda, começa em 1 pt preta. */
export function changeBorder(attrs, change) {
  if (!change)
    return { borderWidth: null, borderColor: null, borderStyle: null };
  const next = {
    ...(borderOf(attrs || {}) || {
      width: 1,
      color: "#000000",
      style: "solid",
    }),
    ...change,
  };
  return {
    borderWidth: next.width,
    borderColor: next.color,
    borderStyle: next.style,
  };
}

/** Contorno desenhado sobre a beirada, como no Word: não muda o tamanho da imagem. */
export function borderCss(attrs) {
  const b = borderOf(attrs);
  return b
    ? {
        outline: `${b.width}pt ${b.style} ${b.color}`,
        offset: `${-b.width / 2}pt`,
      }
    : { outline: "", offset: "" };
}

/** Ajuste de texto de um layout: "center" e "right" são o inline alinhado. */
export function layoutMode(layout) {
  const value = normLayout(layout);
  if (String(value).startsWith("wrap")) return "wrap";
  return ["break", "behind", "front"].includes(value) ? value : "inline";
}

/** Atrás ou na frente do texto: não ocupa espaço e anda nas duas direções. */
export const isFloating = (layout) =>
  ["behind", "front"].includes(layoutMode(layout));

/** Pode ser arrastada: só o inline fica preso à própria linha. */
export const isMovable = (layout) => layoutMode(layout) !== "inline";

const slotX = (align, width, full) => {
  const free = Math.max(0, Math.round(full - width));
  return { left: 0, center: Math.round(free / 2), right: free }[align] ?? 0;
};

/** Distância da esquerda da área do texto, em qualquer ajuste. */
export function currentX({ layout, x }, width, full) {
  const value = normLayout(layout);
  if (value === "wrap-right" || value === "right")
    return slotX("right", width, full);
  if (value === "center") return slotX("center", width, full);
  return ["wrap", "break", "behind", "front"].includes(value)
    ? Number(x) || 0
    : 0;
}

/** Alinhamento atual ("left", "center", "right") ou null se foi arrastada para outro lugar. */
export function imageAlign(attrs, width, full) {
  if (layoutMode(attrs.layout) === "inline")
    return normLayout(attrs.layout) || "left";
  const at = currentX(attrs, width, full);
  return (
    ["left", "center", "right"].find(
      (a) => Math.abs(at - slotX(a, width, full)) <= 2
    ) || null
  );
}

/** "Ajustar texto" em qualquer ponto; encostada em um lado, o texto passa só pelo outro. */
export function wrapAt(x, width, full) {
  const free = Math.max(0, full - width);
  if (x <= 2) return { layout: "wrap-left", x: null };
  if (x >= free - 2) return { layout: "wrap-right", x: null };
  return { layout: "wrap", x: Math.round(x) };
}

/** Atributos para alinhar a imagem sem mudar o ajuste de texto. */
export function alignImage({ layout }, align, width, full) {
  const mode = layoutMode(layout);
  if (mode === "inline") return { layout: normLayout(align) };
  const x = slotX(align, width, full);
  return mode === "wrap" ? wrapAt(x, width, full) : { x: x || null };
}

/** Atributos para trocar o ajuste de texto mantendo a imagem perto de onde está. */
export function changeMode(attrs, mode, width, full) {
  const at = currentX(attrs, width, full);
  const middle = at + width / 2;
  const y = isMovable(attrs.layout) ? Number(attrs.y) || 0 : 0;
  if (mode === "wrap")
    return { ...wrapAt(at, width, full), y: Math.max(0, y) || null };
  if (mode === "inline") {
    const align = imageAlign({ layout: "break", x: at }, width, full);
    const near =
      middle < full / 3 ? "left" : middle > (full * 2) / 3 ? "right" : "center";
    // Ocupando a linha toda, os três alinhamentos dão no mesmo
    return { layout: normLayout(align || near), x: null, y: null };
  }
  return {
    layout: mode,
    x: at || null,
    y: isFloating(mode) ? y || null : null,
  };
}

/** Posição ao arrastar, sem sair da área do texto. bounds = { maxX, minY, maxY }. */
export function moveImage({ x, y }, dx, dy, { maxX, minY, maxY }) {
  const clamp = (v, lo, hi) =>
    Math.round(Math.min(Math.max(lo, hi), Math.max(lo, v)));
  return {
    x: clamp((Number(x) || 0) + dx, 0, maxX) || null,
    y: clamp((Number(y) || 0) + dy, minY, maxY) || null,
  };
}

/** Ângulo inteiro entre 0 e 359. */
export function normRotation(value) {
  const n = Math.round(Number(value) || 0) % 360;
  return n < 0 ? n + 360 : n || 0;
}

/** Aproxima do múltiplo de 45° mais perto (com "step", força o múltiplo dele). */
export function snapRotation(angle, step = 0) {
  if (step) return normRotation(Math.round(angle / step) * step);
  const near = Math.round(angle / 45) * 45;
  return normRotation(Math.abs(angle - near) <= 4 ? near : angle);
}

/** Espaço que a imagem girada ocupa na página. */
export function rotatedBounds(width, height, angle) {
  const rad = (normRotation(angle) * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  return {
    width: width * cos + height * sin,
    height: width * sin + height * cos,
  };
}

/**
 * Novo tamanho ao arrastar uma alça. handle: combinação de n/s/e/w; dx/dy na tela
 * (sem zoom). Cantos mantêm a proporção; lados esticam só naquela direção.
 */
export function resizeImage({
  handle,
  width,
  height,
  dx,
  dy,
  angle = 0,
  maxWidth = Infinity,
}) {
  const rad = (normRotation(angle) * Math.PI) / 180;
  // Movimento visto pela imagem, desfazendo o giro
  const lx = dx * Math.cos(rad) + dy * Math.sin(rad);
  const ly = -dx * Math.sin(rad) + dy * Math.cos(rad);
  const sx = handle.includes("e") ? 1 : handle.includes("w") ? -1 : 0;
  const sy = handle.includes("s") ? 1 : handle.includes("n") ? -1 : 0;
  const limit = Math.max(MIN_IMAGE_SIZE, maxWidth);
  const clampW = (w) => Math.min(limit, Math.max(MIN_IMAGE_SIZE, w));
  if (sx && sy) {
    // Projeção do movimento na diagonal: responde igual em qualquer direção
    const diag = width * width + height * height;
    const k = 1 + (lx * sx * width + ly * sy * height) / diag;
    const min = Math.max(MIN_IMAGE_SIZE / width, MIN_IMAGE_SIZE / height);
    const scale = Math.min(limit / width, Math.max(min, k));
    return {
      width: Math.round(width * scale),
      height: Math.round(height * scale),
    };
  }
  return {
    width: Math.round(sx ? clampW(width + lx * sx) : width),
    height: Math.round(
      sy ? Math.max(MIN_IMAGE_SIZE, height + ly * sy) : height
    ),
  };
}

const HANDLE_ANGLES = {
  n: 0,
  ne: 45,
  e: 90,
  se: 135,
  s: 180,
  sw: 225,
  w: 270,
  nw: 315,
};
const CURSORS = ["ns-resize", "nesw-resize", "ew-resize", "nwse-resize"];

/** Cursor da alça acompanhando o giro da imagem. */
export function handleCursor(handle, angle = 0) {
  return CURSORS[Math.round((HANDLE_ANGLES[handle] + angle) / 45) % 4];
}

/** Estilo CSS da imagem fora do editor (cabeçalho repetido, HTML exportado). */
export function imageStyle(attrs = {}) {
  const { width, height, rotation, layout, x, y } = attrs;
  const out = [];
  if (width) out.push(`width: ${width}`);
  const w = parseFloat(width);
  const h = parseFloat(height);
  if (w && h && !String(width).endsWith("%"))
    out.push(`aspect-ratio: ${w} / ${h}`);
  const angle = normRotation(rotation);
  if (angle) out.push(`transform: rotate(${angle}deg)`);
  const where = {
    center: "margin-left: auto; margin-right: auto",
    right: "margin-left: auto; margin-right: 0",
    "wrap-left": "float: left; margin: 4px 16px 8px 0",
    wrap: `float: left; margin: 4px 16px 8px ${Number(x) || 0}px`,
    "wrap-right": "float: right; margin: 4px 0 8px 16px",
    break: `clear: both; margin-left: ${Number(x) || 0}px`,
    // Sem left/top, a imagem fica no lugar dela no texto; as margens a deslocam
    behind: `position: absolute; z-index: -1; margin: ${Number(y) || 0}px 0 0 ${
      Number(x) || 0
    }px`,
    front: `position: absolute; z-index: 2; margin: ${Number(y) || 0}px 0 0 ${
      Number(x) || 0
    }px`,
  }[normLayout(layout)];
  if (where) out.push(where);
  const border = borderCss(attrs);
  if (border.outline)
    out.push(`outline: ${border.outline}; outline-offset: ${border.offset}`);
  return out.join("; ");
}

/** Comentários ligados à imagem: guardados como "id1 id2". */
export const splitCommentIds = (value) =>
  String(value || "")
    .split(/\s+/)
    .filter(Boolean);
export const joinCommentIds = (ids) => [...new Set(ids)].join(" ") || null;

export const isNeutralAdjust = (a) =>
  a.brightness === 100 && a.contrast === 100 && a.saturation === 100;
export const isFullCrop = (c) =>
  c.x <= 0.001 && c.y <= 0.001 && c.w >= 0.999 && c.h >= 0.999;

/** Mesma ordem do filtro CSS da prévia: brilho, contraste e saturação. */
export const adjustToCss = (a) =>
  isNeutralAdjust(a)
    ? "none"
    : `brightness(${a.brightness}%) contrast(${a.contrast}%) saturate(${a.saturation}%)`;

/**
 * Aplica os ajustes nos pixels (RGBA), no próprio array. Feito à mão porque
 * ctx.filter não existe em todos os navegadores.
 */
export function applyAdjust(data, { brightness, contrast, saturation }) {
  const b = brightness / 100;
  const c = contrast / 100;
  const s = saturation / 100;
  const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
  const tone = (v) => clamp((clamp(v * b) - 127.5) * c + 127.5);
  for (let i = 0; i < data.length; i += 4) {
    const r = tone(data[i]);
    const g = tone(data[i + 1]);
    const bl = tone(data[i + 2]);
    const gray = 0.213 * r + 0.715 * g + 0.072 * bl;
    data[i] = clamp(gray + (r - gray) * s);
    data[i + 1] = clamp(gray + (g - gray) * s);
    data[i + 2] = clamp(gray + (bl - gray) * s);
  }
  return data;
}

/** Recorte (frações 0–1) ao arrastar um canto ("nw", "se"…) ou a área toda ("move"). */
export function dragCrop(crop, handle, dx, dy, min = 0.05) {
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  if (handle === "move") {
    return {
      ...crop,
      x: clamp(crop.x + dx, 0, 1 - crop.w),
      y: clamp(crop.y + dy, 0, 1 - crop.h),
    };
  }
  let { x, y } = crop;
  let right = crop.x + crop.w;
  let bottom = crop.y + crop.h;
  if (handle.includes("w")) x = clamp(x + dx, 0, right - min);
  if (handle.includes("e")) right = clamp(right + dx, x + min, 1);
  if (handle.includes("n")) y = clamp(y + dy, 0, bottom - min);
  if (handle.includes("s")) bottom = clamp(bottom + dy, y + min, 1);
  return { x, y, w: right - x, h: bottom - y };
}

/** Tamanho na página depois de recortar: a escala do que sobrou não muda. */
export function sizeAfterCrop({ width, height }, crop) {
  const scale = (value, k) => {
    const n = parseFloat(value);
    if (!n) return value ?? null;
    return `${Math.round(n * k * 100) / 100}${
      String(value).endsWith("%") ? "%" : "px"
    }`;
  };
  return { width: scale(width, crop.w), height: scale(height, crop.h) };
}

const IMAGE_EXT = /\.(png|jpe?g|gif|bmp|webp|svg)$/i;
export const isPickableImage = (item) =>
  item?.type === "file" && IMAGE_EXT.test(String(item.name || ""));
