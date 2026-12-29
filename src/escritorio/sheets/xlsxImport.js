/**
 * .xlsx → conteúdo do gEdition Sheets (portado do gEdition Sheets).
 * O mesmo arquivo gera sempre o mesmo conteúdo, com os mesmos identificadores: na
 * edição em conjunto cada pessoa lê a sua cópia e todas precisam coincidir.
 */
import ExcelJS from "exceljs";
import {
  Err,
  canSpill,
  errFromText,
  isSupported,
  shiftFormula,
} from "./formulas.js";
import {
  DEFAULT_COL_W,
  DEFAULT_FONT,
  DEFAULT_ROW_H,
  DEFAULT_SIZE,
  inRange,
  parseRange,
} from "./model.js";
import { Cells } from "./sheetsCells.logic.js";
import { LIMITS, cleanStyle } from "./sheetsSchema.logic.js";
import { normalizeLink } from "./sheetsLinks.logic.js";
import { readXlsxCharts } from "./xlsxChartsImport.js";
import { readXlsxMarks } from "./xlsxMarks.js";
import {
  LISTS_SHEET,
  XLSX_CREATOR,
  attr,
  findLosses,
  first,
  openXlsxZip,
  parseXml,
  readPages,
  readText,
} from "./xlsxParts.js";
import { readXlsxRules } from "./xlsxRules.js";
import { pageSize, readXlsxSizes } from "./xlsxSizes.js";

const EPOCH = Date.UTC(1899, 11, 30);
const serial = (date) => (date.getTime() - EPOCH) / 86_400_000;
/** Coluna sem largura própria no Excel (8,43 caracteres). */
const EXCEL_COL_W = 64;
// O Excel guarda a largura em caracteres: cerca de 7 px cada, mais 5 de margem
const charsToPx = (w) => Math.min(5000, Math.max(8, Math.round(w * 7 + 5)));
const ptToPx = (pt) => Math.min(5000, Math.round((pt * 4) / 3));

// ---------------- cores
const INDEXED =
  "000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 800000 008000 000080 808000 800080 008080 C0C0C0 808080 9999FF 993366 FFFFCC CCFFFF 660066 FF8080 0066CC CCCCFF 000080 FF00FF FFFF00 00FFFF 800080 800000 008080 0000FF 00CCFF CCFFFF CCFFCC FFFF99 99CCFF FF99CC CC99FF FFCC99 3366FF 33CCCC 99CC00 FFCC00 FF9900 FF6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333".split(
    " "
  );
const THEME =
  "FFFFFF 000000 E7E6E6 44546A 4472C4 ED7D31 A5A5A5 FFC000 5B9BD5 70AD47".split(
    " "
  );
const THEME_NAMES = [
  "lt1",
  "dk1",
  "lt2",
  "dk2",
  "accent1",
  "accent2",
  "accent3",
  "accent4",
  "accent5",
  "accent6",
];
function themePalette(text) {
  if (!text) return THEME;
  const scheme = first(parseXml(text), "clrScheme");
  return THEME_NAMES.map((name, i) => {
    const color = Array.from(first(scheme, name)?.childNodes || []).find(
      (n) => n.nodeType === 1
    );
    const hex = attr(color, "lastClr") || attr(color, "val") || "";
    return /^[0-9a-f]{6}$/i.test(hex) ? hex : THEME[i];
  });
}
function applyTint(hex, tint) {
  if (!tint) return hex;
  return [0, 2, 4]
    .map((i) => parseInt(hex.slice(i, i + 2), 16))
    .map((v) => Math.round(tint < 0 ? v * (1 + tint) : v + (255 - v) * tint))
    .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0"))
    .join("");
}
function colorOf(color, theme) {
  if (!color) return null;
  let hex = null;
  if (color.argb) hex = color.argb.slice(-6);
  else if (color.theme != null) hex = theme[color.theme];
  else if (color.indexed != null)
    hex = color.indexed === 64 ? "000000" : INDEXED[color.indexed];
  if (!/^[0-9a-f]{6}$/i.test(hex || "")) return null;
  return `#${applyTint(hex, color.tint).toLowerCase()}`;
}

// ---------------- estilo
const LINES = {
  medium: "medium",
  thick: "thick",
  double: "double",
  dotted: "dotted",
  thin: "thin",
  hair: "thin",
};
const HA = {
  left: "left",
  center: "center",
  right: "right",
  justify: "left",
  fill: "left",
  centerContinuous: "center",
  distributed: "center",
};
const VA = {
  top: "top",
  middle: "middle",
  center: "middle",
  justify: "middle",
};
const SIDES = [
  ["top", "t"],
  ["right", "r"],
  ["bottom", "b"],
  ["left", "l"],
];
function fillOf(fill, theme) {
  if (fill?.type === "gradient") return colorOf(fill.stops?.[0]?.color, theme);
  if (fill?.type !== "pattern" || !fill.pattern || fill.pattern === "none")
    return null;
  return colorOf(fill.fgColor || fill.bgColor, theme);
}
function styleOf(cell, theme) {
  const s = {};
  const font = cell.font || {};
  if (font.bold) s.b = true;
  if (font.italic) s.i = true;
  if (font.underline && font.underline !== "none") s.u = true;
  if (font.strike) s.st = true;
  if (font.name && font.name !== DEFAULT_FONT) s.font = font.name;
  if (font.size && font.size !== DEFAULT_SIZE) s.size = font.size;
  const color = colorOf(font.color, theme);
  if (color && color !== "#000000") s.color = color;
  const bg = fillOf(cell.fill, theme);
  if (bg) s.bg = bg;
  const align = cell.alignment || {};
  if (HA[align.horizontal]) s.ha = HA[align.horizontal];
  if (VA[align.vertical]) s.va = VA[align.vertical];
  if (align.wrapText) s.wrap = true;
  if (typeof align.textRotation === "number" && align.textRotation)
    s.rot = align.textRotation;
  if (align.indent) s.indent = align.indent;
  const bd = {};
  for (const [side, k] of SIDES) {
    const line = cell.border?.[side];
    if (line?.style)
      bd[k] = {
        style: LINES[line.style] || "dashed",
        color: colorOf(line.color, theme) || "#000000",
      };
  }
  if (Object.keys(bd).length) s.bd = bd;
  if (cell.numFmt && cell.numFmt !== "General") s.fmt = cell.numFmt;
  // O que o editor não aceita (fonte com nome estranho, por exemplo) fica de fora
  return cleanStyle(s, []);
}

// ---------------- valor
const plainText = (v) =>
  v?.richText ? v.richText.map((part) => part.text).join("") : v;
function resultOf(v) {
  if (v instanceof Date) return serial(v);
  if (v && typeof v === "object")
    return "error" in v ? errFromText(v.error) || new Err("#ERRO!") : null;
  return v ?? null;
}
function contentOf(cell, ws) {
  const v = cell.value;
  if (v == null || typeof v !== "object" || v instanceof Date || "error" in v)
    return { v: resultOf(v) };
  if (v.richText) return { v: plainText(v) };
  if (v.hyperlink !== undefined) {
    const text = resultOf(plainText(v.text));
    return { v: text ?? v.hyperlink, link: normalizeLink(v.hyperlink) };
  }
  let f = v.formula;
  if (!f && v.sharedFormula) {
    const master = ws.getCell(v.sharedFormula);
    if (master?.formula)
      f = shiftFormula(
        master.formula,
        cell.row - master.row,
        cell.col - master.col
      );
  }
  if (!f) return { v: resultOf(v.result) };
  return {
    v: resultOf(v.result),
    f: f.replace(/^=/, "").replace(/_xl(fn|ws|pm)\./gi, ""),
    ...(v.shareType === "array" && { area: parseRange(v.ref) }),
  };
}

// ---------------- página
const lineStyled = (line) =>
  Boolean(line?.fill?.type === "pattern" && line.fill.pattern !== "none") ||
  Object.keys(line?.border || {}).length > 0;

function readPage(ws, index, room) {
  const { theme, styleIndex } = room;
  const cells = {};
  const rowH = {};
  const filled = []; // áreas que uma fórmula preenche sozinha
  let lastRow = -1;
  let lastCol = -1;
  const defH = ws.properties?.defaultRowHeight;
  ws.eachRow({ includeEmpty: false }, (row) => {
    row.eachCell({ includeEmpty: false }, (cell) => {
      if (room.partial) return;
      const r = cell.row - 1;
      const c = cell.col - 1;
      const style = styleOf(cell, theme);
      const covered = cell.isMerged && cell.master !== cell;
      const byFormula = filled.some((m) => inRange(m, r, c));
      const value = covered || byFormula ? { v: null } : contentOf(cell, ws);
      const { area } = value;
      if (area && (area.r1 !== area.r2 || area.c1 !== area.c2)) {
        if (isSupported(value.f) && canSpill(value.f)) filled.push(area);
        else room.fixedArray = true;
      } else if (area && !isSupported(value.f)) room.fixedArray = true;
      // Da célula coberta por uma mesclagem só interessa a borda
      const s = covered ? style?.bd && { bd: style.bd } : style;
      if (value.v == null && !value.f && !s) return;
      if (room.count >= LIMITS.maxCells) {
        room.partial = true;
        return;
      }
      room.count += 1;
      const out = { v: value.v };
      if (value.f) out.f = value.f;
      if (value.link) out.link = value.link;
      if (s) out.s = styleIndex(s);
      cells[`${r},${c}`] = out;
      lastRow = Math.max(lastRow, r);
      lastCol = Math.max(lastCol, c);
    });
  });
  const merges = (ws.model.merges || []).map(parseRange).filter(Boolean);
  for (const m of merges) {
    lastRow = Math.max(lastRow, m.r2);
    lastCol = Math.max(lastCol, m.c2);
  }
  const { rows, cols } = pageSize(room.sizes.get(ws.name), lastRow, lastCol);

  // Linhas vazias também podem ter altura própria ou estar ocultas
  (ws._rows || []).forEach((row) => {
    if (!row || row.number > rows) return;
    if (row.hidden) rowH[row.number - 1] = 0;
    else {
      const px = ptToPx(row.height || defH || 15);
      if (Math.abs(px - DEFAULT_ROW_H) > 1) rowH[row.number - 1] = px;
    }
    if (lineStyled(row)) room.lineStyle = true;
  });
  const defW = ws.properties?.defaultColWidth;
  const colW = {};
  for (let c = 0; c < cols; c++) {
    const col = ws.getColumn(c + 1);
    if (col.hidden) colW[c] = 0;
    else {
      let px = EXCEL_COL_W;
      if (col.width) px = charsToPx(col.width);
      else if (defW) px = charsToPx(defW);
      if (px !== DEFAULT_COL_W) colW[c] = px;
    }
    if (lineStyled(col)) room.lineStyle = true;
  }

  const view = ws.views?.[0] || {};
  const frozen = view.state === "frozen";
  return {
    id: `xl${index + 1}`,
    name: ws.name,
    rows,
    cols,
    cells,
    colW,
    rowH,
    merges,
    frozen: {
      rows: frozen ? Math.min(rows, view.ySplit || 0) : 0,
      cols: frozen ? Math.min(cols, view.xSplit || 0) : 0,
    },
    gridlines: view.showGridLines !== false,
    color: colorOf(ws.properties?.tabColor, theme),
    ...(ws.state && ws.state !== "visible" ? { hidden: true } : {}),
  };
}

/** Partes que o editor não usa e que já fizeram a biblioteca falhar. */
const EXTRAS =
  /<(drawing|legacyDrawing|legacyDrawingHF|picture)\b[^>]*\/>|<(tableParts|conditionalFormatting|dataValidations|extLst)\b[\s\S]*?<\/\2>/g;
async function loadWorkbook(buffer, zip, pages) {
  const workbook = new ExcelJS.Workbook();
  try {
    // Os menus suspensos são lidos à parte: a biblioteca os abriria célula por célula
    await workbook.xlsx.load(buffer, { ignoreNodes: ["dataValidations"] });
    return workbook;
  } catch {
    for (const page of pages) zip.file(page.path, page.xml.replace(EXTRAS, ""));
    const plain = new ExcelJS.Workbook();
    await plain.xlsx.load(await zip.generateAsync({ type: "arraybuffer" }));
    return plain;
  }
}

/**
 * Devolve o conteúdo no formato .msheet, mais dois campos que só existem na memória:
 *   losses    o que se perde se o arquivo for salvo pelo editor (frases prontas)
 *   problems  por que o arquivo só pode ser aberto para leitura
 */
export async function importXlsx(buffer) {
  const zip = await openXlsxZip(buffer);
  const parts = await readPages(zip);
  const theme = themePalette(await readText(zip, "xl/theme/theme1.xml"));
  const core = parseXml(
    (await readText(zip, "docProps/core.xml")) || "<none/>"
  );
  // Salvo por nós e não mexido depois: os gráficos voltam como estavam
  const own = first(core, "lastModifiedBy")?.textContent === XLSX_CREATOR;

  const styles = [];
  const known = new Map();
  const room = {
    theme,
    count: 0,
    partial: false,
    lineStyle: false,
    sizes: await readXlsxSizes(zip),
    styleIndex: (style) => {
      const text = JSON.stringify(style);
      if (!known.has(text)) known.set(text, styles.push(style) - 1);
      return known.get(text);
    },
  };
  const workbook = await loadWorkbook(buffer, zip, parts.pages);
  const sheets = workbook.worksheets.map((ws, i) => readPage(ws, i, room));
  if (!sheets.length)
    sheets.push({
      id: "xl1",
      name: "Página1",
      rows: 1000,
      cols: 26,
      cells: {},
    });

  const drawn = await readXlsxCharts(zip, parts.pages, sheets, theme);
  // As células aqui ainda guardam o número do estilo
  const cellsOf = (sheet) =>
    Cells.from(
      Object.entries(sheet.cells).map(([k, cell]) => [
        k,
        cell.s == null ? cell : { ...cell, s: styles[cell.s] },
      ])
    );
  await readXlsxMarks(zip, parts.pages, sheets);
  const lostRules = readXlsxRules(workbook, parts.pages, sheets, cellsOf);
  const losses = await findLosses(zip, parts, {
    charts: drawn.skipped,
    arrays: Boolean(room.fixedArray),
  });
  losses.push(...lostRules);
  if (drawn.charts.length && !own)
    losses.push("Detalhes de formatação dos gráficos");
  if (room.lineStyle)
    losses.push("Cores e bordas aplicadas a linhas ou colunas inteiras");
  return {
    type: "msheet",
    schemaVersion: 4,
    styles,
    // A página das opções que não couberam na regra volta para dentro das regras
    sheets: sheets.filter((s) => s.name !== LISTS_SHEET),
    charts: drawn.charts,
    losses,
    problems: room.partial
      ? [
          `mais de ${LIMITS.maxCells.toLocaleString(
            "pt-BR"
          )} células, e só as primeiras aparecem`,
        ]
      : [],
  };
}
