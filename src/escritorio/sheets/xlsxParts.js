/**
 * Leitura direta das partes de um .xlsx (ZIP com XML): o que a biblioteca de planilhas
 * não entrega, como gráficos e a lista do que o editor não consegue manter.
 */
import JSZip from "jszip";

export const XLSX_CREATOR = "gEdition Sheets";
/** Página escondida com as opções que não cabem na própria regra (255 caracteres). */
export const LISTS_SHEET = "_gedition_listas";
/** Arquivo que cresce demais ao abrir travaria o navegador. */
const MAX_UNPACKED = 300 * 1024 * 1024;

class XlsxTooBigError extends Error {
  constructor(message) {
    super(message);
    this.name = "XlsxTooBigError";
  }
}

export async function openXlsxZip(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  let total = 0;
  zip.forEach((_, entry) => {
    total += entry._data?.uncompressedSize || 0;
  });
  if (total > MAX_UNPACKED)
    throw new XlsxTooBigError(
      "Esta planilha é grande demais para abrir no gEdition. Abra no Excel."
    );
  if (!zip.file("xl/workbook.xml")) throw new Error("não é um .xlsx");
  return zip;
}

export const escapeXml = (text) =>
  String(text)
    // Caracteres de controle não existem em XML
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export const readText = (zip, path) =>
  zip.file(path)?.async("string") ?? Promise.resolve("");
export const parseXml = (text) =>
  new DOMParser().parseFromString(text, "application/xml");
export const all = (node, name) =>
  node ? Array.from(node.getElementsByTagNameNS("*", name)) : [];
export const first = (node, name) => all(node, name)[0] || null;
/** Filho direto, sem descer: <c:title> do gráfico, e não o do eixo. */
export const child = (node, name) =>
  Array.from(node?.childNodes || []).find((n) => n.localName === name) || null;
export const attr = (node, name) => node?.getAttribute(name) || null;

/** "xl/worksheets/sheet1.xml" + "../drawings/d.xml" → "xl/drawings/d.xml" */
function resolvePath(from, target) {
  if (target.startsWith("/")) return target.slice(1);
  const parts = from.split("/").slice(0, -1);
  for (const step of target.split("/"))
    if (step === "..") parts.pop();
    else if (step !== ".") parts.push(step);
  return parts.join("/");
}

/** Ligações de uma parte: Map(id → { type, path }). */
export async function readRels(zip, path) {
  const cut = path.lastIndexOf("/");
  const text = await readText(
    zip,
    `${path.slice(0, cut)}/_rels/${path.slice(cut + 1)}.rels`
  );
  const out = new Map();
  if (!text) return out;
  for (const rel of all(parseXml(text), "Relationship"))
    out.set(attr(rel, "Id"), {
      type: (attr(rel, "Type") || "").split("/").pop(),
      path:
        attr(rel, "TargetMode") === "External"
          ? null
          : resolvePath(path, attr(rel, "Target") || ""),
    });
  return out;
}

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const PACKAGE = "http://schemas.openxmlformats.org/package/2006/relationships";
/** Acrescenta ligações (<Relationship/>) a uma parte, criando a lista se não houver. */
export async function addRelations(zip, path, items) {
  const old =
    (await readText(zip, path)) ||
    `${HEAD}<Relationships xmlns="${PACKAGE}"></Relationships>`;
  zip.file(
    path,
    old
      .replace(/<Relationships([^>]*)\/>/, "<Relationships$1></Relationships>")
      .replace("</Relationships>", () => `${items.join("")}</Relationships>`)
  );
}

/** Páginas na ordem do arquivo: [{ name, state, path, xml }]. */
export async function readPages(zip) {
  const path = "xl/workbook.xml";
  const workbook = parseXml(await readText(zip, path));
  const rels = await readRels(zip, path);
  const pages = [];
  for (const node of all(first(workbook, "sheets"), "sheet")) {
    const id = Array.from(node.attributes).find(
      (a) => a.localName === "id" && a.name !== "sheetId"
    )?.value;
    const rel = rels.get(id);
    if (!rel?.path) continue;
    pages.push({
      name: attr(node, "name"),
      state: attr(node, "state") || "visible",
      kind: rel.type,
      path: rel.path,
      xml: await readText(zip, rel.path),
    });
  }
  return { workbook, pages };
}

const MEDIA = /^xl\/media\//;
/**
 * O que existe no arquivo e some se ele for salvo pelo editor.
 * Frases prontas para a pessoa, na ordem em que costumam importar.
 */
export async function findLosses(
  zip,
  { workbook, pages },
  { charts = 0, arrays = false } = {}
) {
  const files = Object.keys(zip.files);
  const has = (re) => files.some((name) => re.test(name));
  const inPages = (re) => pages.some((p) => re.test(p.xml));
  const names = all(first(workbook, "definedNames"), "definedName").map(
    (n) => attr(n, "name") || ""
  );
  const drawings = await Promise.all(
    files
      .filter((name) => /^xl\/drawings\/[^/]+\.xml$/.test(name))
      .map((name) => readText(zip, name))
  );
  const shared = await readText(zip, "xl/sharedStrings.xml");
  const list = [
    [
      charts > 0,
      charts === 1
        ? "1 gráfico que o editor não consegue mostrar"
        : `${charts} gráficos que o editor não consegue mostrar`,
    ],
    [has(/^xl\/pivotTables\//), "Tabelas dinâmicas"],
    [has(MEDIA), "Imagens"],
    [
      drawings.some((t) => /<(\w+:)?sp[ >]/.test(t)),
      "Formas e caixas de texto",
    ],
    [has(/^xl\/tables\//), "Tabelas do Excel (o conteúdo fica nas células)"],
    [names.some((n) => n && !n.startsWith("_xlnm.")), "Nomes definidos"],
    [inPages(/<f[^>]* t="dataTable"/), "Tabelas de dados (teste de hipóteses)"],
    [arrays, "Fórmulas de matriz que o editor não calcula"],
    [has(/^xl\/externalLinks\//), "Vínculos com outros arquivos"],
    [
      inPages(/<sheetProtection[^>]* sheet="(1|true)"/) ||
        attr(first(workbook, "workbookProtection"), "lockStructure") === "1",
      "Proteção de páginas ou da pasta",
    ],
    [
      /<si>(?:(?!<\/si>)[\s\S])*?<r>/.test(shared),
      "Texto com mais de um estilo na mesma célula",
    ],
    [inPages(/<(row|col)[^>]* outlineLevel="[1-9]/), "Agrupamento de linhas"],
    [
      inPages(
        /<headerFooter[ >]|<(row|col)Breaks[ >]|orientation="landscape"/
      ) || names.some((n) => n.startsWith("_xlnm.Print")),
      "Configuração de impressão",
    ],
    [
      pages.some((p) => p.state === "veryHidden" && p.name !== LISTS_SHEET),
      "Páginas ocultas por macro (viram páginas ocultas comuns)",
    ],
    [pages.some((p) => p.kind === "chartsheet"), "Páginas só de gráfico"],
    [has(/^xl\/(slicers|timelines)\//), "Segmentações de dados"],
  ];
  return list.filter(([found]) => found).map(([, text]) => text);
}
