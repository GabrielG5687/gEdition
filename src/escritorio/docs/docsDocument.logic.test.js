import test from "node:test";
import assert from "node:assert/strict";
import {
  EMPTY_DOC,
  buildDocsPayload,
  docsBaseName,
  formatAuthorName,
  readDocsContent,
} from "./docsDocument.logic.js";

test("readDocsContent aceita arquivo novo do Drive", () => {
  const doc = readDocsContent({
    type: "mdoc",
    schemaVersion: 4,
    page: null,
    header: null,
    footer: null,
    comments: [],
    content: { type: "doc", content: [{ type: "paragraph" }] },
  });
  assert.deepEqual(doc.content, EMPTY_DOC);
  assert.equal(doc.page, null);
  assert.deepEqual(doc.comments, []);
});

test("readDocsContent trata vazio, lixo e rascunhos de comentário", () => {
  assert.deepEqual(readDocsContent({}).content, EMPTY_DOC);
  assert.deepEqual(readDocsContent(null).content, EMPTY_DOC);
  const doc = readDocsContent({
    header: "<p>x</p>",
    comments: [{ id: "a" }, { id: "b", draft: true }, null, { text: "sem id" }],
  });
  assert.equal(doc.header, null);
  assert.deepEqual(
    doc.comments.map((c) => c.id),
    ["a"]
  );
});

test("buildDocsPayload monta o .mdoc v4 sem rascunhos", () => {
  const content = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Olá" }] }],
  };
  const payload = buildDocsPayload({
    content,
    page: { size: "A4" },
    header: EMPTY_DOC,
    footer: undefined,
    comments: [{ id: "a" }, { id: "b", draft: true }],
  });
  assert.equal(payload.type, "mdoc");
  assert.equal(payload.schemaVersion, 4);
  assert.deepEqual(payload.content, content);
  assert.deepEqual(payload.page, { size: "A4" });
  assert.deepEqual(payload.header, EMPTY_DOC);
  assert.equal(payload.footer, null);
  assert.deepEqual(
    payload.comments.map((c) => c.id),
    ["a"]
  );
});

test("formatAuthorName deixa o nome legível", () => {
  assert.equal(
    formatAuthorName("GABRIEL GUEDES RODRIGUES"),
    "Gabriel Guedes Rodrigues"
  );
  assert.equal(formatAuthorName("ana  DA silva"), "Ana da Silva");
  assert.equal(formatAuthorName(""), "Usuário");
});

test("docsBaseName tira a extensão e caracteres inválidos", () => {
  assert.equal(docsBaseName("Proposta.mdoc"), "Proposta");
  assert.equal(docsBaseName("a/b:c.MDOC"), "a_b_c");
  assert.equal(docsBaseName(""), "Documento");
});
