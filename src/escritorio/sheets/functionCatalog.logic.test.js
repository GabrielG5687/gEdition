import test from "node:test";
import assert from "node:assert/strict";

import "./format.js"; // liga o formatador usado por TEXTO()
import {
  Err,
  FUNCTION_NAMES,
  evaluateFormula,
  fromLocale,
} from "./formulas.js";
import { newWorkbook } from "./model.js";
import { Cells } from "./sheetsCells.logic.js";
import { FUNCTION_GROUPS, searchFunctions } from "./functionCatalog.logic.js";

const items = FUNCTION_GROUPS.flatMap((g) => g.items);
const book = newWorkbook();
const cells = {};
[10, 20, 30, 20].forEach((v, r) => (cells[`${r},0`] = { v }));
["Caneta", "Papel", "Cola", "Papel"].forEach(
  (v, r) => (cells[`${r},1`] = { v })
);
[1, 2, 3, 4].forEach((v, r) => (cells[`${r},2`] = { v }));
cells["0,4"] = { v: null, f: "A1*2" };
book.sheets[0].cells = Cells.from(cells);
const result = (text) => evaluateFormula(book, 0, fromLocale(text.slice(1)));

test("a lista tem todas as funções do motor, uma vez cada", () => {
  assert.deepEqual(items.map((f) => f.id).sort(), [...FUNCTION_NAMES].sort());
});

test("todo exemplo usa a própria função e calcula", () => {
  for (const f of items) {
    assert.ok(f.example.includes(`${f.name}(`), f.example);
    const value = result(f.example);
    if (f.id === "NA") assert.equal(value.code, "#N/D");
    else assert.ok(value != null && !(value instanceof Err), f.example);
  }
});

test("os exemplos fazem o que a descrição diz", () => {
  const expected = {
    IF: "Aprovado",
    SUMIF: 40,
    COUNTIF: 3,
    VLOOKUP: "Papel",
    SUMIFS: 40,
    SUMPRODUCT: 220,
    ROUND: 2.57,
    ROUNDUP: 2.57,
    ROUNDDOWN: 2.56,
    CEILING: 25,
    FLOOR: 20,
    MOD: 1,
    COUNTBLANK: 2,
    LARGE: 20,
    RANK: 4,
    MODE: 20,
    SWITCH: "Alta",
    XOR: true,
    IFNA: "Não achou",
    XLOOKUP: 30,
    HLOOKUP: 20,
    MATCH: 3,
    TEXTJOIN: "Caneta, Papel, Cola, Papel",
    MID: "ane",
    PROPER: "Ana Souza",
    TRIM: "Ana Souza",
    REPLACE: "X123",
    FIND: 3,
    SEARCH: 1,
    EXACT: false,
    DAYS: 7,
    DATEDIF: 6,
    NETWORKDAYS: 23,
    ISNA: true,
    FILTER: 20,
    SORTBY: "Cola",
    TEXTBEFORE: "Gabriel",
    TEXTAFTER: "TI",
    REDUCE: 80,
    CELL: "$A$1",
    FORMULATEXT: "=A1*2",
    ISOMITTED: 5,
  };
  for (const [id, value] of Object.entries(expected))
    assert.equal(result(items.find((f) => f.id === id).example), value, id);
});

test("a busca ignora acento e aceita inglês e descrição", () => {
  const names = (q) =>
    searchFunctions(q).flatMap((g) => g.items.map((f) => f.name));
  assert.ok(names("media").includes("MÉDIA"));
  assert.deepEqual(names("vlookup"), ["PROCV"]);
  assert.deepEqual(names("limpar"), ["TIRAR"]);
  assert.ok(names("ENCONTRAR").includes("PROCURAR"));
  assert.ok(names("dias datas").includes("DIAS"));
  assert.deepEqual(names("zzz"), []);
  assert.equal(names("").length, FUNCTION_NAMES.length);
});
