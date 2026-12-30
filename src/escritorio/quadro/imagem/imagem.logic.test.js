import test from "node:test";
import assert from "node:assert/strict";
import { boxesFromMap, coverBoxes, decodeLine, detectSize, joinLines, readingOrder, smallestBox, turnBox } from "./ocr.logic.js";
import { dilate, inkBounds, rebuild, separateText, toHex } from "./pixels.logic.js";
import {
  cleanEdit, createRegion, editMedia, fitToOriginal, guessAligns, layoutRegion, regionFromReading, restoreRegion, restyle, trimEdit,
} from "./regions.logic.js";

const near = (a, b, slack = 0.01) => assert.ok(Math.abs(a - b) <= slack, `${a} ≠ ${b}`);
// Fonte de mentira: cada letra tem metade do tamanho
const measure = (text, font) => {
  const size = Number(/([\d.]+)px/.exec(font)[1]);
  return { width: [...text].length * size * 0.5, up: size * 0.8, down: size * 0.2 };
};
const picture = (width, height, color) => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) data.set([...color(i % width, Math.floor(i / width)), 255], i * 4);
  return { data, width, height };
};

test("o detector recebe lados múltiplos de 32 e a proporção se mantém", () => {
  const { w, h } = detectSize(4000, 2000);
  assert.equal(w % 32 + (h % 32), 0);
  near(w / h, 2, 0.05);
  assert.ok(detectSize(5, 5).w >= 32);
});

test("menor caixa acha o giro de um retângulo", () => {
  const c = Math.cos(Math.PI / 9);
  const s = Math.sin(Math.PI / 9);
  const box = smallestBox([[0, 0], [100, 0], [100, 20], [0, 20]].map(([x, y]) => [x * c - y * s, x * s + y * c]));
  near(box.angle, 20);
  near(box.w, 100);
  near(box.h, 20);
});

test("mapa do detector vira caixas na ordem de leitura e descarta sujeira", () => {
  const map = new Float32Array(64 * 64);
  const fill = (x0, y0, w, h) => { for (let y = y0; y < y0 + h; y += 1) for (let x = x0; x < x0 + w; x += 1) map[y * 64 + x] = 0.9; };
  fill(36, 10, 20, 5);
  fill(4, 10, 20, 5);
  fill(4, 40, 30, 5);
  fill(60, 60, 2, 2);
  const boxes = boxesFromMap(map, 64, 64, 128, 128);
  assert.equal(boxes.length, 3);
  assert.ok(boxes[0].cx < boxes[1].cx && boxes[2].cy > boxes[1].cy);
  assert.ok(boxes[0].w > 40, "a caixa cresce em volta do miolo");
  assert.deepEqual(readingOrder([]), []);
});

test("letras repetidas só contam duas vezes com um vazio no meio", () => {
  const path = [1, 1, 0, 1, 2, 2];
  const data = new Float32Array(path.length * 3).fill(0.05);
  path.forEach((c, t) => { data[t * 3 + c] = 0.9; });
  const out = decodeLine(data, path.length, 3, ["", "a", "b"]);
  assert.equal(out.text, "aab");
  near(out.score, 0.9, 1e-6);
});

test("palavras da mesma linha se juntam; colunas e linhas diferentes não", () => {
  const word = (text, cx, cy, w = 60, angle = 0) => ({ text, box: { cx, cy, w, h: 20, angle } });
  const groups = joinLines([word("b", 100, 50), word("a", 30, 50), word("longe", 300, 50), word("abaixo", 30, 80)]);
  assert.deepEqual(groups.map((g) => g.map((r) => r.text).join(" ")).sort(), ["a b", "abaixo", "longe"]);
  const up = joinLines([word("De", 50, 200, 60, -90), word("lado", 50, 130, 60, -90)]);
  assert.deepEqual(up.map((g) => g.map((r) => r.text).join(" ")), ["De lado"]);
  const cover = coverBoxes(up[0].map((r) => r.box));
  near(cover.w, 130);
  near(cover.h, 20);
  near(cover.cy, 165);
  assert.deepEqual(turnBox({ cx: 1, cy: 1, w: 10, h: 40, angle: 0 }, 90), { cx: 1, cy: 1, w: 40, h: 10, angle: 90 });
});

test("separa a letra de um degradê e reconstrói o fundo", () => {
  const ground = (x, y) => [40 + x, 90 + y * 2, 200 - x];
  const letter = (x, y) => x >= 30 && x < 70 && y >= 15 && y < 25;
  const image = picture(100, 40, (x, y) => (letter(x, y) ? [255, 255, 255] : ground(x, y)));
  const before = image.data.slice();
  const layer = separateText(image, 4);
  assert.equal(layer.complex, false);
  assert.deepEqual(inkBounds(layer), { x: 30, y: 15, w: 40, h: 10 });
  assert.equal(toHex(layer.color), "#ffffff");
  const mask = dilate(layer.erase, 100, 40, 2);
  rebuild(image, mask);
  for (let i = 0; i < mask.length; i += 1) {
    const want = ground(i % 100, Math.floor(i / 100));
    for (let k = 0; k < 3; k += 1) {
      if (mask[i]) near(image.data[i * 4 + k], want[k], 3);
      else assert.equal(image.data[i * 4 + k], before[i * 4 + k]);
    }
  }
});

test("engordar a máscara leva exatamente o raio pedido, também nas beiradas", () => {
  const mask = new Uint8Array(11 * 11);
  mask[5 * 11 + 5] = 1;
  mask[0] = 1;
  const out = dilate(mask, 11, 11, 2);
  for (let y = 0; y < 11; y += 1)
    for (let x = 0; x < 11; x += 1) {
      const want = (Math.abs(x - 5) <= 2 && Math.abs(y - 5) <= 2) || (x <= 2 && y <= 2);
      assert.equal(out[y * 11 + x], want ? 1 : 0, `${x},${y}`);
    }
});

const region = (extra) => regionFromReading({ text: "abcd", size: 20, x: 100, y: 100, w: 40, h: 25, box: { cx: 120, cy: 112, w: 44, h: 26, angle: 0 }, confidence: 0.9, ...extra });

test("trocar o texto mantém parado o lado do alinhamento, mesmo girado", () => {
  near(restyle(region({ align: "left" }), { text: "abcdef" }, measure).x, 100);
  const center = restyle(region({ align: "center" }), { text: "abcdef" }, measure);
  near(center.x + center.w / 2, 120);
  const right = restyle(region({ align: "right" }), { text: "abcdef" }, measure);
  near(right.x + right.w, 140);
  const up = restyle(region({ align: "left", rotation: 90 }), { text: "abcdef" }, measure);
  near(up.y + up.h / 2 - up.w / 2, 112.5 - 20); // o começo do texto fica em cima
  const lines = restyle(region(), { text: "ab\ncd" }, measure);
  near(lines.y, 100);
  near(lines.h, 50);
});

test("quebra na largura, conta o espaçamento e ajusta à largura original", () => {
  const r = createRegion({ text: "aa bb cc", size: 20, w: 50, wrap: true });
  assert.deepEqual(layoutRegion(r, measure).lines.map((l) => l.text), ["aa bb", "cc"]);
  near(layoutRegion(createRegion({ text: "abc", size: 20, spacing: 5 }), measure).width, 40);
  const long = fitToOriginal(restyle(region(), { text: "abcdefgh" }, measure), measure);
  near(long.w, 44, 0.5);
});

test("voltar ao original desfaz tudo e alinhamento sai da posição", () => {
  const r = region();
  const back = restoreRegion({ ...restyle(r, { text: "zz", color: "#ff0000" }, measure), deleted: true });
  assert.deepEqual(back, r);
  const at = (x, y, w) => createRegion({ x, y, w, h: 25, size: 20 });
  assert.deepEqual(guessAligns([at(400, 0, 200), at(350, 40, 300)], 1000), ["center", "center"]);
  assert.deepEqual(guessAligns([at(100, 0, 200), at(100, 40, 300)], 1000), ["left", "left"]);
});

test("edição vinda de arquivo é conferida e só leva remendos em uso", () => {
  assert.equal(cleanEdit({ regions: [] }), null);
  const a = { ...region(), changed: true };
  const b = region();
  const edit = { w: 200, h: 200, regions: [a, b], patches: { [a.id]: { media: "m1", x: 1, y: 2 }, [b.id]: { media: "m2", x: 0, y: 0 } } };
  assert.deepEqual(cleanEdit(JSON.parse(JSON.stringify(edit))), edit);
  assert.deepEqual(editMedia(trimEdit(edit)), ["m1"]);
  const bad = cleanEdit({ w: 10, h: 10, regions: [{ id: "x", size: "9", color: "url(x)", align: "?" }, null], patches: { y: { media: "z", x: 0, y: 0 } } });
  assert.equal(bad.regions.length, 1);
  assert.equal(bad.regions[0].color, "#111827");
  assert.deepEqual(bad.patches, {});
});
