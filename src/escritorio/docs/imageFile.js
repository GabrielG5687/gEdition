// Arquivos de imagem no navegador: prepara para o documento, baixa por URL e grava as edições.
import { applyAdjust, isFullCrop, isNeutralAdjust } from "./docsImage.logic.js";

const MAX_SIDE = 2000; // px: sobra para imprimir na folha inteira
const DIRECT_BYTES = 1.5 * 1024 * 1024;
const MAX_BYTES = 40 * 1024 * 1024;
// Formatos que o Word aceita sem conversão
const DIRECT_TYPES = ["image/png", "image/jpeg", "image/gif", "image/bmp"];

const readDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    r.readAsDataURL(blob);
  });

export function loadImage(src, { cors = false } = {}) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (cors && !src.startsWith("data:")) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error("Este arquivo não é uma imagem que o gEdition abre."));
    img.src = src;
  });
}

// PNG preserva transparência; se ficar pesado, vira JPEG com fundo branco.
function canvasToDataUrl(canvas, preferJpeg) {
  if (!preferJpeg) {
    const png = canvas.toDataURL("image/png");
    if (png.length < DIRECT_BYTES * 1.4) return png;
  }
  const flat = document.createElement("canvas");
  flat.width = canvas.width;
  flat.height = canvas.height;
  const ctx = flat.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, flat.width, flat.height);
  ctx.drawImage(canvas, 0, 0);
  return flat.toDataURL("image/jpeg", 0.88);
}

/**
 * Imagem pronta para o documento (data URL). Fotos grandes são reduzidas e formatos
 * que o Word não aceita (webp, svg) são convertidos.
 */
export async function prepareImage(blob) {
  if (!blob?.size) throw new Error("O arquivo de imagem está vazio.");
  if (blob.size > MAX_BYTES)
    throw new Error("A imagem passa de 40 MB. Escolha uma menor.");
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    const w = img.naturalWidth || 600;
    const h = img.naturalHeight || 400;
    if (
      DIRECT_TYPES.includes(blob.type) &&
      blob.size <= DIRECT_BYTES &&
      Math.max(w, h) <= MAX_SIDE * 1.5
    )
      return await readDataUrl(blob);
    const k = Math.min(1, MAX_SIDE / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * k));
    canvas.height = Math.max(1, Math.round(h * k));
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvasToDataUrl(canvas, blob.type === "image/jpeg");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Endereço digitado pela pessoa; só http(s). */
export function cleanImageUrl(value) {
  try {
    const url = new URL(String(value || "").trim());
    return ["http:", "https:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * Traz a imagem para dentro do documento. Se o site não permitir baixar, devolve só o
 * link (embedded: false): aparece no editor, mas não vai para o arquivo do Word.
 */
export async function imageFromUrl(href) {
  try {
    const response = await fetch(href, { credentials: "omit" });
    if (!response.ok) throw new Error(String(response.status));
    return { src: await prepareImage(await response.blob()), embedded: true };
  } catch {
    await loadImage(href); // rejeita se o endereço não for de uma imagem
    return { src: href, embedded: false };
  }
}

/** Grava recorte, espelhamento e cor em uma imagem nova. */
export async function renderEdits(src, { crop, flip, adjust }) {
  if (isFullCrop(crop) && !flip && isNeutralAdjust(adjust)) return null;
  const img = await loadImage(src, { cors: true }).catch(() => {
    throw new Error(
      "O site desta imagem não permite editar. Baixe a imagem e use Fazer upload do computador."
    );
  });
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(W * crop.w));
  canvas.height = Math.max(1, Math.round(H * crop.h));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (flip) {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(
    img,
    W * crop.x,
    H * crop.y,
    W * crop.w,
    H * crop.h,
    0,
    0,
    canvas.width,
    canvas.height
  );
  if (!isNeutralAdjust(adjust)) {
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    applyAdjust(pixels.data, adjust);
    ctx.putImageData(pixels, 0, 0);
  }
  return canvasToDataUrl(canvas, /^data:image\/jpe?g/.test(src));
}
