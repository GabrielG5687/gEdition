import test from "node:test";
import assert from "node:assert/strict";

import {
  ENABLED_OFFICE_KINDS,
  OFFICE_KINDS,
  draftDelay,
  moduleForName,
  officeKindForItem,
  officeDisplayName,
  officeRenameTarget,
  officeStatusLabel,
} from "./officeFormats.logic.js";

test("Desenho, Documento, Planilha, Apresentação e Quadro têm editor", () => {
  assert.deepEqual(
    ENABLED_OFFICE_KINDS.map((config) => config.kind),
    ["draw", "docs", "sheets", "slides", "quadro"]
  );
});

test("officeKindForItem reconhece arquivo do Escritório pela extensão", () => {
  assert.equal(
    officeKindForItem({ type: "file", name: "Fluxo.EXCALIDRAW" })?.kind,
    "draw"
  );
  assert.equal(
    officeKindForItem({ type: "folder", name: "a.excalidraw" }),
    null
  );
  assert.equal(officeKindForItem({ type: "file", name: "a.pdf" }), null);
  assert.equal(
    officeKindForItem({ type: "file", name: "a.mdoc" })?.kind,
    "docs"
  );
  assert.equal(
    officeKindForItem({ type: "file", name: "a.msheet" })?.kind,
    "sheets"
  );
  assert.equal(
    officeKindForItem({ type: "file", name: "a.pptx" })?.kind,
    "slides"
  );
  assert.equal(officeKindForItem(null), null);
});

test("planilha nova é .xlsx; a .msheet antiga abre e salva como está", () => {
  assert.equal(OFFICE_KINDS.sheets.extension, "xlsx");
  const old = officeKindForItem({ type: "file", name: "Antiga.msheet" });
  assert.equal(old.extension, "msheet");
  assert.equal(old.encoding, "utf8");
  assert.equal(old.nativeFormat, true);
});

test("arquivo do Excel abre no Planilhas e salva como .xlsx", () => {
  const xlsx = officeKindForItem({ type: "file", name: "Custos.XLSX" });
  assert.equal(xlsx.kind, "sheets");
  assert.equal(xlsx.extension, "xlsx");
  assert.equal(xlsx.encoding, "base64");
  assert.equal(xlsx.nativeFormat, false);
  assert.match(xlsx.mimeType, /spreadsheetml/);
  assert.equal(officeRenameTarget("Custos 2", xlsx), "Custos 2.xlsx");
  assert.equal(officeKindForItem({ type: "file", name: "a.xls" }), null);
});

test("documento novo é .docx; o .mdoc antigo abre e salva como está", () => {
  assert.equal(OFFICE_KINDS.docs.extension, "docx");
  assert.equal(OFFICE_KINDS.docs.encoding, "base64");
  const old = officeKindForItem({ type: "file", name: "Antigo.mdoc" });
  assert.equal(old.extension, "mdoc");
  assert.equal(old.mimeType, "application/vnd.gedition.doc+json");
});

test("arquivo do Word abre no Documentos e salva como .docx", () => {
  const docx = officeKindForItem({ type: "file", name: "Contrato.DOCX" });
  assert.equal(docx.kind, "docs");
  assert.equal(docx.extension, "docx");
  assert.equal(docx.encoding, "base64");
  assert.equal(docx.nativeFormat, false);
  assert.match(docx.mimeType, /wordprocessingml/);
  assert.equal(officeDisplayName("Contrato.docx", docx), "Contrato");
  assert.equal(officeRenameTarget("Contrato v2", docx), "Contrato v2.docx");

  const mdoc = officeKindForItem({ type: "file", name: "a.mdoc" });
  assert.equal(mdoc.encoding, "utf8");
  assert.equal(mdoc.nativeFormat, true);
  // .doc antigo é binário do Word 97: continua na prévia
  assert.equal(officeKindForItem({ type: "file", name: "a.doc" }), null);
  assert.equal(officeKindForItem({ type: "file", name: "docx" }), null);
});

test("officeDisplayName esconde só a extensão do tipo", () => {
  const draw = OFFICE_KINDS.draw;
  assert.equal(officeDisplayName("Fluxo.excalidraw", draw), "Fluxo");
  assert.equal(officeDisplayName("Fluxo.v2.excalidraw", draw), "Fluxo.v2");
  assert.equal(officeDisplayName("Fluxo.png", draw), "Fluxo.png");
});

test("officeRenameTarget mantém a extensão e recusa nome vazio", () => {
  const draw = OFFICE_KINDS.draw;
  assert.equal(
    officeRenameTarget(" Novo  fluxo ", draw),
    "Novo fluxo.excalidraw"
  );
  assert.equal(officeRenameTarget("a/b: c?", draw), "a-b- c-.excalidraw");
  assert.equal(officeRenameTarget("   ", draw), null);
});

test("officeStatusLabel cobre os estados do indicador", () => {
  assert.equal(officeStatusLabel({ status: "saving" }), "Salvando…");
  assert.equal(officeStatusLabel({ status: "dirty" }), "Alterações não salvas");
  assert.equal(
    officeStatusLabel({ status: "saved", readOnly: true }),
    "Somente leitura"
  );
  assert.equal(
    officeStatusLabel({
      status: "saved",
      savedAt: new Date(2026, 11, 18, 9, 5),
    }),
    "Salvo às 09:05"
  );
  assert.equal(officeStatusLabel({ status: "saved" }), "Salvo");
});

test("cópia local fica mais espaçada só quando a planilha é pesada", () => {
  assert.equal(draftDelay(0), 1000);
  assert.equal(draftDelay(30), 1000);
  assert.equal(draftDelay(200), 4000);
  assert.equal(draftDelay(5000), 10_000);
});

test("cada arquivo abre no programa dele", () => {
  const cases = {
    "Contrato.docx": "docs",
    "notas.TXT": "docs",
    "pagina.html": "docs",
    "Custos.xlsx": "sheets",
    "antiga.xls": "sheets",
    "dados.csv": "sheets",
    "Aula.pptx": "slides",
    "aula.odp": "slides",
    "fluxo.excalidraw": "draw",
    "Ideias.GQUADRO": "quadro",
    "foto.png": null,
    semExtensao: null,
  };
  for (const [name, module] of Object.entries(cases))
    assert.equal(moduleForName(name), module, name);
});
