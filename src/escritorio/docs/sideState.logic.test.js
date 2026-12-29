import test from "node:test";
import assert from "node:assert/strict";
import {
  applySideChanges,
  sideChanges,
  sideEntries,
} from "./sideState.logic.js";

const base = {
  page: { size: "a4" },
  header: null,
  footer: null,
  comments: [{ id: "a", text: "um" }],
};

test("só o que mudou é enviado, sem o comentário em rascunho", () => {
  const after = {
    ...base,
    header: { type: "doc" },
    comments: [
      { id: "b", text: "dois" },
      { id: "c", text: "", draft: true },
    ],
  };
  assert.deepEqual(sideChanges(sideEntries(base), sideEntries(base)), []);
  assert.deepEqual(sideChanges(sideEntries(base), sideEntries(after)), [
    ["header", { type: "doc" }],
    ["comment:a", null],
    ["comment:b", { id: "b", text: "dois" }],
  ]);
});

test("comentários feitos ao mesmo tempo por duas pessoas ficam os dois", () => {
  const entries = sideEntries(base);
  const ana = {
    ...base,
    comments: [...base.comments, { id: "x", text: "Ana" }],
  };
  const bob = {
    ...base,
    comments: [
      { id: "a", text: "editado" },
      { id: "y", text: "Bob" },
      { id: "z", text: "", draft: true },
    ],
  };
  const merged = applySideChanges(bob, sideChanges(entries, sideEntries(ana)));
  assert.deepEqual(
    merged.comments.map((c) => c.id),
    ["a", "y", "z", "x"]
  );
  assert.equal(merged.comments[0].text, "editado");
  const removed = applySideChanges(merged, [
    ["comment:a", null],
    ["footer", { type: "doc" }],
  ]);
  assert.deepEqual(
    removed.comments.map((c) => c.id),
    ["y", "z", "x"]
  );
  assert.deepEqual(removed.footer, { type: "doc" });
});
