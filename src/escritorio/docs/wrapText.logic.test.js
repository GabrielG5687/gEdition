import test from "node:test";
import assert from "node:assert/strict";
import { freeSegments, toTokens, wrapLines } from "./wrapText.logic.js";

// Cada palavra mede 50 px e cada linha 20 px
const words = (n, extra = {}) =>
  Array.from({ length: n }, (_, i) => ({
    pos: i,
    width: 50,
    height: 20,
    ...extra,
  }));
const hole = { left: 200, right: 400, top: 20, bottom: 60 };

// Refaz as linhas como o navegador faria: cada palavra vira [início, fim]
function render(tokens, items) {
  const lines = [[]];
  let x = 0;
  tokens.forEach((token) => {
    items
      .filter((it) => it.pos === token.pos)
      .forEach((it) => {
        if (it.type === "br") {
          lines.push([]);
          x = 0;
        } else x += it.width;
      });
    lines[lines.length - 1].push([x, x + token.width]);
    x += token.width;
  });
  return lines;
}

test("só as linhas ao lado da imagem têm vão, com texto dos dois lados", () => {
  const tokens = words(40);
  const items = wrapLines({ tokens, width: 600, holes: [hole] });
  const lines = render(tokens, items);
  const crosses = ([a, b]) => a < hole.right && b > hole.left;
  assert.ok(lines[0].some(crosses)); // acima da imagem, linha cheia
  [1, 2].forEach((i) => {
    assert.ok(!lines[i].some(crosses), `linha ${i} invade a imagem`);
    assert.ok(lines[i].some(([, b]) => b <= hole.left));
    assert.ok(lines[i].some(([a]) => a >= hole.right));
    assert.ok(lines[i].every(([, b]) => b <= 600));
  });
  assert.equal(items.filter((it) => it.type === "gap").length, 2);
});

test("lado estreito fica em branco e imagem fora do bloco não altera nada", () => {
  assert.deepEqual(freeSegments(600, [{ left: 40, right: 300 }]), [[300, 600]]);
  const far = { ...hole, top: 500, bottom: 600 };
  assert.deepEqual(
    wrapLines({ tokens: words(5), width: 600, holes: [far] }),
    []
  );
});

test("imagem que toma a linha toda empurra o texto; palavra enorme não trava", () => {
  const full = { left: 0, right: 600, top: 0, bottom: 40 };
  assert.deepEqual(wrapLines({ tokens: words(3), width: 600, holes: [full] }), [
    { pos: 0, type: "br" },
    { pos: 0, type: "br" },
  ]);
  const huge = words(3, { width: 900 });
  assert.ok(wrapLines({ tokens: huge, width: 600, holes: [hole] }).length < 10);
});

test("palavra com formatos diferentes é uma só e a quebra manual termina a linha", () => {
  const measure = (s) => s.length;
  const tokens = toTokens([
    { pos: 1, text: "um ne", height: 10, measure },
    { pos: 6, text: "grito", height: 12, measure },
    { pos: 11, br: true },
    { pos: 12, text: "fim", height: 10, measure },
  ]);
  assert.deepEqual(tokens, [
    { pos: 1, width: 3, height: 10 },
    { pos: 4, width: 7, height: 12, br: true },
    { pos: 12, width: 3, height: 10 },
  ]);
});
