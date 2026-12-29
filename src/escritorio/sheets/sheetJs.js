/** Leitura de .xls e .ods e gravação nesses formatos (SheetJS). */
import * as XLSX from "xlsx";
import { DEFAULT_COLS, DEFAULT_ROWS, DEFAULT_ROW_H, uid } from "./model.js";
import { LIMITS } from "./sheetsSchema.logic.js";

const EPOCH = Date.UTC(1899, 11, 30);
const MAX_CELLS = 500_000;
const charsToPx = (chars) => Math.round(chars * 7 + 5);

function readCell(cell) {
  const out = {};
  if (cell.t === "e") out.v = { $err: cell.w || "#VALUE!" };
  else if (cell.t === "d") out.v = (cell.v.getTime() - EPOCH) / 86400000;
  else if (cell.t !== "z") out.v = cell.v;
  if (cell.f)
    out.f = cell.f
      .replace(/^of:/i, "")
      .replace(/^=/, "")
      .replace(/_xlfn\./gi, "");
  const s = {};
  if (cell.z && cell.z !== "General") s.fmt = String(cell.z);
  const color = cell.s?.fgColor?.rgb;
  if (color && cell.s?.patternType && cell.s.patternType !== "none")
    s.bg = `#${color.slice(-6).toLowerCase()}`;
  if (Object.keys(s).length) out.s = s;
  return out.v == null && !out.f && !out.s ? null : out;
}

/** Conteúdo na versão 3 do .msheet: quem abre confere e converte. */
export function readWithSheetJS(bytes) {
  const book = XLSX.read(bytes, {
    type: "array",
    cellFormula: true,
    cellNF: true,
    cellStyles: true,
    cellDates: false,
  });
  let count = 0;
  const sheets = book.SheetNames.map((name, i) => {
    const source = book.Sheets[name];
    const sheet = {
      id: uid(),
      name: String(name).slice(0, LIMITS.name),
      rows: DEFAULT_ROWS,
      cols: DEFAULT_COLS,
      cells: {},
      colW: {},
      rowH: {},
      merges: [],
      ...(book.Workbook?.Sheets?.[i]?.Hidden ? { hidden: true } : {}),
    };
    if (!source["!ref"]) return sheet;
    const { s, e } = XLSX.utils.decode_range(source["!ref"]);
    let lastRow = 0;
    let lastCol = 0;
    for (const at of Object.keys(source)) {
      if (at.startsWith("!")) continue;
      const cell = readCell(source[at]);
      if (!cell) continue;
      count += 1;
      if (count > MAX_CELLS)
        throw Object.assign(
          new Error(
            "Esta planilha tem células demais para abrir no gEdition. Ela não foi alterada."
          ),
          { name: "SheetsTooBigError" }
        );
      const { r, c } = XLSX.utils.decode_cell(at);
      lastRow = Math.max(lastRow, r);
      lastCol = Math.max(lastCol, c);
      sheet.cells[`${r},${c}`] = cell;
    }
    sheet.merges = (source["!merges"] || []).map((m) => ({
      r1: m.s.r,
      c1: m.s.c,
      r2: m.e.r,
      c2: m.e.c,
    }));
    for (const m of sheet.merges) {
      lastRow = Math.max(lastRow, m.r2);
      lastCol = Math.max(lastCol, m.c2);
    }
    (source["!cols"] || []).forEach((col, c) => {
      if (!col || c > lastCol) return;
      if (col.hidden) sheet.colW[c] = 0;
      else if (col.wpx) sheet.colW[c] = Math.round(col.wpx);
      else if (col.wch) sheet.colW[c] = charsToPx(col.wch);
    });
    (source["!rows"] || []).forEach((row, r) => {
      if (!row || r > lastRow) return;
      if (row.hidden) sheet.rowH[r] = 0;
      else if (row.hpx && Math.abs(row.hpx - DEFAULT_ROW_H) > 1)
        sheet.rowH[r] = Math.round(row.hpx);
    });
    sheet.rows = Math.max(DEFAULT_ROWS, Math.min(lastRow, e.r) + 50, s.r + 1);
    sheet.cols = Math.max(DEFAULT_COLS, lastCol + 5);
    return sheet;
  });
  return { type: "msheet", schemaVersion: 3, sheets, charts: [] };
}

const MIME = {
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  xls: "application/vnd.ms-excel",
};
/** O .xlsx gravado pelo editor, no outro formato (sem gráficos nem comentários em conversa). */
export async function rewriteXlsx(blob, type) {
  const book = XLSX.read(new Uint8Array(await blob.arrayBuffer()), {
    type: "array",
    cellFormula: true,
    cellNF: true,
    cellStyles: true,
  });
  return new Blob([XLSX.write(book, { bookType: type, type: "array", cellStyles: true })], {
    type: MIME[type],
  });
}
