import test from "node:test";
import assert from "node:assert/strict";

import {
  sceneSignature,
  usedFiles,
  buildDrawPayload,
  readDrawContent,
} from "./drawScene.logic.js";

test("sceneSignature muda quando a versão de um elemento muda", () => {
  const a = sceneSignature([{ id: "1", version: 1 }], {});
  const b = sceneSignature([{ id: "1", version: 2 }], {});
  assert.notEqual(a, b);
  assert.equal(sceneSignature([{ id: "1", version: 1 }], {}), a);
  assert.notEqual(sceneSignature([{ id: "1", version: 1 }], { f: {} }), a);
});

test("usedFiles descarta imagens sem elemento vivo", () => {
  const files = { a: { id: "a" }, b: { id: "b" } };
  const out = usedFiles(
    [{ fileId: "a" }, { fileId: "b", isDeleted: true }],
    files
  );
  assert.deepEqual(Object.keys(out), ["a"]);
});

test("buildDrawPayload salva só elementos vivos e o fundo", () => {
  const payload = buildDrawPayload({
    elements: [{ id: "1" }, { id: "2", isDeleted: true }],
    appState: { viewBackgroundColor: "#000000", zoom: { value: 2 } },
    files: {},
  });
  assert.equal(payload.type, "excalidraw");
  assert.deepEqual(
    payload.elements.map((e) => e.id),
    ["1"]
  );
  assert.deepEqual(payload.appState, {
    viewBackgroundColor: "#000000",
    gridSize: null,
  });
});

test("readDrawContent aceita arquivo vazio", () => {
  assert.deepEqual(readDrawContent({}), {
    elements: [],
    appState: { viewBackgroundColor: "#ffffff", gridSize: null },
    files: {},
  });
  assert.deepEqual(readDrawContent(null).elements, []);
});
