import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";
import { newChart } from "./charts.js";
import { newWorkbook, parseRange } from "./model.js";
import { Cells } from "./sheetsCells.logic.js";
import {
  buildSheetsPayload,
  readSheetsContent,
} from "./sheetsDocument.logic.js";
import { exportXlsx } from "./xlsxExport.js";
import { importXlsx } from "./xlsxImport.js";
import { guidOf } from "./xlsxMarks.js";

if (!global.DOMParser) global.DOMParser = DOMParser;

const ID = (n) => `0000000${n}-0000-4000-8000-000000000000`;
const TIME = Date.UTC(2026, 11, 24, 12, 30, 5, 120);
const entry = (n, text, extra) => ({
  id: ID(n),
  author: "Ana & Bia",
  authorId: 7,
  createdAt: TIME + n,
  text,
  ...extra,
});
const page = (extra) => {
  const book = newWorkbook();
  book.sheets[0] = {
    ...book.sheets[0],
    cells: Cells.from({ "0,0": { v: "Item" }, "1,0": { v: 2 } }),
    ...extra,
  };
  return book;
};
async function trip(book) {
  const blob = await exportXlsx(buildSheetsPayload(book));
  const buffer = await blob.arrayBuffer();
  const raw = await importXlsx(buffer);
  return { buffer, raw, sheet: readSheetsContent(raw).book.sheets[0] };
}

test("notas e comentários vão e voltam iguais, com gráfico na mesma página", async () => {
  const notes = { "0,0": 'linha 1\nlinha <2> & "aspas"  ', "2000,30": "longe" };
  const comments = [
    {
      ...entry(1, "Conferir?\ncom o RH"),
      r: 1,
      c: 0,
      resolved: false,
      replies: [entry(3, "Sim", { author: "Caio", authorId: "u-9" })],
    },
    { ...entry(2, "Pronto"), r: 4, c: 2, resolved: true, replies: [] },
  ];
  const book = page({ rows: 2001, cols: 31, notes, comments });
  book.charts = [
    { ...newChart("pagina1"), id: "g1", data: parseRange("A1:B2") },
  ];
  const { sheet, raw, buffer } = await trip(book);
  assert.deepEqual(sheet.notes, notes);
  assert.deepEqual(sheet.comments, comments);
  assert.equal(raw.charts.length, 1);
  assert.deepEqual(raw.losses, []);
  const zip = await JSZip.loadAsync(buffer);
  const xml = await zip.file("xl/worksheets/sheet1.xml").async("string");
  assert.ok(xml.indexOf("<drawing") < xml.indexOf("<legacyDrawing"));
  // Todas as partes e ligações existem e são XML válido
  for (const [name, file] of Object.entries(zip.files)) {
    if (file.dir || !/\.(xml|rels|vml)$/.test(name)) continue;
    const errors = [];
    // eslint-disable-next-line no-await-in-loop
    const text = await file.async("string");
    new DOMParser({ onError: (_, m) => errors.push(m) }).parseFromString(
      text,
      "application/xml"
    );
    assert.deepEqual(errors, [], name);
  }
  // Salvar de novo dá o mesmo conteúdo
  const again = await trip(readSheetsContent(raw).book);
  assert.deepEqual(again.sheet.comments, comments);
  assert.deepEqual(again.sheet.notes, notes);
});

test("programas antigos leem a conversa como anotação", async () => {
  const { buffer } = await trip(
    page({
      comments: [
        {
          ...entry(1, "Olá"),
          r: 0,
          c: 0,
          resolved: false,
          replies: [entry(2, "Oi")],
        },
      ],
    })
  );
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const { note } = wb.worksheets[0].getCell("A1");
  assert.match(
    note.texts.map((t) => t.text).join(""),
    /Ana & Bia: Olá\nAna & Bia: Oi/
  );
});

test("duas conversas e uma nota na mesma célula viram uma conversa só", async () => {
  const { sheet } = await trip(
    page({
      merges: [parseRange("A1:B1")],
      notes: { "0,1": "lembrete" },
      comments: [
        { ...entry(1, "um"), r: 0, c: 0, resolved: true, replies: [] },
        {
          ...entry(2, "dois"),
          r: 0,
          c: 1,
          resolved: false,
          replies: [entry(3, "três")],
        },
      ],
    })
  );
  assert.equal(sheet.notes, undefined);
  assert.equal(sheet.comments.length, 1);
  const [t] = sheet.comments;
  assert.equal(t.resolved, false);
  assert.deepEqual(
    [t.text, ...t.replies.map((r) => r.text)],
    ["um", "lembrete", "dois", "três"]
  );
});

test("anotação feita no Excel abre como nota e não é perda", async () => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Dados");
  ws.getCell("A2").value = 5;
  ws.getCell("A2").note = {
    texts: [{ font: { bold: true }, text: "Ana:" }, { text: "\nconferir" }],
  };
  const raw = await importXlsx(await wb.xlsx.writeBuffer());
  assert.deepEqual(raw.sheets[0].notes, { "1,0": "Ana:\nconferir" });
  assert.deepEqual(raw.losses, []);
});

test("identificador que não é do Excel vira um fixo", () => {
  assert.equal(guidOf(ID(1)), ID(1));
  assert.match(guidOf("c1abc"), /^[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}$/);
  assert.equal(guidOf("c1abc"), guidOf("c1abc"));
  assert.notEqual(guidOf("c1abc"), guidOf("c1abd"));
});
