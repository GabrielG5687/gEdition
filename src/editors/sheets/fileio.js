// Abrir e salvar planilhas.
// .xlsx: ExcelJS (preserva fontes, cores, preenchimentos, bordas, alinhamento, formatos de
//        número, mesclagens, larguras, alturas, linhas/colunas congeladas e cor das abas).
// .xls/.ods/.csv/.tsv: SheetJS (valores, fórmulas, formatos de número, mesclagens e larguras).
import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { newSheet, key, usedRange, DEFAULT_COL_W, DEFAULT_ROW_H, DEFAULT_FONT, DEFAULT_SIZE } from './model.js';
import { Err, createEngine, shiftFormula, errFromText, excelErrorCode, toCanonicalName } from './formulas.js';
import { displayValue } from './format.js';
import { injectChartsXlsx } from './xlsxCharts.js';

const EPOCH = Date.UTC(1899, 11, 30);
const MAX_CELLS = 400000;

// Larguras: Excel guarda "caracteres"; ~7 px por caractere + 5 de margem (fonte padrão).
const charsToPx = (w) => Math.max(8, Math.round(w * 7 + 5));
const pxToChars = (px) => Math.max(0.5, Math.round(((px - 5) / 7) * 100) / 100);
const ptToPx = (pt) => Math.round((pt * 4) / 3);
const pxToPt = (px) => Math.round(px * 0.75 * 100) / 100;

// ---------------------------------------------------------------- cores
const INDEXED = ['000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF', '000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF',
  '800000', '008000', '000080', '808000', '800080', '008080', 'C0C0C0', '808080', '9999FF', '993366', 'FFFFCC', 'CCFFFF', '660066', 'FF8080', '0066CC', 'CCCCFF',
  '000080', 'FF00FF', 'FFFF00', '00FFFF', '800080', '800000', '008080', '0000FF', '00CCFF', 'CCFFFF', 'CCFFCC', 'FFFF99', '99CCFF', 'FF99CC', 'CC99FF', 'FFCC99',
  '3366FF', '33CCCC', '99CC00', 'FFCC00', 'FF9900', 'FF6600', '666699', '969696', '003366', '339966', '003300', '333300', '993300', '993366', '333399', '333333'];

function themePalette(xml) {
  const base = ['FFFFFF', '000000', 'E7E6E6', '44546A', '4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47'];
  if (!xml) return base;
  try {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const scheme = doc.getElementsByTagNameNS('*', 'clrScheme')[0];
    if (!scheme) return base;
    const get = (name) => {
      const el = Array.from(scheme.children).find((c) => c.localName === name);
      const c = el?.firstElementChild;
      if (!c) return null;
      return c.getAttribute('lastClr') || c.getAttribute('val');
    };
    // Ordem dos índices de tema no Excel: lt1, dk1, lt2, dk2, accent1..6.
    return ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'].map((n, i) => get(n) || base[i]);
  } catch { return base; }
}
function applyTint(hex, tint) {
  if (!tint) return hex;
  const ch = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const out = ch.map((v) => Math.round(tint < 0 ? v * (1 + tint) : v + (255 - v) * tint));
  return out.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('').toUpperCase();
}
function colorOf(c, theme) {
  if (!c) return null;
  let hex = null;
  if (c.argb) {
    if (c.argb.length === 8 && c.argb.slice(0, 2) === '00' && c.argb !== '00000000') hex = c.argb.slice(2);
    else hex = c.argb.length === 8 ? c.argb.slice(2) : c.argb;
  } else if (c.theme != null) hex = theme[c.theme] || null;
  else if (c.indexed != null) hex = c.indexed === 64 ? '000000' : INDEXED[c.indexed] || null;
  if (!hex) return null;
  return `#${applyTint(hex.toUpperCase(), c.tint)}`;
}
const argb = (hex) => (hex ? `FF${hex.replace('#', '').toUpperCase()}` : undefined);

const BORDER_IN = { thin: 'thin', hair: 'thin', dotted: 'dotted', dashDot: 'dashed', dashed: 'dashed', dashDotDot: 'dashed', mediumDashDot: 'dashed', mediumDashDotDot: 'dashed', mediumDashed: 'dashed', medium: 'medium', thick: 'thick', double: 'double', slantDashDot: 'dashed' };
const BORDER_OUT = { thin: 'thin', medium: 'medium', thick: 'thick', dashed: 'dashed', dotted: 'dotted', double: 'double' };
const HA_IN = { left: 'left', center: 'center', right: 'right', justify: 'left', fill: 'left', centerContinuous: 'center', distributed: 'center' };
const VA_IN = { top: 'top', middle: 'middle', bottom: 'bottom', center: 'middle', justify: 'middle', distributed: 'middle' };

function styleFromExcel(cell, theme) {
  const s = {};
  const f = cell.font || {};
  if (f.bold) s.b = true;
  if (f.italic) s.i = true;
  if (f.underline && f.underline !== 'none') s.u = true;
  if (f.strike) s.st = true;
  if (f.name && f.name !== DEFAULT_FONT) s.font = f.name;
  if (f.size && f.size !== DEFAULT_SIZE) s.size = f.size;
  const fc = colorOf(f.color, theme);
  if (fc && fc !== '#000000') s.color = fc;
  const fill = cell.fill;
  if (fill?.type === 'pattern' && fill.pattern && fill.pattern !== 'none') {
    const bg = colorOf(fill.pattern === 'solid' ? fill.fgColor : fill.fgColor || fill.bgColor, theme);
    if (bg && bg !== '#FFFFFF') s.bg = bg;
    else if (bg === '#FFFFFF') s.bg = '#FFFFFF';
  } else if (fill?.type === 'gradient' && fill.stops?.length) {
    const bg = colorOf(fill.stops[0].color, theme);
    if (bg) s.bg = bg;
  }
  const a = cell.alignment || {};
  if (a.horizontal && HA_IN[a.horizontal] && a.horizontal !== 'general') s.ha = HA_IN[a.horizontal];
  if (a.vertical && VA_IN[a.vertical] && VA_IN[a.vertical] !== 'bottom') s.va = VA_IN[a.vertical];
  if (a.wrapText) s.wrap = true;
  if (a.textRotation && typeof a.textRotation === 'number') s.rot = a.textRotation > 90 ? 90 - a.textRotation : a.textRotation;
  if (a.indent) s.indent = a.indent;
  const bd = {};
  const b = cell.border || {};
  for (const [side, k] of [['top', 't'], ['right', 'r'], ['bottom', 'b'], ['left', 'l']]) {
    const x = b[side];
    if (x?.style) bd[k] = { style: BORDER_IN[x.style] || 'thin', color: colorOf(x.color, theme) || '#000000' };
  }
  if (Object.keys(bd).length) s.bd = bd;
  if (cell.numFmt && cell.numFmt !== 'General') s.fmt = cell.numFmt;
  return s;
}

function valueFromExcel(cell, ws) {
  const v = cell.value;
  if (v == null) return { v: null };
  if (typeof v === 'number' || typeof v === 'boolean') return { v };
  if (typeof v === 'string') return { v };
  if (v instanceof Date) return { v: (v.getTime() - EPOCH) / 86400000 };
  if (typeof v === 'object') {
    if ('error' in v) return { v: errFromText(v.error) || new Err('#ERRO!') };
    if (v.richText) return { v: v.richText.map((t) => t.text).join('') };
    if (v.hyperlink !== undefined) return { v: typeof v.text === 'string' ? v.text : v.text?.richText?.map((t) => t.text).join('') ?? v.hyperlink, link: v.hyperlink };
    if (v.formula !== undefined || v.sharedFormula !== undefined) {
      let f = null;
      try { f = cell.formula; } catch { f = null; }
      if (!f && v.sharedFormula) {
        const master = ws.getCell(v.sharedFormula);
        if (master?.formula) f = shiftFormula(master.formula, cell.row - master.row, cell.col - master.col);
      }
      let res = v.result;
      if (res instanceof Date) res = (res.getTime() - EPOCH) / 86400000;
      else if (res && typeof res === 'object' && 'error' in res) res = errFromText(res.error) || new Err('#ERRO!');
      else if (res && typeof res === 'object') res = null;
      return f ? { v: res ?? null, f: f.replace(/^=/, '').replace(/_xlfn\./gi, '') } : { v: res ?? null };
    }
  }
  return { v: String(v) };
}

export async function importXlsx(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const theme = themePalette(wb._themes?.theme1);
  const sheets = [];
  let truncated = false;
  wb.eachSheet((ws) => {
    if (ws.state === 'veryHidden') return;
    const sh = newSheet(ws.name);
    const view = ws.views?.[0] || {};
    if (view.state === 'frozen') sh.frozen = { rows: view.ySplit || 0, cols: view.xSplit || 0 };
    if (view.showGridLines === false) sh.gridlines = false;
    if (ws.state === 'hidden') sh.hidden = true;
    const tab = colorOf(ws.properties?.tabColor, theme);
    if (tab) sh.color = tab;
    const defW = ws.properties?.defaultColWidth ? charsToPx(ws.properties.defaultColWidth) : null;
    const defH = ws.properties?.defaultRowHeight ? ptToPx(ws.properties.defaultRowHeight) : null;
    const colCount = Math.max(ws.columnCount || 0, ws.actualColumnCount || 0);
    for (let c = 1; c <= colCount; c++) {
      const col = ws.getColumn(c);
      if (col.hidden) sh.colW[c - 1] = 0;
      else if (col.width) sh.colW[c - 1] = charsToPx(col.width);
      else if (defW && defW !== DEFAULT_COL_W) sh.colW[c - 1] = defW;
    }
    const cells = {};
    let count = 0;
    ws.eachRow({ includeEmpty: true }, (row, rn) => {
      if (row.hidden) sh.rowH[rn - 1] = 0;
      else if (row.height && Math.abs(ptToPx(row.height) - DEFAULT_ROW_H) > 1) sh.rowH[rn - 1] = ptToPx(row.height);
      else if (defH && Math.abs(defH - DEFAULT_ROW_H) > 1 && !row.height) sh.rowH[rn - 1] = defH;
      row.eachCell({ includeEmpty: false }, (cell, cn) => {
        if (count >= MAX_CELLS) { truncated = true; return; }
        if (cell.isMerged && cell.master !== cell) {
          const s = styleFromExcel(cell, theme);
          if (s.bd) cells[key(rn - 1, cn - 1)] = { v: null, s: { bd: s.bd } };
          return;
        }
        const val = valueFromExcel(cell, ws);
        const s = styleFromExcel(cell, theme);
        const out = { v: val.v };
        if (val.f) out.f = val.f;
        if (val.link) out.link = val.link;
        if (Object.keys(s).length) out.s = s;
        if (out.v == null && !out.f && !out.s) return;
        cells[key(rn - 1, cn - 1)] = out;
        count++;
      });
    });
    sh.cells = cells;
    sh.merges = (ws.model.merges || []).map((m) => {
      const rg = XLSX.utils.decode_range(m);
      return { r1: rg.s.r, c1: rg.s.c, r2: rg.e.r, c2: rg.e.c };
    });
    const used = usedRange(sh);
    if (used) { sh.rows = Math.max(sh.rows, used.r2 + 50); sh.cols = Math.max(sh.cols, used.c2 + 5); }
    sheets.push(sh);
  });
  if (!sheets.length) sheets.push(newSheet('Página1'));
  return { sheets, truncated };
}

function excelStyle(s, colorFix) {
  const out = {};
  const font = {};
  if (s?.b) font.bold = true;
  if (s?.i) font.italic = true;
  if (s?.u) font.underline = true;
  if (s?.st) font.strike = true;
  font.name = s?.font || DEFAULT_FONT;
  font.size = s?.size || DEFAULT_SIZE;
  if (s?.color) font.color = { argb: argb(colorFix(s.color)) };
  out.font = font;
  if (s?.bg) out.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(colorFix(s.bg)) } };
  const al = {};
  if (s?.ha) al.horizontal = s.ha;
  al.vertical = s?.va === 'middle' ? 'middle' : s?.va === 'top' ? 'top' : 'bottom';
  if (s?.wrap) al.wrapText = true;
  if (s?.rot) al.textRotation = s.rot < 0 ? 90 - s.rot : s.rot;
  if (s?.indent) al.indent = s.indent;
  out.alignment = al;
  if (s?.bd) {
    const border = {};
    for (const [k, side] of [['t', 'top'], ['r', 'right'], ['b', 'bottom'], ['l', 'left']]) {
      const x = s.bd[k];
      if (x) border[side] = { style: BORDER_OUT[x.style] || 'thin', color: { argb: argb(colorFix(x.color || '#000000')) } };
    }
    out.border = border;
  }
  if (s?.fmt) out.numFmt = s.fmt;
  return out;
}
// Normaliza "#abc" / "rgb()" para hexadecimal de 6 dígitos.
function hex6(c) {
  if (!c) return '#000000';
  if (/^#[0-9a-f]{6}$/i.test(c)) return c;
  if (/^#[0-9a-f]{3}$/i.test(c)) return `#${c.slice(1).split('').map((x) => x + x).join('')}`;
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/i.exec(c);
  if (m) return `#${[m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('')}`;
  return '#000000';
}

export async function exportXlsx(book) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'gEdition';
  wb.created = new Date();
  const engine = createEngine(book);
  book.sheets.forEach((sh, si) => {
    const ws = wb.addWorksheet(sh.name.slice(0, 31), {
      properties: { tabColor: sh.color ? { argb: argb(hex6(sh.color)) } : undefined, defaultRowHeight: pxToPt(DEFAULT_ROW_H) },
      views: [{ state: sh.frozen.rows || sh.frozen.cols ? 'frozen' : 'normal', xSplit: sh.frozen.cols || 0, ySplit: sh.frozen.rows || 0, showGridLines: sh.gridlines !== false }],
      state: sh.hidden ? 'hidden' : 'visible',
    });
    const used = usedRange(sh);
    const lastCol = Math.max(used ? used.c2 : 0, ...Object.keys(sh.colW).map(Number));
    for (let c = 0; c <= lastCol; c++) {
      const w = sh.colW[c];
      const col = ws.getColumn(c + 1);
      if (w === 0) col.hidden = true;
      col.width = pxToChars(w || DEFAULT_COL_W);
    }
    for (const [r, h] of Object.entries(sh.rowH)) {
      const row = ws.getRow(+r + 1);
      if (h === 0) row.hidden = true; else row.height = pxToPt(h);
    }
    for (const [k, cell] of Object.entries(sh.cells)) {
      const [r, c] = k.split(',').map(Number);
      const xc = ws.getCell(r + 1, c + 1);
      if (cell.f != null) {
        const res = engine.value(si, r, c);
        xc.value = { formula: cell.f, result: res instanceof Err ? { error: excelErrorCode(res.code) } : res ?? undefined };
      } else if (cell.v instanceof Err) xc.value = { error: excelErrorCode(cell.v.code) };
      else if (cell.link && cell.v != null) xc.value = { text: String(cell.v), hyperlink: cell.link };
      else if (cell.v != null) xc.value = cell.v;
      if (cell.s || cell.v != null || cell.f != null) xc.style = excelStyle(cell.s, hex6);
    }
    for (const m of sh.merges) ws.mergeCells(m.r1 + 1, m.c1 + 1, m.r2 + 1, m.c2 + 1);
  });
  const buf = await injectChartsXlsx(await wb.xlsx.writeBuffer(), book);
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

// ---------------------------------------------------------------- SheetJS (xls, ods, csv)
export function importWithSheetJS(buffer, name) {
  const isText = /\.(csv|tsv|txt)$/i.test(name);
  let wb;
  if (isText) {
    let text = new TextDecoder('utf-8').decode(buffer);
    if (text.includes('�')) text = new TextDecoder('windows-1252').decode(buffer);
    // CSV do Excel em português usa ";" entre campos.
    const first = text.split(/\r?\n/)[0] || '';
    const FS = /\.tsv$/i.test(name) ? '\t' : (first.split(';').length > first.split(',').length ? ';' : ',');
    wb = XLSX.read(text.replace(/^﻿/, ''), { type: 'string', FS, raw: true });
  } else {
    wb = XLSX.read(buffer, { type: 'array', cellFormula: true, cellNF: true, cellStyles: true, cellDates: false });
  }
  let truncated = false;
  const sheets = wb.SheetNames.map((sname, idx) => {
    const ws = wb.Sheets[sname];
    const sh = newSheet(sname);
    if (wb.Workbook?.Sheets?.[idx]?.Hidden) sh.hidden = true;
    const ref = ws['!ref'];
    if (!ref) return sh;
    const range = XLSX.utils.decode_range(ref);
    const cells = {};
    let count = 0;
    for (let r = range.s.r; r <= range.e.r; r++) {
      for (let c = range.s.c; c <= range.e.c; c++) {
        const cell = ws[XLSX.utils.encode_cell({ r, c })];
        if (!cell) continue;
        if (count++ >= MAX_CELLS) { truncated = true; break; }
        const out = {};
        if (isText) {
          out.v = cell.v === '' ? null : cell.v;
          // Números em texto pt-BR ("1.234,56") viram número.
          if (typeof out.v === 'string' && /^-?\d{1,3}(\.\d{3})*(,\d+)?$|^-?\d+,\d+$/.test(out.v.trim())) out.v = Number(out.v.trim().replace(/\./g, '').replace(',', '.'));
          else if (typeof out.v === 'string' && /^-?\d+(\.\d+)?$/.test(out.v.trim())) out.v = Number(out.v);
        } else if (cell.t === 'e') out.v = errFromText(cell.w || '') || new Err('#ERRO!');
        else if (cell.t === 'd') out.v = (cell.v.getTime() - EPOCH) / 86400000;
        else out.v = cell.t === 'z' ? null : cell.v;
        if (cell.f) out.f = cell.f.replace(/^=/, '').replace(/_xlfn\./gi, '').replace(/^of:/i, '');
        const s = {};
        if (cell.z && cell.z !== 'General') s.fmt = String(cell.z);
        const fg = cell.s?.fgColor?.rgb;
        if (fg && cell.s?.patternType && cell.s.patternType !== 'none') s.bg = `#${fg.slice(-6)}`;
        if (Object.keys(s).length) out.s = s;
        if (out.v == null && !out.f && !out.s) continue;
        cells[key(r, c)] = out;
      }
    }
    sh.cells = cells;
    sh.merges = (ws['!merges'] || []).map((m) => ({ r1: m.s.r, c1: m.s.c, r2: m.e.r, c2: m.e.c }));
    (ws['!cols'] || []).forEach((col, c) => {
      if (!col) return;
      if (col.hidden) sh.colW[c] = 0;
      else if (col.wpx) sh.colW[c] = Math.round(col.wpx);
      else if (col.wch) sh.colW[c] = charsToPx(col.wch);
    });
    (ws['!rows'] || []).forEach((row, r) => {
      if (!row) return;
      if (row.hidden) sh.rowH[r] = 0;
      else if (row.hpx && Math.abs(row.hpx - DEFAULT_ROW_H) > 1) sh.rowH[r] = Math.round(row.hpx);
    });
    sh.rows = Math.max(sh.rows, range.e.r + 50);
    sh.cols = Math.max(sh.cols, range.e.c + 5);
    return sh;
  });
  return { sheets: sheets.length ? sheets : [newSheet('Página1')], truncated };
}

function sheetJsWorksheet(book, si, engine) {
  const sh = book.sheets[si];
  const ws = {};
  const used = usedRange(sh) || { r1: 0, c1: 0, r2: 0, c2: 0 };
  for (const [k, cell] of Object.entries(sh.cells)) {
    const [r, c] = k.split(',').map(Number);
    const val = cell.f != null ? engine.value(si, r, c) : cell.v;
    if (val == null && cell.f == null) continue;
    const a = XLSX.utils.encode_cell({ r, c });
    const out = {};
    if (val instanceof Err) { out.t = 'e'; out.v = { '#DIV/0!': 7, '#N/D': 42, '#NOME?': 29, '#NÚM!': 36, '#REF!': 23, '#VALOR!': 15 }[val.code] ?? 15; out.w = excelErrorCode(val.code); } else if (typeof val === 'number') { out.t = 'n'; out.v = val; } else if (typeof val === 'boolean') { out.t = 'b'; out.v = val; } else { out.t = 's'; out.v = val == null ? '' : String(val); }
    if (cell.f != null) out.f = cell.f;
    if (cell.s?.fmt) out.z = cell.s.fmt;
    ws[a] = out;
  }
  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: used.r2, c: used.c2 } });
  if (sh.merges.length) ws['!merges'] = sh.merges.map((m) => ({ s: { r: m.r1, c: m.c1 }, e: { r: m.r2, c: m.c2 } }));
  const cols = [];
  for (let c = 0; c <= used.c2; c++) cols.push(sh.colW[c] === 0 ? { hidden: true } : { wpx: sh.colW[c] ?? DEFAULT_COL_W });
  ws['!cols'] = cols;
  return ws;
}

export function exportWithSheetJS(book, bookType) {
  const engine = createEngine(book);
  const wb = XLSX.utils.book_new();
  book.sheets.forEach((sh, si) => XLSX.utils.book_append_sheet(wb, sheetJsWorksheet(book, si, engine), sh.name.slice(0, 31)));
  const out = XLSX.write(wb, { bookType, type: 'array' });
  const mime = bookType === 'ods' ? 'application/vnd.oasis.opendocument.spreadsheet' : 'application/vnd.ms-excel';
  return new Blob([out], { type: mime });
}

// CSV/TSV da aba ativa com os valores como aparecem (formatos aplicados), separador pt-BR.
export function exportDelimited(book, si, sep) {
  const engine = createEngine(book);
  const sh = book.sheets[si];
  const used = usedRange(sh);
  if (!used) return new Blob([''], { type: 'text/csv' });
  const lines = [];
  for (let r = 0; r <= used.r2; r++) {
    const row = [];
    for (let c = 0; c <= used.c2; c++) {
      const cell = sh.cells[key(r, c)];
      const v = cell ? (cell.f != null ? engine.value(si, r, c) : cell.v) : null;
      let t = cell ? displayValue(v, cell.s?.fmt, cell.f) : '';
      if (t.includes(sep) || /["\r\n]/.test(t)) t = `"${t.replace(/"/g, '""')}"`;
      row.push(t);
    }
    lines.push(row.join(sep));
  }
  return new Blob([`﻿${lines.join('\r\n')}`], { type: sep === '\t' ? 'text/tab-separated-values;charset=utf-8' : 'text/csv;charset=utf-8' });
}

// ---------------------------------------------------------------- formato próprio (.msheet) e armazenamento
export const toJSON = (book) => JSON.stringify(book, (k, v) => (v instanceof Err ? { $err: v.code } : v));
export function fromJSON(text) {
  const data = JSON.parse(text, (k, v) => (v && typeof v === 'object' && typeof v.$err === 'string' ? new Err(v.$err) : v));
  // Versão antiga (.msheet v2): { sheets: [{ name, grid: [[texto]] }] }
  if (data?.sheets?.[0]?.grid) {
    return {
      title: data.title || 'Planilha importada',
      charts: [],
      sheets: data.sheets.map((s) => {
        const sh = newSheet(s.name || 'Página1');
        s.grid.forEach((row, r) => row.forEach((txt, c) => {
          if (txt === '' || txt == null) return;
          if (String(txt).startsWith('=')) sh.cells[key(r, c)] = { v: s.cached?.[`${r},${c}`] ?? null, f: String(txt).slice(1).replace(/;/g, ',').replace(/\b([A-ZÀ-Ú.]+)\(/g, (m, n) => `${toCanonicalName(n)}(`) };
          else sh.cells[key(r, c)] = { v: !isNaN(Number(txt)) && String(txt).trim() !== '' ? Number(txt) : txt };
        }));
        return sh;
      }),
    };
  }
  if (!data?.sheets?.length) throw new Error('Arquivo sem abas');
  data.sheets = data.sheets.map((s) => ({ ...newSheet(s.name), ...s }));
  data.charts = Array.isArray(data.charts) ? data.charts : [];
  return data;
}
