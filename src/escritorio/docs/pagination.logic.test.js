import test from "node:test";
import assert from "node:assert/strict";
import { Schema } from "@tiptap/pm/model";
import { remapBreaks } from "./pagination.js";

const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { group: "block", content: "text*" },
    text: {},
  },
});
const p = (t) => schema.node("paragraph", null, t ? [schema.text(t)] : []);
const doc = (...texts) => schema.node("doc", null, texts.map(p));

// Posição do início do bloco i (como a paginação guarda as quebras)
function blockPos(d, index) {
  let pos = 0;
  for (let i = 0; i < index; i += 1) pos += d.child(i).nodeSize;
  return pos;
}

test("alteração remota (documento inteiro substituído) mantém as quebras de página", () => {
  const before = doc("um", "dois", "três", "quatro");
  // Outra pessoa digita no segundo parágrafo: documento novo, objetos novos
  const after = doc("um", "dois e mais", "três", "quatro");
  const breaks = [
    { pos: blockPos(before, 1), height: 120 },
    { pos: blockPos(before, 3), height: 80 },
  ];
  const out = remapBreaks(breaks, before, after);
  assert.equal(out.length, 2);
  assert.equal(out[0].pos, blockPos(after, 1)); // antes da alteração: fica
  assert.equal(out[1].pos, blockPos(after, 3)); // depois: anda junto com o texto
  assert.equal(out[1].height, 80);
});

test("conteúdo igual não mexe nas quebras", () => {
  const a = doc("um", "dois");
  const b = doc("um", "dois");
  const breaks = [{ pos: blockPos(a, 1), height: 50 }];
  assert.deepEqual(remapBreaks(breaks, a, b), breaks);
});

test("parágrafo apagado: quebras seguintes recuam e nada fica fora do documento", () => {
  const before = doc("um", "dois", "três");
  const after = doc("um", "três");
  const breaks = [{ pos: blockPos(before, 2), height: 60 }];
  const out = remapBreaks(breaks, before, after);
  assert.equal(out.length, 1);
  assert.equal(out[0].pos, blockPos(after, 1));
  assert.ok(out.every((b) => b.pos <= after.content.size));
});

test("texto repetido nas pontas (aa → aaa) não gera posição inválida", () => {
  const before = doc("aa", "b");
  const after = doc("aaa", "b");
  const breaks = [{ pos: blockPos(before, 1), height: 40 }];
  const out = remapBreaks(breaks, before, after);
  assert.equal(out[0].pos, blockPos(after, 1));
});
