/**
 * Tamanho da página no .xlsx. O Excel não guarda linhas e colunas vazias, então ele vai
 * numa propriedade do arquivo por página: "gEdition Sheets 1" = "2000x26 Página1".
 * É a parte que o próprio Excel preserva ao salvar.
 */
import JSZip from "jszip";
import { DEFAULT_COLS, DEFAULT_ROWS, usedRange } from "./model.js";
import { LIMITS } from "./sheetsSchema.logic.js";
import {
  XLSX_CREATOR,
  addRelations,
  all,
  attr,
  escapeXml,
  parseXml,
  readText,
} from "./xlsxParts.js";

const PART = "docProps/custom.xml";
const TYPES = "http://schemas.openxmlformats.org/officeDocument/2006";
const TEXT = /^(\d{1,7})x(\d{1,5}) ([\s\S]+)$/;

/** Tamanho de uma página pela última linha e coluna usadas (-1 = vazia). */
export const guessedSize = (lastRow, lastCol) => ({
  rows: Math.min(LIMITS.rows, Math.max(DEFAULT_ROWS, lastRow + 50)),
  cols: Math.min(LIMITS.cols, Math.max(DEFAULT_COLS, lastCol + 5)),
});

/** O guardado, se ainda couber o conteúdo: o arquivo pode ter crescido no Excel. */
export function pageSize(saved, lastRow, lastCol) {
  const guess = guessedSize(lastRow, lastCol);
  return {
    rows: saved?.rows > lastRow ? saved.rows : guess.rows,
    cols: saved?.cols > lastCol ? saved.cols : guess.cols,
  };
}

export async function addSizesToXlsx(buffer, book) {
  const list = book.sheets.filter((sheet) => {
    const used = usedRange(sheet);
    const guess = guessedSize(used?.r2 ?? -1, used?.c2 ?? -1);
    return guess.rows !== sheet.rows || guess.cols !== sheet.cols;
  });
  if (!list.length) return buffer;
  const zip = await JSZip.loadAsync(buffer);
  const items = list.map(
    (sheet, i) =>
      `<property fmtid="{D5CDD505-2E9C-101B-9397-08002B2CF9AE}" pid="${
        i + 2
      }" name="${XLSX_CREATOR} ${i + 1}"><vt:lpwstr>${sheet.rows}x${
        sheet.cols
      } ${escapeXml(sheet.name)}</vt:lpwstr></property>`
  );
  zip.file(
    PART,
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="${TYPES}/custom-properties" xmlns:vt="${TYPES}/docPropsVTypes">${items.join(
      ""
    )}</Properties>`
  );
  await addRelations(zip, "_rels/.rels", [
    `<Relationship Id="rIdTamanhos" Type="${TYPES}/relationships/custom-properties" Target="${PART}"/>`,
  ]);
  const types = "[Content_Types].xml";
  zip.file(
    types,
    (await readText(zip, types)).replace(
      "</Types>",
      `<Override PartName="/${PART}" ContentType="application/vnd.openxmlformats-officedocument.custom-properties+xml"/></Types>`
    )
  );
  return zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
}

/** Map(nome da página → { rows, cols }). */
export async function readXlsxSizes(zip) {
  const out = new Map();
  const xml = await readText(zip, PART);
  if (!xml) return out;
  for (const node of all(parseXml(xml), "property")) {
    if (!attr(node, "name")?.startsWith(`${XLSX_CREATOR} `)) continue;
    const m = TEXT.exec(node.textContent);
    const rows = Number(m?.[1]);
    const cols = Number(m?.[2]);
    if (rows >= 1 && rows <= LIMITS.rows && cols >= 1 && cols <= LIMITS.cols)
      out.set(m[3], { rows, cols });
  }
  return out;
}
