import test from "node:test";
import assert from "node:assert/strict";
import { Cells } from "./sheetsCells.logic.js";
import { Err, createEngine, formulaRefs, toLocale } from "./formulas.js";
import { key, newSheet, newWorkbook } from "./model.js";
import { applyOperation, revertOperation } from "./sheetsOperations.logic.js";
import { createHistory } from "./sheetsHistory.logic.js";

const bookOf = (cells, more = []) => {
  const book = newWorkbook();
  book.sheets[0] = { ...book.sheets[0], id: "a", cells: Cells.from(cells) };
  book.axes = { a: Object.values(book.axes)[0] };
  return more.reduce(
    (b, sheet) => applyOperation(b, { type: "addSheet", sheet }).book,
    book
  );
};
const set = (book, cells, sheetId = "a") =>
  applyOperation(book, { type: "cells", sheetId, cells }).book;

test("Cells: trocar uma célula copia só o bloco dela e conta certo", () => {
  const list = [];
  for (let r = 0; r < 300; r++) list.push([key(r, 0), { v: r }]);
  const a = Cells.from(list);
  const b = a.with([
    ["100,0", { v: "x" }],
    ["900,3", { v: 1 }],
    ["5,0", null],
    ["7,7", null],
  ]);
  assert.equal(a.size, 300);
  assert.equal(a.get("100,0").v, 100);
  assert.equal(b.size, 300);
  assert.equal(b.size, [...b].length);
  assert.equal(b.blocks.get(3), a.blocks.get(3));
  assert.deepEqual(b.changedFrom(a).sort(), ["100,0", "5,0", "900,3"]);
  assert.deepEqual(a.changedFrom(b).sort(), ["100,0", "5,0", "900,3"]);
  assert.deepEqual(b.last(), { r: 900, c: 3 });
  assert.deepEqual(b.with([["900,3", null]]).last(), { r: 299, c: 0 });
  assert.deepEqual(new Cells().last(), { r: -1, c: -1 });
});

test("editar recalcula só as dependentes, inclusive em outra página", () => {
  let calls = 0;
  const cells = { "0,0": { v: 1 }, "0,5": { v: 9 } };
  for (let r = 0; r < 1000; r++) cells[`${r},1`] = { v: null, f: `$F$1+${r}` };
  cells["0,2"] = { v: null, f: "A1*2" };
  const other = newSheet("Outra", {
    id: "b",
    cells: Cells.from({ "0,0": { v: null, f: "SUM(Página1!A:A)" } }),
  });
  const book = bookOf(cells, [other]);
  const engine = createEngine(book);
  for (let r = 0; r < 1000; r++) engine.value(0, r, 1);
  assert.equal(engine.value(0, 0, 2), 2);
  assert.equal(engine.value(1, 0, 0), 1);

  const next = set(book, [["0,0", { v: 5 }]]);
  const spy = next.sheets[0].cells;
  const get = spy.get.bind(spy);
  spy.get = (k) => {
    if (k === "0,5") calls += 1;
    return get(k);
  };
  const after = engine.update(next);
  for (let r = 0; r < 1000; r++) after.value(0, r, 1);
  assert.equal(calls, 0); // as mil que leem F1 não foram refeitas
  assert.equal(after.value(0, 0, 2), 10);
  assert.equal(after.value(1, 0, 0), 5);
  // Preenchido depois do antigo fim da coluna inteira
  const longer = set(next, [["700,0", { v: 100 }]]);
  assert.equal(after.update(longer).value(1, 0, 0), 105);
});

test("mudar só a formatação mantém os resultados; aleatório recalcula sempre", () => {
  const book = bookOf({
    "0,0": { v: 1 },
    "0,1": { v: null, f: "RAND()" },
    "0,2": { v: null, f: "B1+0" },
  });
  const engine = createEngine(book);
  const first = engine.value(0, 0, 2);
  const styled = set(book, [["0,0", { v: 1, s: { b: true } }]]);
  const after = engine.update(styled);
  assert.notEqual(after.value(0, 0, 2), first);
  assert.equal(after.value(0, 0, 2), after.value(0, 0, 1));
});

test("função desconhecida mostra o valor do arquivo e avisa; ciclo se desfaz", () => {
  const book = bookOf({
    "0,0": { v: 42, f: "FUNCAONOVA(1)" },
    "1,0": { v: null, f: "A1+1" },
    "0,1": { v: null, f: "C1" },
    "0,2": { v: null, f: "B1" },
    "0,3": { v: null, f: "1/0" },
  });
  let engine = createEngine(book);
  assert.equal(engine.value(0, 0, 0), 42);
  assert.equal(engine.state(0, 0, 0), "file");
  assert.equal(engine.state(0, 1, 0), "calculated");
  assert.equal(engine.state(0, 0, 3), "error");
  assert.equal(engine.value(0, 0, 1).code, "#CICLO!");
  const fixed = set(book, [
    ["0,2", { v: 7 }],
    ["0,0", { v: null, f: "2+2" }],
  ]);
  engine = engine.update(fixed);
  assert.equal(engine.value(0, 0, 1), 7);
  assert.equal(engine.state(0, 0, 0), "calculated");
});

test("cálculo parcial dá o mesmo que calcular tudo, em 600 alterações aleatórias", () => {
  let seed = 7;
  const rnd = (n) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * n);
  };
  // Quase sempre lê colunas à esquerda, para a maioria das pastas não ter ciclo
  let left = 3;
  const ref = () => `${"ABCDEF"[rnd(rnd(60) ? left : 6)]}${rnd(12) + 1}`;
  const formulas = [
    () => `${ref()}+${ref()}`,
    () => `SUM(${ref()}:${ref()})`,
    () => `IF(${ref()}>3,${ref()},SUM(${ref()}:${ref()}))`,
    () => `IFERROR(${ref()}/${ref()},-1)`,
    () => `SUM(A:A)`,
    () => (rnd(9) ? `COUNT(B:B)` : `COUNT(2:3)`),
    () => `Outra!${ref()}*2`,
    () => `VLOOKUP(${ref()},A1:C12,2,FALSE)`,
  ];
  const cell = (c) => {
    const kind = rnd(10);
    if (kind < 2) return null;
    if (kind < 5 || c < 3) return { v: rnd(9) };
    left = c;
    return { v: null, f: formulas[rnd(formulas.length)]() };
  };
  let book = bookOf({}, [newSheet("Outra", { id: "b" })]);
  let engine = createEngine(book);
  const undo = [];
  // Dentro de um ciclo o valor depende de por onde se começa: ali só confere o erro
  const plain = (v) => (v instanceof Err ? v.code : v);
  let compared = 0;
  for (let i = 0; i < 600; i++) {
    const roll = rnd(20);
    if (roll < 3 && undo.length) {
      book = revertOperation(book, undo.pop()).book;
    } else {
      const sheetId = rnd(3) ? "a" : "b";
      const op =
        roll === 19
          ? {
              type: "lines",
              sheetId,
              dim: rnd(2) ? "row" : "col",
              at: rnd(6),
              count: rnd(2) ? 1 : -1,
            }
          : {
              type: "cells",
              sheetId,
              cells: Array.from({ length: 1 + rnd(3) }, () => {
                const c = rnd(6);
                return [key(rnd(12), c), cell(c)];
              }),
            };
      const done = applyOperation(book, op);
      book = done.book;
      undo.push(done.inverse);
    }
    engine = engine.update(book);
    const fresh = createEngine(book);
    const cyclic = hasCycle(book);
    for (let si = 0; si < 2; si++)
      for (let r = 0; r < 13; r++)
        for (let c = 0; c < 7; c++) {
          if (rnd(3) === 0) continue; // parte fica sem calcular, como fora da tela
          const a = plain(engine.value(si, r, c));
          const b = plain(fresh.value(si, r, c));
          if (cyclic) continue;
          compared += 1;
          assert.deepEqual(a, b, `passo ${i}, ${si}|${r},${c}`);
        }
  }
  assert.ok(compared > 5000, `só comparou ${compared}`);
});

/** Alguma fórmula volta para si mesma? Pela estrutura, sem usar o motor. */
function hasCycle(book) {
  const formulas = new Map();
  book.sheets.forEach((sheet, si) => {
    for (const [k, cell] of sheet.cells)
      if (cell.f != null) formulas.set(`${si},${k}`, cell.f);
  });
  const reads = (id) => {
    const own = Number(id.split(",")[0]);
    const refs = formulaRefs(`=${toLocale(formulas.get(id))}`);
    return [...formulas.keys()].filter((other) => {
      const [si, r, c] = other.split(",").map(Number);
      return refs.some((x) => {
        const page = x.sheet
          ? book.sheets.findIndex((s) => s.name === x.sheet)
          : own;
        const b = x.b || x.a;
        const inRows =
          x.kind === "cols" ||
          (r >= Math.min(x.a.r, b.r) && r <= Math.max(x.a.r, b.r));
        const inCols =
          x.kind === "rows" ||
          (c >= Math.min(x.a.c, b.c) && c <= Math.max(x.a.c, b.c));
        return page === si && inRows && inCols;
      });
    });
  };
  const state = new Map();
  const visit = (id) => {
    if (state.has(id)) return state.get(id) === "open";
    state.set(id, "open");
    const found = reads(id).some(visit);
    state.set(id, "done");
    return found;
  };
  return [...formulas.keys()].some(visit);
}

test("ciclo aparece mesmo quando a função esconderia o erro", () => {
  const book = bookOf({
    "0,0": { v: null, f: "IFERROR(B1,5)" },
    "0,1": { v: null, f: "COUNT(A1:C1)" },
    "0,3": { v: null, f: "IFERROR(A1,5)" },
  });
  for (const first of [0, 1]) {
    const engine = createEngine(book);
    engine.value(0, 0, first);
    assert.equal(engine.value(0, 0, 0).code, "#CICLO!");
    assert.equal(engine.value(0, 0, 1).code, "#CICLO!");
    assert.equal(engine.value(0, 0, 3), 5); // só lê o ciclo, não faz parte
  }
});

test("histórico: ajustes seguidos do mesmo alvo viram um passo", () => {
  const history = createHistory();
  let book = bookOf({ "0,0": { v: 1 } });
  const start = book;
  const act = (op, group, now) => {
    const done = applyOperation(book, op);
    book = done.book;
    history.push({ inverse: done.inverse, sheetId: "a", group }, now);
  };
  const size = (px) => ({
    type: "sizes",
    sheetId: "a",
    dim: "col",
    sizes: [[2, px]],
  });
  act(size(50), "c2", 0);
  act(size(60), "c2", 500);
  act(size(70), "c2", 1200);
  const travel = (direction) =>
    history.travel(direction, (op) => {
      const done = revertOperation(book, op);
      book = done.book;
      return done.inverse;
    });
  travel("undo");
  assert.deepEqual(book, start);
  assert.equal(history.canUndo(), false);
  travel("redo");
  assert.equal(book.sheets[0].colW[2], 70);
  // Depois de uma pausa, ou com outra alteração no meio, são passos separados
  act(size(80), "c2", 10_000);
  act(size(90), "c2", 12_000);
  act(
    { type: "cells", sheetId: "a", cells: [["0,0", { v: 2 }]] },
    null,
    12_100
  );
  act(size(95), "c2", 12_200);
  let steps = 0;
  while (travel("undo")) steps += 1;
  assert.equal(steps, 5);
  assert.deepEqual(book, start);
});

test("histórico tem limite de passos e de células guardadas", () => {
  const cells = (n) => ({
    type: "cells",
    cells: Array.from({ length: n }, (_, i) => [key(i, 0), null]),
  });
  const count = (history) => {
    let n = 0;
    while (history.travel("undo", (op) => op)) n += 1;
    return n;
  };
  const few = createHistory({ max: 3 });
  for (let i = 0; i < 9; i++) few.push({ inverse: cells(1), sheetId: "a" });
  assert.equal(count(few), 3);
  const heavy = createHistory({ maxCells: 250 });
  for (let i = 0; i < 9; i++) heavy.push({ inverse: cells(100), sheetId: "a" });
  assert.equal(count(heavy), 2);
  heavy.push({ inverse: cells(999), sheetId: "a" });
  assert.equal(count(heavy), 1);
});
