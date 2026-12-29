import test from "node:test";
import assert from "node:assert/strict";
import { Schema } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";
import {
  hasFiles,
  insertImagesAt,
  splitImageFiles,
} from "./docsDrop.logic.js";

const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { group: "block", content: "text*" },
    image: { group: "block", attrs: { src: {} } },
    item: { group: "block", content: "paragraph block*" },
    caption: { group: "block", content: "paragraph" },
    text: {},
  },
});
const p = (text) => schema.node("paragraph", null, text ? schema.text(text) : []);
const run = (blocks, pos, sources = ["a"]) => {
  const state = EditorState.create({ doc: schema.node("doc", null, blocks) });
  const doc = state.apply(insertImagesAt(state, pos, sources)).doc;
  doc.check();
  const show = (node) =>
    node.type.name === "image"
      ? `[${node.attrs.src}]`
      : node.isTextblock
      ? node.textContent || "·"
      : `${node.type.name}(${node.children.map(show).join(" ")})`;
  return doc.children.map(show).join(" ");
};

test("no meio do texto divide o parágrafo e mantém a ordem das imagens", () => {
  assert.equal(run([p("abcd")], 3, ["1", "2"]), "ab [1] [2] cd");
});

test("nas pontas não cria parágrafo vazio", () => {
  assert.equal(run([p("ab"), p("cd")], 5), "ab [a] cd");
  assert.equal(run([p("ab"), p("cd")], 3), "ab [a] cd");
  assert.equal(run([p("ab"), p("cd")], 4), "ab [a] cd");
});

test("parágrafo vazio fica depois da imagem", () => {
  assert.equal(run([p("")], 1, ["1", "2"]), "[1] [2] ·");
});

test("dentro de lista e onde a imagem não cabe", () => {
  assert.equal(run([schema.node("item", null, [p("abcd")])], 4), "item(ab [a] cd)");
  assert.equal(run([schema.node("item", null, [p("")])], 2), "[a] item(·)");
  assert.equal(
    run([schema.node("caption", null, [p("abcd")]), p("x")], 4),
    "caption(abcd) [a] x"
  );
});

test("posição fora do documento não quebra", () => {
  assert.equal(run([p("ab")], 999), "ab [a]");
});

test("separa imagens de outros arquivos", () => {
  const files = [
    { name: "a.png", type: "image/png" },
    { name: "b.JPG", type: "" },
    { name: "c.pdf", type: "application/pdf" },
  ];
  const { images, others } = splitImageFiles(files);
  assert.deepEqual(images.map((f) => f.name), ["a.png", "b.JPG"]);
  assert.deepEqual(others.map((f) => f.name), ["c.pdf"]);
  assert.equal(hasFiles({ types: ["text/html"] }), false);
  assert.equal(hasFiles({ types: ["Files"] }), true);
});
