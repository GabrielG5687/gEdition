import test from "node:test";
import assert from "node:assert/strict";
import { Cells } from "./sheetsCells.logic.js";
import { newChart } from "./charts.js";
import { Err, createEngine } from "./formulas.js";
import { newWorkbook } from "./model.js";
import { applyOperation } from "./sheetsOperations.logic.js";
import {
  SheetsFormatError,
  buildSheetsPayload,
  readSheetsContent,
} from "./sheetsDocument.logic.js";

const json = (value) => JSON.parse(JSON.stringify(value));

function sample() {
  let book = newWorkbook();
  const sheetId = book.sheets[0].id;
  const style = { b: true, fmt: "#,##0.00" };
  const ops = [
    {
      type: "cells",
      sheetId,
      cells: [
        ["0,0", { v: 10, s: style }],
        ["1,0", { v: 20, f: "A1*2", s: { ...style } }],
        ["2,0", { v: new Err("#N/D") }],
        ["3,0", { v: "00123", link: "https://exemplo.com/a?b=1" }],
        [
          "4,0",
          { v: false, s: { bd: { t: { style: "thin", color: "#000000" } } } },
        ],
      ],
    },
    { type: "lines", sheetId, dim: "row", at: 2, count: 2 },
    { type: "merges", sheetId, merges: [{ r1: 9, c1: 0, r2: 9, c2: 3 }] },
    {
      type: "sizes",
      sheetId,
      dim: "col",
      sizes: [
        [1, 180],
        [2, 0],
      ],
    },
    {
      type: "chart",
      id: "g1",
      chart: newChart(sheetId, "pie", null, { id: "g1" }),
    },
  ];
  for (const op of ops) book = applyOperation(book, op).book;
  return book;
}

test("ida e volta pelo JSON comum não perde nada", () => {
  const book = sample();
  const file = json(buildSheetsPayload(book));
  const read = readSheetsContent(file);
  assert.deepEqual(read, { book, readOnly: false, notices: [] });
  assert.deepEqual(json(buildSheetsPayload(read.book)), file);
});

test("estilo repetido aparece uma vez só no arquivo", () => {
  const file = json(buildSheetsPayload(sample()));
  assert.equal(file.schemaVersion, 4);
  assert.equal(file.styles.length, 2);
  assert.equal(file.sheets[0].cells["0,0"].s, 0);
  assert.equal(file.sheets[0].cells["1,0"].s, 0);
});

test("grava o último valor calculado das fórmulas", () => {
  const book = sample();
  const engine = createEngine(book);
  const file = buildSheetsPayload(
    {
      ...book,
      sheets: [
        {
          ...book.sheets[0],
          cells: Cells.from({
            "0,0": { v: 3 },
            "1,0": { v: null, f: "A1*2" },
          }),
        },
      ],
    },
    { calculate: (si, r, c) => (r === 1 ? 6 : engine.value(si, r, c)) }
  );
  assert.deepEqual(file.sheets[0].cells["1,0"], { v: 6, f: "A1*2" });
});

test("arquivo vazio ou recém-criado vira planilha em branco", () => {
  for (const raw of [
    null,
    undefined,
    {},
    { type: "msheet", schemaVersion: 3 },
  ]) {
    const { book, readOnly } = readSheetsContent(raw);
    assert.equal(book.sheets[0].name, "Página1");
    assert.equal(readOnly, false);
  }
});

test("abre a versão 3 do gEdition", () => {
  const { book, readOnly } = readSheetsContent({
    type: "msheet",
    schemaVersion: 3,
    title: "Antiga",
    sheets: [
      {
        id: "sh1",
        name: "Vendas",
        rows: 1000,
        cols: 26,
        cells: {
          "0,0": { v: { $err: "#N/D" }, s: { b: true, color: "#FF0000" } },
        },
        colW: { 0: 120 },
        rowH: {},
        merges: [],
        frozen: { rows: 1, cols: 0 },
        gridlines: true,
        color: null,
      },
    ],
    charts: [],
  });
  assert.equal(readOnly, false);
  assert.equal(book.sheets[0].cells.get("0,0").v.code, "#N/D");
  assert.deepEqual(book.sheets[0].cells.get("0,0").s, {
    b: true,
    color: "#FF0000",
  });
  assert.deepEqual(book.axes.sh1.rows.ids, [[1, 1000]]);
});

test("abre a versão 2, com zero à esquerda e texto entre aspas intactos", () => {
  const { book, readOnly } = readSheetsContent({
    schemaVersion: 2,
    sheets: [
      {
        name: "A",
        grid: [
          ["1.5", "00123"],
          ["", '=SE(A1>1;"a;b";SOMA(A1;2))'],
        ],
        cached: { "1,1": "a;b" },
      },
    ],
  });
  assert.equal(readOnly, false);
  assert.equal(book.sheets[0].cells.get("0,0").v, 1.5);
  assert.equal(book.sheets[0].cells.get("0,1").v, "00123");
  assert.deepEqual(book.sheets[0].cells.get("1,1"), {
    v: "a;b",
    f: 'IF(A1>1,"a;b",SUM(A1,2))',
  });
});

test("arquivo danificado é recusado, nunca vira planilha em branco", () => {
  const bad = [
    "texto",
    [],
    { type: "mdoc" },
    { qualquer: 1 },
    { type: "msheet", schemaVersion: "x" },
    { type: "msheet", schemaVersion: 9 },
    { sheets: [] },
    { sheets: "x" },
    { sheets: [null] },
    { sheets: [{ name: "A", cells: [] }] },
    { sheets: [{ name: "A", grid: "x" }] },
  ];
  for (const raw of bad)
    assert.throws(
      () => readSheetsContent(raw),
      SheetsFormatError,
      JSON.stringify(raw)
    );
});

test("versão mais nova abre só para leitura", () => {
  const file = json(buildSheetsPayload(sample()));
  const read = readSheetsContent({ ...file, schemaVersion: 5, novidade: 1 });
  assert.equal(read.readOnly, true);
  assert.deepEqual(
    read.notices.map((n) => n.code),
    ["newer"]
  );
});

test("parte não entendida abre só para leitura e avisa", () => {
  const cases = [
    (f) => {
      f.sheets[0].cells["x"] = { v: 1 };
    },
    (f) => {
      f.sheets[0].cells["0,0"].s = 99;
    },
    (f) => {
      f.sheets[0].cells["0,0"].nota = "oi";
    },
    (f) => {
      f.sheets[0].cells["0,0"].v = { a: 1 };
    },
    (f) => {
      f.styles[0].color = "url(http://x)";
    },
    (f) => {
      f.sheets[0].filtro = {};
    },
    (f) => {
      f.charts[0].sheetId = "sumiu";
    },
    (f) => {
      f.sheets.push({ ...f.sheets[0] });
    },
  ];
  for (const change of cases) {
    const file = json(buildSheetsPayload(sample()));
    change(file);
    const read = readSheetsContent(file);
    assert.equal(read.readOnly, true, String(change));
    assert.equal(read.notices[0].code, "partial");
  }
});

test("link perigoso sai, com aviso, e o arquivo continua editável", () => {
  const file = json(buildSheetsPayload(sample()));
  file.sheets[0].cells["0,0"].link = "javascript:alert(1)";
  const read = readSheetsContent(file);
  assert.equal(read.readOnly, false);
  assert.equal(read.book.sheets[0].cells.get("0,0").link, undefined);
  assert.deepEqual(
    read.notices.map((n) => n.code),
    ["links"]
  );
});

test("célula além do tamanho gravado faz a página crescer, sem cortar", () => {
  const { book, readOnly } = readSheetsContent({
    sheets: [{ name: "A", rows: 10, cols: 5, cells: { "49,30": { v: 1 } } }],
  });
  assert.equal(readOnly, false);
  assert.equal(book.sheets[0].rows, 50);
  assert.equal(book.sheets[0].cols, 31);
});

test("identidade que não combina com a página é refeita", () => {
  const file = json(buildSheetsPayload(sample()));
  const id = file.sheets[0].id;
  file.axes[id].rows = {
    ids: [
      [1, 5],
      [3, 9],
    ],
    next: 2,
  };
  assert.deepEqual(readSheetsContent(file).book.axes[id].rows, {
    ids: [[1, 1002]],
    next: 1003,
  });
});
