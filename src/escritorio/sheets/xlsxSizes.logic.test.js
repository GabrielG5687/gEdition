import test from "node:test";
import assert from "node:assert/strict";
import { DOMParser } from "@xmldom/xmldom";
import JSZip from "jszip";
import { newWorkbook } from "./model.js";
import { applyOperation } from "./sheetsOperations.logic.js";
import { cellsOp } from "./sheetsEdit.logic.js";
import { buildSheetsPayload } from "./sheetsDocument.logic.js";
import { exportXlsx } from "./xlsxExport.js";
import { importXlsx } from "./xlsxImport.js";
import { pageSize } from "./xlsxSizes.js";

if (!global.DOMParser) global.DOMParser = DOMParser;
const lines = (book, dim, at, count) =>
  applyOperation(book, {
    type: "lines",
    sheetId: book.sheets[0].id,
    dim,
    at,
    count,
  }).book;
const save = async (book) =>
  (await exportXlsx(buildSheetsPayload(book))).arrayBuffer();
const sizeOf = async (buffer) => {
  const { rows, cols } = (await importXlsx(buffer)).sheets[0];
  return [rows, cols];
};

test("página maior ou menor reabre com o mesmo tamanho", async () => {
  let book = newWorkbook();
  book = applyOperation(book, {
    type: "renameSheet",
    sheetId: book.sheets[0].id,
    name: "Preços & <metas>",
  }).book;
  const big = lines(lines(book, "row", 1000, 1500), "col", 26, 40);
  assert.deepEqual(await sizeOf(await save(big)), [2500, 66]);
  assert.deepEqual(
    await sizeOf(await save(lines(book, "row", 100, -900))),
    [100, 26]
  );
});

test("conteúdo perto do fim não faz a página crescer a cada salvamento", async () => {
  const book = newWorkbook();
  const full = applyOperation(
    book,
    cellsOp(book.sheets[0], [["999,25", { v: 1 }]])
  ).book;
  assert.deepEqual(await sizeOf(await save(full)), [1000, 26]);
});

test("página do tamanho padrão não ganha propriedade no arquivo", async () => {
  const zip = await JSZip.loadAsync(await save(newWorkbook()));
  assert.equal(zip.file("docProps/custom.xml"), null);
});

test("arquivo que cresceu no Excel não corta o conteúdo", () => {
  const saved = { rows: 100, cols: 26 };
  assert.deepEqual(pageSize(saved, 3000, 10), { rows: 3050, cols: 26 });
  assert.deepEqual(pageSize(undefined, -1, -1), { rows: 1000, cols: 26 });
});
