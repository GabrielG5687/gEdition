import test from "node:test";
import assert from "node:assert/strict";
import { shapeEl, textDoc } from "./model.js";
import { cleanElement } from "./slidesDocument.logic.js";
import {
  cropImage, drawnElement, elementName, elementsInside, grownHeight, isLeftover, mapCaret,
  resizeBox, rotationAt, scalePath, snapBox, straightEnd,
} from "./slidesCanvas.logic.js";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);
const size = { w: 960, h: 540 };

test("guias: gruda no centro do slide e nas bordas dos vizinhos, só de perto", () => {
  const box = { x: 377, y: 100, w: 200, h: 50 };
  assert.deepEqual(snapBox(box, [], size, 6), { dx: 3, dy: 0, lines: [{ axis: "v", at: 480 }] });
  assert.deepEqual(snapBox(box, [], size, 2).lines, []);
  const near2 = snapBox({ x: 30, y: 98, w: 20, h: 20 }, [{ x: 700, y: 100, w: 10, h: 300 }], size, 6);
  assert.equal(near2.dy, 2);
});

test("redimensionar: o canto oposto fica parado, também com o objeto girado", () => {
  const el = { x: 100, y: 100, w: 200, h: 100, rot: 0 };
  assert.deepEqual(resizeBox(el, 1, 1, 50, 20), { x: 100, y: 100, w: 250, h: 120 });
  assert.deepEqual(resizeBox(el, -1, 0, 50, 99), { x: 150, y: 100, w: 150, h: 100 });
  const turned = resizeBox({ ...el, rot: 90 }, 1, 0, 0, 40);
  near(turned.w, 240);
  // Girado 90°, a largura cresce para baixo: o topo (150 - 100) não muda
  near(turned.y + turned.h / 2 - turned.w / 2, 50);
  const ratio = resizeBox(el, 1, 1, 200, 0, true);
  near(ratio.w / ratio.h, 2);
  assert.equal(resizeBox(el, 1, 0, -900, 0).w, 8);
});

test("girar: ângulos retos e passos de 15°, sempre de 0 a 360", () => {
  const el = { x: 0, y: 0, w: 100, h: 100 };
  assert.equal(rotationAt(el, 50, -100), 0);
  assert.equal(rotationAt(el, 200, 51), 90);
  assert.equal(rotationAt(el, -100, 50), 270);
  assert.equal(rotationAt(el, 49.95, -1000, false), 0);
  assert.equal(rotationAt(el, 90, -20, true) % 15, 0);
});

test("linha reta em 45° mantém o comprimento", () => {
  const [x, y] = straightEnd(0, 0, 100, 8);
  near(y, 0);
  near(x, Math.hypot(100, 8));
});

test("recorte: o que sobra fica no lugar, e desfazer o recorte volta à caixa original", () => {
  const el = { x: 100, y: 50, w: 400, h: 200, rot: 0, crop: null };
  const cut = cropImage(el, [0, 0, 0, 0.25]);
  assert.deepEqual(cut, { crop: [0, 0, 0, 0.25], x: 200, y: 50, w: 300, h: 200 });
  for (const extra of [{}, { rot: 30 }, { flipH: true, flipV: true, rot: 200 }]) {
    const start = { ...el, ...extra };
    const once = { ...start, ...cropImage(start, [0.1, 0.2, 0.3, 0.05]) };
    const back = cropImage(once, [0, 0, 0, 0]);
    assert.equal(back.crop, null);
    for (const k of ["x", "y", "w", "h"]) near(back[k], el[k]);
  }
  const most = cropImage(el, [0.9, 0, 0.9, 0]);
  assert.ok(most.crop[0] + most.crop[2] < 1 && most.h > 0);
});

test("ferramentas: todo objeto criado é aceito pelo modelo", () => {
  for (const tool of ["text", "line", "arrow", "shape:star5"])
    for (const area of [{ x: 300, y: 200 }, { x: 10, y: 10, w: 200, h: 90 }]) {
      const issues = [];
      const el = drawnElement(tool, area, "simples");
      assert.deepEqual(cleanElement(el, issues), el.type === "shape" ? { ...el, geom: null } : el);
      assert.deepEqual(issues, []);
    }
  const flat = drawnElement("shape:rect", { x: 100, y: 100, w: 300, h: 0 }, "simples");
  assert.equal(flat.h, 150);
});

test("caixa cresce com o texto; forma preenchida só quando a pessoa pediu", () => {
  const box = shapeEl({ h: 40 });
  assert.equal(grownHeight(box, 20), null);
  assert.equal(grownHeight(box, 60), 69.6);
  assert.equal(grownHeight({ ...box, fill: "#ffffff" }, 60), null);
  assert.equal(grownHeight({ ...box, fill: "#ffffff", autoHeight: true }, 60), 69.6);
});

test("caixa vazia some; título, forma e texto ficam", () => {
  assert.equal(isLeftover(shapeEl({ text: textDoc("  ") })), true);
  assert.equal(isLeftover(shapeEl({ ph: "title" })), false);
  assert.equal(isLeftover(shapeEl({ fill: "#ffffff" })), false);
  assert.equal(isLeftover(shapeEl({ text: textDoc("oi") })), false);
});

test("nomes para o leitor de tela", () => {
  assert.equal(elementName(shapeEl({ ph: "title", text: textDoc("Vendas") })), "Título: Vendas");
  assert.equal(elementName(shapeEl({ shape: "ellipse", fill: "#ffffff" })), "Elipse, vazio");
  assert.equal(elementName({ type: "image", alt: "" }), "Imagem sem texto alternativo");
  assert.equal(elementName({ type: "locked", label: "Tabela" }), "Tabela, não editável");
});

test("contorno livre em outro tamanho; seleção por retângulo; cursor nas notas", () => {
  assert.equal(scalePath("M0 0 L100 50 C1 2 3 4 5 6 Z", 2, 0.5), "M0 0 L200 25 C2 1 6 2 10 3 Z");
  const els = [{ id: "a", x: 0, y: 0, w: 10, h: 10 }, { id: "b", x: 50, y: 0, w: 10, h: 10 }];
  assert.deepEqual(elementsInside(els, { x: -1, y: -1, w: 40, h: 40 }), ["a"]);
  assert.equal(mapCaret("ab cd", "X ab cd", 5), 7);
  assert.equal(mapCaret("ab cd", "ab cd X", 2), 2);
  assert.equal(mapCaret("ab MEIO cd", "ab cd", 5), 3);
});
