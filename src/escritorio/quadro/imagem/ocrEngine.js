/** Os dois modelos do PP-OCRv5 (achar e ler), dentro do computador. Usado no worker. */
import * as ort from "onnxruntime-web/wasm";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import {
  DETECT_NORM, LINE_HEIGHT_PX, READ_NORM, boxesFromMap, decodeLine, detectSize, lineSize, toTensor, turnBox, turnsFor,
} from "./ocr.logic.js";

const DOUBT = 0.75; // abaixo disto, vale tentar de cabeça para baixo

const load = async (url) => {
  const response = await fetch(url);
  // Arquivo aberto do disco (file://) responde com status 0
  if (!response.ok && response.status !== 0) throw new Error(`Arquivo do reconhecimento não encontrado: ${url}`);
  return response;
};

/** Recorte reto de uma caixa girada, no tamanho pedido. */
export function cropBox(source, box, w, h) {
  const canvas = new OffscreenCanvas(w, h);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.imageSmoothingQuality = "high";
  context.scale(w / box.w, h / box.h);
  context.translate(box.w / 2, box.h / 2);
  context.rotate((-box.angle * Math.PI) / 180);
  context.translate(-box.cx, -box.cy);
  context.drawImage(source, 0, 0);
  return context.getImageData(0, 0, w, h);
}

let engine = null;
/** base: pasta com det.onnx, rec.onnx e letras.json. */
export function openEngine(base) {
  engine ??= (async () => {
    ort.env.logLevel = "error";
    ort.env.wasm.numThreads = 1; // mais de uma exige isolamento de origem, que file:// não tem
    ort.env.wasm.wasmBinary = await (await load(new URL(wasmUrl, self.location.href).href)).arrayBuffer();
    const session = async (name) =>
      ort.InferenceSession.create(new Uint8Array(await (await load(base + name)).arrayBuffer()), { executionProviders: ["wasm"], logSeverityLevel: 3 });
    const letters = ["", ...(await (await load(`${base}letras.json`)).json()), " "];
    return { detect: await session("det.onnx"), read: await session("rec.onnx"), letters };
  })();
  engine.catch(() => { engine = null; }); // deixa tentar de novo
  return engine;
}

async function run(session, tensor, dims) {
  const output = await session.run({ [session.inputNames[0]]: new ort.Tensor("float32", tensor, dims) });
  return output[session.outputNames[0]];
}

/** source: canvas com a imagem inteira. → caixas */
export async function findBoxes({ detect }, source) {
  const { w, h } = detectSize(source.width, source.height);
  const small = cropBox(source, { cx: source.width / 2, cy: source.height / 2, w: source.width, h: source.height, angle: 0 }, w, h);
  const map = await run(detect, toTensor(small, ...DETECT_NORM), [1, 3, h, w]);
  return boxesFromMap(map.data, w, h, source.width, source.height);
}

/** → { box, text, score }: box vem com o giro em que o texto foi lido. */
export async function readBox({ read, letters }, source, found) {
  const attempt = async (turn) => {
    const box = turnBox(found, turn);
    const { w, pad } = lineSize(box);
    const line = cropBox(source, box, w, LINE_HEIGHT_PX);
    const out = await run(read, toTensor(line, ...READ_NORM, pad), [1, 3, LINE_HEIGHT_PX, pad]);
    const [, steps, size] = out.dims;
    return { box, ...decodeLine(out.data, steps, size, letters) };
  };
  const better = (a, b) => (b.score > a.score + 0.02 ? b : a);
  let best = null;
  for (const turn of turnsFor(found)) {
    const result = await attempt(turn);
    best = best ? better(best, result) : result;
  }
  if (best.score < DOUBT && found.h <= found.w * 1.5) best = better(best, await attempt(180));
  return best;
}
