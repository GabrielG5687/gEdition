import test from "node:test";
import { regionFromReading, restyle } from "./imagem/regions.logic.js";
import assert from "node:assert/strict";

import {
  COLORS, buildQuadroPayload, cloneElements, createElement, openQuadro,
} from "./quadroDocument.logic.js";
import {
  anchorPoint, arrange, boundsOf, boundsOfAll, byIdOf, centerOf, drawFromPoints, fitView,
  lineGeometry, moveElement, nearestSide, removeElements, reorder, resizeBox, rotate,
  scaleElement, sectionsInOrder, snapMove, withSectionContents, zoomAt,
} from "./quadroGeometry.logic.js";
import { LINE_HEIGHT, fitText, textBox, wrapLines } from "./quadroText.logic.js";
import { TEMPLATES } from "./quadroTemplates.js";
import { buildPdf } from "./quadroPdf.logic.js";

const near = (a, b, message) => assert.ok(Math.abs(a - b) < 0.01, `${message || ""} ${a} ≠ ${b}`);
const box = (x, y, w = 100, h = 100, props = {}) => createElement("shape", { x, y, w, h, ...props });
const PNG = "data:image/png;base64,AAAA";

test("salvar e abrir devolve o mesmo quadro, só com as imagens em uso", () => {
  const image = createElement("image", { mediaId: "m1" });
  const doc = {
    background: { color: "#fef3c7", pattern: "grid" },
    elements: [box(1, 2), image, createElement("table", { rows: 2, cols: 2, cells: [["a", "b"]] })],
    media: { m1: PNG, semUso: PNG },
  };
  const payload = JSON.parse(JSON.stringify(buildQuadroPayload(doc)));
  assert.deepEqual(Object.keys(payload.media), ["m1"]);
  const opened = openQuadro(payload);
  assert.equal(opened.readOnly, false);
  assert.deepEqual(opened.doc.elements, doc.elements);
  assert.deepEqual(opened.doc.background, doc.background);
});

test("arquivo vazio é um quadro novo; outro JSON é recusado; versão nova só abre para leitura", () => {
  assert.deepEqual(openQuadro({}).doc.elements, []);
  assert.throws(() => openQuadro({ type: "excalidraw", elements: [] }), /não é um quadro/);
  assert.throws(() => openQuadro({ type: "gquadro" }), /não é um quadro/);
  assert.equal(openQuadro({ type: "gquadro", schemaVersion: 99, elements: [] }).readOnly, true);
});

test("valores estranhos no arquivo não chegam à tela", () => {
  const { doc } = openQuadro({
    type: "gquadro",
    schemaVersion: 1,
    background: { color: "url(http://x)", pattern: "?" },
    media: { a: "https://site/x.png", b: PNG },
    elements: [
      null,
      { type: "constructor" },
      { type: "draw", points: "x" },
      { id: "1", type: "shape", x: "a", w: -5, opacity: 9, fill: "url(#x)", text: 3 },
      { id: "1", type: "note" },
      { id: "2", type: "table", rows: 1e9, cols: 2, cells: "x" },
      { id: "3", type: "line", a: null, b: { x: 5, y: 5, ref: "1", side: "z" } },
    ],
  });
  assert.deepEqual(doc.background, { color: "#ffffff", pattern: "dots" });
  assert.deepEqual(Object.keys(doc.media), ["b"]);
  const [shape, note, table, line] = doc.elements;
  assert.equal(doc.elements.length, 4);
  assert.equal(shape.x, 0);
  assert.equal(shape.w, 1);
  assert.equal(shape.opacity, 1);
  assert.equal(shape.fill, "#93c5fd");
  assert.equal(shape.text, "");
  assert.notEqual(note.id, shape.id);
  assert.equal(table.cells.length, 100);
  assert.deepEqual(line.b, { x: 5, y: 5 });
});

test("copiar mantém a ligação entre as cópias e solta a de fora", () => {
  const a = box(0, 0, 100, 100, { groupId: "g" });
  const b = box(300, 0, 100, 100, { groupId: "g" });
  const line = createElement("line", { a: { x: 100, y: 50, ref: a.id, side: "r" }, b: { x: 300, y: 50, ref: b.id, side: "l" } });
  const [ca, cb, cl] = cloneElements([a, b, line], 10, 20);
  assert.equal(cl.a.ref, ca.id);
  assert.equal(cl.b.ref, cb.id);
  assert.equal(ca.groupId, cb.groupId);
  assert.notEqual(ca.groupId, "g");
  assert.deepEqual([ca.x, ca.y], [10, 20]);
  const [, alone] = cloneElements([a, line]);
  assert.equal(alone.b.ref, undefined);
});

test("redimensionar deixa parado o lado oposto, mesmo com rotação", () => {
  for (const rotation of [0, 30, 90, 200]) {
    const el = box(50, 60, 200, 100, { rotation });
    const corner = (e, sx, sy) => {
      const c = centerOf(e);
      const p = rotate((sx * e.w) / 2, (sy * e.h) / 2, rotation);
      return { x: c.x + p.x, y: c.y + p.y };
    };
    const next = resizeBox(el, "se", 37, 21);
    const before = corner(el, -1, -1);
    const after = corner(next, -1, -1);
    near(before.x, after.x, `x em ${rotation}°`);
    near(before.y, after.y, `y em ${rotation}°`);
    // O canto puxado segue o ponteiro
    near(corner(next, 1, 1).x, corner(el, 1, 1).x + 37);
  }
  const ratio = resizeBox(box(0, 0, 200, 100), "se", 100, 0, true);
  near(ratio.w / ratio.h, 2);
  const small = resizeBox(box(0, 0, 200, 100), "nw", 999, 999);
  assert.ok(small.w >= 8 && small.h >= 8);
  near(small.x + small.w, 200);
});

test("linha ligada acompanha o elemento; ao excluir, a ponta fica no lugar", () => {
  const a = box(0, 0);
  const b = box(300, 200);
  const line = createElement("line", { a: { x: 0, y: 0, ref: a.id, side: "r" }, b: { x: 0, y: 0, ref: b.id, side: "l" } });
  const geo = lineGeometry(line, a, b);
  assert.deepEqual([geo.a, geo.b], [{ x: 100, y: 50 }, { x: 300, y: 250 }]);
  const left = removeElements([a, b, line], new Set([b.id]));
  assert.equal(left.length, 2);
  assert.deepEqual(left[1].b, { x: 300, y: 250 });
  assert.equal(left[1].a.ref, a.id);
  // Mover só a linha não solta as pontas presas
  assert.deepEqual(moveElement(line, 5, 5), line);
  assert.equal(nearestSide(b, { x: 290, y: 240 }).side, "l");
  near(anchorPoint(box(0, 0, 100, 40, { rotation: 90 }), "r").y, 70);
});

test("linha em cotovelo só anda na horizontal e na vertical, em qualquer combinação de lados", () => {
  const a = box(0, 0);
  for (const [x, y] of [[300, 0], [300, 250], [-300, 40], [20, 300], [30, -250], [110, 0]])
    for (const from of ["t", "r", "b", "l"])
      for (const to of ["t", "r", "b", "l"]) {
        const b = box(x, y);
        const line = createElement("line", { route: "elbow", a: { x: 0, y: 0, ref: a.id, side: from }, b: { x: 0, y: 0, ref: b.id, side: to } });
        const { points, d } = lineGeometry(line, a, b);
        assert.ok(!d.includes("NaN"));
        points.slice(1).forEach((p, i) => {
          const q = points[i];
          assert.ok(Math.abs(p.x - q.x) < 0.01 || Math.abs(p.y - q.y) < 0.01, `${from}→${to} em ${x},${y}`);
        });
      }
});

test("linha de tamanho zero não gera valor inválido", () => {
  for (const route of ["straight", "curve", "elbow"]) {
    const { d } = lineGeometry(createElement("line", { route, b: { x: 0, y: 0 } }));
    assert.ok(!/NaN|Infinity/.test(d), d);
  }
});

test("seção leva o que está dentro, e não o que só encosta", () => {
  const section = createElement("section", { x: 0, y: 0, w: 500, h: 500 });
  const inner = box(50, 50);
  const edge = box(450, 50);
  const locked = box(60, 60, 20, 20, { locked: true });
  const ids = withSectionContents([section, inner, edge, locked], new Set([section.id]));
  assert.deepEqual([...ids], [section.id, inner.id]);
});

test("ordem na tela", () => {
  const list = ["a", "b", "c", "d"].map((id) => ({ id }));
  const run = (ids, where) => reorder(list, new Set(ids), where).map((e) => e.id).join("");
  assert.equal(run(["a"], "front"), "bcda");
  assert.equal(run(["d"], "back"), "dabc");
  assert.equal(run(["b"], "forward"), "acbd");
  assert.equal(run(["b", "c"], "forward"), "adbc");
  assert.equal(run(["b", "c"], "backward"), "bcad");
  assert.equal(run(["d"], "forward"), "abcd");
});

test("alinhar, distribuir e encaixar", () => {
  const boxes = [box(0, 0), box(150, 30), box(500, 90)];
  assert.deepEqual(arrange(boxes, "top").map((d) => d.dy), [0, -30, -90]);
  assert.deepEqual(arrange(boxes, "right").map((d) => d.dx), [500, 350, 0]);
  assert.deepEqual(arrange(boxes, "h").map((d) => d.dx), [0, 100, 0]);
  const snap = snapMove({ x: 104, y: 500, w: 50, h: 50 }, [boxes[0]], 6);
  assert.equal(snap.dx, -4);
  assert.equal(snap.dy, 0);
  assert.equal(snap.guides.length, 1);
  assert.deepEqual(snapMove({ x: 220, y: 220, w: 50, h: 50 }, [boxes[0]], 6).guides, []);
});

test("vista: enquadrar centraliza e o zoom mantém o ponto parado", () => {
  const view = fitView({ x: 100, y: 100, w: 400, h: 200 }, 1000, 800);
  near(300 * view.zoom + view.x, 500);
  near(200 * view.zoom + view.y, 400);
  const next = zoomAt(view, view.zoom * 2, 123, 456);
  near((123 - view.x) / view.zoom, (123 - next.x) / next.zoom);
  assert.equal(zoomAt(view, 999, 0, 0).zoom, 8);
  assert.equal(fitView(null, 100, 100).zoom, 1);
});

test("traço à mão guarda pontos relativos e acompanha a escala", () => {
  const draw = createElement("draw", drawFromPoints([{ x: 10, y: 20 }, { x: 60, y: 40 }]));
  assert.deepEqual([draw.x, draw.y, draw.w, draw.h], [10, 20, 50, 20]);
  const big = scaleElement(draw, { x: 10, y: 20 }, 2);
  assert.deepEqual(big.points, [[0, 0], [100, 40]]);
  assert.deepEqual(boundsOf(big), { x: 10, y: 20, w: 100, h: 40 });
});

test("seções na ordem de leitura", () => {
  const at = (id, x, y) => createElement("section", { id, x, y, w: 100, h: 100 });
  const list = [at("4", 200, 310), at("2", 200, 0), at("3", 0, 300), at("1", 0, 10)];
  assert.deepEqual(sectionsInOrder(list).map((s) => s.id), ["1", "2", "3", "4"]);
});

test("texto quebra por palavra, parte a que não cabe e diminui para caber", () => {
  const measure = (t) => t.length;
  assert.deepEqual(wrapLines("um dois três", 7, measure), ["um dois", "três"]);
  assert.deepEqual(wrapLines("abcdefgh", 3, measure), ["abc", "def", "gh"]);
  assert.deepEqual(wrapLines("a\n\nb", 9, measure), ["a", "", "b"]);
  assert.deepEqual(wrapLines("", 9, measure), [""]);
  const note = createElement("note", { size: 40, text: "palavra ".repeat(60) });
  const area = textBox(note);
  const { size, lines } = fitText(note.text, area, note, (t, font) => t.length * parseFloat(font.match(/([\d.]+)px/)[1]) * 0.5);
  assert.ok(size < 40);
  assert.ok(lines.length * size * LINE_HEIGHT <= area.h + 0.5);
});

test("todo modelo abre sem nada quebrado", () => {
  for (const { id, build } of TEMPLATES) {
    const elements = build();
    const { doc } = openQuadro(JSON.parse(JSON.stringify(buildQuadroPayload({ background: {}, elements, media: {} }))));
    assert.deepEqual(doc.elements, elements, id);
    const byId = byIdOf(elements);
    for (const el of elements)
      if (el.type === "line") assert.ok(byId.has(el.a.ref) && byId.has(el.b.ref), id);
    const all = boundsOfAll(elements);
    assert.ok(all.w > 200 && all.h > 200, id);
  }
});

test("paleta não repete cor", () => {
  assert.equal(new Set(COLORS).size, COLORS.length);
});

test("PDF: o índice aponta para cada objeto e a folha respeita o limite", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const read = (size) => Buffer.from(buildPdf({ jpeg, pixelWidth: 2, pixelHeight: 1, ...size })).toString("latin1");
  const pdf = read({ width: 800, height: 400 });
  assert.match(pdf, /MediaBox \[0 0 600\.00 300\.00\]/);
  const start = Number(pdf.match(/startxref\n(\d+)/)[1]);
  const offsets = [...pdf.slice(start).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
  assert.equal(offsets.length, 5);
  offsets.forEach((at, i) => assert.ok(pdf.startsWith(`${i + 1} 0 obj`, at)));
  assert.match(read({ width: 100000, height: 50000 }), /MediaBox \[0 0 14400\.00 7200\.00\]/);
});

test("textos alterados numa imagem vão e voltam no arquivo com os remendos", () => {
  const measure = (text) => ({ width: text.length * 10, up: 16, down: 4 });
  const region = restyle(regionFromReading({ text: "oi", size: 20, box: { cx: 5, cy: 5, w: 20, h: 20, angle: 0 }, confidence: 0.9 }), { text: "olá" }, measure);
  const edit = { w: 100, h: 50, regions: [region], patches: { [region.id]: { media: "patch-1", x: 0, y: 0, w: 9, h: 9 } } };
  const image = createElement("image", { mediaId: "m1", edit });
  const png = "data:image/png;base64,AA==";
  const doc = { ...openQuadro({}).doc, elements: [image], media: { m1: png, "patch-1": png, "patch-velho": png } };
  const payload = JSON.parse(JSON.stringify(buildQuadroPayload(doc)));
  assert.deepEqual(Object.keys(payload.media), ["m1", "patch-1"]);
  assert.deepEqual(openQuadro(payload).doc.elements[0].edit, edit);
  assert.equal(openQuadro({ ...payload, elements: [{ ...image, edit: "x" }] }).doc.elements[0].edit, null);
});
