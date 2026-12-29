import test from "node:test";
import assert from "node:assert/strict";

import { Err, createEngine } from "./formulas.js";
import { newWorkbook } from "./model.js";
import { Cells } from "./sheetsCells.logic.js";
import {
  cell1,
  clearOp,
  copyBlock,
  copyName,
  dataEdge,
  editCellOp,
  findCells,
  nextHit,
  paintOp,
  parseTsv,
  pasteBlockOp,
  pasteTextOp,
  neighbor,
  removeRowsOp,
  replaceInCell,
  sortOp,
} from "./sheetsEdit.logic.js";
import { fillPatches } from "./sheetsFill.logic.js";
import { compareBooks } from "./sheetsCompare.logic.js";
import { applyOperation, revertOperation } from "./sheetsOperations.logic.js";

const bookWith = (cells, extra = {}) => {
  const book = newWorkbook();
  Object.assign(book.sheets[0], { cells: Cells.from(cells) }, extra);
  return book;
};
const run = (book, op) => applyOperation(book, op).book;
const values = (book, keys) =>
  keys.map((k) => book.sheets[0].cells.get(k)?.v ?? null);
const valueAt = (book) => {
  const engine = createEngine(book);
  return (r, c) => engine.value(0, r, c);
};
const column = (list) =>
  Object.fromEntries(list.map((v, i) => [`${i},0`, { v }]));
const filled = (cells, src, dest, options) =>
  Object.fromEntries(
    fillPatches({ cells: Cells.from(cells) }, src, dest, options).map(
      ([k, cell]) => [k, cell?.f ?? cell?.v ?? null]
    )
  );

test("cadeia de 10 mil fórmulas calcula sem estourar a pilha", () => {
  const cells = { "0,0": { v: 1 } };
  for (let r = 1; r < 10_000; r++) cells[`${r},0`] = { v: null, f: `A${r}+1` };
  cells["0,1"] = { v: null, f: "SUM(A1:A10000)" };
  const engine = createEngine(bookWith(cells, { rows: 10_000 }));
  assert.equal(engine.value(0, 9_999, 0), 10_000);
  assert.equal(engine.value(0, 0, 1), 50_005_000);
});

test("ciclo curto e ciclo longo viram #CICLO!", () => {
  const cells = { "0,1": { v: null, f: "B1" } };
  for (let r = 0; r < 500; r++)
    cells[`${r},0`] = { v: null, f: `A${((r + 1) % 500) + 1}+1` };
  const engine = createEngine(bookWith(cells));
  for (const [r, c] of [
    [0, 0],
    [499, 0],
    [0, 1],
  ]) {
    const v = engine.value(0, r, c);
    assert.ok(v instanceof Err);
    assert.equal(v.code, "#CICLO!");
  }
});

test("digitar mantém estilo e link; apagar o texto tira o link", () => {
  let book = bookWith({
    "0,0": { v: "a", s: { b: true }, link: "https://a.com" },
  });
  book = run(book, editCellOp(book.sheets[0], 0, 0, "10%"));
  assert.deepEqual(book.sheets[0].cells.get("0,0"), {
    v: 0.1,
    s: { b: true, fmt: "0%" },
    link: "https://a.com",
  });
  book = run(book, editCellOp(book.sheets[0], 0, 0, ""));
  assert.deepEqual(book.sheets[0].cells.get("0,0"), {
    v: null,
    s: { b: true, fmt: "0%" },
  });
  assert.equal(editCellOp(book.sheets[0], 5, 5, ""), null);
});

test("apagar valores mantém a formatação e ignora o que já está vazio", () => {
  const book = bookWith({ "0,0": { v: 1, s: { b: true } }, "1,0": { v: 2 } });
  const next = run(
    book,
    clearOp(book.sheets[0], { r1: 0, c1: 0, r2: 999, c2: 25 })
  );
  assert.deepEqual(
    [...next.sheets[0].cells],
    [["0,0", { v: null, s: { b: true } }]]
  );
  assert.equal(clearOp(next.sheets[0], cell1(0, 0)), null);
});

test("texto do Excel com quebra de linha e aspas dentro da célula", () => {
  assert.deepEqual(parseTsv('a\t"x\ny ""z"""\r\n1\t2\r\n'), [
    ["a", 'x\ny "z"'],
    ["1", "2"],
  ]);
  assert.deepEqual(parseTsv('"só aspas"\t'), [['"só aspas"', ""]]);
  assert.deepEqual(parseTsv(""), [[""]]);
});

test("colar além do fim aumenta a página e desfaz num passo", () => {
  const book = bookWith({}, { rows: 2, cols: 2 });
  book.axes[book.sheets[0].id] = {
    rows: { ids: [[1, 2]], next: 3 },
    cols: { ids: [[1, 2]], next: 3 },
  };
  const { op, range } = pasteTextOp(
    book.sheets[0],
    { r: 1, c: 1 },
    "1\t2\n3\t4"
  );
  const done = applyOperation(book, op);
  assert.equal(done.book.sheets[0].rows, 3);
  assert.equal(done.book.sheets[0].cols, 3);
  assert.deepEqual(range, { r1: 1, c1: 1, r2: 2, c2: 2 });
  assert.deepEqual(
    values(done.book, ["1,1", "1,2", "2,1", "2,2"]),
    [1, 2, 3, 4]
  );
  assert.deepEqual(revertOperation(done.book, done.inverse).book, book);
});

test("copiar ajusta a fórmula; recortar move sem mudar a fórmula", () => {
  const book = bookWith({ "0,0": { v: 5 }, "0,1": { v: null, f: "A1*2" } });
  const sheet = book.sheets[0];
  const copy = copyBlock(sheet, cell1(0, 1), valueAt(book));
  const pasted = run(book, pasteBlockOp(sheet, cell1(3, 1), copy).op);
  assert.equal(pasted.sheets[0].cells.get("3,1").f, "A4*2");
  const cut = copyBlock(sheet, cell1(0, 1), valueAt(book), true);
  const moved = run(book, pasteBlockOp(sheet, cell1(3, 1), cut).op);
  assert.equal(moved.sheets[0].cells.get("3,1").f, "A1*2");
  assert.equal(moved.sheets[0].cells.get("0,1"), undefined);
});

test("colar somente valores usa o resultado da fórmula", () => {
  const book = bookWith({ "0,0": { v: 5 }, "0,1": { v: null, f: "A1*2" } });
  const sheet = book.sheets[0];
  const block = copyBlock(sheet, cell1(0, 1), valueAt(book));
  const next = run(book, pasteBlockOp(sheet, cell1(2, 0), block, "values").op);
  assert.deepEqual(next.sheets[0].cells.get("2,0"), { v: 10 });
});

test("recortar para um lugar sobreposto não perde células", () => {
  const book = bookWith(column([1, 2, 3]), {
    merges: [{ r1: 0, c1: 1, r2: 1, c2: 1 }],
  });
  const sheet = book.sheets[0];
  const rg = { r1: 0, c1: 0, r2: 2, c2: 1 };
  const cut = copyBlock(sheet, rg, valueAt(book), true);
  const next = run(book, pasteBlockOp(sheet, cell1(1, 0), cut).op);
  assert.deepEqual(values(next, ["0,0", "1,0", "2,0", "3,0"]), [null, 1, 2, 3]);
  assert.deepEqual(next.sheets[0].merges, [{ r1: 1, c1: 1, r2: 2, c2: 1 }]);
});

test("uma célula colada num intervalo preenche o intervalo", () => {
  const book = bookWith({ "0,0": { v: 7 } });
  const sheet = book.sheets[0];
  const block = copyBlock(sheet, cell1(0, 0), valueAt(book));
  const next = run(
    book,
    pasteBlockOp(sheet, { r1: 1, c1: 0, r2: 2, c2: 1 }, block).op
  );
  assert.deepEqual(values(next, ["1,0", "1,1", "2,0", "2,1"]), [7, 7, 7, 7]);
});

test("pintar formatação troca só o estilo", () => {
  const book = bookWith({ "0,0": { v: 1, s: { b: true } }, "1,0": { v: 2 } });
  const sheet = book.sheets[0];
  const block = copyBlock(sheet, cell1(0, 0), valueAt(book));
  const next = run(book, paintOp(sheet, { r1: 1, c1: 0, r2: 1, c2: 1 }, block));
  assert.deepEqual(next.sheets[0].cells.get("1,0"), { v: 2, s: { b: true } });
  assert.deepEqual(next.sheets[0].cells.get("1,1"), {
    v: null,
    s: { b: true },
  });
});

test("classificar leva a linha inteira, deixa vazias no fim e ajusta fórmulas", () => {
  const book = bookWith({
    "0,0": { v: 3 },
    "0,1": { v: null, f: "A1*2" },
    "1,1": { v: "vazia" },
    "2,0": { v: 1 },
    "2,1": { v: null, f: "A3*2" },
  });
  const rg = { r1: 0, c1: 0, r2: 2, c2: 1 };
  for (const [asc, first] of [
    [true, [1, 3, null]],
    [false, [3, 1, null]],
  ]) {
    const next = run(book, sortOp(book.sheets[0], rg, 0, asc, valueAt(book)));
    assert.deepEqual(values(next, ["0,0", "1,0", "2,0"]), first);
    assert.equal(next.sheets[0].cells.get("0,1").f, "A1*2");
    assert.equal(next.sheets[0].cells.get("1,1").f, "A2*2");
    assert.equal(next.sheets[0].cells.get("2,1").v, "vazia");
  }
});

test("preencher: números, dias, meses, texto com zeros e fórmula", () => {
  const src = cell1(0, 0);
  const down = (n) => ({ r1: 0, c1: 0, r2: n, c2: 0 });
  assert.deepEqual(filled({ "0,0": { v: "Segunda" } }, src, down(2)), {
    "1,0": "Terça",
    "2,0": "Quarta",
  });
  assert.deepEqual(filled({ "0,0": { v: "Sexta-feira" } }, src, down(3)), {
    "1,0": "Sábado",
    "2,0": "Domingo",
    "3,0": "Segunda-feira",
  });
  assert.deepEqual(filled({ "0,0": { v: "DEZ" } }, src, down(1)), {
    "1,0": "JAN",
  });
  assert.deepEqual(filled({ "0,0": { v: "001" } }, src, down(1)), {
    "1,0": "002",
  });
  assert.deepEqual(filled({ "0,0": { v: null, f: "B1+$C$1" } }, src, down(1)), {
    "1,0": "B2+$C$1",
  });
  assert.deepEqual(
    filled(column([0.1, 0.2]), { r1: 0, c1: 0, r2: 1, c2: 0 }, down(3)),
    { "2,0": 0.3, "3,0": 0.4 }
  );
});

test("preencher de lado usa a razão dos números selecionados", () => {
  const src = { r1: 0, c1: 0, r2: 1, c2: 0 };
  const right = { r1: 0, c1: 0, r2: 1, c2: 2 };
  assert.deepEqual(filled(column([10, 20]), src, right), {
    "0,1": 20,
    "0,2": 30,
    "1,1": 30,
    "1,2": 40,
  });
  // Lado a lado, puxados para baixo
  assert.deepEqual(
    filled(
      { "0,0": { v: 5 }, "0,1": { v: 3 } },
      { r1: 0, c1: 0, r2: 0, c2: 1 },
      { r1: 0, c1: 0, r2: 1, c2: 1 }
    ),
    { "1,0": 3, "1,1": 1 }
  );
  // Sem progressão, ou com um número só, continua de 1 em 1
  assert.deepEqual(
    filled(
      column([10, 20, 50]),
      { r1: 0, c1: 0, r2: 2, c2: 0 },
      { r1: 0, c1: 0, r2: 2, c2: 1 }
    ),
    { "0,1": 11, "1,1": 21, "2,1": 51 }
  );
  assert.deepEqual(
    filled(column([10]), cell1(0, 0), { r1: 0, c1: 0, r2: 0, c2: 1 }),
    { "0,1": 11 }
  );
});

test("preencher um número só percebe a progressão dos vizinhos", () => {
  const col = (r1, r2 = r1) => ({ r1, c1: 0, r2, c2: 0 });
  const list = column([10, 20, 30]);
  // Do 10 para baixo, por cima do 20 e do 30
  assert.deepEqual(filled(list, col(0), col(0, 4)), {
    "1,0": 20,
    "2,0": 30,
    "3,0": 40,
    "4,0": 50,
  });
  // Do 30 para baixo: compara com os de cima
  assert.deepEqual(filled(list, col(2), col(2, 4)), { "3,0": 40, "4,0": 50 });
  // Do 10 para cima, a partir da linha 3
  const low = { "2,0": { v: 10 }, "3,0": { v: 20 }, "4,0": { v: 30 } };
  assert.deepEqual(filled(low, col(2), col(0, 2)), { "0,0": -10, "1,0": 0 });
  // Um número solto acima não atrapalha a lista de baixo
  assert.deepEqual(filled(column([7, 10, 20, 30]), col(1), col(1, 4)), {
    "2,0": 20,
    "3,0": 30,
    "4,0": 40,
  });
  // Vizinhos sem progressão, textos e datas ao lado de número: de 1 em 1
  assert.deepEqual(filled(column([10, 35, 7]), col(0), col(0, 1)), {
    "1,0": 11,
  });
  assert.deepEqual(filled(column(["Valor", 10]), col(1), col(1, 2)), {
    "2,0": 11,
  });
  const date = { "0,0": { v: 46000, s: { fmt: "dd/mm/yyyy" } } };
  assert.deepEqual(filled({ ...date, "1,0": { v: 10 } }, col(1), col(1, 2)), {
    "2,0": 11,
  });
  // Ctrl+D continua só repetindo
  assert.deepEqual(filled(list, col(0), col(0, 1), { copy: true }), {
    "1,0": 10,
  });
  // Dois lado a lado, puxados para a esquerda, seguem a conta ao contrário
  assert.deepEqual(
    filled(
      { "0,1": { v: 10 }, "1,1": { v: 20 } },
      { r1: 0, c1: 1, r2: 1, c2: 1 },
      { r1: 0, c1: 0, r2: 1, c2: 1 }
    ),
    { "0,0": 0, "1,0": 10 }
  );
});

test("preencher: palavra parecida com mês ou dia não vira série", () => {
  for (const v of ["Marcos", "Set de ferramentas", "Sextante", "Domingos"])
    assert.deepEqual(
      filled({ "0,0": { v } }, cell1(0, 0), { r1: 0, c1: 0, r2: 1, c2: 0 }),
      { "1,0": v }
    );
});

test("preencher para cima, nas duas direções e com Ctrl+D", () => {
  assert.deepEqual(
    filled(
      { "2,0": { v: 5 }, "3,0": { v: 6 } },
      { r1: 2, c1: 0, r2: 3, c2: 0 },
      { r1: 0, c1: 0, r2: 3, c2: 0 }
    ),
    { "0,0": 3, "1,0": 4 }
  );
  const grid = {
    "0,0": { v: 1 },
    "0,1": { v: 2 },
    "1,0": { v: 11 },
    "1,1": { v: 12 },
  };
  const both = filled(
    grid,
    { r1: 0, c1: 0, r2: 1, c2: 1 },
    { r1: 0, c1: 0, r2: 2, c2: 2 }
  );
  assert.deepEqual(both, {
    "2,0": 21,
    "2,1": 22,
    "0,2": 3,
    "1,2": 13,
    "2,2": 23,
  });
  assert.deepEqual(
    filled(
      { "0,0": { v: 5 } },
      cell1(0, 0),
      { r1: 0, c1: 0, r2: 1, c2: 0 },
      { copy: true }
    ),
    { "1,0": 5 }
  );
});

test("Ctrl+seta para no fim do bloco e no próximo preenchido", () => {
  const { sheets } = bookWith({
    "0,0": { v: 1 },
    "1,0": { v: 1 },
    "5,0": { v: 1 },
  });
  assert.deepEqual(dataEdge(sheets[0], 0, 0, 1, 0), { r: 1, c: 0 });
  assert.deepEqual(dataEdge(sheets[0], 1, 0, 1, 0), { r: 5, c: 0 });
  assert.deepEqual(dataEdge(sheets[0], 5, 0, 1, 0), { r: 999, c: 0 });
});

test("localizar em ordem, voltar ao começo e substituir texto literal", () => {
  const book = bookWith({
    "10,0": { v: "Preço" },
    "2,0": { v: "preço" },
    "3,0": { v: null, f: "SUM(A1,B1)" },
  });
  const hits = findCells(book, [0], "PREÇO", false);
  assert.deepEqual(
    hits.map((h) => h.r),
    [2, 10]
  );
  assert.equal(nextHit(hits, { si: 0, r: 2, c: 0 }).r, 10);
  assert.equal(nextHit(hits, { si: 0, r: 10, c: 0 }).r, 2);
  assert.equal(findCells(book, [0], "soma(", false).length, 1);
  assert.equal(replaceInCell({ v: "a.b" }, ".", "$&", true).v, "a$&b");
  assert.equal(
    replaceInCell({ v: null, f: "SUM(A1,B1)" }, "B1", "C3", true).f,
    "SUM(A1,C3)"
  );
  assert.equal(replaceInCell({ v: 105 }, "5", "7", true).v, 107);
});

test("nome da cópia é livre", () => {
  assert.equal(copyName("P", [{ name: "P" }]), "Cópia de P");
  assert.equal(
    copyName("P", [{ name: "P" }, { name: "cópia de p" }]),
    "Cópia de P 2"
  );
});

test("comparar lista valor e fórmula, conta formato e avisa página nova", () => {
  const base = bookWith({
    "0,0": { v: 1 },
    "1,0": { v: null, f: "A1*2" },
    "2,0": { v: "x" },
  });
  const id = base.sheets[0].id;
  let mine = run(base, editCellOp(base.sheets[0], 0, 0, "9"));
  mine = run(mine, {
    type: "cells",
    sheetId: id,
    cells: [["2,0", { v: "x", s: { b: true } }]],
  });
  const current = run(base, editCellOp(base.sheets[0], 1, 0, "=A1*3"));
  const diff = compareBooks(mine, current);
  assert.deepEqual(
    diff.cells.map((d) => [d.addr, d.mine, d.current]),
    [
      ["A1", "9", "1"],
      ["A2", "=A1*2", "=A1*3"],
    ]
  );
  assert.equal(diff.total, 2);
  assert.equal(diff.formatOnly, 1);
  assert.deepEqual(diff.notes, []);
  const other = newWorkbook();
  const page = { ...other.sheets[0], id: "outra" };
  assert.equal(
    compareBooks({ ...other, sheets: [page] }, base).notes.length,
    2
  );
  assert.equal(compareBooks(base, base).total, 0);
});

test("linhas filtradas ficam de fora de copiar, excluir e andar", () => {
  const book = bookWith(
    {
      ...column(["Nome", 1, 2, 3, 4]),
      "1,1": { v: null, f: "A2*2" },
      "3,1": { v: null, f: "A4*2" },
    },
    {
      filter: {
        range: { r1: 0, c1: 0, r2: 4, c2: 1 },
        columns: { 0: { only: ["1", "3"] } },
        hidden: [
          [2, 2],
          [4, 4],
        ],
      },
    }
  );
  const [sheet] = book.sheets;
  const block = copyBlock(sheet, { r1: 0, c1: 0, r2: 4, c2: 1 }, valueAt(book));
  assert.equal(block.text, "Nome\t\n1\t2\n3\t6");
  assert.deepEqual(block.range, { r1: 0, c1: 0, r2: 2, c2: 1 });
  const pasted = run(
    book,
    pasteBlockOp(sheet, { r1: 9, c1: 0, r2: 9, c2: 0 }, block).op
  );
  assert.equal(pasted.sheets[0].cells.get("11,1").f, "A12*2");
  assert.deepEqual(neighbor(sheet, { r: 1, c: 0 }, 1, 0), { r: 3, c: 0 });
  assert.deepEqual(neighbor(sheet, { r: 3, c: 0 }, -1, 0), { r: 1, c: 0 });
  assert.deepEqual(neighbor(sheet, { r: 3, c: 0 }, 1, 0), { r: 5, c: 0 });
  const gone = run(book, removeRowsOp(sheet, 1, 4));
  assert.deepEqual(values(gone, ["0,0", "1,0", "2,0", "3,0"]), [
    "Nome",
    2,
    4,
    null,
  ]);
});

test("colar leva o menu suspenso; recortar tira da origem", () => {
  const rule = {
    id: "r",
    ranges: [{ r1: 0, c1: 0, r2: 1, c2: 0 }],
    items: [{ text: "a", color: null }],
    source: null,
    multiple: false,
    strict: true,
    style: "chip",
    help: "",
  };
  const book = bookWith(column(["a", "a"]), { rules: [rule] });
  const [sheet] = book.sheets;
  const src = { r1: 0, c1: 0, r2: 1, c2: 0 };
  const at = { r1: 0, c1: 3, r2: 0, c2: 3 };
  const ranges = (cut) =>
    run(
      book,
      pasteBlockOp(sheet, at, copyBlock(sheet, src, valueAt(book), cut)).op
    ).sheets[0].rules.map((r) => r.ranges.map((g) => g.c1));
  assert.deepEqual([ranges(false), ranges(true)], [[[0, 3]], [[3]]]);
});
