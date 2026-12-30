/**
 * Texto dos elementos. As linhas são quebradas aqui, e não pelo navegador, para a imagem
 * exportada ficar igual à tela.
 */
export const LINE_HEIGHT = 1.25;
const PADDING = 12;
const MIN_FONT = 6;

/** Quebra em linhas que cabem na largura. measure(texto) → largura. */
export function wrapLines(text, width, measure) {
  const lines = [];
  for (const paragraph of String(text).split("\n")) {
    let line = "";
    for (const word of paragraph.match(/\s+|\S+/g) || []) {
      if (measure(line + word) <= width || !word.trim()) {
        line += word;
        continue;
      }
      if (line.trim()) {
        lines.push(line.trimEnd());
        line = "";
      }
      // Palavra maior que a linha: parte no meio
      for (const char of word) {
        if (line && measure(line + char) > width) {
          lines.push(line);
          line = "";
        }
        line += char;
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

/** Parte do elemento reservada ao texto: em formas sem cantos ela é menor. */
const INSET = {
  ellipse: [0.146, 0.146, 0.708, 0.708],
  diamond: [0.25, 0.25, 0.5, 0.5],
  triangle: [0.25, 0.45, 0.5, 0.5],
  rtTriangle: [0.06, 0.45, 0.45, 0.5],
  star5: [0.28, 0.35, 0.44, 0.35],
  star8: [0.2, 0.2, 0.6, 0.6],
  heart: [0.15, 0.2, 0.7, 0.45],
  hexagon: [0.12, 0.05, 0.76, 0.9],
  parallelogram: [0.14, 0, 0.72, 1],
  trapezoid: [0.14, 0, 0.72, 1],
  chevron: [0.25, 0, 0.5, 1],
  rightArrow: [0, 0.25, 0.85, 0.5],
  leftArrow: [0.15, 0.25, 0.85, 0.5],
  upArrow: [0.25, 0.15, 0.5, 0.85],
  downArrow: [0.25, 0, 0.5, 0.85],
};
export function textBox(el, cell = null) {
  if (el.type === "text") return { x: 0, y: 0, w: el.w, h: el.h };
  if (el.type === "section") return { x: 0, y: -36, w: el.w, h: 30 };
  if (el.type === "table") {
    const w = el.w / el.cols;
    const h = el.h / el.rows;
    return { x: cell.c * w + 6, y: cell.r * h + 3, w: Math.max(4, w - 12), h: Math.max(4, h - 6) };
  }
  const [x, y, w, h] = (el.type === "shape" && INSET[el.shape]) || [0, 0, 1, 1];
  const pad = Math.min(PADDING, el.w * w * 0.1, el.h * h * 0.1);
  return {
    x: el.w * x + pad,
    y: el.h * y + pad,
    w: Math.max(4, el.w * w - pad * 2),
    h: Math.max(4, el.h * h - pad * 2),
  };
}

export const fontOf = (style, size = style.size) =>
  `${style.italic ? "italic " : ""}${style.bold ? "700 " : "400 "}${size}px "${style.font}", "Segoe UI", sans-serif`;

/** Maior letra, até a escolhida, com que o texto cabe na caixa → { size, lines }. */
export function fitText(text, box, style, measureWith) {
  const at = (size) => ({
    size,
    lines: wrapLines(text, box.w, (t) => measureWith(t, fontOf(style, size))),
  });
  const fits = ({ size, lines }) => lines.length * size * LINE_HEIGHT <= box.h + 0.5;
  let layout = at(style.size);
  while (!fits(layout) && layout.size > MIN_FONT)
    layout = at(Math.max(MIN_FONT, layout.size * 0.92));
  return layout;
}

let context = null;
function measureOnScreen(text, font) {
  context ??= document.createElement("canvas").getContext("2d");
  if (context.font !== font) context.font = font;
  return context.measureText(text).width;
}

/** Altura da primeira linha de base, como o navegador faz no campo de digitação. */
function baselineOf(style, size) {
  measureOnScreen("", fontOf(style, 100));
  const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = context.measureText("x");
  return ((LINE_HEIGHT * 100 - up - down) / 2 + up) * (size / 100);
}

/** Texto pronto para desenhar. A caixa de texto cresce; as outras diminuem a letra. */
export function layoutText(source, cell = null) {
  // A primeira linha da tabela é o cabeçalho, sempre em negrito
  const el = cell?.r === 0 ? { ...source, bold: true } : source;
  const text = cell ? el.cells[cell.r][cell.c] : el.text;
  const box = textBox(el, cell);
  const layout =
    el.type === "text"
      ? { size: el.size, lines: wrapLines(text, box.w + 0.5, (t) => measureOnScreen(t, fontOf(el))) }
      : el.type === "section"
      ? { size: el.size, lines: [text.replace(/\n/g, " ")] }
      : fitText(text, box, el, measureOnScreen);
  return { ...layout, box, text, baseline: baselineOf(el, layout.size) };
}

/** A altura da caixa de texto acompanha o que está escrito. */
export function withTextHeight(el) {
  if (el.type !== "text") return el;
  const h = layoutText(el).lines.length * el.size * LINE_HEIGHT;
  return h === el.h ? el : { ...el, h };
}
