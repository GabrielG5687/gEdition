import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";
import { LAYOUTS, THEMES, newPresentation, newSlide } from "./model.js";
import { SHAPES } from "./shapes.js";
import { exportPptx, parseColor } from "./pptxExport.js";
import { importPptx } from "./pptxImport.js";
import { lossList } from "./pptxParts.js";
import { TRANSITIONS, readSlidesContent } from "./slidesDocument.logic.js";

if (!global.DOMParser) global.DOMParser = DOMParser;

const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const open = (raw) => readSlidesContent({ type: "mslide", schemaVersion: 4, ...raw }).pres;
const save = (pres, options) => exportPptx(pres, { type: "nodebuffer", ...options });
const P = (content, attrs) => ({ type: "paragraph", ...(attrs ? { attrs } : {}), ...(content ? { content } : {}) });
const T = (text, ...marks) => ({ type: "text", text, ...(marks.length ? { marks } : {}) });
const doc = (...content) => ({ type: "doc", content });
const li = (...content) => ({ type: "listItem", content });
/** Sem os identificadores, que vêm da posição. */
const plain = (pres) =>
  JSON.parse(JSON.stringify(pres.slides.map(({ id, ...s }) => ({ ...s, elements: s.elements.map(({ id: _, ...e }) => e) }))));
const round = async (pres, options) => {
  const raw = await importPptx(await save(pres, options));
  return { raw, pres: readSlidesContent(raw).pres };
};
/** Troca uma parte do arquivo, para imitar o que outros programas gravam. */
const patch = async (buffer, changes) => {
  const zip = await JSZip.loadAsync(buffer);
  for (const [path, change] of Object.entries(changes))
    zip.file(path, change((await zip.file(path)?.async("string")) ?? ""));
  return zip.generateAsync({ type: "nodebuffer" });
};
const box = (extra) => ({ type: "shape", x: 100, y: 80, w: 300, h: 120, ...extra });
const deck = (...elements) => open({ slides: [{ elements }] });
const inTree = (xml) => (s) => s.replace("</p:spTree>", `${xml}</p:spTree>`);

test("ida e volta mantém texto, listas, formas, linhas, imagens, notas e transições", async () => {
  const pres = open({
    theme: "oceano",
    media: { foto: PNG },
    slides: [
      {
        layout: "titleBody", notes: "Linha 1\n\nLinha <3> & fim", transition: { type: "fade", duration: 1.3 },
        elements: [
          box({ ph: "title", text: doc(P([T("Título & cia")])) }),
          box({
            ph: "body",
            text: doc(
              P([T("a "), T("negrito", { type: "bold" }), T(" x2", { type: "superscript" })], { textAlign: "center", lineHeight: "1.5", spaceAfter: 6 }),
              P([T("recuado")], { indent: 2 }),
              { type: "bulletList", content: [
                li(P([T("um")]), P([T("continua")]), { type: "orderedList", attrs: { start: 3 }, content: [li(P([T("três")])), li(P([T("quatro")]))] }),
                li(P([T("dois", { type: "textStyle", attrs: { color: "#ff0000", fontFamily: "Georgia", fontSize: 22 } })])),
              ] },
              P(),
              P([T("site", { type: "link", attrs: { href: "https://gedition.com.br/?a=1&b=2" } }), { type: "hardBreak" }, T("fim", { type: "italic" }, { type: "strike" }, { type: "underline" })])
            ),
          }),
        ],
      },
      {
        layout: "blank", hidden: true, bg: "#abcdef",
        elements: [
          box({ shape: "ellipse", fill: "#11223380", stroke: "#445566", strokeWidth: 3, dash: "dashDot", rot: 30, flipH: true, valign: "middle", pad: [1, 2, 3, 4], font: { family: "Verdana", size: 20, color: "#123456" }, text: doc(P([T("oi")])) }),
          { type: "line", x1: 400, y1: 300, x2: 100, y2: 50, stroke: "#ff0000", strokeWidth: 2, dash: "dot", arrowStart: true, arrowEnd: false },
          { type: "image", media: "foto", x: 1, y: 2, w: 30, h: 40, alt: 'Foto "A"', crop: [0.1, 0.2, 0.3, 0.05], stroke: "#00ff00", strokeWidth: 4 },
        ],
      },
    ],
  });
  const back = await round(pres);
  const [a, b] = [plain(pres), plain(back.pres)];
  a[1].elements[2].media = "m1";
  assert.deepEqual(b, a);
  assert.equal(back.pres.media.m1, PNG);
  assert.equal(back.pres.theme, "oceano");
  assert.deepEqual(back.raw.losses, []);
  const again = await round(back.pres);
  assert.deepEqual(plain(again.pres), b);
});

test("todas as formas, transições, temas e layouts voltam iguais", async () => {
  for (const theme of THEMES) {
    const size = { w: 960, h: 540 };
    const slides = [
      ...LAYOUTS.map(({ id }) => newSlide(id, size)),
      ...TRANSITIONS.map((t) => ({ ...newSlide("blank", size), transition: { type: t.id ?? t, duration: (t.id ?? t) === "none" ? 0.5 : 0.8 } })),
      { ...newSlide("blank", size), elements: SHAPES.map((s) => box({ shape: s.id, fill: "#336699" })) },
    ];
    const pres = open({ theme: theme.id, size, slides });
    const back = await round(pres);
    // A posição do layout é uma fração do slide: compara até o centésimo de px
    const near = (list) => JSON.parse(JSON.stringify(plain({ slides: list })), (_, v) => (typeof v === "number" ? Math.round(v * 100) / 100 : v));
    assert.deepEqual(near(back.pres.slides), near(pres.slides), theme.id);
    assert.equal(back.pres.theme, theme.id);
    assert.deepEqual(back.raw.losses, []);
  }
});

test("o arquivo traz layouts, espaços de título e tema de verdade", async () => {
  const pres = open(newPresentation());
  pres.slides[0].notes = "nota";
  const zip = await JSZip.loadAsync(await save(pres));
  const names = Object.keys(zip.files);
  assert.ok(names.every((n) => !n.endsWith("/")), "sem entradas de pasta");
  assert.equal(names.filter((n) => /slideLayouts\/[^/]+\.xml$/.test(n)).length, LAYOUTS.length);
  assert.match(await zip.file("ppt/slides/slide1.xml").async("string"), /<p:ph type="title"/);
  // Toda parte é declarada e toda ligação aponta para algo que existe
  const types = await zip.file("[Content_Types].xml").async("string");
  for (const [, part] of types.matchAll(/PartName="\/([^"]+)"/g)) assert.ok(zip.file(part), part);
  for (const name of names.filter((n) => n.endsWith(".rels"))) {
    const from = name.replace(/_rels\/([^/]*)\.rels$/, "$1");
    for (const [, target] of (await zip.file(name).async("string")).matchAll(/Target="([^"]+)"/g))
      assert.ok(zip.file(decodeURI(new URL(target, `http://x/${from}`).pathname.slice(1))), `${name} → ${target}`);
  }
  for (const name of names.filter((n) => /\.(xml|rels)$/.test(n)))
    new DOMParser({ onError: (level, message) => assert.fail(`${name}: ${message}`) }).parseFromString(await zip.file(name).async("string"), "text/xml");
  // Sem dados de quem editou
  assert.doesNotMatch(await zip.file("docProps/core.xml").async("string"), /@/);
});

test("cores do tema de outro programa, inclusive a do Windows, viram a cor certa", async () => {
  const buffer = await patch(await save(deck(box({ fill: "#000000" }), box({ fill: "#000000" }))), {
    "ppt/theme/theme1.xml": (s) =>
      s.replace(/clrScheme name="[^"]*"/, 'clrScheme name="Office"')
        .replace(/<a:dk1>.*?<\/a:dk1>/, '<a:dk1><a:sysClr val="windowText" lastClr="112233"/></a:dk1>')
        .replace(/<a:accent1>.*?<\/a:accent1>/, '<a:accent1><a:srgbClr val="4472C4"/></a:accent1>'),
    "ppt/slides/slide1.xml": (s) => {
      let i = 0;
      return s.replace(/<a:srgbClr val="000000"\/>/g, () =>
        (i += 1) === 1 ? '<a:schemeClr val="tx1"/>' : '<a:schemeClr val="accent1"><a:lumMod val="75000"/></a:schemeClr>');
    },
  });
  const [first, second] = (await importPptx(buffer)).slides[0].elements;
  assert.equal(first.fill, "#112233");
  assert.match(second.fill, /^#2f5597$/);
});

test("tabela e gráfico viram moldura no lugar, com aviso e sem impedir a edição", async () => {
  const frame = (uri) =>
    `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="9" name="x"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="952500" y="476250"/><a:ext cx="1905000" cy="952500"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/${uri}"/></a:graphic></p:graphicFrame>`;
  const buffer = await patch(await save(deck(box({ fill: "#ff0000" }))), {
    "ppt/slides/slide1.xml": inTree(frame("table") + frame("chart")),
  });
  const raw = await importPptx(buffer);
  assert.deepEqual(raw.slides[0].elements.slice(1).map((e) => [e.type, e.kind, e.x, e.y, e.w, e.h]),
    [["locked", "table", 100, 50, 200, 100], ["locked", "chart", 100, 50, 200, 100]]);
  assert.deepEqual(raw.losses, ["Tabelas (slide 1)", "Gráficos (slide 1)"]);
  const { readOnly, pres } = readSlidesContent(raw);
  assert.equal(readOnly, false);
  assert.equal((await round(pres)).pres.slides[0].elements.length, 1);
});

test("grupo girado e esticado: os objetos ficam onde estavam", async () => {
  const buffer = await patch(await save(deck()), {
    "ppt/slides/slide1.xml": inTree(
      '<p:grpSp><p:nvGrpSpPr><p:cNvPr id="5" name="g"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm rot="5400000"><a:off x="0" y="0"/><a:ext cx="1905000" cy="1905000"/><a:chOff x="0" y="0"/><a:chExt cx="952500" cy="952500"/></a:xfrm></p:grpSpPr>' +
        '<p:sp><p:nvSpPr><p:cNvPr id="6" name="s"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="476250" cy="476250"/></a:xfrm><a:prstGeom prst="rect"/><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></p:spPr></p:sp></p:grpSp>'
    ),
  });
  const raw = await importPptx(buffer);
  const { x, y, w, h, rot } = raw.slides[0].elements[0];
  // Canto superior esquerdo girado 90° vai para o canto superior direito
  assert.deepEqual({ x, y, w, h, rot }, { x: 100, y: 0, w: 100, h: 100, rot: 90 });
  assert.deepEqual(raw.losses, ["Grupos (os objetos ficam soltos) (slide 1)"]);
});

test("desenhos do mestre viram o fundo travado e sobrevivem à gravação", async () => {
  const buffer = await patch(await save(deck(box({ fill: "#ff0000" }))), {
    "ppt/slideMasters/slideMaster1.xml": inTree(
      '<p:sp><p:nvSpPr><p:cNvPr id="50" name="faixa"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="9144000" cy="952500"/></a:xfrm><a:prstGeom prst="rect"/><a:solidFill><a:srgbClr val="00AA00"/></a:solidFill></p:spPr></p:sp>'
    ),
  });
  let { pres } = readSlidesContent(await importPptx(buffer));
  for (let i = 0; i < 2; i += 1) {
    assert.equal(pres.slides[0].elements.length, 1);
    assert.deepEqual(pres.backdrops[pres.slides[0].backdrop].map((e) => [e.fill, e.w, e.h]), [["#00aa00", 960, 100]]);
    pres = (await round(pres)).pres;
  }
});

test("forma livre mantém o contorno, com curva e arco", async () => {
  const buffer = await patch(await save(deck(box({ fill: "#ff0000" }))), {
    "ppt/slides/slide1.xml": (s) =>
      s.replace(/<a:prstGeom prst="rect">.*?<\/a:prstGeom>/,
        '<a:custGeom><a:avLst/><a:pathLst><a:path w="200" h="100"><a:moveTo><a:pt x="0" y="50"/></a:moveTo><a:arcTo wR="100" hR="50" stAng="10800000" swAng="10800000"/><a:lnTo><a:pt x="r" y="b"/></a:lnTo><a:close/></a:path></a:pathLst></a:custGeom>'),
  });
  const raw = await importPptx(buffer);
  const [geom] = raw.slides[0].elements[0].geom;
  assert.match(geom.d, /^M0 50 C.* 100 0 C.* 200 50 L200 100 Z$/);
  assert.deepEqual(raw.losses, []);
  // Regravar várias vezes não muda a escala sem parar
  let { pres } = readSlidesContent(raw);
  const widths = [];
  for (let i = 0; i < 4; i += 1) {
    pres = (await round(pres)).pres;
    widths.push(pres.slides[0].elements[0].geom[0].w);
  }
  assert.equal(widths[2], widths[3]);
});

test("mesmos identificadores e imagens em cada abertura", async () => {
  const buffer = await save(deck(box({ fill: "#ff0000" }), { type: "image", external: "https://x.com/a.png", x: 0, y: 0, w: 10, h: 10 }));
  const read = async () => readSlidesContent(await importPptx(buffer)).pres;
  assert.deepEqual(await read(), await read());
});

test("SVG e WebP são gravados como PNG", async () => {
  const pres = open({ media: { v: "data:image/svg+xml;base64,PHN2Zy8+" }, slides: [{ elements: [{ type: "image", media: "v", x: 0, y: 0, w: 9, h: 9 }] }] });
  const asked = [];
  const back = await round(pres, { toPng: async (data) => (asked.push(data.slice(0, 14)), PNG) });
  assert.deepEqual(asked, ["data:image/svg"]);
  assert.equal(back.pres.media.m1, PNG);
});

test("arquivo que não é apresentação dá erro, sem travar", async () => {
  await assert.rejects(importPptx(Buffer.from("nada")));
  await assert.rejects(importPptx(await new JSZip().file("a", "b").generateAsync({ type: "nodebuffer" })));
});

test("cores e lista de perdas", () => {
  assert.deepEqual(parseColor("#abc"), { hex: "AABBCC", alpha: 1 });
  assert.deepEqual(parseColor("rgba(255, 0, 16, 0.5)"), { hex: "FF0010", alpha: 0.5 });
  const losses = lossList();
  for (let i = 1; i <= 10; i += 1) losses.at(i)("Tabelas");
  losses.at(null)("Seções");
  losses.at(2)("Gráficos");
  losses.at(5)("Gráficos");
  assert.deepEqual(losses.toList(), ["Tabelas (slides 1, 2, 3, 4, 5, 6, 7, 8 e mais 2)", "Seções", "Gráficos (slides 2 e 5)"]);
});

test("apresentação vazia salva abre como uma apresentação nova", async () => {
  const fresh = open(newPresentation());
  const raw = await importPptx(await save(fresh));
  const { pres, readOnly } = readSlidesContent(raw);
  assert.equal(readOnly, false);
  assert.deepEqual(raw.losses, []);
  assert.deepEqual(plain(pres).map((s) => [s.layout, s.elements.map((e) => e.ph)]), plain(fresh).map((s) => [s.layout, s.elements.map((e) => e.ph)]));
});
