import test from "node:test";
import assert from "node:assert/strict";
import { createEngine } from "./formulas.js";
import { newWorkbook, parseRange } from "./model.js";
import { Cells } from "./sheetsCells.logic.js";
import {
  buildSheetsPayload,
  readSheetsContent,
} from "./sheetsDocument.logic.js";
import { applyOperation, revertOperation } from "./sheetsOperations.logic.js";
import { TABLES, isFree, tableOp, tableRange } from "./sheetsTables.logic.js";

const ids = () => {
  let n = 0;
  return () => {
    n += 1;
    return `dv${n}`;
  };
};

test("toda tabela entra, abre de novo, não mostra erro vazia e desfaz", () => {
  assert.equal(new Set(TABLES.map((t) => t.id)).size, TABLES.length);
  for (const table of TABLES) {
    const book = newWorkbook();
    const [sheet] = book.sheets;
    const done = applyOperation(book, tableOp(sheet, 2, 1, table, ids()));
    const [page] = done.book.sheets;
    const range = tableRange(table, 2, 1);
    assert.deepEqual(page.filter.range, range);
    assert.equal(
      page.rules?.length ?? 0,
      table.columns.filter((c) => c.items).length
    );
    const engine = createEngine(done.book);
    for (let r = range.r1 + 1; r <= range.r2; r++)
      for (let c = range.c1; c <= range.c2; c++)
        assert.ok(
          [null, ""].includes(engine.value(0, r, c) ?? null),
          `${table.id} ${r},${c}`
        );
    for (const { f, title } of table.columns)
      for (const [, name] of (f || "").matchAll(/\{([^}]+)\}/g))
        assert.ok(
          table.columns.some((c) => c.title === name),
          `${title}: ${name}`
        );
    const read = readSheetsContent(
      JSON.parse(JSON.stringify(buildSheetsPayload(done.book)))
    );
    assert.deepEqual(read.notices, []);
    assert.equal(isFree(page, range), false);
    const back = revertOperation(done.book, done.inverse).book.sheets[0];
    assert.equal(back.cells.size, 0);
    assert.equal(back.filter ?? null, null);
    assert.equal(back.rules ?? null, null);
  }
});

test("colunas de pessoa sempre em Nome, Cargo, Setor", () => {
  for (const { columns } of TABLES) {
    const at = columns.findIndex((c) => c.title === "Nome");
    if (at >= 0)
      assert.deepEqual(
        columns.slice(at, at + 3).map((c) => c.title),
        ["Nome", "Cargo", "Setor"]
      );
  }
});

test("as contas do estoque usam a linha certa", () => {
  const book = newWorkbook();
  const table = TABLES.find((t) => t.id === "estoque");
  let next = applyOperation(
    book,
    tableOp(book.sheets[0], 0, 0, table, ids())
  ).book;
  next = applyOperation(next, {
    type: "cells",
    sheetId: "pagina1",
    cells: [
      ["3,3", { v: 2 }],
      ["3,4", { v: 5 }],
      ["3,5", { v: 10 }],
    ],
  }).book;
  const engine = createEngine(next);
  assert.equal(engine.value(0, 3, 6), 20);
  assert.equal(engine.value(0, 3, 7), "Repor");
  assert.equal(engine.value(0, 4, 7), "");
});

test("lugar ocupado, e página que precisa crescer ou já tem filtro", () => {
  const book = newWorkbook();
  const [sheet] = book.sheets;
  const [table] = TABLES;
  const range = tableRange(table, 0, 0);
  assert.equal(isFree(sheet, range), true);
  for (const extra of [
    { cells: Cells.from({ "10,6": { v: 0 } }) },
    { merges: [parseRange("G11:H12")] },
    { filter: { range: parseRange("A5:A9"), columns: {}, hidden: [] } },
  ])
    assert.equal(isFree({ ...sheet, ...extra }, range), false);
  const filter = { range: parseRange("A5:A9"), columns: {}, hidden: [] };
  book.sheets[0] = { ...sheet, filter };
  const page = applyOperation(
    book,
    tableOp(book.sheets[0], 995, 24, table, ids())
  ).book.sheets[0];
  assert.equal(page.rows, 1006);
  assert.equal(page.cols, 31);
  assert.deepEqual(page.filter, filter);
});
