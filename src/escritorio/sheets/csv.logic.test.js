import test from "node:test";
import assert from "node:assert/strict";
import {
  convertField,
  convertRows,
  csvProblem,
  csvToPayload,
  decodeCsv,
  detectDecimal,
  detectEncoding,
  detectHeader,
  detectSeparator,
  parseCsv,
  suggestOptions,
} from "./csvImport.logic.js";
import { sheetToDelimited } from "./csvExport.logic.js";
import { dateToSerial } from "./formulas.js";
import { displayValue } from "./format.js";
import { readSheetsContent } from "./sheetsDocument.logic.js";

const val = (raw, type = "auto", decimal = ",") =>
  convertField(raw, type, decimal)?.v ?? null;
const open = (text, change = {}) => {
  const rows = parseCsv(text, detectSeparator(text));
  const options = { ...suggestOptions(rows), ...change };
  const read = readSheetsContent(
    JSON.parse(JSON.stringify(csvToPayload(rows, options, "Lista.csv")))
  );
  assert.equal(read.readOnly, false);
  return { sheet: read.book.sheets[0], options, rows };
};

test("acentos: UTF-8, UTF-8 com marca, Windows-1252 e UTF-16", () => {
  const utf8 = new TextEncoder().encode("\uFEFFaçúcar");
  assert.equal(detectEncoding(utf8), "utf-8");
  assert.equal(decodeCsv(utf8, "utf-8"), "açúcar");
  const latin = Uint8Array.from([0x61, 0xe7, 0xfa, 0x63, 0x61, 0x72]);
  assert.equal(detectEncoding(latin), "windows-1252");
  assert.equal(decodeCsv(latin, "windows-1252"), "açúcar");
  const wide = Uint8Array.from([0xff, 0xfe, 0xe7, 0x00]);
  assert.equal(decodeCsv(wide, detectEncoding(wide)), "ç");
});

test("campos com aspas, separador e quebra de linha dentro", () => {
  assert.deepEqual(parseCsv('a;"b;c"\r\n"d ""e""";"f\r\ng"\r\n', ";"), [
    ["a", "b;c"],
    ['d "e"', "f\r\ng"],
  ]);
  assert.deepEqual(parseCsv("a;;\n\nb\n", ";"), [["a", "", ""], [""], ["b"]]);
  assert.deepEqual(parseCsv("a;b;", ";"), [["a", "b", ""]]);
  assert.deepEqual(parseCsv('a;"sem fim\nb;c', ";"), [["a", "sem fim\nb;c"]]);
  assert.deepEqual(parseCsv("", ";"), [[""]]);
  assert.deepEqual(parseCsv("a\rb", ";"), [["a"], ["b"]]);
});

test("separador é detectado, mesmo com vírgula decimal ou texto com vírgulas", () => {
  assert.equal(detectSeparator("n;v\na;1,5\nb;2,5\n"), ";");
  assert.equal(detectSeparator("1,5;2,5\n3,5;4,5\n"), ";");
  assert.equal(detectSeparator('n,v\n"Silva, Ana",1.5\n'), ",");
  assert.equal(detectSeparator("n\tv\na, b\t2\n"), "\t");
  assert.equal(detectSeparator("a|b\n1|2"), "|");
  assert.equal(detectSeparator("sep=,\na;b,c"), ",");
  assert.deepEqual(parseCsv("sep=,\r\na;b,c", ","), [["a;b", "c"]]);
});

test("automático não estraga código, telefone, cartão nem expoente", () => {
  for (const s of [
    "00123",
    "01310-100",
    "+5511999998888",
    "1234567890123456",
    "1E5",
    "12.345.678/0001-90",
    "=1+1",
    "10/13/2026",
    "1.23.4",
  ])
    assert.equal(val(s), s);
  assert.equal(val("0"), 0);
  assert.equal(val("0,5"), 0.5);
  assert.equal(val("-0,5"), -0.5);
  assert.equal(val("1.234,56"), 1234.56);
  assert.equal(val("1,234.56", "auto", "."), 1234.56);
  assert.equal(val("1.234"), 1234);
  assert.equal(val("1.234", "auto", "."), 1.234);
  assert.equal(val("12,5%"), 0.125);
  assert.equal(val("R$ 1.234,50"), 1234.5);
  assert.equal(val("-R$ 10,00"), -10);
  assert.equal(val("verdadeiro"), true);
  assert.equal(val("  "), "  ");
});

test("datas por dia/mês, mês/dia e ISO", () => {
  assert.equal(val("15/03/2026"), dateToSerial(2026, 3, 15));
  assert.equal(val("2026-03-15"), dateToSerial(2026, 3, 15));
  assert.equal(val("03/15/2026", "dateUs"), dateToSerial(2026, 3, 15));
  assert.equal(val("15/03/2026 12:00"), dateToSerial(2026, 3, 15) + 0.5);
  assert.equal(val("31/02/2026"), "31/02/2026");
  assert.equal(val("15/03/2026", "text"), "15/03/2026");
});

test("tipo pedido que não serve mantém o texto e conta", () => {
  const rows = [["1"], ["x"], ["00123"], ["12345678901234567890"]];
  const { cells, kept } = convertRows(rows, {
    decimal: ",",
    header: false,
    types: ["number"],
  });
  assert.deepEqual(kept, [2]);
  assert.deepEqual(
    cells.map(([, cell]) => cell.v),
    [1, "x", 123, "12345678901234567890"]
  );
});

test("sugestões: decimal, título e coluna com zero à esquerda", () => {
  assert.equal(detectDecimal([["1,5", "2,25"]]), ",");
  assert.equal(detectDecimal([["1.5", "2.25"]]), ".");
  assert.equal(detectDecimal([["1.234"], ["1,234"]]), ",");
  assert.equal(
    detectHeader(
      [
        ["Ana", "Rio"],
        ["Bia", "Natal"],
      ],
      ","
    ),
    false
  );
  const { sheet, options } = open(
    "Código;Nome;Valor;Data\n00123;Ana;10,50;01/02/2026\n45;Zé;7,00;13/02/2026\n"
  );
  assert.equal(options.header, true);
  assert.deepEqual(options.types, ["text", "auto", "auto", "auto"]);
  assert.equal(sheet.frozen.rows, 1);
  assert.equal(sheet.cells.get("0,0").s.b, true);
  assert.equal(sheet.cells.get("1,0").v, "00123");
  assert.equal(sheet.cells.get("2,0").v, "45");
  const shown = (k) =>
    displayValue(sheet.cells.get(k).v, sheet.cells.get(k).s?.fmt);
  assert.equal(shown("1,2"), "10,50");
  assert.equal(shown("2,2"), "7,00");
  assert.equal(shown("2,3"), "13/02/2026");
  assert.deepEqual(open("d\n01/02/2026\n02/25/2026\n").options.types, [
    "dateUs",
  ]);
});

test("arquivo grande demais é recusado, sem cortar nada", () => {
  assert.match(csvProblem([["a"]], 100_001), /100\.001 células/);
  assert.match(csvProblem([[""]], 0), /nenhum valor/);
  assert.match(csvProblem([["a"], ["b".repeat(50_001)]], 2), /linha 2/);
  assert.equal(csvProblem([["a"]], 1), null);
});

test("exportar usa o valor exibido e volta igual ao abrir de novo", () => {
  const text =
    'Código;Nome;Valor\r\n00123;"Silva; ""Ana""";1.234,50\r\n00045;"duas\r\nlinhas";0,75';
  const { sheet } = open(text);
  const out = sheetToDelimited(sheet, () => null, ";");
  assert.equal(out, text);
  assert.equal(
    sheetToDelimited(sheet, () => null, "\t").split("\r\n")[1],
    '00123\t"Silva; ""Ana"""\t1.234,50'
  );
});

test("exportar calcula fórmula e ignora célula só formatada", () => {
  const { sheet } = open("a;b\n1;2\n");
  const cells = sheet.cells.with([
    ["1,1", { v: null, f: "A2*3" }],
    ["9,9", { v: null, s: { b: true } }],
  ]);
  assert.equal(
    sheetToDelimited({ ...sheet, cells }, () => 3, ";"),
    "a;b\r\n1;3"
  );
});
