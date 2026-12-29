/**
 * Página atual → CSV ou TSV, com os valores como aparecem na tela.
 * CSV não guarda formatação, fórmula nem as outras páginas.
 */
import { displayValue } from "./format.js";
import { key } from "./model.js";

/** valueAt(linha, coluna): valor atual, com a fórmula já calculada. */
export function sheetToDelimited(sheet, valueAt, sep) {
  const texts = new Map();
  let lastRow = -1;
  let lastCol = -1;
  for (const [k, cell] of sheet.cells) {
    const [r, c] = k.split(",").map(Number);
    const text = displayValue(
      cell.f != null ? valueAt(r, c) : cell.v,
      cell.s?.fmt,
      cell.f
    );
    if (text === "") continue;
    texts.set(k, text);
    lastRow = Math.max(lastRow, r);
    lastCol = Math.max(lastCol, c);
  }
  const quote = (text) =>
    text.includes(sep) || /["\r\n]|^\s|\s$/.test(text)
      ? `"${text.replace(/"/g, '""')}"`
      : text;
  const lines = [];
  for (let r = 0; r <= lastRow; r++) {
    const row = [];
    for (let c = 0; c <= lastCol; c++)
      row.push(quote(texts.get(key(r, c)) ?? ""));
    lines.push(row.join(sep));
  }
  return lines.join("\r\n");
}

/** Com a marca do UTF-8, para o Excel abrir os acentos certos. */
export const delimitedBlob = (text, sep) =>
  new Blob([`\uFEFF${text}`], {
    type:
      sep === "\t"
        ? "text/tab-separated-values;charset=utf-8"
        : "text/csv;charset=utf-8",
  });
