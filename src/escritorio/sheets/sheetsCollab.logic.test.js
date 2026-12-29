import test from "node:test";
import assert from "node:assert/strict";
import * as Y from "yjs";
import { newSheet, rangeAddr } from "./model.js";
import { Cells } from "./sheetsCells.logic.js";
import {
  createSharedBook,
  readSelection,
  relocate,
  shareSelection,
} from "./sheetsCollab.logic.js";
import {
  buildSheetsPayload,
  readSheetsContent,
} from "./sheetsDocument.logic.js";
import {
  SheetsOperationError,
  applyOperation,
} from "./sheetsOperations.logic.js";

const FILE = {
  type: "msheet",
  schemaVersion: 4,
  styles: [{ b: true }],
  sheets: [
    {
      id: "p1",
      name: "Página1",
      rows: 12,
      cols: 6,
      cells: {
        "0,0": { v: "Item", s: 0 },
        "4,0": { v: 10 },
        "5,0": { v: 20 },
        "6,0": { v: null, f: "SUM(A5:A6)" },
        "7,0": { v: null, f: "A5*2" },
      },
      merges: [{ r1: 9, c1: 0, r2: 10, c2: 1 }],
      rowH: { 5: 40 },
    },
    {
      id: "p2",
      name: "Resumo",
      rows: 5,
      cols: 5,
      cells: { "0,0": { v: null, f: "Página1!A6+1" } },
    },
  ],
  charts: [],
};

/** Uma sala simulada: cada pessoa tem a sua cópia e as alterações chegam quando se pede. */
function room(names, file = FILE) {
  const people = names.map((name) => {
    const ydoc = new Y.Doc();
    const me = { name, ydoc, inbox: [], calls: 0 };
    me.shared = createSharedBook({
      ydoc,
      base: readSheetsContent(structuredClone(file)).book,
      onBook: (book) => {
        me.book = book;
        me.calls += 1;
      },
    });
    return me;
  });
  people[0].shared.seed();
  const first = Y.encodeStateAsUpdate(people[0].ydoc);
  people.forEach((p) => {
    Y.applyUpdate(p.ydoc, first, "remote");
    assert.ok(p.shared.isReady());
    p.book = p.shared.open();
    p.ydoc.on("update", (update, origin) => {
      if (origin !== "remote")
        people.forEach((other) => other !== p && other.inbox.push(update));
    });
    p.act = (op, options) => {
      p.book = applyOperation(p.book, op).book;
      p.shared.write(p.book, options);
    };
    p.receive = () =>
      p.inbox.splice(0).forEach((u) => Y.applyUpdate(p.ydoc, u, "remote"));
    p.cell = (k, si = 0) => p.book.sheets[si].cells.get(k);
  });
  return { people, sync: () => people.forEach((p) => p.receive()) };
}
const view = (book) => {
  const payload = structuredClone(buildSheetsPayload(book));
  payload.sheets.forEach((s) => {
    s.cells = Object.entries(s.cells)
      .map(([k, c]) => [
        k,
        { ...c, s: c.s == null ? null : payload.styles[c.s] },
      ])
      .sort(([a], [b]) => (a < b ? -1 : 1));
    s.merges = s.merges.map(rangeAddr).sort();
  });
  delete payload.styles;
  for (const axes of Object.values(payload.axes)) {
    delete axes.rows.next;
    delete axes.cols.next;
  }
  return JSON.parse(JSON.stringify(payload));
};
const put = (k, cell, sheetId = "p1") => ({
  type: "cells",
  sheetId,
  cells: [[k, cell]],
});
const insert = (at, count = 1, dim = "row") => ({
  type: "lines",
  sheetId: "p1",
  dim,
  at,
  count,
});

test("abrir a sala mostra exatamente o conteúdo do arquivo", () => {
  const { people } = room(["Ana", "Bia"]);
  const file = view(readSheetsContent(structuredClone(FILE)).book);
  people.forEach((p) => assert.deepEqual(view(p.book), file));
});

test("digitar numa linha enquanto outra pessoa insere acima dela", () => {
  const { people, sync } = room(["Ana", "Bia"]);
  const [ana, bia] = people;
  ana.act(insert(1, 2));
  bia.act(put("4,1", { v: "obs" }));
  sync();
  people.forEach((p) => {
    assert.equal(p.cell("6,0").v, 10);
    assert.equal(p.cell("6,1").v, "obs");
    assert.equal(p.cell("8,0").f, "SUM(A7:A8)");
    assert.equal(p.cell("0,0", 1).f, "Página1!A8+1");
  });
  assert.deepEqual(view(ana.book), view(bia.book));
});

test("fórmula escrita durante a inserção e duas inserções juntas apontam certo", () => {
  const { people, sync } = room(["Ana", "Bia", "Caio"]);
  const [ana, bia, caio] = people;
  ana.act(insert(1));
  bia.act(insert(5));
  caio.act(put("0,3", { v: null, f: "A5+$A$6+SUM(A5:A6)" }));
  sync();
  people.forEach((p) => {
    assert.equal(p.book.sheets[0].rows, 14);
    assert.equal(p.cell("0,3").f, "A6+$A$8+SUM(A6:A8)");
    assert.equal(p.cell("8,0").f, "SUM(A6:A8)");
    assert.equal(p.cell("9,0").f, "A6*2");
  });
});

test("inserir linha não passa por cima de quem edita a fórmula ao mesmo tempo", () => {
  for (const order of [
    [0, 1],
    [1, 0],
  ]) {
    const { people, sync } = room(["Ana", "Bia"]);
    people[order[0]].act(insert(1));
    people[order[1]].act(put("6,0", { v: null, f: "SUM(A5:A6)*3" }));
    sync();
    people.forEach((p) => assert.equal(p.cell("7,0").f, "SUM(A6:A7)*3"));
  }
});

test("referência a uma linha excluída por outra pessoa vira #REF!", () => {
  const { people, sync } = room(["Ana", "Bia"]);
  people[0].act(insert(4, -1));
  people[1].act(put("0,3", { v: null, f: "A5+1" }));
  sync();
  people.forEach((p) => assert.equal(p.cell("0,3").f, "#REF!+1"));
});

test("renomear a página enquanto outra pessoa escreve uma fórmula para ela", () => {
  const { people, sync } = room(["Ana", "Bia"]);
  people[0].act({ type: "renameSheet", sheetId: "p1", name: "Vendas 2026" });
  people[1].act(put("1,1", { v: null, f: "Página1!A5" }, "p2"));
  sync();
  people.forEach((p) => assert.equal(p.cell("1,1", 1).f, "'Vendas 2026'!A5"));
});

test("formatar não desfaz o que outra pessoa digitou na mesma célula", () => {
  const { people, sync } = room(["Ana", "Bia"]);
  people[0].act(put("4,0", { v: 10, s: { b: true } }));
  people[1].act(put("4,0", { v: 99 }));
  sync();
  people.forEach((p) =>
    assert.deepEqual(p.cell("4,0"), { v: 99, s: { b: true } })
  );
});

test("desfazer volta só o que eu fiz", () => {
  const { people, sync } = room(["Ana", "Bia"]);
  const [ana, bia] = people;
  const before = view(ana.book);
  ana.act(put("4,0", { v: 11 }), { sheetId: "p1" });
  ana.act(insert(5, -1), { sheetId: "p1" });
  sync();
  bia.act(put("0,2", { v: "da Bia" }));
  sync();
  assert.deepEqual(ana.shared.travel("undo"), { sheetId: "p1" });
  assert.deepEqual(ana.shared.travel("undo"), { sheetId: "p1" });
  assert.equal(ana.shared.canUndo(), false);
  sync();
  people.forEach((p) => assert.equal(p.cell("0,2").v, "da Bia"));
  bia.shared.travel("undo");
  sync();
  people.forEach((p) => assert.deepEqual(view(p.book), before));
  ana.shared.travel("redo");
  ana.shared.travel("redo");
  assert.equal(ana.cell("4,0").v, 11);
  assert.equal(ana.book.sheets[0].rows, 11);
});

test("desfazer não apaga o que outra pessoa pôs depois na mesma célula", () => {
  const { people, sync } = room(["Ana", "Bia"]);
  people[0].act(put("4,0", { v: 11 }));
  sync();
  people[1].act(put("4,0", { v: 12 }));
  sync();
  people[0].shared.travel("undo");
  sync();
  people.forEach((p) => assert.equal(p.cell("4,0").v, 12));
});

test("ajustes seguidos do mesmo grupo viram um passo só", () => {
  const { people } = room(["Ana"]);
  const [ana] = people;
  for (const px of [50, 60, 70])
    ana.act(
      { type: "sizes", sheetId: "p1", dim: "row", sizes: [[5, px]] },
      { group: "altura" }
    );
  ana.shared.travel("undo");
  assert.equal(ana.book.sheets[0].rowH[5], 40);
  assert.equal(ana.shared.canUndo(), false);
});

test("conteúdo perigoso ou inválido vindo da sala não entra", () => {
  const { people } = room(["Ana"]);
  const [ana] = people;
  ana.ydoc.transact(() => {
    ana.ydoc
      .getMap("cells")
      .set("p1|1,1", { v: "x", link: "javascript:alert(1)" });
    ana.ydoc.getMap("styles").set("p1|1,1", { font: 'x";}body{', b: true });
    ana.ydoc.getMap("meta").set("m:p1:1,1", "999,1");
    ana.ydoc.getMap("meta").set("chart:z", { at: 1, chart: { sheetId: "p1" } });
    ana.ydoc.getMap("meta").set("h:p1:1", -5);
  }, "remote");
  assert.deepEqual(ana.cell("0,0"), { v: "x", s: { b: true } });
  assert.deepEqual(ana.book.charts, []);
  assert.equal(ana.book.sheets[0].merges.length, 1);
  assert.equal(ana.book.sheets[0].rowH[0], undefined);
});

test("seleção dos outros acompanha as linhas inseridas", () => {
  const { people } = room(["Ana"]);
  const [ana] = people;
  const before = ana.book;
  const range = { r1: 4, c1: 0, r2: 5, c2: 1 };
  const cursor = shareSelection(ana.book, "p1", { r: 4, c: 0 }, range);
  ana.act(insert(2, 3));
  assert.deepEqual(readSelection(ana.book, cursor).range, {
    r1: 7,
    c1: 0,
    r2: 8,
    c2: 1,
  });
  assert.deepEqual(relocate(before, ana.book, "p1", { r: 4, c: 0 }), {
    r: 7,
    c: 0,
  });
  ana.act(insert(7, -1));
  assert.equal(relocate(before, ana.book, "p1", { r: 4, c: 0 }), null);
  assert.equal(readSelection(ana.book, { sheet: "__proto__" }), null);
});

test("colar muito de uma vez sai em envios que o servidor aceita", () => {
  const { people, sync } = room(["Ana", "Bia"]);
  const [ana, bia] = people;
  const sizes = [];
  ana.ydoc.on("update", (u) => sizes.push(u.byteLength));
  ana.act({
    type: "cells",
    sheetId: "p1",
    cells: Array.from({ length: 72 }, (_, i) => [
      `${Math.floor(i / 6)},${i % 6}`,
      { v: "é".repeat(40_000) },
    ]),
  });
  assert.ok(sizes.length > 1 && Math.max(...sizes) < 4_000_000, `${sizes}`);
  sync();
  assert.deepEqual(view(bia.book), view(ana.book));
  ana.shared.travel("undo");
  assert.equal(ana.cell("4,0").v, 10);
});

test("edições ao acaso com atraso terminam iguais para todos", () => {
  let seed = 7;
  const rnd = (n) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * n);
  };
  for (let round = 0; round < 60; round++) {
    const { people, sync } = room(["Ana", "Bia", "Caio"]);
    for (let step = 0; step < 40; step++) {
      const p = people[rnd(3)];
      const sheet = p.book.sheets[rnd(p.book.sheets.length)];
      const r = rnd(sheet.rows);
      const c = rnd(sheet.cols);
      const id = sheet.id;
      const cellAt = `${r},${c}`;
      const old = sheet.cells.get(cellAt);
      const tag = `${round}x${step}`;
      const op = [
        () => put(cellAt, { ...old, f: undefined, v: rnd(100) }, id),
        () => put(cellAt, { v: null, f: `A${1 + rnd(9)}+Resumo!B2` }, id),
        () => put(cellAt, null, id),
        () => put(cellAt, { v: null, ...old, s: { size: 8 + rnd(9) } }, id),
        () => ({
          ...insert(r, 1 + rnd(2), rnd(2) ? "row" : "col"),
          at: Math.min(r, c),
          sheetId: id,
        }),
        () => ({
          ...insert(Math.min(r, c), -1, rnd(2) ? "row" : "col"),
          sheetId: id,
        }),
        () => ({
          type: "sizes",
          sheetId: id,
          dim: "row",
          sizes: [[r, rnd(3) ? 30 + rnd(50) : null]],
        }),
        () => ({
          type: "merges",
          sheetId: id,
          merges: rnd(2) ? [] : [{ r1: 0, c1: 0, r2: rnd(3), c2: 1 }],
          cells: [],
        }),
        () => ({
          type: "addSheet",
          sheet: newSheet(`N${rnd(4)}`, {
            id: `n${tag}`,
            rows: 4,
            cols: 4,
            cells: Cells.from([["1,1", { v: tag }]]),
          }),
        }),
        () => ({ type: "removeSheet", sheetId: id }),
        () => ({ type: "moveSheet", sheetId: id, index: 0 }),
        () => ({ type: "renameSheet", sheetId: id, name: `R${rnd(3)}` }),
        () => ({
          type: "chart",
          id: `g${rnd(3)}`,
          chart: {
            id: `g${rnd(3)}`,
            sheetId: id,
            data: { r1: 0, c1: 0, r2: r, c2: c },
          },
        }),
        () => ({
          type: "sheetProps",
          sheetId: id,
          props: { hidden: Boolean(rnd(2)) },
        }),
        () => "undo",
        () => "redo",
        () => "receive",
        () => "receive",
      ][rnd(18)]();
      if (op === "receive") p.receive();
      else if (typeof op === "string") p.shared.travel(op);
      else
        try {
          p.act(op);
        } catch (err) {
          if (!(err instanceof SheetsOperationError)) throw err;
        }
      // O que está na tela é sempre o que a sala tem
      const fresh = createSharedBook({
        ydoc: p.ydoc,
        base: readSheetsContent(structuredClone(FILE)).book,
      });
      assert.deepEqual(view(p.book), view(fresh.open()), `${round}/${step}`);
      fresh.destroy();
    }
    sync();
    sync();
    const [a, b, c] = people.map((p) => view(p.book));
    assert.deepEqual(a, b, `rodada ${round}`);
    assert.deepEqual(a, c, `rodada ${round}`);
    // O arquivo salvo abre inteiro, sem nada recusado
    const saved = readSheetsContent(
      JSON.parse(JSON.stringify(buildSheetsPayload(people[0].book)))
    );
    assert.equal(saved.readOnly, false, JSON.stringify(saved.notices));
  }
});
