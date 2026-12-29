import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { DOMParser } from "@xmldom/xmldom";
import { convertFile } from "./convert.js";
import { rewriteXlsx } from "../sheets/sheetJs.js";
import { openSheets } from "../sheets/sheetsDocument.logic.js";
import { openSlides, buildSlidesPayload } from "../slides/slidesDocument.logic.js";
import { exportXlsx } from "../sheets/xlsxExport.js";
import { exportOdp } from "../slides/odp.js";
import { newPresentation, plainText, shapeEl, textDoc } from "../slides/model.js";
import { plainPresentation } from "./odpContent.js";

if (!global.DOMParser) global.DOMParser = DOMParser;
const bytes = async (blob) => new Uint8Array(await blob.arrayBuffer());

function oldBook(type) {
  const sheet = XLSX.utils.aoa_to_sheet([
    ["Produto", "Preço"],
    ["Café", 12.5],
    ["Chá", 7],
    [],
    ["Tabela de preços"],
  ]);
  sheet.B4 = { t: "n", v: 19.5, f: "SUM(B2:B3)" };
  sheet["!ref"] = "A1:B5";
  sheet["!merges"] = [{ s: { r: 4, c: 0 }, e: { r: 4, c: 1 } }];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Preços");
  return new Uint8Array(XLSX.write(book, { type: "array", bookType: type }));
}

for (const type of ["xls", "ods"])
  test(`.${type} abre como planilha editável, com fórmula e acentos`, async () => {
    const { book, readOnly } = openSheets(
      await convertFile(`Preços.${type}`, oldBook(type))
    );
    assert.equal(readOnly, false);
    const [sheet] = book.sheets;
    assert.equal(sheet.name, "Preços");
    assert.equal(sheet.cells.get("1,0").v, "Café");
    assert.equal(sheet.cells.get("1,1").v, 12.5);
    assert.equal(sheet.cells.get("3,1").v, 19.5);
    // O gravador de .xls da biblioteca não escreve fórmulas; o leitor lê
    if (type !== "xls") assert.equal(sheet.cells.get("3,1").f, "SUM(B2:B3)");
    assert.deepEqual(sheet.merges, [{ r1: 4, c1: 0, r2: 4, c2: 1 }]);
  });

test("a planilha exportada em .ods e .xls volta igual", async () => {
  const content = await convertFile("a.ods", oldBook("ods"));
  for (const type of ["ods", "xls"]) {
    const file = await rewriteXlsx(await exportXlsx(content), type);
    const { book } = openSheets(await convertFile(`a.${type}`, await bytes(file)));
    assert.equal(book.sheets[0].cells.get("2,0").v, "Chá");
    assert.equal(book.sheets[0].cells.get("3,1").v, 19.5);
    if (type === "ods")
      assert.equal(book.sheets[0].cells.get("3,1").f, "SUM(B2:B3)");
  }
});

test("texto antigo do Windows abre com os acentos certos", async () => {
  const ansi = Uint8Array.from("Ação\r\n\r\nfim", (ch) => ch.charCodeAt(0));
  const { content } = await convertFile("nota.txt", ansi);
  assert.deepEqual(
    content.content.map((p) => p.content?.[0].text ?? ""),
    ["Ação", "", "fim"]
  );
});

test(".mslide antigo e o da versão anterior abrem editáveis", async () => {
  const encode = (value) => new TextEncoder().encode(JSON.stringify(value));
  const first = {
    slides: [
      {
        bg: "#ffffff",
        elements: [
          { type: "text", x: 1, y: 2, width: 300, height: 0, text: "Olá", fontSize: 40, fill: "#111111" },
          { type: "ellipse", x: 5, y: 5, width: 50, height: 50, fill: "#ff0000", stroke: "#000000" },
        ],
      },
    ],
  };
  const { pres, readOnly } = openSlides(await convertFile("a.mslide", encode(first)));
  assert.equal(readOnly, false);
  assert.equal(plainText(pres.slides[0].elements[0].text), "Olá");
  assert.equal(pres.slides[0].elements[1].shape, "ellipse");

  const v3 = { type: "mslide", schemaVersion: 3, ...newPresentation(), title: "x" };
  assert.equal(openSlides(await convertFile("b.mslide", encode(v3))).readOnly, false);
});

test("exporta .odp com o texto e a imagem", async () => {
  const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const base = newPresentation();
  base.slides[0].elements = [
    shapeEl({ x: 10, y: 10, w: 200, h: 80, text: textDoc("Título") }),
    { id: "foto", type: "image", src: PNG, x: 50, y: 60, w: 70, h: 80, rot: 0 },
  ];
  const { pres } = openSlides({ type: "mslide", schemaVersion: 3, ...base });
  const { pres: again } = openSlides(buildSlidesPayload(pres));
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(await bytes(await exportOdp(plainPresentation(again, "Aula"))));
  assert.match(await zip.file("content.xml").async("string"), /Título/);
  assert.ok(Object.keys(zip.files).some((n) => n.startsWith("Pictures/")));
});

test("arquivo danificado diz que não foi alterado", async () => {
  await assert.rejects(convertFile("a.odp", new Uint8Array([1, 2, 3])), /não foi alterado/);
  await assert.rejects(convertFile("a.zip", new Uint8Array([1])), /não abre/);
});
