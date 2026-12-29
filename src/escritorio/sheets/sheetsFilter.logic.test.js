import test from "node:test";
import assert from "node:assert/strict";
import * as Y from "yjs";
import { createEngine } from "./formulas.js";
import { newWorkbook } from "./model.js";
import { Cells } from "./sheetsCells.logic.js";
import { createSharedBook } from "./sheetsCollab.logic.js";
import {
  buildSheetsPayload,
  readSheetsContent,
} from "./sheetsDocument.logic.js";
import {
  applyFilter,
  columnReader,
  columnValues,
  dataRegion,
  filterSummary,
  filteredRows,
  meets,
  onlyVisible,
  visibleSpans,
} from "./sheetsFilter.logic.js";
import { applyOperation, revertOperation } from "./sheetsOperations.logic.js";

const TABLE = [
  ["Item", "Área", "Valor"],
  ["Mesa", "RH", 10],
  ["Cadeira", "TI", 20],
  ["Lápis", "RH", 30],
  ["Monitor", "TI", 40],
  ["Régua", null, 50],
];
function bookOf(rows = TABLE) {
  const book = newWorkbook();
  const cells = [];
  rows.forEach((row, r) =>
    row.forEach((v, c) => v != null && cells.push([`${r},${c}`, { v }]))
  );
  book.sheets[0] = { ...book.sheets[0], cells: Cells.from(cells) };
  return book;
}
const read = (sheet) => columnReader(sheet, () => null);
const setFilter = (book, filter) =>
  applyOperation(book, {
    type: "sheetProps",
    sheetId: "pagina1",
    props: { filter },
  });
function filtered(book, columns) {
  const [sheet] = book.sheets;
  const range = dataRegion(sheet, 2, 1);
  return setFilter(
    book,
    applyFilter(sheet, { range, columns, hidden: [] }, read(sheet))
  ).book;
}
const byArea = (book = bookOf()) => filtered(book, { 1: { only: ["TI"] } });

test("o intervalo do filtro é o bloco de dados em volta da célula", () => {
  const [sheet] = bookOf().sheets;
  assert.deepEqual(dataRegion(sheet, 3, 1), { r1: 0, c1: 0, r2: 5, c2: 2 });
});

test("valores da coluna: contados, em ordem e com vazias no fim", () => {
  const [sheet] = bookOf().sheets;
  const range = dataRegion(sheet, 0, 0);
  assert.deepEqual(
    columnValues(range, 1, read(sheet)).map((v) => [v.text, v.count]),
    [
      ["RH", 2],
      ["TI", 2],
      ["", 1],
    ]
  );
});

test("esconde o que não foi escolhido e soma as regras das colunas", () => {
  const [sheet] = byArea().sheets;
  assert.deepEqual([...filteredRows(sheet)], [1, 3, 5]);
  assert.equal(filterSummary(sheet), "Filtro: 2 de 5 linhas");
  const [both] = filtered(bookOf(), {
    1: { only: ["TI"] },
    2: { cond: { type: "gt", a: 25 } },
  }).sheets;
  assert.deepEqual([...filteredRows(both)], [1, 2, 3, 5]);
});

test("condições de texto e de número", () => {
  assert.equal(meets({ type: "contains", a: "ME" }, "Mesa", "Mesa"), true);
  assert.equal(meets({ type: "notContains", a: "x" }, null, ""), true);
  assert.equal(meets({ type: "between", a: 5, b: 1 }, 3, "3"), true);
  assert.equal(meets({ type: "notBetween", a: 1, b: 5 }, 3, "3"), false);
  assert.equal(meets({ type: "lt", a: 5 }, null, ""), false);
  assert.equal(meets({ type: "empty" }, null, ""), true);
});

test("alcança as linhas digitadas logo abaixo", () => {
  const book = applyOperation(byArea(), {
    type: "cells",
    sheetId: "pagina1",
    cells: [
      ["6,0", { v: "Clipe" }],
      ["6,1", { v: "RH" }],
    ],
  }).book;
  const [sheet] = book.sheets;
  const next = applyFilter(sheet, sheet.filter, read(sheet));
  assert.equal(next.range.r2, 6);
  assert.deepEqual(next.hidden.at(-1), [5, 6]);
});

test("operações não alcançam linha filtrada", () => {
  const [sheet] = byArea().sheets;
  const op = {
    type: "cells",
    cells: [
      ["1,0", null],
      ["2,0", null],
    ],
  };
  assert.deepEqual(onlyVisible(sheet, op).cells, [["2,0", null]]);
  assert.deepEqual(visibleSpans(sheet, 1, 5), [
    [2, 2],
    [4, 4],
  ]);
});

test("SUBTOTAL pula as linhas filtradas e volta quando o filtro sai", () => {
  const base = applyOperation(bookOf(), {
    type: "cells",
    sheetId: "pagina1",
    cells: [
      ["0,5", { v: null, f: "SUBTOTAL(9,C2:C6)" }],
      ["1,5", { v: null, f: "SUM(C2:C6)" }],
    ],
  }).book;
  const engine = createEngine(base);
  assert.equal(engine.value(0, 0, 5), 150);
  const some = engine.update(byArea(base));
  assert.equal(some.value(0, 0, 5), 60);
  assert.equal(some.value(0, 1, 5), 150);
  assert.equal(some.update(base).value(0, 0, 5), 150);
});

test("linhas e colunas inseridas ou excluídas: o filtro acompanha e desfaz igual", () => {
  const book = byArea();
  const cases = [
    [
      "row",
      0,
      2,
      { r1: 2, r2: 7 },
      [
        [3, 3],
        [5, 5],
        [7, 7],
      ],
    ],
    [
      "row",
      2,
      1,
      { r1: 0, r2: 6 },
      [
        [1, 1],
        [4, 4],
        [6, 6],
      ],
    ],
    [
      "row",
      1,
      -2,
      { r1: 0, r2: 3 },
      [
        [1, 1],
        [3, 3],
      ],
    ],
    [
      "col",
      0,
      1,
      { c1: 1, c2: 3 },
      [
        [1, 1],
        [3, 3],
        [5, 5],
      ],
    ],
  ];
  for (const [dim, at, count, range, hidden] of cases) {
    const done = applyOperation(book, {
      type: "lines",
      sheetId: "pagina1",
      dim,
      at,
      count,
    });
    const { filter } = done.book.sheets[0];
    assert.deepEqual({ ...filter.range, ...range }, filter.range);
    assert.deepEqual(filter.hidden, hidden);
    assert.deepEqual(revertOperation(done.book, done.inverse).book, book);
  }
  const header = applyOperation(book, {
    type: "lines",
    sheetId: "pagina1",
    dim: "row",
    at: 0,
    count: -1,
  });
  assert.equal("filter" in header.book.sheets[0], false);
  assert.deepEqual(revertOperation(header.book, header.inverse).book, book);
  const column = applyOperation(book, {
    type: "lines",
    sheetId: "pagina1",
    dim: "col",
    at: 1,
    count: -1,
  }).book.sheets[0].filter;
  assert.deepEqual([column.columns, column.hidden], [{}, []]);
});

test("grava e lê o filtro; tirar o filtro não deixa rastro", () => {
  const book = byArea();
  const back = readSheetsContent(
    JSON.parse(JSON.stringify(buildSheetsPayload(book)))
  );
  assert.equal(back.readOnly, false);
  assert.deepEqual(back.book.sheets[0].filter, book.sheets[0].filter);
  assert.equal("filter" in setFilter(book, null).book.sheets[0], false);
  assert.throws(() =>
    setFilter(book, { range: { r1: 0, c1: 0, r2: 1e7, c2: 1 }, columns: {} })
  );
});

test("em conjunto: um filtra enquanto o outro insere linha", () => {
  const file = buildSheetsPayload(bookOf());
  const people = [0, 1].map(() => {
    const ydoc = new Y.Doc();
    const me = { ydoc, out: [] };
    me.shared = createSharedBook({
      ydoc,
      base: readSheetsContent(structuredClone(file)).book,
      onBook: (book) => {
        me.book = book;
      },
    });
    return me;
  });
  const [a, b] = people;
  const sync = () => {
    Y.applyUpdate(b.ydoc, Y.encodeStateAsUpdate(a.ydoc), "net");
    Y.applyUpdate(a.ydoc, Y.encodeStateAsUpdate(b.ydoc), "net");
  };
  a.shared.seed();
  sync();
  a.book = a.shared.open();
  b.book = b.shared.open();
  a.book = byArea(a.book);
  a.shared.write(a.book);
  b.book = applyOperation(b.book, {
    type: "lines",
    sheetId: "pagina1",
    dim: "row",
    at: 1,
    count: 1,
  }).book;
  b.shared.write(b.book);
  sync();
  for (const me of people) {
    const { filter } = me.book.sheets[0];
    assert.equal(filter.range.r2, 6);
    assert.deepEqual(filter.hidden, [
      [2, 2],
      [4, 4],
      [6, 6],
    ]);
  }
  a.shared.travel("undo");
  sync();
  assert.equal(b.book.sheets[0].filter, undefined);
});
