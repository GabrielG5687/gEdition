import test from "node:test";
import assert from "node:assert/strict";
import { FORMATS, cleanPage, makePage, pageScale, withPhotoPage } from "./pages.logic.js";
import { buildQuadroPayload, createElement, emptyQuadro, openQuadro } from "./quadroDocument.logic.js";

test("todo formato da tela inicial tem página e id próprio", () => {
  const items = FORMATS.flatMap((g) => g.items);
  assert.ok(items.every((f) => f.page));
  assert.equal(new Set(items.map((f) => f.id)).size, items.length);
  assert.deepEqual(items.find((f) => f.id === "story").page, { w: 1080, h: 1920, print: false, photo: false });
});

test("A4 em milímetros vira a folha de 96 pontos e exporta com mais detalhe", () => {
  const page = makePage(210, 297, "mm");
  assert.deepEqual([page.w, page.h], [794, 1123]);
  assert.equal(pageScale(page), 3);
  assert.equal(pageScale(makePage("1080", "1080")), 1);
});

test("medida vazia, negativa ou enorme não vira página", () => {
  for (const [w, h] of [["", 100], [-5, 100], [100, 1e9], ["x", 100]]) assert.equal(makePage(w, h), null);
});

test("a página volta igual ao abrir o arquivo; a inválida vira quadro sem limite", () => {
  const page = makePage(1080, 1350);
  const read = (content) => openQuadro(JSON.parse(JSON.stringify(content))).doc;
  assert.deepEqual(read(buildQuadroPayload(emptyQuadro(page))).page, page);
  assert.equal(read(buildQuadroPayload(emptyQuadro())).page, null);
  assert.equal(cleanPage({ w: "9", h: 100 }), null);
});

test("a página de uma foto segue o corte; com outro elemento em cima ela fica", () => {
  const photo = createElement("image", { w: 800, h: 600 });
  const doc = { ...emptyQuadro({ w: 800, h: 600, print: false, photo: true }), elements: [photo] };
  const cut = withPhotoPage(doc, photo.id, { w: 300, h: 200 });
  assert.deepEqual([cut.page.w, cut.page.h, cut.elements[0].w, cut.elements[0].h], [300, 200, 300, 200]);
  const both = { ...doc, elements: [photo, createElement("text")] };
  assert.equal(withPhotoPage(both, photo.id, { w: 300, h: 200 }), both);
});
