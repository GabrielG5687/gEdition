import test from "node:test";
import assert from "node:assert/strict";
import { LAYOUTS, THEMES, applyLayout, newSlide, textDoc, uid } from "./model.js";
import { SHAPES, shapePath } from "./shapes.js";
import { slideTextSchema } from "./textkit.js";
import { cleanText, isSafeLink } from "./slidesText.logic.js";
import {
  SlidesFormatError,
  buildSlidesPayload,
  cleanElement,
  readSlidesContent,
} from "./slidesDocument.logic.js";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const SIZE = { w: 960, h: 540 };
const clone = (v) => JSON.parse(JSON.stringify(v));
const withElement = (el) => ({ type: "mslide", schemaVersion: 4, slides: [{ elements: [el] }] });

test("layouts, temas e formas do gEdition passam pela conferência sem ressalvas", () => {
  for (const layout of LAYOUTS) {
    const raw = { type: "mslide", schemaVersion: 4, size: SIZE, slides: [newSlide(layout.id, SIZE)] };
    const { readOnly, notices, pres } = readSlidesContent(clone(raw));
    assert.deepEqual([readOnly, notices], [false, []], layout.id);
    assert.equal(pres.slides[0].elements.length, layout.items.length);
  }
  for (const theme of THEMES)
    assert.equal(readSlidesContent({ slides: [{}], theme: theme.id }).pres.theme, theme.id);
  for (const shape of SHAPES) {
    assert.equal(cleanElement({ type: "shape", shape: shape.id }).shape, shape.id);
    assert.doesNotMatch(shapePath(shape.id, 0, 0), /NaN|Infinity/);
  }
});

test("trocar o layout mantém o texto e não apaga o que sobrou com conteúdo", () => {
  const slide = newSlide("twoCol", SIZE);
  slide.elements.forEach((el, i) => (el.text = textDoc(`t${i}`)));
  const next = applyLayout(slide, "titleOnly", SIZE);
  assert.equal(next.elements.length, 3);
  assert.deepEqual(next.elements[0].text, textDoc("t0"));
});

test("arquivo vazio vira apresentação em branco; danificado nunca abre", () => {
  assert.equal(readSlidesContent(null).pres.slides.length, 1);
  assert.equal(readSlidesContent({ type: "mslide", schemaVersion: 4 }).readOnly, false);
  for (const bad of [
    [], "texto", { type: "msheet" }, { slides: [] }, { slides: {} }, { slides: [null] },
    { outro: 1 }, { slides: [{ elements: {} }] }, { slides: [{}], media: [] },
    { schemaVersion: 2, slides: [{}] },
  ])
    assert.throws(() => readSlidesContent(bad), SlidesFormatError, JSON.stringify(bad));
});

test("versão mais nova ou parte não entendida abre só para leitura", () => {
  const newer = readSlidesContent({ schemaVersion: 5, slides: [{}] });
  assert.deepEqual([newer.readOnly, newer.notices[0].code], [true, "newer"]);
  for (const el of [
    { type: "video" }, { type: "constructor" }, { type: "shape", shape: "toString" },
    { type: "shape", x: "10" }, { type: "shape", fill: "url(x)" }, { type: "shape", novo: 1 },
    { type: "image", media: "naoExiste" },
    { type: "shape", text: { type: "doc", content: [{ type: "table" }] } },
  ]) {
    const out = readSlidesContent(withElement(el));
    assert.deepEqual([out.readOnly, out.notices[0].code], [true, "partial"], JSON.stringify(el));
  }
  const size = readSlidesContent({ slides: [{}], size: { w: 1, h: 1 } });
  assert.deepEqual([size.readOnly, size.pres.size, size.notices.length], [true, SIZE, 1]);
});

test("links perigosos saem do texto, com aviso", () => {
  const link = (href) => ({
    type: "shape",
    text: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "a", marks: [{ type: "link", attrs: { href } }] }] }],
    },
  });
  for (const href of ["javascript:alert(1)", " JaVaScRiPt:alert(1)", "java\nscript:alert(1)", "file:///c:/x", "data:text/html,x"]) {
    const { pres, notices, readOnly } = readSlidesContent(withElement(link(href)));
    assert.doesNotMatch(JSON.stringify(pres), /"link"/);
    assert.deepEqual([notices[0].code, readOnly], ["links", false]);
  }
  for (const href of ["https://a.com", "http://a.com/x", "mailto:a@b.com"]) assert.ok(isSafeLink(href));
});

test("imagem externa fica guardada como endereço, sem virar imagem do arquivo", () => {
  const { pres } = readSlidesContent({ schemaVersion: 3, slides: [{ elements: [{ type: "image", src: "https://a.com/x.png" }] }] });
  const [el] = pres.slides[0].elements;
  assert.deepEqual([el.external, el.media], ["https://a.com/x.png", null]);
});

test("versão 3: a mesma foto é guardada uma vez, e só as usadas são gravadas", () => {
  const image = { type: "image", src: PNG, w: 10, h: 10 };
  const { pres, readOnly } = readSlidesContent({
    title: "x", schemaVersion: 3, slides: [{ bgImage: PNG, elements: [image] }, { elements: [image] }],
  });
  assert.equal(readOnly, false);
  assert.deepEqual(Object.keys(pres.media), ["m1"]);
  assert.equal(pres.slides[0].bgMedia, "m1");
  const saved = buildSlidesPayload({ ...pres, media: { ...pres.media, sobra: PNG } });
  assert.deepEqual(Object.keys(saved.media), ["m1"]);
  assert.deepEqual(readSlidesContent(clone(saved)).pres, pres);
});

test("sem identificador, todos chegam ao mesmo; repetido é trocado", () => {
  const raw = { slides: [{ elements: [{ type: "line" }, { type: "line" }] }, {}] };
  assert.deepEqual(readSlidesContent(clone(raw)).pres, readSlidesContent(clone(raw)).pres);
  const twice = readSlidesContent({ slides: [{ id: "a" }, { id: "a" }, { id: "__proto__" }] });
  assert.equal(new Set(twice.pres.slides.map((s) => s.id)).size, 3);
  assert.equal(new Set(Array.from({ length: 5000 }, () => uid())).size, 5000);
});

test("texto conferido é aceito pelo editor e não muda numa segunda leitura", () => {
  const doc = {
    type: "doc",
    content: [
      { type: "paragraph", attrs: { textAlign: "center", lineHeight: "1.5", indent: 0 }, content: [
        { type: "text", text: "a", marks: [{ type: "underline" }, { type: "bold" }] },
        { type: "text", text: "b", marks: [{ type: "bold" }, { type: "underline" }] },
        { type: "hardBreak" },
        { type: "text", text: "c", marks: [{ type: "textStyle", attrs: { color: "#ff0000", fontSize: 20, fontFamily: null } }] },
      ] },
      { type: "bulletList", content: [{ type: "listItem", content: [{ type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph" }] }] }] }] },
      { type: "bulletList", content: [] },
    ],
  };
  const issues = [];
  const clean = cleanText(doc, issues);
  assert.deepEqual(issues, []);
  assert.equal(clean.content[0].content[0].text, "ab");
  slideTextSchema().nodeFromJSON(clean).check();
  assert.deepEqual(cleanText(slideTextSchema().nodeFromJSON(clean).toJSON()), clean);
  assert.equal(cleanText(null), null);
});
