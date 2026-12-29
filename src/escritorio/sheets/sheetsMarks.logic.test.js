import test from "node:test";
import assert from "node:assert/strict";
import * as Y from "yjs";
import { newSheet, newWorkbook, parseRange } from "./model.js";
import { newAxes } from "./sheetsAxes.logic.js";
import { Cells } from "./sheetsCells.logic.js";
import { createSharedBook } from "./sheetsCollab.logic.js";
import { compareBooks } from "./sheetsCompare.logic.js";
import {
  buildSheetsPayload,
  readSheetsContent,
} from "./sheetsDocument.logic.js";
import { cell1, copyBlock, pasteBlockOp, sortOp } from "./sheetsEdit.logic.js";
import {
  addThreadOp,
  markedCells,
  newMarkId,
  noteAt,
  noteOp,
  threadOp,
  threadsAt,
} from "./sheetsMarks.logic.js";
import { applyOperation, revertOperation } from "./sheetsOperations.logic.js";

const rg = parseRange;
const entry = (id, text = `texto ${id}`, createdAt = 1000) => ({
  id,
  author: "Ana",
  authorId: 7,
  createdAt,
  text,
});
const thread = (id, r, c, extra = {}) => ({
  ...entry(id),
  r,
  c,
  resolved: false,
  replies: [],
  ...extra,
});
function sample() {
  const book = newWorkbook();
  book.sheets[0] = {
    ...book.sheets[0],
    cells: Cells.from({
      "0,0": { v: 3 },
      "1,0": { v: 1 },
      "2,0": { v: 2 },
    }),
    notes: { "0,0": "nota do três", "5,1": "vazia" },
    comments: [thread("t1", 1, 0), thread("t2", 8, 3, { resolved: true })],
  };
  return book;
}
const run = (book, op) => applyOperation(book, op).book;
const marks = (sheet) => [
  sheet.notes || {},
  (sheet.comments || []).map((t) => [t.id, t.r, t.c]),
];

test("identificador novo tem o formato do Excel e não se repete", () => {
  const ids = new Set(Array.from({ length: 200 }, newMarkId));
  assert.equal(ids.size, 200);
  for (const id of ids)
    assert.match(
      id,
      /^[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/
    );
});

test("nota: grava, troca, exclui com texto vazio e desfaz", () => {
  const book = newWorkbook();
  const [sheet] = book.sheets;
  assert.equal(noteOp(sheet, 0, 0, "  "), null);
  const done = applyOperation(book, noteOp(sheet, 2, 1, "a\r\nb"));
  assert.equal(noteAt(done.book.sheets[0], 2, 1).text, "a\nb");
  assert.equal(noteOp(done.book.sheets[0], 2, 1, "a\nb"), null);
  const gone = run(done.book, noteOp(done.book.sheets[0], 2, 1, " "));
  assert.equal("notes" in gone.sheets[0], false);
  assert.equal(
    "notes" in revertOperation(done.book, done.inverse).book.sheets[0],
    false
  );
});

test("comentário: cria, responde, resolve e exclui", () => {
  let book = newWorkbook();
  book = run(book, addThreadOp(book.sheets[0], 1, 1, entry("t1")));
  book = run(
    book,
    threadOp(book.sheets[0], "t1", (t) => ({
      ...t,
      replies: [entry("r2", "depois", 3000), entry("r1", "antes", 2000)],
    }))
  );
  const [t] = threadsAt(book.sheets[0], 1, 1);
  assert.deepEqual(
    t.replies.map((r) => r.id),
    ["r1", "r2"]
  );
  assert.deepEqual(markedCells(book.sheets[0]).get("1,1"), { comment: true });
  book = run(
    book,
    threadOp(book.sheets[0], "t1", (x) => ({ ...x, resolved: true }))
  );
  assert.equal(markedCells(book.sheets[0]).size, 0);
  assert.equal(threadsAt(book.sheets[0], 1, 1, { resolved: false }).length, 0);
  book = run(
    book,
    threadOp(book.sheets[0], "t1", () => null)
  );
  assert.equal("comments" in book.sheets[0], false);
  assert.equal(
    threadOp(book.sheets[0], "t1", () => null),
    null
  );
});

test("operação recusa nota e comentário inválidos", () => {
  const book = newWorkbook();
  const bad = (props) =>
    assert.throws(() =>
      applyOperation(book, { type: "sheetProps", sheetId: "pagina1", props })
    );
  bad({ notes: { "0,0": 5 } });
  bad({ notes: { "5000,0": "fora" } });
  bad({ notes: { "0,0": "x".repeat(30_001) } });
  bad({ comments: [thread("__proto__", 0, 0)] });
  bad({ comments: [thread("t", 0, 0), thread("t", 1, 0)] });
  bad({ comments: [thread("t", 0, 99)] });
  bad({ comments: [thread("t", 0, 0, { text: " " })] });
});

test("inserir e excluir linhas e colunas leva junto, e desfazer traz de volta", () => {
  const book = sample();
  const lines = (dim, at, count) => ({
    type: "lines",
    sheetId: "pagina1",
    dim,
    at,
    count,
  });
  const down = applyOperation(book, lines("row", 1, 2));
  assert.deepEqual(marks(down.book.sheets[0]), [
    { "0,0": "nota do três", "7,1": "vazia" },
    [
      ["t1", 3, 0],
      ["t2", 10, 3],
    ],
  ]);
  const gone = applyOperation(book, lines("col", 0, -1));
  assert.deepEqual(marks(gone.book.sheets[0]), [
    { "5,0": "vazia" },
    [["t2", 8, 2]],
  ]);
  for (const done of [down, gone])
    assert.deepEqual(
      marks(revertOperation(done.book, done.inverse).book.sheets[0]),
      marks(book.sheets[0])
    );
});

test("classificar leva a nota e o comentário com a linha", () => {
  const book = sample();
  const [sheet] = book.sheets;
  const next = run(
    book,
    sortOp(
      sheet,
      rg("A1:A3"),
      0,
      true,
      (r, c) => sheet.cells.get(`${r},${c}`)?.v
    )
  ).sheets[0];
  assert.equal(noteAt(next, 2, 0).text, "nota do três");
  assert.equal(threadsAt(next, 0, 0)[0].id, "t1");
  assert.equal(noteAt(next, 5, 1).text, "vazia");
});

test("copiar repete a nota e não o comentário; colar só valores não leva nenhum", () => {
  const book = sample();
  const [sheet] = book.sheets;
  const block = copyBlock(sheet, rg("A1:A2"), () => null);
  const all = run(book, pasteBlockOp(sheet, rg("C1:C4"), block).op).sheets[0];
  assert.equal(noteAt(all, 0, 2).text, "nota do três");
  assert.equal(noteAt(all, 2, 2).text, "nota do três");
  assert.deepEqual(threadsAt(all, 1, 2), []);
  assert.equal(threadsAt(all, 1, 0).length, 1);
  const values = run(
    book,
    pasteBlockOp(sheet, rg("C1:C4"), block, "values").op
  );
  assert.equal(noteAt(values.sheets[0], 0, 2), null);
  // Célula vazia com nota
  const empty = copyBlock(sheet, cell1(5, 1), () => null);
  const put = run(book, pasteBlockOp(sheet, cell1(6, 1), empty).op);
  assert.equal(noteAt(put.sheets[0], 6, 1).text, "vazia");
});

test("recortar move nota e comentário, na mesma página e para outra", () => {
  const book = sample();
  const [sheet] = book.sheets;
  const cut = copyBlock(sheet, rg("A1:A2"), () => null, true);
  // Respondido depois de recortar: vai o que está lá agora
  const now = run(
    book,
    threadOp(sheet, "t1", (t) => ({ ...t, replies: [entry("r1")] }))
  );
  const same = run(
    now,
    pasteBlockOp(now.sheets[0], cell1(1, 0), cut, "all", now.sheets[0]).op
  ).sheets[0];
  assert.equal(noteAt(same, 0, 0), null);
  assert.equal(noteAt(same, 1, 0).text, "nota do três");
  assert.equal(threadsAt(same, 2, 0)[0].replies.length, 1);
  assert.equal(same.comments.length, 2);

  const two = run(now, {
    type: "addSheet",
    sheet: newSheet("Outra", { id: "p2" }),
  });
  const moved = applyOperation(
    two,
    pasteBlockOp(two.sheets[1], cell1(3, 3), cut, "all", two.sheets[0]).op
  );
  assert.deepEqual(marks(moved.book.sheets[1]), [
    { "3,3": "nota do três" },
    [["t1", 4, 3]],
  ]);
  assert.deepEqual(marks(moved.book.sheets[0]), [
    { "5,1": "vazia" },
    [["t2", 8, 3]],
  ]);
  const back = revertOperation(moved.book, moved.inverse).book;
  assert.deepEqual(marks(back.sheets[0]), marks(two.sheets[0]));
});

test("mesclagem: a marca de qualquer célula dela aparece na primeira", () => {
  const sheet = { ...sample().sheets[0], merges: [rg("A1:B2")] };
  assert.deepEqual(markedCells(sheet).get("0,0"), {
    note: true,
    comment: true,
  });
  assert.equal(threadsAt(sheet, 0, 1)[0].id, "t1");
  assert.equal(noteAt(sheet, 1, 1).text, "nota do três");
});

test("vai e volta no conteúdo guardado e aparece na comparação", () => {
  const book = sample();
  const read = readSheetsContent(
    JSON.parse(JSON.stringify(buildSheetsPayload(book)))
  );
  assert.equal(read.readOnly, false);
  assert.deepEqual(marks(read.book.sheets[0]), marks(book.sheets[0]));
  const other = run(book, noteOp(book.sheets[0], 0, 0, "mudou"));
  assert.match(compareBooks(book, other).notes.join(), /notas ou comentários/);
  assert.deepEqual(compareBooks(book, read.book).notes, []);
});

// ---------------------------------------------------------------- em conjunto
function room(count, start = sample()) {
  const payload = JSON.stringify(buildSheetsPayload(start));
  const people = Array.from({ length: count }, () => {
    const ydoc = new Y.Doc();
    const me = { ydoc, inbox: [] };
    me.shared = createSharedBook({
      ydoc,
      base: readSheetsContent(JSON.parse(payload)).book,
      onBook: (book) => {
        me.book = book;
      },
    });
    return me;
  });
  people[0].shared.seed();
  const first = Y.encodeStateAsUpdate(people[0].ydoc);
  people.forEach((p) => {
    Y.applyUpdate(p.ydoc, first, "remote");
    p.book = p.shared.open();
    p.ydoc.on("update", (update, origin) => {
      if (origin !== "remote")
        people.forEach((o) => o !== p && o.inbox.push(update));
    });
    p.act = (build) => {
      p.book = run(p.book, build(p.book.sheets[0]));
      p.shared.write(p.book);
    };
  });
  const sync = () =>
    people.forEach((p) =>
      p.inbox.splice(0).forEach((u) => Y.applyUpdate(p.ydoc, u, "remote"))
    );
  return { people, sync };
}
const answer = (id, time) => (sheet) =>
  threadOp(sheet, "t1", (t) => ({
    ...t,
    replies: [...t.replies, entry(id, id, time)],
  }));
const insertTop = (sheet) => ({
  type: "lines",
  sheetId: sheet.id,
  dim: "row",
  at: 0,
  count: 1,
});

test("duas pessoas respondem e resolvem ao mesmo tempo sem perder nada", () => {
  const { people, sync } = room(3);
  const [a, b, c] = people;
  assert.deepEqual(marks(b.book.sheets[0]), marks(sample().sheets[0]));
  a.act(answer("ra", 5000));
  b.act(answer("rb", 4000));
  c.act((s) => threadOp(s, "t1", (t) => ({ ...t, resolved: true })));
  sync();
  for (const p of people) {
    const [t] = threadsAt(p.book.sheets[0], 1, 0);
    assert.deepEqual(
      t.replies.map((r) => r.id),
      ["rb", "ra"]
    );
    assert.equal(t.resolved, true);
  }
});

test("linha inserida por outra pessoa: nota e comentário ficam na célula certa", () => {
  const { people, sync } = room(2);
  const [a, b] = people;
  a.act(insertTop);
  b.act((s) => noteOp(s, 2, 0, "nova"));
  b.act((s) => addThreadOp(s, 2, 1, entry("t9")));
  sync();
  for (const p of people) {
    const [sheet] = p.book.sheets;
    assert.equal(noteAt(sheet, 3, 0).text, "nova");
    assert.equal(noteAt(sheet, 1, 0).text, "nota do três");
    assert.equal(threadsAt(sheet, 3, 1)[0].id, "t9");
    assert.equal(threadsAt(sheet, 2, 0)[0].id, "t1");
  }
});

test("excluir a linha e desfazer traz a nota e a conversa, com a resposta de quem escrevia", () => {
  const { people, sync } = room(2);
  const [a, b] = people;
  a.act((s) => ({
    type: "lines",
    sheetId: s.id,
    dim: "row",
    at: 0,
    count: -2,
  }));
  b.act(answer("rb", 4000));
  sync();
  assert.equal(b.book.sheets[0].comments.length, 1);
  a.shared.travel("undo");
  sync();
  for (const p of people) {
    assert.equal(noteAt(p.book.sheets[0], 0, 0).text, "nota do três");
    assert.equal(threadsAt(p.book.sheets[0], 1, 0)[0].replies.length, 1);
  }
});

test("excluir nota, resposta e conversa chega a todos, e desfazer volta", () => {
  const { people, sync } = room(2);
  const [a, b] = people;
  a.act(answer("ra", 5000));
  a.act((s) => noteOp(s, 0, 0, ""));
  a.act((s) => threadOp(s, "t1", (t) => ({ ...t, replies: [] })));
  sync();
  assert.equal(noteAt(b.book.sheets[0], 0, 0), null);
  assert.equal(threadsAt(b.book.sheets[0], 1, 0)[0].replies.length, 0);
  a.act((s) => threadOp(s, "t1", () => null));
  sync();
  assert.deepEqual(threadsAt(b.book.sheets[0], 1, 0), []);
  a.shared.travel("undo");
  sync();
  assert.equal(threadsAt(b.book.sheets[0], 1, 0).length, 1);
});

test("conteúdo inválido vindo da sala não entra", () => {
  const { people } = room(1);
  const [a] = people;
  const meta = a.ydoc.getMap("meta");
  a.ydoc.transact(() => {
    meta.set("cm:pagina1:ruim", { author: "x", createdAt: "ontem", text: "a" });
    meta.set("cp:pagina1:ruim", "1,1");
    meta.set("cm:pagina1:solto", { author: "x", createdAt: 1, text: "a" });
    meta.set("note:pagina1:4,4", { html: "<b>" });
    meta.set("note:pagina1:2,2", "boa");
  }, "remote");
  const [sheet] = a.book.sheets;
  assert.deepEqual(
    sheet.comments.map((t) => t.id),
    ["t1", "t2"]
  );
  assert.deepEqual(Object.keys(sheet.notes), ["0,0", "1,1", "5,1"]);
  assert.equal(sheet.notes["1,1"], "boa");
});

test("página nova com notas entra inteira", () => {
  const book = run(newWorkbook(), {
    type: "addSheet",
    sheet: newSheet("N", { id: "n1", notes: { "1,1": "oi" } }),
  });
  assert.equal(noteAt(book.sheets[1], 1, 1).text, "oi");
  assert.ok(newAxes(book.sheets[1]));
});
