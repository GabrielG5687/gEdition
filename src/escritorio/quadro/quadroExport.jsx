/** Quadro → SVG, PNG, JPG e PDF, sempre a partir do mesmo desenho da tela. */
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BoardSvg } from "./ElementView.jsx";
import { byIdOf, paintedBounds } from "./quadroGeometry.logic.js";
import { pageBox, pageScale } from "./pages.logic.js";
import { buildPdf } from "./quadroPdf.logic.js";

const MARGIN = 32;
const MAX_PIXELS = 8000;

/** ids: só estes elementos, sem o fundo. */
function render(doc, ids = null) {
  const elements = ids ? doc.elements.filter((el) => ids.has(el.id)) : doc.elements;
  const page = ids ? null : doc.page;
  if (!elements.length && !page) throw new Error("O quadro está vazio.");
  const area = page ? pageBox(page) : paintedBounds(elements, byIdOf(doc.elements));
  const margin = page ? 0 : ids ? 4 : MARGIN;
  const box = { x: area.x - margin, y: area.y - margin, w: area.w + margin * 2, h: area.h + margin * 2 };
  // As linhas da seleção continuam medidas pelos elementos de fora a que estão ligadas
  const shown = ids ? { ...doc, elements: elements.map((el) => fixedLine(el, ids, doc)) } : doc;
  const markup = renderToStaticMarkup(
    <BoardSvg doc={shown} box={box} background={!ids} width={box.w} height={box.h} />
  );
  return { markup, width: box.w, height: box.h };
}

function fixedLine(el, ids, doc) {
  if (el.type !== "line") return el;
  const byId = byIdOf(doc.elements);
  const solve = (end) => {
    if (!end.ref || ids.has(end.ref) || !byId.has(end.ref)) return end;
    const box = paintedBounds([{ ...el, a: end, b: end, route: "straight", strokeWidth: 0 }], byId);
    return { x: box.x + box.w / 2, y: box.y + box.h / 2 };
  };
  return { ...el, a: solve(el.a), b: solve(el.b) };
}

export function boardToSvg(doc) {
  return new Blob([render(doc).markup], { type: "image/svg+xml" });
}

async function toCanvas(doc, { ids = null, background = null } = {}) {
  const { markup, width, height } = render(doc, ids);
  const url = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => {
      throw new Error("Não foi possível montar a imagem do quadro.");
    });
    const scale = Math.min(!ids && doc.page ? pageScale(doc.page) : 2, MAX_PIXELS / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (background) {
      context.fillStyle = background;
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { canvas, width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const toBlob = (canvas, type, quality) =>
  new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("O quadro é grande demais para virar imagem."))),
      type,
      quality
    );
  });

export async function boardToPng(doc, ids = null) {
  return toBlob((await toCanvas(doc, { ids })).canvas, "image/png");
}
export async function boardToJpg(doc) {
  return toBlob((await toCanvas(doc, { background: "#ffffff" })).canvas, "image/jpeg", 0.92);
}
export async function boardToPdf(doc) {
  const { canvas, width, height } = await toCanvas(doc, { background: "#ffffff" });
  const jpeg = new Uint8Array(await (await toBlob(canvas, "image/jpeg", 0.95)).arrayBuffer());
  return new Blob(
    [buildPdf({ jpeg, pixelWidth: canvas.width, pixelHeight: canvas.height, width, height })],
    { type: "application/pdf" }
  );
}
