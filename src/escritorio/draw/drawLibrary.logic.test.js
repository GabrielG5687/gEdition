import test from "node:test";
import assert from "node:assert/strict";
import {
  DRAW_LIBRARY,
  buildDrawLibrary,
  drawLibraryCss,
  isFixedLibrary,
} from "./drawLibrary.logic.js";

test("cada item tem nome e identificação próprios e forma agrupada", () => {
  assert.equal(new Set(DRAW_LIBRARY.map((i) => i.id)).size, DRAW_LIBRARY.length);
  assert.equal(new Set(DRAW_LIBRARY.map((i) => i.name)).size, DRAW_LIBRARY.length);
  const items = buildDrawLibrary((shapes) => [...shapes, { type: "text" }]);
  items.forEach((item) => {
    assert.ok(item.elements.length > 1);
    assert.ok(item.elements.every((el) => el.groupIds[0] === item.id));
  });
});

test("percebe item incluído, trocado ou removido", () => {
  const items = buildDrawLibrary((shapes) => shapes);
  assert.equal(isFixedLibrary(items), true);
  assert.equal(isFixedLibrary([...items, { id: "x" }]), false);
  assert.equal(isFixedLibrary([{ id: "x" }, ...items.slice(1)]), false);
  assert.equal(isFixedLibrary(items.slice(1)), false);
  assert.equal(isFixedLibrary([]), false);
});

test("nenhuma forma tem medida inválida", () => {
  DRAW_LIBRARY.forEach(({ name, shapes }) =>
    shapes.forEach((shape) => {
      const numbers = [shape.x, shape.y, ...(shape.points || []).flat()];
      if (shape.type !== "text") numbers.push(shape.width, shape.height);
      assert.ok(numbers.every(Number.isFinite), name);
    })
  );
});

test("cada miniatura recebe o próprio nome e o assunto na primeira do grupo", () => {
  const css = drawLibraryCss();
  DRAW_LIBRARY.forEach(({ name, section }, index) => {
    assert.ok(css.includes(`nth-child(${index + 1})::after{content:"${name}"}`));
    assert.ok(css.includes(`::before{content:"${section}"}`));
  });
});
