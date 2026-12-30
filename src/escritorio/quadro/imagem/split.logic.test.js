import test from "node:test";
import assert from "node:assert/strict";
import { layersToElements, letterRows, rowAngle, splitLayers } from "./split.logic.js";

const W = 240;
const H = 160;
/** Pinta com borda suave: cada camada é [dentro(x, y), cor(x, y)], de baixo para cima. */
function paint(ground, layers, alpha = 255) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y += 1)
    for (let x = 0; x < W; x += 1) {
      let color = [...ground(x, y), alpha];
      for (const [inside, fill] of layers) {
        let hits = 0;
        for (let v = 0; v < 4; v += 1) for (let u = 0; u < 4; u += 1) hits += inside(x + (u + 0.5) / 4, y + (v + 0.5) / 4) ? 1 : 0;
        const a = hits / 16;
        const top = [...fill(x, y), 255];
        if (a) color = alpha ? color.map((c, k) => c * (1 - a) + top[k] * a) : [...top.slice(0, 3), a * 255];
      }
      data.set(color, (y * W + x) * 4);
    }
  return { data, width: W, height: H };
}
const rect = (x, y, w, h) => (px, py) => px >= x && py >= y && px < x + w && py < y + h;
const circle = (cx, cy, r) => (px, py) => (px - cx) ** 2 + (py - cy) ** 2 <= r * r;
const plain = (...c) => () => c;
const slope = (x, y) => [40 + x * 0.4, 60 + y * 0.5, 200 - x * 0.3];
const noisy = (x, y) => [(x * 53 + y * 97) % 256, (x * 31 + y * 17) % 256, (x * 71 + y * 13) % 256];

/** Empilha as peças de volta, para comparar com a imagem de partida. */
function compose({ background, parts }) {
  const out = background.data.slice();
  for (const p of parts)
    for (let y = 0; y < p.h; y += 1)
      for (let x = 0; x < p.w; x += 1) {
        const o = ((p.y + y) * W + p.x + x) * 4;
        const i = (y * p.w + x) * 4;
        const a = p.data[i + 3] / 255;
        for (let k = 0; k < 3; k += 1) out[o + k] = out[o + k] * (1 - a) + p.data[i + k] * a;
      }
  return out;
}

test("círculo e retângulo lisos viram formas e o degradê de trás volta inteiro", () => {
  const image = paint(slope, [[circle(180, 60, 30), plain(253, 224, 71)], [rect(20, 100, 80, 30), plain(20, 20, 30)]]);
  const { photo, background, parts } = splitLayers(image);
  assert.equal(photo, false);
  assert.deepEqual(parts.map((p) => [p.shape, p.fill]).sort(), [["ellipse", "#fde047"], ["rect", "#14141e"]]);
  const round = parts.find((p) => p.shape === "ellipse");
  assert.ok(Math.abs(round.x - 150) <= 1 && Math.abs(round.w - 60) <= 2);
  for (let i = 0; i < W * H; i += 1) {
    const want = slope(i % W, Math.floor(i / W));
    for (let k = 0; k < 3; k += 1) assert.ok(Math.abs(background.data[i * 4 + k] - want[k]) <= 3, `ponto ${i}`);
  }
});

test("o que está dentro de um cartão sai como peça, por cima dele", () => {
  const image = paint(plain(255, 255, 255), [
    [rect(30, 20, 180, 120), plain(30, 64, 175)], [circle(80, 80, 22), plain(250, 204, 21)], [rect(130, 50, 60, 60), noisy],
  ]);
  const { parts } = splitLayers(image);
  assert.deepEqual(parts.map((p) => p.shape), ["rect", null, "ellipse"]);
  assert.equal(parts[0].fill, "#1e40af");
  assert.deepEqual([parts[1].x, parts[1].y, parts[1].w, parts[1].h], [130, 50, 60, 60]);
});

test("figura detalhada é recortada e, empilhada de volta, dá a mesma imagem", () => {
  const image = paint(slope, [[circle(120, 80, 45), noisy]]);
  const result = splitLayers(image);
  assert.equal(result.parts.length, 1);
  assert.equal(result.parts[0].shape, null);
  assert.equal(result.parts[0].data[3], 0, "o canto do recorte é transparente");
  const again = compose(result);
  let far = 0;
  for (let i = 0; i < again.length; i += 1) if (Math.abs(again[i] - image.data[i]) > 40) far += 1;
  assert.ok(far / again.length < 0.01, `${far} valores diferentes`);
});

test("fundo transparente continua transparente; foto fica inteira", () => {
  const cut = splitLayers(paint(plain(0, 0, 0), [[rect(20, 20, 50, 50), plain(200, 30, 30)], [circle(170, 80, 40), noisy]], 0));
  assert.equal(cut.background, null);
  assert.deepEqual(cut.parts.map((p) => p.shape), [null, "rect"]);
  const photo = splitLayers(paint(noisy, []));
  assert.equal(photo.photo, true);
  assert.equal(photo.parts.length, 0);
});

test("peças pequenas e coladas saem juntas; sujeira fica no fundo", () => {
  const letters = [0, 1, 2].map((n) => [rect(40 + n * 11, 40, 8, 12), plain(10, 10, 10)]);
  const { parts } = splitLayers(paint(plain(240, 240, 240), [...letters, [rect(200, 120, 3, 3), plain(0, 0, 0)]]));
  assert.equal(parts.length, 1);
  assert.equal(parts[0].w, 30);
});

test("peças viram elementos do quadro na escala e na ordem certas", () => {
  const list = layersToElements({
    size: { w: 1000, h: 500 },
    parts: [{ x: 100, y: 50, w: 200, h: 100, shape: "rect", fill: "#112233" }, { x: 0, y: 0, w: 10, h: 10, shape: null }],
    regions: [
      { text: "Oi", x: 400, y: 100, w: 100, h: 50, size: 40, rotation: 5, align: "center", font: "Arial", color: "#000000", bold: true, italic: false },
      { text: "fora", deleted: true },
    ],
    at: { x: 1000, y: 20, k: 0.5 },
    ids: { background: "f", parts: [null, "p"] },
  });
  assert.deepEqual(list.map(([type]) => type), ["image", "shape", "image", "text"]);
  assert.equal(list[0][1].locked, true);
  assert.deepEqual([list[1][1].x, list[1][1].y, list[1][1].w], [1050, 45, 100]);
  const text = list[3][1];
  assert.equal(text.size, 20);
  assert.equal(text.x + text.w / 2, 1225);
});

test("ponto da cor da página dentro de um cartão é peça; vão de anel continua vão", () => {
  const card = splitLayers(paint(plain(250, 250, 250), [[rect(20, 20, 90, 100), plain(22, 163, 74)], [circle(65, 70, 20), plain(255, 255, 255)]]));
  assert.deepEqual(card.parts.map((p) => p.shape), ["rect", "ellipse"]);
  const ring = splitLayers(paint(plain(250, 250, 250), [[circle(120, 80, 50), plain(22, 163, 74)], [circle(120, 80, 25), plain(250, 250, 250)]]));
  assert.equal(ring.parts.length, 1);
  assert.equal(ring.parts[0].data[(50 * ring.parts[0].w + 50) * 4 + 3], 0);
});

test("sombra sobre o fundo sai como peça escura e o fundo volta liso", () => {
  const { photo, background, parts } = splitLayers(paint(plain(255, 255, 0), [
    [rect(60, 50, 80, 60), (x) => { const k = 1 - (140 - x) / 200; return [255 * k, 255 * k, 0]; }],
    [rect(40, 40, 60, 60), plain(255, 50, 150)],
  ]));
  assert.equal(photo, false);
  assert.equal(parts.length, 2);
  assert.deepEqual([...parts[0].data.subarray(0, 3)], [0, 0, 0]);
  assert.equal(parts[1].shape, "rect");
  for (let i = 0; i < background.data.length; i += 4)
    assert.ok(background.data[i] > 245 && background.data[i + 1] > 245 && background.data[i + 2] < 10);
});

test("texto com letras apertadas diminui para caber na largura, sem sair do lugar", () => {
  const region = { text: "ABCD", x: 100, y: 50, w: 60, h: 25, size: 20, spacing: -5, rotation: -10, font: "Impact", color: "#000000", bold: true, italic: false, align: "left" };
  const [[, props]] = layersToElements({
    size: { w: 200, h: 200 }, parts: [], regions: [region], at: { x: 0, y: 0, k: 1 }, ids: { background: null, parts: [] },
    measure: (text) => ({ width: text.length * 20 }),
  });
  assert.equal(props.size, 15);
  assert.equal(props.y + props.h / 2, 62.5);
});

test("letras lisas lado a lado formam palavra; cor, tamanho ou distância diferentes não", () => {
  const piece = (x, y, w, h, color, shape = null) => ({
    x, y, w, h, shape, fill: "#" + color.map((c) => c.toString(16).padStart(2, "0")).join(""),
    data: shape ? null : new Uint8ClampedArray(w * h * 4).map((_, i) => (i % 4 === 3 ? 255 : color[i % 4])),
  });
  const pink = [255, 50, 150];
  const word = [piece(60, 20, 20, 40, pink), piece(10, 28, 20, 40, pink), piece(35, 24, 20, 40, pink)];
  assert.deepEqual(letterRows([...word, piece(85, 16, 20, 40, [0, 0, 0]), piece(200, 20, 20, 40, pink), piece(85, 20, 20, 10, pink)]), [[1, 2, 0]]);
  assert.deepEqual(letterRows([piece(0, 0, 20, 20, pink, "ellipse"), piece(25, 0, 20, 20, pink, "ellipse")]), []);
  assert.ok(Math.abs(rowAngle(word) + 9.1) < 0.1);
  assert.equal(rowAngle([word[0]]), 0);
});

test("listras paralelas da mesma cor são um desenho só", () => {
  const stripe = (from) => (x, y) => { const d = x + y - from; return d >= 0 && d < 4; };
  const teal = plain(0, 190, 210);
  const { parts } = splitLayers(paint(plain(255, 255, 0), [[stripe(60), teal], [stripe(75), teal], [stripe(90), teal]]));
  assert.equal(parts.length, 1);
});
