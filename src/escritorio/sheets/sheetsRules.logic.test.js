import test from "node:test";
import assert from "node:assert/strict";
import * as Y from "yjs";
import { createEngine } from "./formulas.js";
import { newSheet, newWorkbook, parseRange, rangeAddr } from "./model.js";
import { newAxes } from "./sheetsAxes.logic.js";
import { Cells } from "./sheetsCells.logic.js";
import { createSharedBook } from "./sheetsCollab.logic.js";
import {
  buildSheetsPayload,
  readSheetsContent,
} from "./sheetsDocument.logic.js";
import { applyOperation, revertOperation } from "./sheetsOperations.logic.js";
import {
  assignRules,
  chipText,
  chosenCell,
  isAllowed,
  addressIn,
  pickedTexts,
  readAddresses,
  repeatRules,
  replaceRule,
  ruleAt,
  ruleOptions,
  rulesIn,
} from "./sheetsRules.logic.js";

const rule = (id, extra = {}) => ({
  id,
  items: [
    { text: "Aberto", color: "#d4edbc" },
    { text: "10", color: null },
  ],
  source: null,
  multiple: false,
  strict: true,
  style: "chip",
  help: "",
  ...extra,
});
const rg = parseRange;
const names = (rules) =>
  rules.map((r) => `${r.id}:${r.ranges.map(rangeAddr).join("+")}`);

test("cada célula fica com uma regra só", () => {
  let rules = assignRules([], [{ range: rg("B2:D6"), rule: rule("a") }]);
  rules = assignRules(rules, [{ range: rg("C3:C4"), rule: rule("b") }]);
  assert.deepEqual(names(rules), ["a:B2:D2+B3:B4+D3:D4+B5:D6", "b:C3:C4"]);
  assert.equal(ruleAt({ rules }, 2, 2).id, "b");
  // Volta a ser da primeira: os pedaços se juntam de novo
  rules = assignRules(rules, [{ range: rg("C3:C4"), rule: rule("a") }]);
  assert.deepEqual(names(rules), ["a:B2:D6"]);
  assert.deepEqual(assignRules(rules, [{ range: rg("A1:Z9") }]), []);
});

test("editar a regra troca os intervalos dela", () => {
  const rules = assignRules([], [{ range: rg("A1:A5"), rule: rule("a") }]);
  assert.deepEqual(names(replaceRule(rules, rule("a"), [rg("C1"), rg("E1")])), [
    "a:C1+E1",
  ]);
});

test("preencher e colar repetem a regra", () => {
  const sheet = {
    rules: assignRules([], [{ range: rg("A1"), rule: rule("a") }]),
  };
  const fill = (src, dest) =>
    repeatRules(rulesIn(sheet, rg(src)), rg(src), rg(dest)).map((c) =>
      rangeAddr(c.range)
    );
  assert.deepEqual(fill("A1", "A1:A900"), ["A1:A900"]);
  assert.deepEqual(fill("A1:A2", "A1:A5"), ["A1", "A3", "A5"]);
  assert.deepEqual(fill("A1:B2", "C3:F4"), ["C3", "E3"]);
});

test("valor permitido, número e vários itens", () => {
  const one = rule("a");
  assert.equal(isAllowed(one, "Aberto", "Aberto", one.items), true);
  assert.equal(isAllowed(one, 10, "10,00", one.items), true);
  assert.equal(isAllowed(one, "Outro", "Outro", one.items), false);
  assert.equal(isAllowed(one, null, "", one.items), true);
  const many = rule("b", { multiple: true });
  assert.equal(isAllowed(many, "x", "Aberto, 10", many.items), true);
  assert.equal(isAllowed(one, "x", "Aberto, 10", one.items), false);
  assert.deepEqual(pickedTexts(many, "Aberto, 10", many.items), [
    "Aberto",
    "10",
  ]);
});

test("opção escolhida: número continua número, código continua texto", () => {
  assert.equal(chosenCell(null, "10").v, 10);
  assert.equal(chosenCell(null, "00123").v, "00123");
  assert.equal(chosenCell(null, "=A1").v, "=A1");
  assert.equal(chosenCell({ v: 1 }, ""), null);
  assert.equal(chosenCell({ v: 1, f: "A1" }, "Aberto").f, undefined);
});

test("texto legível sobre a cor da opção", () => {
  assert.equal(chipText("#ffcfc9"), "#1f1f1f");
  assert.equal(chipText("#0a53a8"), "#ffffff");
  assert.equal(chipText(null), "#1f1f1f");
});

function twoPages() {
  const book = newWorkbook();
  const list = newSheet("Listas", {
    id: "listas",
    cells: Cells.from({
      "0,0": { v: "RH" },
      "1,0": { v: "TI" },
      "2,0": { v: "RH" },
    }),
  });
  book.sheets.push(list);
  book.axes.listas = newAxes(list);
  const source = { sheetId: "listas", ...rg("A1:A3") };
  return applyOperation(book, {
    type: "sheetProps",
    sheetId: "pagina1",
    props: {
      rules: assignRules(
        [],
        [
          { range: rg("B2:B9"), rule: rule("a") },
          { range: rg("C2:C9"), rule: rule("b", { items: [], source }) },
        ]
      ),
    },
  }).book;
}
const lines = (sheetId, dim, at, count) => ({
  type: "lines",
  sheetId,
  dim,
  at,
  count,
});

test("opções vindas de um intervalo de outra página", () => {
  const book = twoPages();
  const [, b] = book.sheets[0].rules;
  assert.deepEqual(
    ruleOptions(b, book, createEngine(book)).map((o) => o.text),
    ["RH", "TI"]
  );
});

test("linhas inseridas e excluídas: regras e origem acompanham e desfazem", () => {
  const book = twoPages();
  const check = (op, a, b) => {
    const done = applyOperation(book, op);
    const { rules } = done.book.sheets[0];
    assert.deepEqual(names(rules), a);
    const { source } = rules.find((r) => r.id === "b");
    assert.equal(source && rangeAddr(source), b);
    assert.deepEqual(revertOperation(done.book, done.inverse).book, book);
  };
  check(lines("pagina1", "row", 3, 2), ["a:B2:B11", "b:C2:C11"], "A1:A3");
  check(lines("pagina1", "col", 1, -1), ["b:B2:B9"], "A1:A3");
  check(lines("listas", "row", 0, 1), ["a:B2:B9", "b:C2:C9"], "A2:A4");
  check(lines("listas", "row", 0, -5), ["a:B2:B9", "b:C2:C9"], null);
});

test("grava e lê as regras; regra estranha abre só para leitura", () => {
  const book = twoPages();
  const file = JSON.parse(JSON.stringify(buildSheetsPayload(book)));
  assert.deepEqual(
    readSheetsContent(file).book.sheets[0].rules,
    book.sheets[0].rules
  );
  file.sheets[0].rules[0].items[0].color = "url(x)";
  assert.equal(readSheetsContent(file).readOnly, true);
});

test("em conjunto: duas regras ao mesmo tempo ficam, e a origem anda", () => {
  const file = buildSheetsPayload(twoPages());
  const people = [0, 1].map(() => {
    const ydoc = new Y.Doc();
    const me = { ydoc };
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
  const act = (me, op) => {
    me.book = applyOperation(me.book, op).book;
    me.shared.write(me.book);
  };
  const add = (me, id, range) =>
    act(me, {
      type: "sheetProps",
      sheetId: "pagina1",
      props: {
        rules: assignRules(me.book.sheets[0].rules, [
          { range: rg(range), rule: rule(id) },
        ]),
      },
    });
  a.shared.seed();
  sync();
  a.book = a.shared.open();
  b.book = b.shared.open();
  assert.deepEqual(names(b.book.sheets[0].rules), ["a:B2:B9", "b:C2:C9"]);
  add(a, "novaA", "E1");
  add(b, "novaB", "F5");
  act(b, lines("listas", "row", 0, 1));
  act(b, lines("pagina1", "row", 2, 1));
  sync();
  for (const me of people) {
    const { rules } = me.book.sheets[0];
    assert.deepEqual(names(rules).sort(), [
      "a:B2:B10",
      "b:C2:C10",
      "novaA:E1",
      "novaB:F6",
    ]);
    assert.equal(rangeAddr(rules.find((r) => r.id === "b").source), "A2:A4");
  }
  assert.deepEqual(a.book.sheets[0].rules, b.book.sheets[0].rules);
});

test("endereços digitados: vários, com página, fora da página e inválidos", () => {
  const book = newWorkbook();
  book.sheets.push(newSheet("Lista d'água"));
  const [a, b] = book.sheets;
  const read = (text) =>
    readAddresses(text, book, a.id)?.map((x) => [
      x.sheet.name,
      rangeAddr(x.range),
    ]) ?? null;
  assert.deepEqual(read("b2:b5; $D$1, A1:A99999"), [
    ["Página1", "B2:B5"],
    ["Página1", "D1"],
    ["Página1", "A1:A1000"],
  ]);
  assert.deepEqual(read("Página1!D6"), [["Página1", "D6"]]);
  const other = addressIn(b, parseRange("A1:A3"), a.id);
  assert.equal(other, "'Lista d''água'!A1:A3");
  assert.deepEqual(read(other), [["Lista d'água", "A1:A3"]]);
  assert.equal(addressIn(a, parseRange("A1"), b.id), "Página1!A1");
  for (const bad of ["", "abc", "Sumiu!A1", "A1; x", "ZZZ1"])
    assert.equal(read(bad), null);
});
