import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";
import {
  MONEY_FMT,
  RATING_FMT,
  chipCell,
  chipOf,
  moneyChip,
  placeChip,
  plainCell,
} from "./sheetsChips.logic.js";
import {
  cellsOp,
  pasteBlockOp,
  copyBlock,
  typedCell,
  replaceInCell,
} from "./sheetsEdit.logic.js";
import { fillPatches } from "./sheetsFill.logic.js";
import { newWorkbook } from "./model.js";
import { createEngine } from "./formulas.js";
import { applyOperation } from "./sheetsOperations.logic.js";
import {
  buildSheetsPayload,
  readSheetsContent,
} from "./sheetsDocument.logic.js";
import { exportXlsx } from "./xlsxExport.js";
import { importXlsx } from "./xlsxImport.js";

if (!global.DOMParser) global.DOMParser = DOMParser;
const LINK = "https://exemplo.com.br";
const CHIPS = {
  "0,0": placeChip("Filial 1", "Rua São João, 10, Belém - PA"),
  "0,1": moneyChip({ code: "USD", value: 5.6779, date: "2026-12-24" }),
  "0,2": { v: 4, fmt: RATING_FMT },
};
const bookWith = (cells) => {
  const book = newWorkbook();
  return applyOperation(book, cellsOp(book.sheets[0], cells)).book;
};
const all = () =>
  bookWith(Object.entries(CHIPS).map(([k, chip]) => [k, chipCell(null, chip)]));
const read = (book, r = 0) =>
  [0, 1, 2].map((c) => chipOf(book.sheets[0].cells.get(`${r},${c}`)));

test("cada ícone é reconhecido pelo que a célula já guarda", () => {
  assert.deepEqual(read(all()), [
    {
      type: "lugar",
      address: "Rua São João, 10, Belém - PA",
      text: "Filial 1",
    },
    { type: "moeda", code: "USD", day: "2026-12-24", value: 5.6779 },
    { type: "classificacao", value: 4 },
  ]);
  assert.equal(all().sheets[0].cells.get("0,1").s.fmt, MONEY_FMT);
});

test("link comum, falso ou incompleto não vira ícone", () => {
  for (const link of [
    "https://gedition.com.br",
    `${LINK}/?gedition=pessoa&id=7`,
    `${LINK}/?gedition=toString&id=1`,
    "https://falso.com/?gedition=lugar&query=Rua",
    "https://falso.com/?gedition=moeda&c=USD&d=2026-12-24&v=5",
  ])
    assert.equal(chipOf({ v: "x", link }), null, link);
  assert.equal(chipOf({ v: 9, s: { fmt: RATING_FMT } }), null);
  assert.equal(chipOf({ v: "x", s: { fmt: RATING_FMT } }), null);
  assert.deepEqual(chipOf({ v: null, s: { fmt: RATING_FMT } }), {
    type: "classificacao",
    value: 0,
  });
  // Média de várias classificações
  assert.equal(
    chipOf({ f: "AVERAGE(A1:A2)", s: { fmt: RATING_FMT } }, 3.5).value,
    3.5
  );
});

test("digitar, substituir ou colar por cima tira o ícone antigo", () => {
  const place = chipCell({ s: { b: true } }, CHIPS["0,0"]);
  assert.deepEqual(typedCell(place, "Outro"), {
    v: "Outro",
    f: undefined,
    s: { b: true },
  });
  assert.equal(replaceInCell(place, "Filial", "Loja").link, undefined);
  // Link comum continua como antes
  assert.equal(typedCell({ v: "a", link: LINK }, "b").link, LINK);
  // A cotação não fica com o link do Banco Central num valor diferente
  assert.equal(chipOf({ ...chipCell(null, CHIPS["0,1"]), v: 9 }), null);

  const book = bookWith([
    ["0,0", place],
    ["1,0", { v: "Texto" }],
  ]);
  const [sheet] = book.sheets;
  const at = (r) => ({ r1: r, c1: 0, r2: r, c2: 0 });
  const block = copyBlock(sheet, at(1), () => null);
  const { op } = pasteBlockOp(sheet, at(0), block, "values");
  const cell = applyOperation(book, op).book.sheets[0].cells.get("0,0");
  assert.equal(cell.v, "Texto");
  assert.equal(cell.link, undefined);
});

test("tirar ou trocar o ícone mantém a aparência", () => {
  const s = { b: true };
  assert.deepEqual(plainCell(chipCell({ s }, CHIPS["0,0"])), {
    v: "Filial 1",
    s,
  });
  assert.deepEqual(plainCell({ v: 4, s: { ...s, fmt: RATING_FMT } }), {
    v: 4,
    s,
  });
  const swapped = chipCell(
    { v: 4, s: { ...s, fmt: RATING_FMT } },
    CHIPS["0,0"]
  );
  assert.equal(chipOf(swapped).type, "lugar");
  assert.deepEqual(swapped.s, s);
});

test("puxar a alça repete o ícone, sem formar sequência", () => {
  const { sheets } = all();
  const src = { r1: 0, c1: 0, r2: 0, c2: 2 };
  const out = new Map(fillPatches(sheets[0], src, { ...src, r2: 2 }));
  assert.equal(out.get("2,1").v, 5.6779);
  assert.equal(out.get("2,2").v, 4);
  assert.equal(chipOf(out.get("2,0")).type, "lugar");
});

test("ícones vão e voltam do .xlsx, e o número com link continua número", async () => {
  let book = all();
  book = applyOperation(
    book,
    cellsOp(book.sheets[0], [
      ["2,0", { v: 10, link: "https://gedition.com.br/n" }],
      [
        "2,1",
        { v: 45_000, s: { fmt: "dd/mm/yyyy" }, link: "https://gedition.com.br/d" },
      ],
      ["2,2", { v: null, f: "B1*2" }],
    ])
  ).book;
  const engine = createEngine(book);
  assert.equal(engine.value(0, 2, 2), 5.6779 * 2);
  const payload = buildSheetsPayload(book);
  const buffer = await (await exportXlsx(payload)).arrayBuffer();
  const xml = await (await JSZip.loadAsync(buffer))
    .file("xl/worksheets/sheet1.xml")
    .async("string");
  assert.equal(xml.match(/<hyperlinks>/g).length, 1);
  assert.match(xml, /<c r="B1"[^>]*><v>5\.6779<\/v>/);
  const back = readSheetsContent(await importXlsx(buffer)).book;
  assert.deepEqual(read(back), read(book));
  const cells = back.sheets[0].cells;
  assert.deepEqual(
    [cells.get("2,0").v, cells.get("2,0").link],
    [10, "https://gedition.com.br/n"]
  );
  assert.deepEqual(
    [cells.get("2,1").v, cells.get("2,1").link],
    [45_000, "https://gedition.com.br/d"]
  );
});
