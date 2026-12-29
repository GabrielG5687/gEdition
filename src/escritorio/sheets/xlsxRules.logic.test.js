import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";
import { newWorkbook, parseRange } from "./model.js";
import { Cells } from "./sheetsCells.logic.js";
import {
  buildSheetsPayload,
  readSheetsContent,
} from "./sheetsDocument.logic.js";
import { applyFilter, columnReader } from "./sheetsFilter.logic.js";
import { applyOperation } from "./sheetsOperations.logic.js";
import { assignRules } from "./sheetsRules.logic.js";
import { exportXlsx } from "./xlsxExport.js";
import { importXlsx } from "./xlsxImport.js";

if (!global.DOMParser) global.DOMParser = DOMParser;

const rg = parseRange;
const DAY = 45_000;
function base() {
  const book = newWorkbook();
  book.sheets[0] = {
    ...book.sheets[0],
    cells: Cells.from({
      "0,0": { v: "Área" },
      "0,1": { v: "Valor" },
      "0,2": { v: "Data" },
      "1,0": { v: "RH" },
      "1,1": { v: 1234.5, s: { fmt: '"R$" #,##0.00' } },
      "1,2": { v: DAY, s: { fmt: "dd/mm/yyyy" } },
      "2,0": { v: "TI & Cia" },
      "2,1": { v: 20.25 },
      "2,2": { v: DAY + 40, s: { fmt: "dd/mm/yyyy" } },
      "3,1": { v: 30 },
      "3,2": { v: DAY + 1.5, s: { fmt: "dd/mm/yyyy hh:mm" } },
    }),
    rowH: { 8: 0 },
  };
  return book;
}
const props = (book, value) =>
  applyOperation(book, {
    type: "sheetProps",
    sheetId: "pagina1",
    props: value,
  }).book;
const filtered = (columns) => {
  const book = base();
  const [sheet] = book.sheets;
  const filter = { range: rg("A1:C4"), columns, hidden: [] };
  return props(book, {
    filter: applyFilter(sheet, filter, columnReader(sheet)),
  });
};
async function roundTrip(book) {
  const blob = await exportXlsx(buildSheetsPayload(book));
  const buffer = await blob.arrayBuffer();
  const raw = await importXlsx(buffer);
  const zip = await JSZip.loadAsync(buffer);
  return {
    raw,
    buffer,
    opened: readSheetsContent(raw),
    xml: await zip.file("xl/worksheets/sheet1.xml").async("string"),
  };
}

test("filtro vai e volta: valores, vazias, datas e todas as condições", async () => {
  const cases = [
    { 0: { only: ["TI & Cia"] } },
    { 0: { only: ["RH", ""] } },
    { 1: { only: ["20,25", "R$ 1.234,50"] } },
    { 2: { only: ["15/03/2023"] } },
    { 0: { cond: { type: "contains", a: "c*a" } } },
    ...["notContains", "starts", "ends", "is"].map((type) => ({
      0: { cond: { type, a: "RH" } },
    })),
    ...["empty", "notEmpty"].map((type) => ({ 0: { cond: { type } } })),
    ...["gt", "gte", "lt", "lte", "eq", "neq"].map((type) => ({
      1: { cond: { type, a: 25.5 } },
    })),
    { 1: { cond: { type: "between", a: 10, b: 30 } } },
    { 1: { cond: { type: "notBetween", a: 10, b: 25 } }, 0: { only: ["RH"] } },
    {},
  ];
  await Promise.all(
    cases.map(async (columns) => {
      const book = filtered(columns);
      const { raw, opened } = await roundTrip(book);
      const [sheet] = opened.book.sheets;
      assert.deepEqual(sheet.filter, book.sheets[0].filter);
      // A linha oculta à mão continua sendo da pessoa, não do filtro
      assert.deepEqual(sheet.rowH, { 8: 0 });
      assert.deepEqual([raw.losses, opened.readOnly], [[], false]);
    })
  );
});

const item = (text, color = null) => ({ text, color });
const rule = (id, extra) => ({
  id,
  items: [],
  source: null,
  multiple: false,
  strict: false,
  style: "arrow",
  help: "",
  ...extra,
});
test("menus suspensos vão e voltam com cor, ajuda, vários itens e origem", async () => {
  const long = Array.from({ length: 40 }, (_, i) => item(`Opção número ${i}`));
  let rules = [];
  for (const [range, one] of [
    [
      "D2:D1000",
      rule("a", {
        items: [item("Aberto", "#d4edbc"), item('Diz "oi"'), item("A&B")],
        style: "chip",
        strict: true,
        help: "Escolha <um>",
      }),
    ],
    ["E1", rule("b", { items: long, multiple: true, help: "Ajuda" })],
    ["F1:F3", rule("c", { items: [item("a, b"), item("c")], style: "chip" })],
    ["G1", rule("d", { source: { sheetId: "pagina1", ...rg("A2:A4") } })],
    ["H1", rule("e", { items: [item("x")], style: "plain" })],
  ])
    rules = assignRules(rules, [{ range: rg(range), rule: one }]);
  const { raw, opened, xml, buffer } = await roundTrip(
    props(base(), { rules })
  );
  assert.deepEqual([raw.losses, opened.readOnly], [[], false]);
  assert.equal(raw.sheets.length, 1);
  assert.deepEqual(
    opened.book.sheets[0].rules.map(({ id, source, ...rest }) => ({
      ...rest,
      source: source && { ...source, sheetId: "pagina1" },
    })),
    rules.map(({ id, ...rest }) => rest)
  );
  assert.ok(xml.indexOf("<conditionalFormatting") < xml.indexOf("<dataValid"));
  assert.ok(xml.indexOf("<dataValid") < xml.indexOf("<pageMargins"));
  // Outra biblioteca também entende
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  assert.equal(wb.worksheets[0].getCell("H1").dataValidation.type, "list");
  assert.equal(wb.getWorksheet("_gedition_listas").state, "veryHidden");
});

test("arquivo do Excel: outra página, coluna inteira e o que não dá para manter", async () => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Dados");
  wb.addWorksheet("Lista 2").getCell("A1").value = "Sim";
  ws.getCell("A1").value = "Nome";
  ws.addConditionalFormatting({
    ref: "A1:A3",
    rules: [{ type: "expression", formulae: ["A1>1"], style: {} }],
  });
  const zip = await JSZip.loadAsync(await wb.xlsx.writeBuffer());
  const path = "xl/worksheets/sheet1.xml";
  const xml = await zip.file(path).async("string");
  zip.file(
    path,
    xml
      .replace(
        "</sheetData>",
        '</sheetData><autoFilter ref="A1:A3"><filterColumn colId="0"><top10 val="3"/></filterColumn></autoFilter>'
      )
      .replace(
        "<pageMargins",
        '<dataValidations count="2"><dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="B1:B1048576"><formula1>"Sim,Não"</formula1></dataValidation><dataValidation type="whole" sqref="C1"><formula1>1</formula1><formula2>9</formula2></dataValidation></dataValidations><pageMargins'
      )
      .replace(
        "</worksheet>",
        '<extLst><ext uri="{CCE6A557-97BC-4b89-ADB6-D9C93CAAB3DF}" xmlns:x14="http://schemas.microsoft.com/office/spreadsheetml/2009/9/main"><x14:dataValidations count="1" xmlns:xm="http://schemas.microsoft.com/office/excel/2006/main"><x14:dataValidation type="list" showErrorMessage="1"><x14:formula1><xm:f>\'Lista 2\'!$A$1:$A$9</xm:f></x14:formula1><xm:sqref>D1:D4 F1</xm:sqref></x14:dataValidation></x14:dataValidations></ext></extLst></worksheet>'
      )
  );
  const started = Date.now();
  const raw = await importXlsx(
    await zip.generateAsync({ type: "arraybuffer" })
  );
  assert.ok(Date.now() - started < 3000);
  assert.deepEqual(raw.losses, [
    "Formatação condicional",
    "Validação de dados que não é lista suspensa",
    "Regras de filtro por cor, por data automática ou de classificação",
  ]);
  const { rules, filter } = raw.sheets[0];
  assert.deepEqual(filter.columns, {});
  assert.deepEqual(
    rules.map((r) => [r.ranges.length, r.strict, r.source?.sheetId ?? null]),
    [
      [1, true, null],
      [2, true, "xl2"],
    ]
  );
  assert.equal(readSheetsContent(raw).readOnly, false);
});
