/**
 * Página do gQuadro: a área que vale quando o trabalho tem tamanho certo (post, story, A4…).
 * Página: { w, h, print, photo } em px, sempre com o canto em (0, 0). Sem página (null), o
 * quadro não tem limite. print: medida em papel, exportada com mais pontos. photo: nasceu de
 * uma foto e acompanha o tamanho dela.
 */
const PX = { px: 1, mm: 96 / 25.4, cm: 960 / 25.4 };
const MIN = 16;
const MAX = 20000;
const PRINT_SCALE = 3; // 288 pontos por polegada

export const UNITS = Object.keys(PX);

const isSize = (n) => Number.isFinite(n) && n >= MIN && n <= MAX;

/** Medidas → página; null quando não dá para fazer uma página com elas. */
export function makePage(width, height, unit = "px") {
  const [w, h] = [width, height].map((n) => Math.round(Number(n) * PX[unit]));
  return isSize(w) && isSize(h) ? { w, h, print: unit !== "px", photo: false } : null;
}

const format = (id, label, width, height, unit = "px") => ({
  id, label, size: `${width} × ${height} ${unit}`, page: makePage(width, height, unit),
});

export const FORMATS = [
  {
    label: "Redes sociais e tela",
    items: [
      format("post", "Post", 1080, 1080),
      format("post-alto", "Post retrato", 1080, 1350),
      format("story", "Story", 1080, 1920),
      format("post-largo", "Post paisagem", 1200, 630),
      format("youtube", "Miniatura de vídeo", 1280, 720),
      format("tela", "Apresentação", 1920, 1080),
    ],
  },
  {
    label: "Impressão",
    items: [
      format("a4", "Folha A4", 210, 297, "mm"),
      format("a4-deitada", "A4 deitada", 297, 210, "mm"),
      format("a5", "Folheto A5", 148, 210, "mm"),
      format("a3", "Cartaz A3", 297, 420, "mm"),
      format("cartao", "Cartão de visita", 90, 50, "mm"),
    ],
  },
];

/** Página lida do arquivo, que pode ter sido alterado à mão. */
export function cleanPage(raw) {
  if (!raw || !isSize(raw.w) || !isSize(raw.h)) return null;
  return { w: raw.w, h: raw.h, print: raw.print === true, photo: raw.photo === true };
}

export const pageBox = (page) => ({ x: 0, y: 0, w: page.w, h: page.h });

/** Pontos da imagem exportada para cada px da página. */
export const pageScale = (page) => (page.print ? PRINT_SCALE : 1);

/** Página que é só uma foto segue o tamanho dela depois de um corte. */
export function withPhotoPage(doc, id, { w, h }) {
  if (!doc.page?.photo || doc.elements.length !== 1 || doc.elements[0].id !== id) return doc;
  return { ...doc, page: { ...doc.page, w, h }, elements: [{ ...doc.elements[0], x: 0, y: 0, w, h }] };
}
