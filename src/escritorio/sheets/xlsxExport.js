/** Conteúdo do gEdition Sheets → .xlsx (portado do gEdition Sheets). */
import ExcelJS from "exceljs";
import {
  Err,
  createEngine,
  excelErrorCode,
  formulaVariables,
  FUNCTION_NAMES,
  usesArrays,
} from "./formulas.js";
import {
  DEFAULT_COL_W,
  DEFAULT_FONT,
  DEFAULT_ROW_H,
  DEFAULT_SIZE,
  addr,
  rangeAddr,
  unkey,
} from "./model.js";
import { readSheetsContent } from "./sheetsDocument.logic.js";
import { withFilteredRows } from "./sheetsFilter.logic.js";
import { applyOperation } from "./sheetsOperations.logic.js";
import { addChartsToXlsx } from "./xlsxChartsExport.js";
import { markDynamicArrays } from "./xlsxArrays.js";
import { addNumberLinks } from "./xlsxLinks.js";
import { addMarksToXlsx } from "./xlsxMarks.js";
import { XLSX_CREATOR } from "./xlsxParts.js";
import { addSizesToXlsx } from "./xlsxSizes.js";
import { addRuleColors, addRulesToXlsx, prepareRules } from "./xlsxRules.js";

const NAME_MAX = 31;
const TEXT_MAX = 32_767;
const pxToChars = (px) => Math.max(0.5, Math.round(((px - 5) / 7) * 100) / 100);
const pxToPt = (px) => Math.round(px * 0.75 * 100) / 100;

/** Funções criadas depois do Excel 2007: sem o prefixo o Excel mostra #NOME?. */
const NEWER = new Set(
  "AGGREGATE ARRAYTOTEXT BYCOL BYROW CEILING.MATH CHOOSECOLS CHOOSEROWS CONCAT CONFIDENCE.NORM COVARIANCE.P COVARIANCE.S DAYS DROP EXPAND FLOOR.MATH FORECAST.LINEAR FORMULATEXT HSTACK IFNA IFS ISFORMULA ISOMITTED ISOWEEKNUM LAMBDA LET MAP MAXIFS MINIFS MODE.MULT MODE.SNGL NORM.DIST NORM.INV NORM.S.DIST NORM.S.INV NUMBERVALUE PERCENTILE.EXC PERCENTILE.INC QUARTILE.EXC QUARTILE.INC RANDARRAY RANK.AVG RANK.EQ REDUCE SCAN SEQUENCE SHEET SHEETS SORTBY STDEV.P STDEV.S SWITCH TAKE TEXTAFTER TEXTBEFORE TEXTJOIN TEXTSPLIT TOCOL TOROW UNICHAR UNICODE UNIQUE VALUETOTEXT VAR.P VAR.S VSTACK WRAPCOLS WRAPROWS XLOOKUP XMATCH XOR".split(
    " "
  )
);
const NEWER_LIST = new Set(["FILTER", "SORT"]);
export const excelFormula = (f) => {
  const variables = /\b(LET|LAMBDA)\(/i.test(f)
    ? formulaVariables(f)
    : new Set();
  return f.replace(
    /"(?:[^"]|"")*"|'(?:[^']|'')*'|([A-Za-zÀ-ÿ_][A-Za-zÀ-ÿ0-9_.]*)(?![A-Za-zÀ-ÿ0-9_.!])(\()?/g,
    (part, name, open) => {
      if (!name) return part;
      if (variables.has(name.toLowerCase()) && !(open && isFunction(name)))
        return `_xlpm.${part}`;
      if (!open) return part;
      const fn = name.toUpperCase();
      if (NEWER.has(fn)) return `_xlfn.${fn}(`;
      return NEWER_LIST.has(fn) ? `_xlfn._xlws.${fn}(` : part;
    }
  );
};
const isFunction = (name) => FUNCTION_NAMES.includes(name.toUpperCase());

/** Nomes com até 31 caracteres, sem repetir; as fórmulas acompanham. */
export function shortenNames(book) {
  let out = book;
  for (const sheet of book.sheets) {
    if (sheet.name.length <= NAME_MAX) continue;
    let name = sheet.name.slice(0, NAME_MAX).trim();
    const taken = (n) =>
      out.sheets.some(
        (s) => s.id !== sheet.id && s.name.toLowerCase() === n.toLowerCase()
      );
    for (let i = 2; taken(name); i++) {
      const end = ` (${i})`;
      name = `${sheet.name.slice(0, NAME_MAX - end.length).trim()}${end}`;
    }
    out = applyOperation(out, {
      type: "renameSheet",
      sheetId: sheet.id,
      name,
    }).book;
  }
  return out;
}

// ---------------- estilo
const argb = (color) => {
  const text = String(color || "").replace("#", "");
  const full = text.length < 6 ? [...text].map((x) => x + x).join("") : text;
  return { argb: `FF${(full.slice(0, 6) || "000000").toUpperCase()}` };
};
const SIDES = [
  ["t", "top"],
  ["r", "right"],
  ["b", "bottom"],
  ["l", "left"],
];
function excelStyle(s = {}) {
  const font = { name: s.font || DEFAULT_FONT, size: s.size || DEFAULT_SIZE };
  if (s.b) font.bold = true;
  if (s.i) font.italic = true;
  if (s.u) font.underline = true;
  if (s.st) font.strike = true;
  if (s.color) font.color = argb(s.color);
  const alignment = { vertical: s.va || "bottom" };
  if (s.ha) alignment.horizontal = s.ha;
  if (s.wrap) alignment.wrapText = true;
  if (s.rot) alignment.textRotation = Math.max(-90, Math.min(90, s.rot));
  if (s.indent) alignment.indent = s.indent;
  const out = { font, alignment };
  if (s.bg)
    out.fill = { type: "pattern", pattern: "solid", fgColor: argb(s.bg) };
  if (s.bd) {
    out.border = {};
    for (const [k, side] of SIDES)
      if (s.bd[k])
        out.border[side] = {
          style: s.bd[k].style,
          color: argb(s.bd[k].color),
        };
  }
  if (s.fmt) out.numFmt = s.fmt;
  return out;
}

function excelValue(cell, ref) {
  const v =
    cell.v instanceof Err ? { error: excelErrorCode(cell.v.code) } : cell.v;
  // Conta com intervalos inteiros: sem isto o Excel usaria só uma célula de cada um
  if (ref)
    return {
      formula: excelFormula(cell.f),
      result: v ?? undefined,
      shareType: "array",
      ref,
    };
  if (cell.f != null)
    return { formula: excelFormula(cell.f), result: v ?? undefined };
  // Link em número: fica o número, que as fórmulas usam; o link entra em xlsxLinks.js
  if (cell.link && (v == null || typeof v === "string"))
    return { text: v ?? cell.link, hyperlink: cell.link };
  return v;
}

/** snapshot: retrato do editor, com as fórmulas já calculadas. */
export async function exportXlsx(snapshot) {
  const book = shortenNames(readSheetsContent(snapshot).book);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = XLSX_CREATOR;
  workbook.lastModifiedBy = XLSX_CREATOR;
  workbook.created = new Date();
  workbook.modified = new Date();
  // O Excel refaz as contas ao abrir, sem depender do valor guardado
  workbook.calcProperties = { fullCalcOnLoad: true };
  const styles = new Map();
  const styleFor = (s) => {
    if (!styles.has(s)) styles.set(s, excelStyle(s));
    return styles.get(s);
  };

  const engine = createEngine(book);
  const dynamic = book.sheets.map(() => []);
  for (const [si, sheet] of book.sheets.entries()) {
    const { rows, cols } = sheet.frozen;
    const ws = workbook.addWorksheet(sheet.name, {
      properties: {
        ...(sheet.color ? { tabColor: argb(sheet.color) } : {}),
        defaultRowHeight: pxToPt(DEFAULT_ROW_H),
        defaultColWidth: pxToChars(DEFAULT_COL_W),
      },
      views: [
        {
          state: rows || cols ? "frozen" : "normal",
          xSplit: cols,
          ySplit: rows,
          showGridLines: sheet.gridlines !== false,
        },
      ],
      state: sheet.hidden ? "hidden" : "visible",
    });
    for (const [c, px] of Object.entries(sheet.colW)) {
      const col = ws.getColumn(Number(c) + 1);
      col.width = pxToChars(px || DEFAULT_COL_W);
      if (px === 0) col.hidden = true;
    }
    for (const [r, px] of Object.entries(withFilteredRows(sheet).rowH)) {
      const row = ws.getRow(Number(r) + 1);
      // Linha vazia só vai para o arquivo se tiver altura, mesmo quando está oculta
      row.height = pxToPt(px || DEFAULT_ROW_H);
      if (px === 0) row.hidden = true;
    }
    if (sheet.filter) ws.autoFilter = rangeAddr(sheet.filter.range);
    addRuleColors(ws, sheet);
    for (const [k, cell] of engine.page(si).cells) {
      const { r, c } = unkey(k);
      let ref = null;
      if (cell.f != null && usesArrays(cell.f)) {
        const { h, w } = engine.spillSize(si, r, c) || { h: 1, w: 1 };
        ref = rangeAddr({ r1: r, c1: c, r2: r + h - 1, c2: c + w - 1 });
        dynamic[si].push(addr(r, c));
      }
      if (typeof cell.v === "string" && cell.v.length > TEXT_MAX)
        throw new Error(
          `A página “${sheet.name}” tem um texto com mais de 32.767 caracteres, o máximo do Excel. Reduza o texto dessa célula.`
        );
      const target = ws.getCell(r + 1, c + 1);
      const value = excelValue(
        ref ? { ...cell, v: engine.value(si, r, c) } : cell,
        ref
      );
      if (value != null) target.value = value;
      target.style = styleFor(cell.s);
    }
    for (const m of sheet.merges)
      ws.mergeCellsWithoutStyle(m.r1 + 1, m.c1 + 1, m.r2 + 1, m.c2 + 1);
  }
  const formulas = prepareRules(workbook, book);
  const buffer = await workbook.xlsx.writeBuffer();
  const marked = await markDynamicArrays(
    await addRulesToXlsx(buffer, book, formulas, (si, r, c) =>
      engine.value(si, r, c)
    ),
    dynamic
  );
  const drawn = await addChartsToXlsx(marked, book);
  const linked = await addNumberLinks(await addMarksToXlsx(drawn, book), book);
  return new Blob([await addSizesToXlsx(linked, book)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
