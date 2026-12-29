import test from "node:test";
import assert from "node:assert/strict";
import { newPresentation, shapeEl, textDoc } from "./model.js";
import { LIMITS, buildSlidesPayload, readSlidesContent } from "./slidesDocument.logic.js";
import { SlidesOperationError, applyOperation } from "./slidesOperations.logic.js";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const freeze = (v) => {
  if (v && typeof v === "object" && !Object.isFrozen(v)) Object.values(Object.freeze(v)).forEach(freeze);
  return v;
};
/** Um slide com três caixas de 100 × 50 e uma linha. Nada pode ser alterado no lugar. */
function start() {
  const box = (id, x, y) => shapeEl({ id, x, y, w: 100, h: 50, fill: "#112233" });
  return freeze(
    readSlidesContent({
      schemaVersion: 4,
      slides: [
        { id: "s1", elements: [box("a", 0, 0), box("b", 150, 80), box("c", 500, 300), { id: "l", type: "line", x1: 10, y1: 20, x2: 110, y2: 20, stroke: "#000000" }] },
        { id: "s2" },
        { id: "s3" },
      ],
    }).pres
  );
}
const run = (pres, type, op) => applyOperation(pres, { type, ...op });
const el = (pres, id) => pres.slides[0].elements.find((e) => e.id === id);
const ids = (list) => list.map((x) => x.id).join("");
const on = (list, more) => ({ slideId: "s1", ids: list, ...more });

test("slides: criar, duplicar, mover e excluir", () => {
  const pres = start();
  const added = run(pres, "addSlide", { after: "s1", layout: "titleBody" });
  assert.equal(added.pres.slides[1].id, added.slideId);
  assert.equal(added.pres.slides[1].elements.length, 2);
  assert.equal(run(pres, "addSlide", { after: null }).pres.slides[1].id, "s1");
  assert.equal(run(pres, "addSlide", { after: "sumiu" }).pres.slides.length, 4);

  const copy = run(pres, "duplicateSlides", { slideIds: ["s1"] }).pres;
  assert.equal(copy.slides[1].elements.length, 4);
  assert.equal(copy.slides[1].elements.some((e) => "abcl".includes(e.id)), false);

  assert.equal(ids(run(pres, "moveSlides", { slideIds: ["s1"], index: 1 }).pres.slides), "s2s1s3");
  assert.equal(ids(run(pres, "moveSlides", { slideIds: ["s1", "s3"], index: 1 }).pres.slides), "s2s1s3");
  assert.equal(run(pres, "moveSlides", { slideIds: ["s2"], index: 1 }).pres, pres);

  const less = run(pres, "removeSlides", { slideIds: ["s3"] });
  assert.deepEqual([ids(less.pres.slides), less.slideId], ["s1s2", "s2"]);
  assert.throws(() => run(pres, "removeSlides", { slideIds: "all" }), SlidesOperationError);
});

test("trocar o tema mantém o fundo que a pessoa escolheu", () => {
  let pres = run(start(), "slideProps", { slideIds: ["s1"], props: { bg: "#abcdef" } }).pres;
  pres = run(pres, "theme", { theme: "oceano" }).pres;
  assert.deepEqual(pres.slides.map((s) => s.bg), ["#abcdef", null, null]);
  assert.throws(() => run(pres, "theme", { theme: "nenhum" }), SlidesOperationError);
});

test("tamanho do slide reposiciona os objetos na mesma proporção", () => {
  const { pres } = run(start(), "size", { size: { w: 1920, h: 540 } });
  assert.deepEqual([el(pres, "b").x, el(pres, "b").w, el(pres, "b").h], [300, 200, 50]);
  assert.deepEqual([el(pres, "l").x1, el(pres, "l").x2], [20, 220]);
});

test("alinhar, distribuir, mover e mudar a ordem", () => {
  const pres = start();
  assert.equal(el(run(pres, "align", on(["a"], { to: "center" })).pres, "a").x, 430);
  const right = run(pres, "align", on(["a", "b", "c"], { to: "right" })).pres;
  assert.deepEqual(["a", "b", "c"].map((id) => el(right, id).x), [500, 500, 500]);
  const even = run(pres, "distribute", on(["a", "b", "c"], { axis: "h" })).pres;
  assert.equal(el(even, "b").x, 250);
  assert.throws(() => run(pres, "distribute", on(["a", "b"], { axis: "h" })), SlidesOperationError);
  assert.equal(el(run(pres, "move", on(["l"], { dx: 5, dy: 1 })).pres, "l").x2, 115);
  assert.equal(el(run(pres, "box", on(["l"], { box: { w: 50 } })).pres, "l").x2, 60);
  const order = (to, list) => ids(run(pres, "order", on(list, { to })).pres.slides[0].elements);
  assert.deepEqual(
    [order("front", ["a"]), order("back", ["c"]), order("forward", ["a", "b"]), order("backward", ["c"])],
    ["bcla", "cabl", "cabl", "acbl"]
  );
  assert.equal(run(pres, "order", on(["a"], { to: "back" })).pres, pres);
});

test("alterar propriedades: o que não mudou continua o mesmo objeto", () => {
  const pres = start();
  const next = run(pres, "patch", on(["a", "l"], { patch: { fill: "#ff0000", rot: 30 } })).pres;
  assert.deepEqual([el(next, "a").fill, el(next, "a").rot], ["#ff0000", 30]);
  assert.equal(el(next, "l"), el(pres, "l"), "linha não tem preenchimento nem giro");
  assert.equal(next.slides[1], pres.slides[1]);
  assert.equal(run(pres, "patch", on(["a"], { patch: { fill: "#112233" } })).pres, pres);
  assert.throws(() => run(pres, "patch", on(["a"], { patch: { fill: "vermelho" } })), SlidesOperationError);
  const text = run(pres, "patch", on(["a"], { patch: (e) => ({ text: textDoc(e.id) }) })).pres;
  assert.equal(el(text, "a").text.content[0].content[0].text, "a");
});

test("imagens: a mesma foto não se repete e a que falta é recusada", () => {
  const image = (media) => ({ type: "image", media, w: 10, h: 10 });
  const one = run(start(), "addElements", { slideId: "s2", elements: [image("x")], media: { x: PNG } });
  assert.equal(one.selection.length, 1);
  const two = run(one.pres, "addElements", { slideId: "s1", elements: [image("y")], media: { y: PNG } }).pres;
  assert.deepEqual(Object.keys(two.media), ["x"]);
  assert.equal(two.slides[0].elements.at(-1).media, "x");
  assert.throws(() => run(two, "addElements", { slideId: "s1", elements: [image("z")] }), SlidesOperationError);
  assert.throws(
    () => run(two, "addElements", { slideId: "s1", elements: [image("z")], media: { z: "https://a.com" } }),
    SlidesOperationError
  );
  const bg = run(two, "slideProps", { slideIds: "all", props: { bgMedia: "novo" }, media: { novo: PNG } }).pres;
  assert.deepEqual(bg.slides.map((s) => s.bgMedia), ["x", "x", "x"]);
});

test("somente leitura, limite e objeto que já saiu", () => {
  const pres = start();
  assert.throws(
    () => applyOperation(pres, { type: "theme", theme: "papel" }, { readOnly: true }),
    /somente para leitura/
  );
  assert.equal(run(pres, "remove", on(["naoexiste"])).pres, pres);
  assert.throws(() => run(pres, "remove", { slideId: "outro", ids: ["a"] }), SlidesOperationError);
  assert.throws(() => run(pres, "toString", {}), SlidesOperationError);
  const many = Array.from({ length: LIMITS.elements }, () => shapeEl({}));
  assert.throws(() => run(pres, "addElements", { slideId: "s1", elements: many }), /limite/);
});

test("tudo o que as operações criam volta igual do arquivo", () => {
  let pres = newPresentation();
  const [first] = pres.slides;
  pres = run(pres, "duplicateSlides", { slideIds: [first.id] }).pres;
  pres = run(pres, "layout", { slideId: first.id, layout: "twoCol" }).pres;
  pres = run(pres, "duplicate", { slideId: first.id, ids: [pres.slides[0].elements[0].id] }).pres;
  const saved = JSON.parse(JSON.stringify(buildSlidesPayload(pres)));
  const back = readSlidesContent(saved);
  assert.deepEqual([back.readOnly, back.notices], [false, []]);
  assert.deepEqual(buildSlidesPayload(readSlidesContent(buildSlidesPayload(back.pres)).pres), buildSlidesPayload(back.pres));
});
