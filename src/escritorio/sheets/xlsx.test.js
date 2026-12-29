import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";
import { newChart } from "./charts.js";
import { Err, createEngine } from "./formulas.js";
import {
  buildSheetsPayload,
  readSheetsContent,
} from "./sheetsDocument.logic.js";
import { excelFormula, exportXlsx } from "./xlsxExport.js";
import { importXlsx } from "./xlsxImport.js";

if (!global.DOMParser) global.DOMParser = DOMParser;

const FILE = {
  type: "msheet",
  schemaVersion: 4,
  styles: [
    {
      b: true,
      bg: "#ffee00",
      color: "#112233",
      ha: "center",
      bd: { b: { style: "double", color: "#ff0000" } },
    },
    { fmt: '"R$" #,##0.00' },
    { fmt: "dd/mm/yyyy" },
    { wrap: true, va: "top", size: 14, font: "Calibri", rot: 45, indent: 2 },
  ],
  sheets: [
    {
      id: "a",
      name: "Vendas",
      rows: 1000,
      cols: 26,
      cells: {
        "0,0": { v: "Mês", s: 0 },
        "0,1": { v: "Total", s: 0 },
        "0,2": { v: "Meta", s: 0 },
        "1,0": { v: "Jan" },
        "1,1": { v: 10.5, s: 1 },
        "1,2": { v: 12 },
        "2,0": { v: "Fev" },
        "2,1": { v: 20, s: 1 },
        "2,2": { v: 18 },
        "3,1": { v: 30.5, f: "SUM(B2:B3)", s: 1 },
        "4,0": { v: 45_000.25, s: 2 },
        "4,1": { v: true },
        "4,2": { v: new Err("#DIV/0!"), f: "1/0" },
        "5,0": { v: "00123", s: 3 },
        "5,1": { v: "gEdition", link: "https://gedition.com.br/a?b=1&c=2" },
        "5,2": { v: "x", f: 'IFS(B2>1,"x")' },
      },
      merges: [{ r1: 7, c1: 0, r2: 8, c2: 1 }],
      colW: { 0: 150, 3: 0 },
      rowH: { 0: 40, 9: 0 },
      frozen: { rows: 1, cols: 1 },
      gridlines: false,
      color: "#00aa88",
    },
    {
      id: "b",
      name: "Página com um nome realmente comprido 1",
      rows: 1000,
      cols: 26,
      cells: { "0,0": { v: 10.5, f: "Vendas!B2" } },
    },
    {
      id: "c",
      name: "Página com um nome realmente comprido 2",
      rows: 1000,
      cols: 26,
      hidden: true,
      cells: {
        "0,0": { v: 1, f: "'Página com um nome realmente comprido 1'!A1" },
      },
    },
  ],
  charts: [
    newChart(
      "a",
      "column",
      { r1: 0, c1: 0, r2: 2, c2: 2 },
      {
        id: "g1",
        title: "Vendas & metas",
        yTitle: "R$",
        showValues: true,
        colorOverrides: { 1: "#00ff00" },
      }
    ),
    newChart(
      "a",
      "combo",
      { r1: 0, c1: 0, r2: 2, c2: 2 },
      {
        id: "g2",
        comboTypes: { 0: "column", 1: "line" },
        secondary: [1],
      }
    ),
    newChart(
      "a",
      "scatter",
      { r1: 1, c1: 1, r2: 2, c2: 2 },
      {
        id: "g3",
        hasHeader: false,
      }
    ),
    newChart(
      "a",
      "bar",
      { r1: 0, c1: 0, r2: 2, c2: 2 },
      {
        id: "g4",
        byRow: true,
        stacked: true,
      }
    ),
    newChart("a", "doughnut", { r1: 0, c1: 0, r2: 2, c2: 1 }, { id: "g5" }),
  ],
};
const save = async (file = FILE) => (await exportXlsx(file)).arrayBuffer();
const reopen = async (buffer) => {
  const raw = await importXlsx(buffer);
  return { raw, ...readSheetsContent(raw) };
};

test("salvar em .xlsx e abrir de novo mantém conteúdo, estilo e tamanhos", async () => {
  const { raw, book, readOnly, notices } = await reopen(await save());
  assert.equal(readOnly, false, JSON.stringify(notices));
  assert.deepEqual(raw.losses, []);
  const before = readSheetsContent(FILE).book.sheets[0];
  const [after] = book.sheets;
  for (const [k, cell] of before.cells)
    assert.deepEqual(after.cells.get(k), cell, k);
  assert.equal(after.cells.size, before.cells.size);
  assert.deepEqual(after.merges, before.merges);
  assert.deepEqual(after.frozen, before.frozen);
  assert.equal(after.gridlines, false);
  assert.equal(after.color, "#00aa88");
  assert.equal(after.colW[0], 150);
  assert.equal(after.colW[1], undefined);
  assert.equal(after.colW[3], 0);
  assert.equal(after.rowH[0], 40);
  assert.equal(after.rowH[9], 0);
  assert.equal(book.sheets[2].hidden, true);
});

test("nomes longos cabem no Excel, sem repetir, e as fórmulas acompanham", async () => {
  const { book } = await reopen(await save());
  const names = book.sheets.map((s) => s.name);
  assert.ok(names.every((n) => n.length <= 31));
  assert.equal(new Set(names).size, 3);
  assert.equal(book.sheets[2].cells.get("0,0").f, `'${names[1]}'!A1`);
});

test("gráficos voltam iguais e sem acumular", async () => {
  const once = await reopen(await save());
  assert.equal(once.raw.charts.length, FILE.charts.length);
  FILE.charts.forEach((chart, i) => {
    const now = once.book.charts[i];
    for (const name of [
      "type",
      "data",
      "title",
      "yTitle",
      "hasHeader",
      "byRow",
      "stacked",
      "showValues",
      "secondary",
      "x",
      "y",
      "w",
      "h",
    ])
      assert.deepEqual(now[name], chart[name], `${chart.id} ${name}`);
  });
  assert.equal(once.book.charts[0].colorOverrides[1], "#00ff00");
  const twice = await reopen(await save(buildSheetsPayload(once.book)));
  assert.deepEqual(twice.raw.charts, once.raw.charts);
  assert.deepEqual(twice.raw.sheets, once.raw.sheets);
});

test("o mesmo arquivo gera sempre o mesmo conteúdo", async () => {
  const buffer = await save();
  assert.deepEqual(await importXlsx(buffer), await importXlsx(buffer));
});

test("funções novas levam o prefixo do Excel, menos dentro de texto", () => {
  assert.equal(
    excelFormula('IFS(A1>1,"IFS(",TRUE,XLOOKUP(1,A:A,B:B))+SUM(1)'),
    '_xlfn.IFS(A1>1,"IFS(",TRUE,_xlfn.XLOOKUP(1,A:A,B:B))+SUM(1)'
  );
});

test("lista o que se perde ao salvar um arquivo feito no Excel", async () => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Dados");
  ws.getCell("A1").value = {
    richText: [{ font: { bold: true }, text: "a" }, { text: "b" }],
  };
  ws.getCell("A2").value = 5;
  ws.getCell("A2").note = "conferir";
  ws.getCell("A3").dataValidation = { type: "list", formulae: ['"a,b"'] };
  ws.autoFilter = "A1:A3";
  ws.addConditionalFormatting({
    ref: "A2",
    rules: [
      {
        type: "expression",
        formulae: ["A2>1"],
        style: { font: { bold: true } },
      },
    ],
  });
  wb.definedNames.add("Dados!$A$2", "taxa");
  wb
    .addWorksheet("Muito oculta", { state: "veryHidden" })
    .getCell("A1").value = 1;
  const { raw, book, readOnly } = await reopen(await wb.xlsx.writeBuffer());
  assert.equal(readOnly, false);
  assert.equal(book.sheets[0].cells.get("0,0").v, "ab");
  assert.equal(book.sheets[1].hidden, true);
  const text = raw.losses.join("|");
  for (const part of [
    "condicional",
    "Nomes definidos",
    "mais de um estilo",
    "ocultas por macro",
  ])
    assert.match(text, new RegExp(part));
  // Lista suspensa e filtro simples o editor mantém
  assert.doesNotMatch(text, /Validação|filtro|Comentários/i);
  assert.deepEqual(book.sheets[0].filter.range, { r1: 0, c1: 0, r2: 2, c2: 0 });
  assert.equal(book.sheets[0].rules[0].items.length, 2);
});

test("célula demais abre só para leitura; arquivo estragado não abre", async () => {
  const cells = {};
  for (let i = 0; i < 100_010; i++)
    cells[`${Math.floor(i / 20)},${i % 20}`] = { v: i };
  const big = await save({
    type: "msheet",
    schemaVersion: 4,
    styles: [],
    sheets: [{ id: "a", name: "G", rows: 6000, cols: 26, cells }],
    charts: [],
  });
  const { readOnly, notices } = await reopen(big);
  assert.equal(readOnly, true);
  assert.match(notices[0].message, /100\.000 células/);
  await assert.rejects(importXlsx(new TextEncoder().encode("nada").buffer));
  const zip = new JSZip();
  zip.file("a.txt", "a");
  await assert.rejects(
    importXlsx(await zip.generateAsync({ type: "arraybuffer" }))
  );
});

test("fórmula de várias células vai e volta sem travar o próprio resultado", async () => {
  const cell = (f) => ({ v: null, f });
  const cells = {
    "0,0": { v: "Ana" },
    "1,0": { v: "Bia" },
    "2,0": { v: "Ana" },
    "0,2": cell("UNIQUE(A1:A3)"),
    "0,4": cell('SUMPRODUCT((A1:A3="Ana")*1)'),
    "0,5": cell("LET(x,2,LAMBDA(n,n*x)(4))"),
    "0,6": cell("SUM(A1:A3)"),
  };
  const page = { id: "p", name: "P", rows: 100, cols: 26, cells };
  const blob = await exportXlsx({
    type: "msheet",
    schemaVersion: 4,
    styles: [],
    sheets: [page],
    charts: [],
  });
  const buffer = await blob.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const xml = await zip.file("xl/worksheets/sheet1.xml").async("string");
  assert.match(
    xml,
    /<c r="C1"[^>]* cm="1"[^>]*><f t="array" ref="C1:C2">_xlfn\.UNIQUE\(A1:A3\)/
  );
  assert.match(xml, /<c r="E1"[^>]* cm="1"/);
  assert.doesNotMatch(xml, /<c r="G1"[^>]* cm="1"/);
  assert.match(
    xml,
    /_xlfn\.LET\(_xlpm\.x,2,_xlfn\.LAMBDA\(_xlpm\.n,_xlpm\.n\*_xlpm\.x\)/
  );
  assert.ok(zip.file("xl/metadata.xml"));

  const back = await importXlsx(buffer);
  assert.deepEqual(back.losses, []);
  const got = back.sheets[0].cells;
  assert.equal(got["0,2"].f, "UNIQUE(A1:A3)");
  assert.equal(got["1,2"]?.v ?? null, null);
  assert.equal(got["0,5"].f, "LET(x,2,LAMBDA(n,n*x)(4))");
  assert.equal(got["0,5"].v, 8);
  const engine = createEngine(readSheetsContent(back).book);
  assert.equal(engine.value(0, 1, 2), "Bia");
  assert.equal(engine.value(0, 0, 4), 2);
});
