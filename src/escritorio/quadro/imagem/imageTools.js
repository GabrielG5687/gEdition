/** Lado da tela: conversa com o worker, medida das letras e a imagem final. */
import { createRegion, guessAligns, layoutRegion, regionFont } from "./regions.logic.js";
import { layersToElements } from "./split.logic.js";

const MAX_PIXELS = 60_000_000;

let context = null;
const known = new Map();
/** Largura e alturas de um texto numa fonte; repetir é de graça. */
export function measureText(text, font) {
  const key = `${font}\n${text}`;
  let found = known.get(key);
  if (!found) {
    context ??= document.createElement("canvas").getContext("2d");
    context.font = font;
    const m = context.measureText(text);
    found = { width: m.width, up: m.fontBoundingBoxAscent, down: m.fontBoundingBoxDescent };
    if (known.size > 2000) known.clear();
    known.set(key, found);
  }
  return found;
}

const loadImage = async (src) => {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
};
export const readAsDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** Abre uma imagem para edição. Cada uma tem o seu worker; close() encerra tudo. */
export async function openImage(src) {
  const image = await loadImage(src);
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  if (!width || !height) throw new Error("Esta imagem não tem tamanho próprio. Use PNG, JPG ou WebP.");
  if (width * height > MAX_PIXELS) throw new Error("A imagem passa de 60 megapixels. Reduza o tamanho e tente de novo.");
  const worker = new Worker(new URL("./image.worker.js", import.meta.url), { type: "module" });
  const waiting = new Map();
  let count = 0;
  const fail = (message) => {
    for (const { reject } of waiting.values()) reject(new Error(message));
    waiting.clear();
  };
  worker.onmessage = ({ data }) => {
    const request = waiting.get(data.id);
    if (!request) return;
    if (data.progress) return void request.progress?.(data.progress);
    waiting.delete(data.id);
    if (data.error) request.reject(new Error(data.error));
    else request.resolve(data.result);
  };
  worker.onerror = (event) => fail(event.message || "O reconhecimento parou de funcionar.");
  const ask = (type, payload = {}, progress = null, transfer = []) =>
    new Promise((resolve, reject) => {
      count += 1;
      waiting.set(count, { resolve, reject, progress });
      worker.postMessage({ id: count, type, ...payload }, transfer);
    });
  const base = new URL("./ocr/", window.location.href).href;
  const bitmap = await createImageBitmap(image);
  await ask("open", { bitmap }, null, [bitmap]);
  return {
    width,
    height,
    analyze: (progress) => ask("analyze", { base }, progress),
    /** → { src, x, y, w, h } */
    erase: async (box) => {
      const { blob, ...place } = await ask("erase", { box });
      return { ...place, src: await readAsDataUrl(blob) };
    },
    /** Peças juntas na imagem → texto com estilo e lugar, ou null */
    word: (boxes) => ask("word", { boxes, base }),
    /** → { photo, background, parts, texts }, com as imagens em src */
    split: async (boxes, progress) => {
      const { photo, background, parts, texts } = await ask("split", { boxes, base }, progress);
      return {
        texts,
        photo,
        background: background && (await readAsDataUrl(background)),
        parts: await Promise.all(parts.map(async ({ blob, ...part }) => ({ ...part, src: blob && (await readAsDataUrl(blob)) }))),
      };
    },
    close: () => {
      worker.terminate();
      fail("Edição encerrada.");
    },
  };
}

export function drawRegion(target, r) {
  if (r.deleted || !r.changed || !r.text) return;
  target.save();
  target.translate(r.x + r.w / 2, r.y + r.h / 2);
  target.rotate((r.rotation * Math.PI) / 180);
  target.translate(-r.w / 2, -r.h / 2);
  target.font = regionFont(r);
  target.letterSpacing = `${r.spacing}px`;
  target.fillStyle = r.color;
  for (const line of layoutRegion(r, measureText).lines) target.fillText(line.text, line.x, line.y);
  target.restore();
}

/**
 * Imagem do quadro → peças soltas, prontas para virar elementos: { list, media, photo }.
 * at é o canto e a largura no quadro; a imagem de partida não muda.
 */
export async function splitImage({ src, edit, at, newId, progress, onOpen }) {
  const tool = await openImage(src);
  onOpen?.(tool);
  try {
    const size = { w: tool.width, h: tool.height };
    let regions = edit?.regions;
    if (!regions) {
      const found = (await tool.analyze(progress)).map((r) => createRegion(r));
      const aligns = guessAligns(found, size.w);
      regions = found.map((r, i) => ({ ...r, align: aligns[i] }));
    }
    const { photo, background, parts, texts } = await tool.split(regions.map((r) => r.box).filter(Boolean), progress);
    regions = [...regions, ...texts.map((t) => createRegion(t))];
    const media = {};
    const keep = (data) => {
      if (!data) return null;
      const id = newId();
      media[id] = data;
      return id;
    };
    const ids = { background: keep(background), parts: parts.map((p) => keep(p.src)) };
    const list = layersToElements({ size, parts, regions, ids, measure: measureText, at: { x: at.x, y: at.y, k: at.w / size.w } });
    return { list, media, photo };
  } finally {
    tool.close();
  }
}

const MAX_WORD = 1600; // lado maior da folha em que as letras são lidas

/**
 * Letras que são imagens no quadro → propriedades de um elemento de texto no mesmo lugar, ou
 * null se não der para ler. elements: imagens escolhidas; srcOf(el): a imagem de cada uma.
 */
export async function imagesToText({ elements, srcOf, onOpen }) {
  const spots = elements.map((el) => {
    const rad = ((el.rotation || 0) * Math.PI) / 180;
    const w = Math.abs(el.w * Math.cos(rad)) + Math.abs(el.h * Math.sin(rad));
    const h = Math.abs(el.w * Math.sin(rad)) + Math.abs(el.h * Math.cos(rad));
    return { x: el.x + el.w / 2 - w / 2, y: el.y + el.h / 2 - h / 2, w, h };
  });
  const x = Math.min(...spots.map((s) => s.x));
  const y = Math.min(...spots.map((s) => s.y));
  const w = Math.max(...spots.map((s) => s.x + s.w)) - x;
  const h = Math.max(...spots.map((s) => s.y + s.h)) - y;
  const k = MAX_WORD / Math.max(w, h);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(w * k));
  canvas.height = Math.max(1, Math.ceil(h * k));
  const target = canvas.getContext("2d");
  for (const el of elements) {
    target.setTransform(k, 0, 0, k, (el.x + el.w / 2 - x) * k, (el.y + el.h / 2 - y) * k);
    target.rotate(((el.rotation || 0) * Math.PI) / 180);
    target.scale(el.flipX ? -1 : 1, el.flipY ? -1 : 1);
    target.drawImage(await loadImage(srcOf(el)), -el.w / 2, -el.h / 2, el.w, el.h);
  }
  const tool = await openImage(canvas.toDataURL("image/png"));
  onOpen?.(tool);
  try {
    const found = await tool.word(spots.map((s) => ({ x: (s.x - x) * k, y: (s.y - y) * k, w: s.w * k, h: s.h * k })));
    if (!found) return null;
    const [[, props]] = layersToElements({
      size: null, parts: [], regions: [createRegion(found)], ids: { background: null, parts: [] }, measure: measureText,
      at: { x, y, k: 1 / k },
    });
    return props;
  } finally {
    tool.close();
  }
}

/** Imagem final no tamanho original: original, remendos e textos novos, nesta ordem. */
export async function renderImage({ src, edit, patchOf, type, quality }) {
  const canvas = document.createElement("canvas");
  canvas.width = edit.w;
  canvas.height = edit.h;
  const target = canvas.getContext("2d");
  if (type === "image/jpeg") {
    target.fillStyle = "#ffffff";
    target.fillRect(0, 0, edit.w, edit.h);
  }
  target.drawImage(await loadImage(src), 0, 0);
  for (const r of edit.regions) {
    const patch = (r.changed || r.deleted) && r.box ? patchOf(r) : null;
    if (patch) target.drawImage(await loadImage(patch.src), patch.x, patch.y);
  }
  for (const r of edit.regions) drawRegion(target, r);
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, type, quality); });
  if (!blob) throw new Error("A imagem é grande demais para exportar.");
  if (blob.type !== type) throw new Error("Este formato não é suportado aqui.");
  return blob;
}
