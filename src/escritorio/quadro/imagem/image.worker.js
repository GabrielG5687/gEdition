/**
 * Trabalho pesado da edição de textos, fora da tela: ler (OCR), descobrir o estilo e
 * reconstruir o fundo. Guarda a imagem inteira para os pedidos seguintes.
 */
import { coverBoxes, joinLines } from "./ocr.logic.js";
import { cropBox, findBoxes, openEngine, readBox } from "./ocrEngine.js";
import { dilate, inkBounds, rebuild, separateText, toHex } from "./pixels.logic.js";
import { letterRows, mainColor, rowAngle, splitLayers } from "./split.logic.js";
import { IMAGE_FONTS, TEXT_LINE, regionFont } from "./regions.logic.js";

const MIN_SCORE = 0.5;
const COMPARE_HEIGHT = 32;
const MAX_PATCH = 6_000_000; // pixels de um remendo
const TURN_HEIGHT = 48; // altura em que o giro de um texto é medido
const MAX_SPLIT = 25_000_000; // pixels de uma imagem para separar
let source = null;

const canvas2d = (w, h) => new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
const probe = canvas2d(8, 8);

/** Recorte do texto com folga em volta, em pixels da imagem. */
function cropText(box) {
  const margin = Math.max(4, Math.round(box.h * 0.18));
  const w = Math.max(4, Math.ceil(box.w)) + margin * 2;
  const h = Math.max(4, Math.ceil(box.h)) + margin * 2;
  // Sem giro, o canto cai num pixel inteiro: o recorte é cópia exata, sem suavizar
  const snap = (center, size) => (box.angle ? center : Math.round(center - size / 2) + size / 2);
  const area = { cx: snap(box.cx, w), cy: snap(box.cy, h), w, h, angle: box.angle };
  return { area, margin, image: cropBox(source, area, w, h) };
}

/** Compara a tinta do texto com cada fonte e fica com a mais parecida. */
function matchFont(text, layer, bounds) {
  const w = Math.max(4, Math.round((bounds.w * COMPARE_HEIGHT) / bounds.h));
  const seen = new OffscreenCanvas(layer.width, layer.height);
  const image = new ImageData(layer.width, layer.height);
  for (let i = 0; i < layer.ink.length; i += 1) image.data[i * 4 + 3] = layer.ink[i] * 255;
  seen.getContext("2d").putImageData(image, 0, 0);
  const canvas = canvas2d(w, COMPARE_HEIGHT);
  canvas.imageSmoothingQuality = "high";
  canvas.drawImage(seen, bounds.x, bounds.y, bounds.w, bounds.h, 0, 0, w, COMPARE_HEIGHT);
  const target = canvas.getImageData(0, 0, w, COMPARE_HEIGHT).data;
  const letters = [...text].length;
  let best = null;
  for (const font of IMAGE_FONTS)
    for (const bold of [false, true])
      for (const italic of [false, true]) {
        const style = { font, bold, italic };
        probe.font = regionFont(style, 100);
        const m = probe.measureText(text);
        const high = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
        const wide = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
        if (!(high > 0) || !(wide > 0)) continue;
        let size = (bounds.h * 100) / high;
        const byWidth = (bounds.w * 100) / wide;
        // Altura e largura concordam: a largura mede melhor, por ter mais pixels
        let spacing = 0;
        if (Math.abs(byWidth / size - 1) < 0.06) size = byWidth;
        else if (letters > 1) spacing = (bounds.w - (wide * size) / 100) / (letters - 1);
        const stretch = Math.abs(spacing) / size;
        if (stretch > 0.4) continue;
        const k = COMPARE_HEIGHT / bounds.h;
        canvas.clearRect(0, 0, w, COMPARE_HEIGHT);
        canvas.font = regionFont(style, size * k);
        canvas.letterSpacing = `${spacing * k}px`;
        canvas.fillText(text, (m.actualBoundingBoxLeft * size * k) / 100, (m.actualBoundingBoxAscent * size * k) / 100);
        const drawn = canvas.getImageData(0, 0, w, COMPARE_HEIGHT).data;
        let same = 0;
        let either = 1;
        let mine = 0;
        let theirs = 1;
        for (let i = 3; i < drawn.length; i += 4) {
          same += Math.min(drawn[i], target[i]);
          either += Math.max(drawn[i], target[i]);
          mine += drawn[i];
          theirs += target[i];
        }
        // Traço mais grosso cobre mais e pareceria melhor: a quantidade de tinta também conta.
        // Letra apertada pesa mais que letra aberta, que é comum em títulos
        const weight = Math.min(1, Math.abs(mine / theirs - 1));
        const score = same / either - weight * 0.4 - stretch * (spacing < 0 ? 1.6 : 0.8);
        if (!best || score > best.score) best = { ...style, size, spacing, score };
      }
  return best || { font: "Segoe UI", bold: false, italic: false, size: bounds.h, spacing: 0 };
}

/** Giro fino: no ângulo certo, as linhas do recorte são as mais desiguais (cheias ou vazias). */
function straighten(box) {
  if (box.angle % 90 === 0) return box;
  let best = null;
  const options = Array.from({ length: 17 }, (_, i) => ({ ...box, angle: box.angle + (i - 8) * 0.25 }));
  // Texto curto engana o detector: o reto mais próximo entra na disputa, e com vantagem
  const level = Math.round(box.angle / 90) * 90;
  const lean = Math.abs(box.angle - level);
  if (lean < 10) {
    const c = Math.cos((lean * Math.PI) / 180);
    const s = Math.sin((lean * Math.PI) / 180);
    options.push({ ...box, angle: level, w: box.w * c + box.h * s, h: box.h * c + box.w * s });
  }
  for (const turned of options) {
    // Reduzido: num título grande, medir em tamanho cheio levaria segundos
    const k = Math.min(1, TURN_HEIGHT / turned.h);
    const margin = Math.max(4, Math.round(turned.h * k * 0.18));
    const w = Math.ceil(turned.w * k) + margin * 2;
    const h = Math.ceil(turned.h * k) + margin * 2;
    const { ink, width, height } = separateText(cropBox(source, { ...turned, w: w / k, h: h / k }, w, h), margin);
    let sharp = 0;
    let before = 0;
    for (let y = 0; y < height; y += 1) {
      let sum = 0;
      for (let x = 0; x < width; x += 1) sum += ink[y * width + x];
      sharp += (sum - before) ** 2 * (turned.angle === level ? 1.15 : 1);
      before = sum;
    }
    if (!best || sharp > best.sharp) best = { sharp, box: turned };
  }
  return best.box;
}

/**
 * Um texto vizinho de outra cor pode entrar na caixa: lida de novo só com a tinta deste, sobra
 * o que é dele. Vale quando a leitura limpa é um pedaço da primeira.
 */
async function ownText(engine, reading) {
  const { image, margin } = cropText(reading.box);
  const layer = separateText(image, margin);
  const { ink, width, height } = layer;
  const found = inkBounds(layer);
  if (!found) return reading;
  const sheet = canvas2d(width, height);
  const page = new ImageData(width, height);
  for (let i = 0; i < ink.length; i += 1) {
    page.data.fill(255 - ink[i] * 255, i * 4, i * 4 + 3);
    page.data[i * 4 + 3] = 255;
  }
  sheet.putImageData(page, 0, 0);
  const alone = await readBox(engine, sheet.canvas, {
    cx: found.x + found.w / 2, cy: found.y + found.h / 2, w: found.w + found.h * 0.3, h: found.h * 1.3, angle: 0,
  });
  const plain = (text) => text.replace(/\s/g, "").toLowerCase();
  const all = plain(reading.text);
  const own = plain(alone.text);
  return alone.score >= 0.85 && own.length >= 2 && own.length < all.length && all.includes(own) ? { ...reading, text: alone.text } : reading;
}

/** Estilo e posição para o texto redesenhado cair exatamente em cima do original. */
function describe({ box: found, text, score }) {
  const box = straighten(found);
  const { area, margin, image } = cropText(box);
  const layer = separateText(image, margin);
  const bounds = inkBounds(layer) || { x: margin, y: margin, w: box.w, h: box.h };
  const style = matchFont(text, layer, bounds);
  const size = Math.round(style.size * 10) / 10;
  const spacing = Math.round(style.spacing * 100) / 100;
  probe.font = regionFont(style, size);
  const m = probe.measureText(text);
  const w = m.width + spacing * Math.max(0, [...text].length - 1);
  const h = size * TEXT_LINE;
  const baseline = (h - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent;
  // Centro do texto a partir do centro do recorte, depois no giro da imagem
  const dx = bounds.x + m.actualBoundingBoxLeft + w / 2 - area.w / 2;
  const dy = bounds.y + m.actualBoundingBoxAscent - baseline + h / 2 - area.h / 2;
  const rad = (area.angle * Math.PI) / 180;
  const cx = area.cx + dx * Math.cos(rad) - dy * Math.sin(rad);
  const cy = area.cy + dx * Math.sin(rad) + dy * Math.cos(rad);
  return {
    text, box, confidence: score, complex: layer.complex, color: toHex(layer.color),
    font: style.font, bold: style.bold, italic: style.italic, size, spacing,
    x: cx - w / 2, y: cy - h / 2, w, h, rotation: box.angle,
  };
}

async function analyze(base, progress) {
  progress("Preparando o reconhecimento…");
  const engine = await openEngine(base);
  progress("Procurando textos…");
  const boxes = await findBoxes(engine, source);
  const readings = [];
  for (const [i, box] of boxes.entries()) {
    progress(`Lendo ${i + 1} de ${boxes.length}…`);
    const result = await readBox(engine, source, box);
    // Sem letra nem número é um traço ou ponto do desenho, não texto
    if (/[\p{L}\p{N}]/u.test(result.text) && result.score >= MIN_SCORE) readings.push(result);
  }
  const lines = [];
  for (const group of joinLines(readings)) {
    if (group.length === 1) { lines.push(group[0]); continue; }
    const joined = await readBox(engine, source, coverBoxes(group.map((r) => r.box)));
    const parts = group.reduce((sum, r) => sum + r.text.replace(/ /g, "").length, 0);
    // A leitura junta só vale se não perdeu letras
    if (joined.score >= 0.8 && joined.text.replace(/ /g, "").length >= parts * 0.9 - 1) lines.push(joined);
    else lines.push(...group);
  }
  progress("Identificando estilos…");
  const out = [];
  for (const line of lines) out.push(describe(line.text.length > 3 ? await ownText(engine, line) : line));
  return out;
}

/** Pedaço da imagem sem o texto → { x, y, w, h, canvas }; fora das letras é transparente. */
function patchFor(box) {
  const { area, margin, image } = cropText(box);
  const layer = separateText(image, margin);
  const radius = Math.max(2, Math.round(box.h * (layer.complex ? 0.06 : 0.04)));
  const mask = dilate(layer.erase, area.w, area.h, radius);
  const rad = (area.angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const halfW = (Math.abs(area.w * cos) + Math.abs(area.h * sin)) / 2 + 2;
  const halfH = (Math.abs(area.w * sin) + Math.abs(area.h * cos)) / 2 + 2;
  const x = Math.max(0, Math.floor(area.cx - halfW));
  const y = Math.max(0, Math.floor(area.cy - halfH));
  const w = Math.min(source.width, Math.ceil(area.cx + halfW)) - x;
  const h = Math.min(source.height, Math.ceil(area.cy + halfH)) - y;
  if (w * h > MAX_PATCH) throw new Error("Este texto é grande demais para reconstruir o fundo.");
  const patch = source.getContext("2d", { willReadFrequently: true }).getImageData(x, y, w, h);
  const holes = new Uint8Array(w * h);
  for (let py = 0; py < h; py += 1)
    for (let px = 0; px < w; px += 1) {
      const dx = x + px + 0.5 - area.cx;
      const dy = y + py + 0.5 - area.cy;
      const u = Math.floor(dx * cos + dy * sin + area.w / 2);
      const v = Math.floor(dy * cos - dx * sin + area.h / 2);
      if (u >= 0 && v >= 0 && u < area.w && v < area.h && mask[v * area.w + u]) holes[py * w + px] = 1;
    }
  rebuild(patch, holes);
  for (let i = 0; i < holes.length; i += 1) if (!holes[i]) patch.data.fill(0, i * 4, i * 4 + 4);
  const canvas = new OffscreenCanvas(w, h);
  canvas.getContext("2d").putImageData(patch, 0, 0);
  return { x, y, w, h, canvas };
}
const toBlob = (canvas) => canvas.convertToBlob({ type: "image/png" });
async function erase(box) {
  const { canvas, ...place } = patchFor(box);
  return { ...place, blob: await toBlob(canvas) };
}

/**
 * Lê peças soltas como uma palavra só, pela silhueta: cor, brilho e listras não atrapalham.
 * pieces: [{ x, y, w, h, canvas }] em pixels da imagem → texto com estilo e lugar, ou null
 */
async function readPieces(engine, pieces, color) {
  const x0 = Math.min(...pieces.map((p) => p.x));
  const y0 = Math.min(...pieces.map((p) => p.y));
  const w = Math.max(...pieces.map((p) => p.x + p.w)) - x0;
  const h = Math.max(...pieces.map((p) => p.y + p.h)) - y0;
  const pad = Math.ceil(Math.max(...pieces.map((p) => p.h)) * 0.6) + 8;
  const sheet = canvas2d(Math.ceil(w) + pad * 2, Math.ceil(h) + pad * 2);
  for (const p of pieces) sheet.drawImage(p.canvas, p.x - x0 + pad, p.y - y0 + pad, p.w, p.h);
  sheet.globalCompositeOperation = "source-in";
  sheet.fillStyle = "#000000";
  sheet.fillRect(0, 0, sheet.canvas.width, sheet.canvas.height);
  sheet.globalCompositeOperation = "destination-over";
  sheet.fillStyle = "#ffffff";
  sheet.fillRect(0, 0, sheet.canvas.width, sheet.canvas.height);

  let box = null;
  if (pieces.length > 1) {
    const angle = rowAngle(pieces);
    box = coverBoxes(pieces.map((p) => ({ cx: p.x + p.w / 2 - x0 + pad, cy: p.y + p.h / 2 - y0 + pad, w: p.w, h: p.h, angle: 0 })), angle);
    // Letras inclinadas junto com a linha ocupam menos altura que os cantos das caixas
    const lean = Math.abs(Math.sin((angle * Math.PI) / 180));
    box.h -= lean * Math.min(...pieces.map((p) => p.w));
  } else {
    const found = await findBoxes(engine, sheet.canvas);
    box = found.length ? coverBoxes(found) : { cx: w / 2 + pad, cy: h / 2 + pad, w, h, angle: 0 };
  }
  const reading = await readBox(engine, sheet.canvas, { ...box, w: box.w + box.h * 0.2, h: box.h * 1.12 });
  if (!/[\p{L}\p{N}]/u.test(reading.text)) return null;
  const before = source;
  source = sheet.canvas;
  try {
    const found = describe(reading);
    return { ...found, x: found.x + x0 - pad, y: found.y + y0 - pad, color: toHex(color), box: null };
  } finally {
    source = before;
  }
}

const canvasOf = ({ data, fill, shape, w, h }) => {
  const canvas = canvas2d(w, h);
  if (data) canvas.putImageData(new ImageData(data, w, h), 0, 0);
  else {
    canvas.fillStyle = fill;
    if (shape === "ellipse") { canvas.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, 7); canvas.fill(); } else canvas.fillRect(0, 0, w, h);
  }
  return canvas.canvas;
};

/** Letras que saíram como peças → textos. Devolve também as posições das peças que eles trocam. */
async function wordsFrom(parts, base) {
  const texts = [];
  const used = new Set();
  for (const row of letterRows(parts)) {
    const engine = await openEngine(base);
    const list = row.map((i) => parts[i]);
    const found = await readPieces(engine, list.map((p) => ({ x: p.x, y: p.y, w: p.w, h: p.h, canvas: canvasOf(p) })), mainColor(list[0]).color);
    const letters = found ? [...found.text.replace(/\s/g, "")] : [];
    // Fila de figuras iguais também "parece" letra: OOO, III
    if (!found || found.confidence < 0.85 || letters.length < row.length || new Set(letters).size < 2) continue;
    texts.push(found);
    row.forEach((i) => used.add(i));
  }
  return { texts, used };
}

/** Peças escolhidas pela pessoa, já juntas na imagem aberta. boxes: lugar de cada uma. */
async function word(boxes, base) {
  const engine = await openEngine(base);
  const pixels = source.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, source.width, source.height);
  const whole = { x: 0, y: 0, w: source.width, h: source.height, canvas: source };
  // Uma folha com todas; os lugares só servem para achar a inclinação
  const pieces = boxes.length > 1
    ? boxes.map((b) => {
      const w = Math.max(1, Math.round(b.w));
      const h = Math.max(1, Math.round(b.h));
      const piece = canvas2d(w, h);
      piece.drawImage(source, -Math.round(b.x), -Math.round(b.y));
      return { x: Math.round(b.x), y: Math.round(b.y), w, h, canvas: piece.canvas };
    })
    : [whole];
  const found = await readPieces(engine, pieces, mainColor({ data: pixels.data }).color);
  return found && found.confidence >= MIN_SCORE ? found : null;
}

/** Separa a imagem em peças. boxes: textos, que saem antes e são refeitos como texto. */
async function split(boxes, base, progress) {
  const { width, height } = source;
  if (width * height > MAX_SPLIT) throw new Error("A imagem passa de 25 megapixels. Reduza o tamanho e tente de novo.");
  progress("Tirando os textos…");
  const clean = canvas2d(width, height);
  clean.drawImage(source, 0, 0);
  for (const patch of boxes.map(patchFor)) clean.drawImage(patch.canvas, patch.x, patch.y);
  progress("Separando os elementos…");
  const { photo, background, parts } = splitLayers(clean.getImageData(0, 0, width, height));
  progress("Procurando palavras nas figuras…");
  const { texts, used } = await wordsFrom(parts, base);
  const save = ({ data, w, h }) => {
    const canvas = new OffscreenCanvas(w, h);
    canvas.getContext("2d").putImageData(new ImageData(data, w, h), 0, 0);
    return toBlob(canvas);
  };
  const out = [];
  for (const { data, ...part } of parts.filter((_, i) => !used.has(i))) out.push({ ...part, blob: data ? await save({ data, ...part }) : null });
  return { photo, background: background && (await save({ data: background.data, w: width, h: height })), parts: out, texts };
}

const actions = {
  open({ bitmap }) {
    source = new OffscreenCanvas(bitmap.width, bitmap.height);
    source.getContext("2d", { willReadFrequently: true }).drawImage(bitmap, 0, 0);
    bitmap.close();
  },
  analyze: ({ base }, progress) => analyze(base, progress),
  erase: ({ box }) => erase(box),
  split: ({ boxes, base }, progress) => split(boxes, base, progress),
  word: ({ boxes, base }) => word(boxes, base),
};

// Um pedido de cada vez, na ordem em que chegam
let queue = Promise.resolve();
self.onmessage = ({ data: { id, type, ...rest } }) => {
  queue = queue.then(async () => {
    try {
      const result = await actions[type](rest, (progress) => self.postMessage({ id, progress }));
      self.postMessage({ id, result });
    } catch (err) {
      self.postMessage({ id, error: err?.message || String(err) });
    }
  });
};
