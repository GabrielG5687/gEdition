import test from "node:test";
import assert from "node:assert/strict";
import { newChart, readChartData } from "./charts.js";
import { createEngine } from "./formulas.js";
import { key, newSheet, newWorkbook } from "./model.js";
import { Cells } from "./sheetsCells.logic.js";
import { idAt, indexOfId } from "./sheetsAxes.logic.js";
import {
  applyOperation,
  countCells,
  mergeOperation,
  revertOperation,
} from "./sheetsOperations.logic.js";
import { LIMITS } from "./sheetsSchema.logic.js";

/** Duas páginas com fórmulas entre elas, mescla, tamanhos, congelamento e gráfico. */
function sample() {
  let book = newWorkbook();
  const a = book.sheets[0].id;
  const b = "resumo";
  const ops = [
    { type: "addSheet", sheet: newSheet("D'Água 2", { id: b }) },
    {
      type: "cells",
      sheetId: a,
      cells: [
        ["0,0", { v: "Mês" }],
        ["0,1", { v: "Valor", s: { b: true } }],
        ["1,0", { v: "Jan" }],
        ["1,1", { v: 10 }],
        ["2,0", { v: "Fev" }],
        ["2,1", { v: 20 }],
        ["3,1", { v: null, f: "SUM(B2:B3)" }],
        ["4,1", { v: null, f: "'D''Água 2'!A1+B2" }],
        ["9,3", { v: "site", link: "https://exemplo.com" }],
      ],
    },
    {
      type: "cells",
      sheetId: b,
      cells: [["0,0", { v: null, f: "Página1!B4*2" }]],
    },
    {
      type: "merges",
      sheetId: a,
      merges: [{ r1: 6, c1: 0, r2: 7, c2: 2 }],
      cells: [],
    },
    { type: "sizes", sheetId: a, dim: "row", sizes: [[2, 40]] },
    { type: "sheetProps", sheetId: a, props: { frozen: { rows: 2, cols: 1 } } },
    {
      type: "chart",
      id: "g1",
      chart: newChart(
        a,
        "column",
        { r1: 0, c1: 0, r2: 2, c2: 1 },
        { id: "g1" }
      ),
    },
  ];
  for (const op of ops) book = applyOperation(book, op).book;
  return { book, a, b };
}

/** Aplica, desfaz e refaz; confere que nada mudou no caminho. */
function roundTrip(book, op) {
  const before = structuredClone(JSON.parse(JSON.stringify(book)));
  const done = applyOperation(book, op);
  const undone = revertOperation(done.book, done.inverse);
  assert.deepEqual(undone.book, book);
  assert.deepEqual(
    revertOperation(undone.book, undone.inverse).book,
    done.book
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(book)),
    before,
    "não altera a origem"
  );
  return done.book;
}

test("cada operação se desfaz e se refaz sem diferença", () => {
  const { book, a, b } = sample();
  const g1 = book.charts[0];
  const ops = [
    {
      type: "cells",
      sheetId: a,
      cells: [
        ["1,1", { v: 5 }],
        ["2,1", null],
      ],
    },
    { type: "lines", sheetId: a, dim: "row", at: 1, count: 3 },
    { type: "lines", sheetId: a, dim: "row", at: 1, count: -2 },
    { type: "lines", sheetId: a, dim: "col", at: 0, count: 1 },
    { type: "lines", sheetId: a, dim: "col", at: 0, count: -2 },
    {
      type: "sizes",
      sheetId: a,
      dim: "row",
      sizes: [
        [2, null],
        [5, 0],
      ],
    },
    {
      type: "sheetProps",
      sheetId: a,
      props: { hidden: true, color: "#ff0000", gridlines: false },
    },
    mergeOperation(book.sheets[0], { r1: 0, c1: 0, r2: 2, c2: 1 }, "all"),
    { type: "removeSheet", sheetId: a },
    { type: "removeSheet", sheetId: b },
    { type: "moveSheet", sheetId: a, index: 1 },
    { type: "renameSheet", sheetId: b, name: "Rio" },
    { type: "chart", id: "g1", chart: { ...g1, title: "Vendas" } },
    { type: "chart", id: "g1", chart: null },
    {
      type: "batch",
      ops: [
        { type: "lines", sheetId: a, dim: "row", at: 0, count: 1 },
        { type: "cells", sheetId: a, cells: [["0,0", { v: "topo" }]] },
      ],
    },
  ];
  for (const op of ops) roundTrip(book, op);
});

test("sequência longa e aleatória volta ao início e refaz até o fim", () => {
  let seed = 42;
  const rnd = (n) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % n;
  };
  const { book: start } = sample();
  let book = start;
  const undo = [];
  let applied = 0;
  for (let i = 0; i < 600; i++) {
    const sheet = book.sheets[rnd(book.sheets.length)];
    const other = book.sheets[rnd(book.sheets.length)];
    const sheetId = sheet.id;
    const dim = rnd(2) ? "row" : "col";
    const r1 = rnd(12);
    const c1 = rnd(6);
    const make = [
      () => ({
        type: "cells",
        sheetId,
        cells: [[key(r1, c1), { v: rnd(100) }]],
      }),
      () => ({
        type: "cells",
        sheetId,
        cells: [
          [
            key(r1, c1),
            {
              v: null,
              f: `SUM(A1:C${1 + rnd(9)})+'${other.name.replace(/'/g, "''")}'!B${
                1 + rnd(9)
              }`,
            },
          ],
        ],
      }),
      () => ({ type: "cells", sheetId, cells: [[key(r1, c1), null]] }),
      () => ({ type: "lines", sheetId, dim, at: rnd(8), count: 1 + rnd(3) }),
      () => ({ type: "lines", sheetId, dim, at: rnd(8), count: -1 - rnd(3) }),
      () => ({ type: "sizes", sheetId, dim, sizes: [[rnd(9), rnd(90)]] }),
      () =>
        mergeOperation(
          sheet,
          { r1, c1, r2: r1 + rnd(3), c2: c1 + rnd(3) },
          ["all", "h", "v", "none"][rnd(4)]
        ),
      () => ({ type: "renameSheet", sheetId, name: `P'${rnd(50)}` }),
      () => ({ type: "moveSheet", sheetId, index: rnd(book.sheets.length) }),
      () => ({
        type: "addSheet",
        index: 0,
        sheet: newSheet(`N${i}`, { id: `n${i}` }),
      }),
      () => ({ type: "removeSheet", sheetId }),
      () => ({
        type: "chart",
        id: `c${rnd(4)}`,
        chart: null,
      }),
      () => {
        const id = `c${rnd(4)}`;
        return {
          type: "chart",
          id,
          chart: newChart(
            sheetId,
            "line",
            { r1: 0, c1: 0, r2: r1, c2: c1 },
            { id }
          ),
        };
      },
    ][rnd(13)]();
    let done;
    try {
      done = applyOperation(book, make);
    } catch (err) {
      if (err.name !== "SheetsOperationError") throw err;
      continue; // recusada pela regra (última página, nome repetido…)
    }
    applied += 1;
    undo.push({ inverse: done.inverse, before: book });
    book = done.book;
  }
  assert.ok(applied > 400, `aplicadas: ${applied}`);
  const end = book;
  const redo = [];
  while (undo.length) {
    const step = undo.pop();
    const back = revertOperation(book, step.inverse);
    assert.deepEqual(back.book, step.before);
    redo.push(back.inverse);
    book = back.book;
  }
  assert.deepEqual(book, start);
  while (redo.length) book = revertOperation(book, redo.pop()).book;
  assert.deepEqual(book, end);
});

test("inserir e excluir linhas ajusta fórmulas, mescla, congelamento e gráfico (C5)", () => {
  const { book, a } = sample();
  const more = applyOperation(book, {
    type: "lines",
    sheetId: a,
    dim: "row",
    at: 1,
    count: 2,
  }).book;
  const [first, second] = more.sheets;
  assert.equal(first.cells.get("5,1").f, "SUM(B4:B5)");
  assert.equal(second.cells.get("0,0").f, "Página1!B6*2");
  assert.deepEqual(first.merges, [{ r1: 8, c1: 0, r2: 9, c2: 2 }]);
  assert.deepEqual(first.rowH, { 4: 40 });
  assert.deepEqual(more.charts[0].data, { r1: 0, c1: 0, r2: 4, c2: 1 });

  const less = applyOperation(book, {
    type: "lines",
    sheetId: a,
    dim: "row",
    at: 0,
    count: -3,
  }).book;
  assert.equal(less.charts[0].data, null);
  assert.equal(less.sheets[0].cells.get("0,1").f, "SUM(#REF!)");
});

test("alterar outra página ajusta fórmula que cita nome com apóstrofo", () => {
  const { book, b } = sample();
  const next = applyOperation(book, {
    type: "lines",
    sheetId: b,
    dim: "row",
    at: 0,
    count: 1,
  }).book;
  assert.equal(next.sheets[0].cells.get("4,1").f, "'D''Água 2'!A2+B2");
  const renamed = applyOperation(book, {
    type: "renameSheet",
    sheetId: b,
    name: "Rio",
  }).book;
  assert.equal(renamed.sheets[0].cells.get("4,1").f, "Rio!A1+B2");
});

test("linha mantém a identidade depois de inserir, e a excluída não é reaproveitada", () => {
  const { book, a } = sample();
  const id = idAt(book.axes[a].rows, 4);
  const more = applyOperation(book, {
    type: "lines",
    sheetId: a,
    dim: "row",
    at: 2,
    count: 2,
  }).book;
  assert.equal(indexOfId(more.axes[a].rows, id), 6);
  assert.deepEqual(more.axes[a].rows.ids, [
    [1, 2],
    [1001, 1002],
    [3, 1000],
  ]);
  const less = applyOperation(more, {
    type: "lines",
    sheetId: a,
    dim: "row",
    at: 2,
    count: -1,
  }).book;
  assert.equal(indexOfId(less.axes[a].rows, 1001), -1);
  const again = applyOperation(less, {
    type: "lines",
    sheetId: a,
    dim: "row",
    at: 2,
    count: 1,
  }).book;
  assert.equal(idAt(again.axes[a].rows, 2), 1003);
});

test("mesclar guarda só o primeiro valor e mantém os estilos", () => {
  const { book } = sample();
  const op = mergeOperation(
    book.sheets[0],
    { r1: 0, c1: 0, r2: 1, c2: 1 },
    "all"
  );
  const sheet = applyOperation(book, op).book.sheets[0];
  assert.equal(sheet.cells.get("0,0").v, "Mês");
  assert.deepEqual(sheet.cells.get("0,1"), { v: null, s: { b: true } });
  assert.equal(sheet.cells.get("1,1"), undefined);
});

test("somente leitura recusa toda operação, inclusive desfazer", () => {
  const { book, a } = sample();
  const op = { type: "cells", sheetId: a, cells: [["0,0", { v: 1 }]] };
  const { inverse } = applyOperation(book, op);
  assert.throws(
    () => applyOperation(book, op, { readOnly: true }),
    /somente para leitura/
  );
  assert.throws(
    () => revertOperation(book, inverse, { readOnly: true }),
    /somente para leitura/
  );
});

test("recusa o que está fora das regras", () => {
  const { book, a, b } = sample();
  const cell = (value, at = "0,0") => ({
    type: "cells",
    sheetId: a,
    cells: [[at, value]],
  });
  const bad = [
    cell({ v: 1, link: "javascript:alert(1)" }),
    cell({ v: Number.NaN }),
    cell({ v: 1 }, "1000,0"),
    cell({ v: 1 }, "__proto__"),
    cell({ v: 1, s: { color: "url(x)" } }),
    cell({ v: 1, s: { font: "x;} body{" } }),
    { type: "constructor" },
    { type: "lines", sheetId: a, dim: "row", at: 0, count: -1000 },
    { type: "lines", sheetId: a, dim: "row", at: 0, count: LIMITS.rows },
    { type: "renameSheet", sheetId: a, name: "d'água 2" },
    {
      type: "merges",
      sheetId: a,
      merges: [
        { r1: 0, c1: 0, r2: 1, c2: 1 },
        { r1: 1, c1: 1, r2: 2, c2: 2 },
      ],
    },
    { type: "cells", sheetId: "nao-existe", cells: [] },
    {
      type: "batch",
      ops: [
        { type: "sheetProps", sheetId: a, props: { hidden: true } },
        { type: "sheetProps", sheetId: b, props: { hidden: true } },
      ],
    },
  ];
  for (const op of bad)
    assert.throws(
      () => applyOperation(book, op),
      { name: "SheetsOperationError" },
      JSON.stringify(op)
    );
});

test("limite de células barra o crescimento, mas não a limpeza nem o desfazer", () => {
  let { book, a } = sample();
  const cells = [];
  for (let r = 0; r < 1000; r++)
    for (let c = 0; c < 26; c++) cells.push([key(r, c), { v: 1 }]);
  const sheet = (id) => ({
    ...newSheet(id, { id }),
    cells: Cells.from(cells),
  });
  for (const id of ["x1", "x2", "x3"])
    book = applyOperation(book, { type: "addSheet", sheet: sheet(id) }).book;
  assert.throws(
    () => applyOperation(book, { type: "addSheet", sheet: sheet("x4") }),
    /limite de 100\.000/
  );
  assert.equal(countCells(book), 78_010);
  // Pasta que já abriu acima do limite
  const big = { ...book, sheets: [...book.sheets, sheet("x4")] };
  const cleared = applyOperation(big, {
    type: "cells",
    sheetId: "x1",
    cells: [["0,0", null]],
  });
  assert.deepEqual(revertOperation(cleared.book, cleared.inverse).book, big);
  assert.throws(
    () =>
      applyOperation(big, {
        type: "cells",
        sheetId: a,
        cells: [["50,0", { v: 1 }]],
      }),
    /limite/
  );
});

test("gráfico respeita linha de nomes e coluna de categorias", () => {
  const { book } = sample();
  const read = (extra) =>
    readChartData(
      { ...book.charts[0], ...extra },
      book.sheets[0],
      0,
      createEngine(book)
    );
  let data = read({});
  assert.deepEqual(data.categories, ["Jan", "Fev"]);
  assert.deepEqual(data.series, [
    { name: "Valor", values: [10, 20], index: 0 },
  ]);
  data = read({ hasHeader: false });
  assert.deepEqual(data.series[0].values, [null, 10, 20]);
  assert.deepEqual(data.categories, ["Mês", "Jan", "Fev"]);
  data = read({ hasCategories: false });
  assert.deepEqual(
    data.series.map((s) => s.name),
    ["Mês", "Valor"]
  );
  data = read({ byRow: true });
  assert.deepEqual(
    data.series.map((s) => [s.name, s.values]),
    [
      ["Jan", [10]],
      ["Fev", [20]],
    ]
  );
  assert.deepEqual(data.categories, ["Valor"]);
  const numbers = {
    cells: Cells.from({
      "0,0": { v: "x" },
      "0,1": { v: "y" },
      "1,0": { v: 1 },
      "1,1": { v: 5 },
    }),
  };
  const xy = readChartData(
    { type: "scatter", data: { r1: 0, c1: 0, r2: 1, c2: 1 } },
    numbers,
    0,
    null
  );
  assert.deepEqual(xy.xValues, [1]);
  assert.deepEqual(xy.series, [{ name: "y", values: [5], index: 0 }]);
});
