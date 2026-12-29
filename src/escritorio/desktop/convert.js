/**
 * Formatos que o gEdition lê mas não grava: viram um documento novo no formato do
 * programa, e o arquivo original não é alterado. Também exporta para os que ele não abre
 * diretamente (OpenDocument e Excel 97-2003).
 */
import { extensionOf } from "../officeFormats.logic.js";
import { readTextBytes } from "../textEncoding.logic.js";

const textOf = (bytes) => readTextBytes(bytes).text;

function docsFromHtml(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc
    .querySelectorAll("script,style,iframe,object,embed,link,meta,base")
    .forEach((node) => node.remove());
  return { type: "mdoc", schemaVersion: 4, html: doc.body.innerHTML };
}
const docsFromText = (text) => ({
  type: "mdoc",
  schemaVersion: 4,
  content: {
    type: "doc",
    content: text.split(/\r?\n/).map((line) => ({
      type: "paragraph",
      ...(line ? { content: [{ type: "text", text: line }] } : {}),
    })),
  },
});

/** Conteúdo → conteúdo conferido: o que não serve fica de fora, sem travar a edição. */
async function cleanSheets(raw) {
  const { buildSheetsPayload, openSheets } = await import(
    "../sheets/sheetsDocument.logic.js"
  );
  return buildSheetsPayload(openSheets(raw).book);
}
async function cleanSlides(raw) {
  const { buildSlidesPayload, openSlides } = await import(
    "../slides/slidesDocument.logic.js"
  );
  return buildSlidesPayload(openSlides(raw).pres);
}

async function sheetsFrom(ext, bytes) {
  if (ext === "xlsm") {
    // As macros ficam de fora; o resto é igual ao .xlsx
    const { importXlsx } = await import("../sheets/xlsxImport.js");
    const { losses, ...content } = await importXlsx(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
    );
    return cleanSheets(content);
  }
  const { readWithSheetJS } = await import("../sheets/sheetJs.js");
  return cleanSheets(readWithSheetJS(bytes));
}

/** .mslide da primeira versão: posições em outra unidade e texto simples. */
async function oldSlides(raw) {
  if (raw.size || !Array.isArray(raw.slides)) return raw;
  const { shapeEl, textDoc, uid } = await import("../slides/model.js");
  const convert = (e) => {
    const box = { x: e.x, y: e.y, w: e.width, h: e.height };
    if (e.type === "text")
      return shapeEl({
        ...box,
        h: e.height || e.fontSize * 1.4,
        text: textDoc(String(e.text || "").split("\n")),
        font: { size: Math.round(e.fontSize * 0.75), color: e.fill },
      });
    if (e.type === "image") return { id: uid(), type: "image", src: e.src, ...box };
    return shapeEl({
      ...box,
      shape: e.type === "ellipse" ? "ellipse" : "rect",
      fill: e.fill,
      stroke: e.stroke,
    });
  };
  return {
    size: { w: 960, h: 540 },
    slides: raw.slides.map((s) => ({
      id: uid("s"),
      bg: s.bg || "#ffffff",
      elements: (s.elements || []).map(convert),
    })),
  };
}
const slidesV3 = (pres) => ({
  type: "mslide",
  schemaVersion: pres.schemaVersion >= 3 ? pres.schemaVersion : 3,
  size: pres.size,
  theme: pres.theme || "simples",
  ...(pres.media ? { media: pres.media } : {}),
  ...(pres.backdrops ? { backdrops: pres.backdrops } : {}),
  slides: pres.slides,
});

async function slidesFrom(ext, bytes) {
  if (ext === "mslide")
    return cleanSlides(slidesV3(await oldSlides(JSON.parse(textOf(bytes)))));
  const { importOdp } = await import("../slides/odp.js");
  return cleanSlides(slidesV3(await importOdp(bytes)));
}

/** Arquivo de outro formato → conteúdo que o editor recebe. */
export async function convertFile(name, bytes) {
  const ext = extensionOf(name);
  if (ext === "html" || ext === "htm") return docsFromHtml(textOf(bytes));
  if (ext === "txt" || ext === "md") return docsFromText(textOf(bytes));
  try {
    if (["xls", "xlsm", "ods"].includes(ext)) return await sheetsFrom(ext, bytes);
    if (["odp", "mslide"].includes(ext)) return await slidesFrom(ext, bytes);
  } catch (err) {
    if (/TooBig|Format/.test(err?.name || "")) throw err;
    throw new Error(
      "Não foi possível ler este arquivo. Ele está danificado, protegido por senha ou em um formato diferente. Ele não foi alterado."
    );
  }
  throw new Error("Este tipo de arquivo não abre no gEdition.");
}

/** O que a versão anterior do gEdition guardava sozinha, para oferecer como recuperação. */
const OLD_KEYS = {
  docs: "gedition-docs:current",
  sheets: "gedition-sheets:current",
  slides: "gedition-slides:current",
};
export async function takeOldAutosave(kind) {
  const key = OLD_KEYS[kind];
  const text = key && localStorage.getItem(key);
  if (!text || localStorage.getItem(`${key}:lido`)) return null;
  const done = () => localStorage.setItem(`${key}:lido`, "1");
  try {
    const raw = JSON.parse(text);
    let content;
    if (kind === "docs") {
      const { buildDocsPayload, readDocsContent } = await import(
        "../docs/docsDocument.logic.js"
      );
      content = buildDocsPayload(readDocsContent(raw));
      const words = JSON.stringify(content.content);
      if (!/"type":"(text|image)"/.test(words)) content = null;
    } else if (kind === "sheets") {
      content = await cleanSheets({ ...raw, type: "msheet" });
      if (content.sheets.every((s) => !Object.keys(s.cells).length)) content = null;
    } else {
      content = await cleanSlides(slidesV3(raw.pres || raw));
      if (!/"type":"(text|image)"/.test(JSON.stringify(content.slides)))
        content = null;
    }
    return { content, done };
  } catch {
    return { content: null, done };
  }
}

/** Outros formatos para baixar uma cópia. read(): conteúdo atual do editor. */
export function extraExports(kind, read, name) {
  const run = (extension, build) => async () => {
    const [{ appNotify }, { downloadBlob }] = await Promise.all([
      import("./notify.js"),
      import("./bridge.js"),
    ]);
    try {
      const content = read();
      if (content != null)
        downloadBlob(await build(content), `${name}.${extension}`);
    } catch (err) {
      appNotify.error("Não foi possível exportar", err.message);
    }
  };
  const sheets = (type) => async (content) => {
    const [{ exportXlsx }, { rewriteXlsx }] = await Promise.all([
      import("../sheets/xlsxExport.js"),
      import("../sheets/sheetJs.js"),
    ]);
    return rewriteXlsx(await exportXlsx(content), type);
  };
  if (kind === "sheets")
    return [
      { id: "ods", label: "OpenDocument (.ods)", run: run("ods", sheets("ods")) },
      { id: "xls", label: "Excel 97-2003 (.xls), só valores", run: run("xls", sheets("xls")) },
    ];
  if (kind === "slides")
    return [
      {
        id: "odp",
        label: "OpenDocument (.odp)",
        run: run("odp", async (content) => {
          const [{ openSlides }, { exportOdp }, { plainPresentation }] =
            await Promise.all([
              import("../slides/slidesDocument.logic.js"),
              import("../slides/odp.js"),
              import("./odpContent.js"),
            ]);
          return exportOdp(plainPresentation(openSlides(content).pres, name));
        }),
      },
    ];
  return [];
}
