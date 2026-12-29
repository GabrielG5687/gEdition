/**
 * Formato .msheet do gEdition Sheets (JSON, schemaVersion 4).
 * Regras puras: leitura do arquivo e montagem do arquivo salvo.
 *
 * Diferenças da versão 3 (gEdition): cada estilo aparece uma vez em `styles` e a
 * célula guarda o número dele; `axes` dá identidade fixa a linhas e colunas.
 * Na memória a célula continua com o estilo completo.
 */
import { Cells } from "./sheetsCells.logic.js";
import { Err, toCanonicalName } from "./formulas.js";
import {
  DEFAULT_COLS,
  DEFAULT_ROWS,
  newSheet,
  newWorkbook,
  sheetNameOk,
} from "./model.js";
import { newAxes, readAxis } from "./sheetsAxes.logic.js";
import {
  LIMITS,
  cleanCell,
  cleanChart,
  cleanComments,
  cleanFilter,
  cleanFrozen,
  cleanMerges,
  cleanNotes,
  cleanRules,
  cleanSheetColor,
  cleanSizes,
  isId,
  parseKey,
} from "./sheetsSchema.logic.js";

export const SCHEMA_VERSION = 4;

/** O arquivo não pode ser aberto. A mensagem já serve para a pessoa. */
export class SheetsFormatError extends Error {
  constructor(message) {
    super(message);
    this.name = "SheetsFormatError";
  }
}
const damaged = () => {
  throw new SheetsFormatError(
    "O arquivo da planilha está danificado e não pôde ser aberto. Ele não foi alterado."
  );
};

const isObject = (v) =>
  Boolean(v) && typeof v === "object" && !Array.isArray(v);

const FILE_KEYS = new Set([
  "type",
  "schemaVersion",
  "styles",
  "sheets",
  "axes",
  "charts",
  "title",
  // Só na memória, quando o conteúdo veio de um .xlsx (xlsxImport.js)
  "losses",
  "problems",
]);
const SHEET_KEYS = new Set([
  "id",
  "name",
  "rows",
  "cols",
  "cells",
  "colW",
  "rowH",
  "merges",
  "frozen",
  "gridlines",
  "color",
  "hidden",
  "filter",
  "rules",
  "notes",
  "comments",
]);
const noteUnknown = (raw, known, where, issues) => {
  for (const name of Object.keys(raw))
    if (!known.has(name)) issues.push(`campo "${name}" desconhecido ${where}`);
};

/** Versão 2: { sheets: [{ name, grid: [[texto]], cached }] } → páginas da versão 3. */
function sheetFromGrid(raw) {
  const cells = {};
  if (!Array.isArray(raw.grid)) damaged();
  raw.grid.forEach((row, r) => {
    if (!Array.isArray(row)) damaged();
    row.forEach((text, c) => {
      if (text === "" || text == null) return;
      const value = String(text);
      if (value.startsWith("=") && value.length > 1) {
        cells[`${r},${c}`] = {
          v: raw.cached?.[`${r},${c}`] ?? null,
          // Troca separador e nome de função, sem mexer no que está entre aspas
          f: value
            .slice(1)
            .replace(
              /"(?:[^"]|"")*"|;|([A-ZÀ-Ú][A-ZÀ-Ú0-9.]*)\(/g,
              (part, name) => {
                if (name) return `${toCanonicalName(name)}(`;
                return part === ";" ? "," : part;
              }
            ),
        };
      } else {
        // Zero à esquerda é código (00123, CEP): continua texto
        const isNumber =
          /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value) && value.length <= 15;
        cells[`${r},${c}`] = {
          v: typeof text === "string" && isNumber ? Number(value) : text,
        };
      }
    });
  });
  return { name: raw.name || "Página1", cells };
}

const count = (value, fallback, max, issues) => {
  if (value == null) return fallback;
  if (Number.isInteger(value) && value >= 1 && value <= max) return value;
  issues.push("tamanho de página inválido");
  return fallback;
};

function readSheet(raw, { styles, sheets, issues, links }) {
  if (!isObject(raw) || !isObject(raw.cells ?? {})) damaged();
  noteUnknown(raw, SHEET_KEYS, "na página", issues);

  let name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!sheetNameOk(name, sheets)) {
    issues.push("nome de página vazio, inválido ou repetido");
    let i = sheets.length + 1;
    while (!sheetNameOk(`Página${i}`, sheets)) i += 1;
    name = `Página${i}`;
  }
  let { id } = raw;
  if (!isId(id) || sheets.some((s) => s.id === id)) {
    if (id != null) issues.push("identificador de página inválido");
    // Sempre o mesmo para o mesmo arquivo: na edição em conjunto todos precisam coincidir
    let i = sheets.length + 1;
    while (sheets.some((s) => s.id === `pagina${i}`)) i += 1;
    id = `pagina${i}`;
  }

  // A página cresce para caber o que está no arquivo; nada é cortado
  let rows = count(raw.rows, DEFAULT_ROWS, LIMITS.rows, issues);
  let cols = count(raw.cols, DEFAULT_COLS, LIMITS.cols, issues);
  const cells = [];
  for (const [k, value] of Object.entries(raw.cells ?? {})) {
    const pos = parseKey(k, LIMITS);
    if (!pos) {
      issues.push("célula fora da página");
      continue;
    }
    let source = value;
    if (styles && isObject(value) && value.s != null) {
      const style = Number.isInteger(value.s) ? styles[value.s] : undefined;
      if (!style) issues.push("célula com estilo que não existe");
      source = { ...value, s: style };
    }
    const cell = cleanCell(source, issues, links);
    if (!cell) continue;
    cells.push([k, cell]);
    rows = Math.max(rows, pos[0] + 1);
    cols = Math.max(cols, pos[1] + 1);
  }

  const size = { rows, cols };
  const filter = cleanFilter(raw.filter, size, issues);
  const rules = cleanRules(raw.rules, size, issues);
  const notes = cleanNotes(raw.notes, size, issues);
  const comments = cleanComments(raw.comments, size, issues);
  return newSheet(name, {
    id,
    rows,
    cols,
    cells: Cells.from(cells),
    colW: cleanSizes(raw.colW, cols, issues),
    rowH: cleanSizes(raw.rowH, rows, issues),
    merges: cleanMerges(raw.merges, size, issues),
    frozen: cleanFrozen(raw.frozen, size, issues),
    gridlines: raw.gridlines !== false,
    color: cleanSheetColor(raw.color, issues),
    ...(raw.hidden === true ? { hidden: true } : {}),
    ...(filter ? { filter } : {}),
    ...(rules ? { rules } : {}),
    ...(notes ? { notes } : {}),
    ...(comments ? { comments } : {}),
  });
}

/**
 * Lê o conteúdo do arquivo.
 * Devolve { book, readOnly, notices: [{ code, message }] }.
 * - arquivo vazio: planilha em branco;
 * - danificado: SheetsFormatError, para nunca gravar por cima;
 * - versão mais nova, ou algo que não foi entendido: abre só para leitura,
 *   porque salvar apagaria a parte que ficou de fora.
 */
export function readSheetsContent(raw) {
  if (raw == null) return { book: newWorkbook(), readOnly: false, notices: [] };
  if (!isObject(raw)) damaged();
  if (raw.type != null && raw.type !== "msheet") damaged();
  const version = raw.schemaVersion ?? 3;
  if (!Number.isInteger(version) || version < 1) damaged();
  if (raw.sheets == null) {
    // Arquivo recém-criado: só tipo e versão, ou nem isso
    const extra = Object.keys(raw).some(
      (k) => k !== "type" && k !== "schemaVersion"
    );
    if (extra || version > SCHEMA_VERSION) damaged();
    return { book: newWorkbook(), readOnly: false, notices: [] };
  }
  if (!Array.isArray(raw.sheets) || !raw.sheets.length) damaged();
  if (raw.styles != null && !Array.isArray(raw.styles)) damaged();

  const issues = Array.isArray(raw.problems) ? raw.problems.map(String) : [];
  const links = [];
  noteUnknown(raw, FILE_KEYS, "no arquivo", issues);

  const styles = version >= 4 ? raw.styles || [] : null;
  const sheets = [];
  for (const item of raw.sheets) {
    const source = isObject(item) && item.grid ? sheetFromGrid(item) : item;
    sheets.push(readSheet(source, { styles, sheets, issues, links }));
  }
  if (sheets.every((s) => s.hidden)) delete sheets[0].hidden;

  const axes = {};
  for (const sheet of sheets) {
    const saved =
      isObject(raw.axes) && Object.hasOwn(raw.axes, sheet.id)
        ? raw.axes[sheet.id]
        : null;
    axes[sheet.id] = saved
      ? {
          rows: readAxis(saved.rows, sheet.rows),
          cols: readAxis(saved.cols, sheet.cols),
        }
      : newAxes(sheet);
  }

  const charts = [];
  if (raw.charts != null && !Array.isArray(raw.charts))
    issues.push("gráficos inválidos");
  for (const item of Array.isArray(raw.charts) ? raw.charts : []) {
    const chart = cleanChart(item, sheets, issues);
    if (!chart) continue;
    if (charts.some((c) => c.id === chart.id))
      issues.push("gráfico com identificador repetido");
    else charts.push(chart);
  }

  const notices = [];
  if (version > SCHEMA_VERSION)
    notices.push({
      code: "newer",
      message:
        "Este arquivo foi salvo por uma versão mais nova do gEdition Sheets e abriu só para leitura. Atualize o gEdition para editar.",
    });
  else if (issues.length)
    notices.push({
      code: "partial",
      message: `Parte do arquivo não pôde ser lida (${[...new Set(issues)]
        .slice(0, 3)
        .join("; ")}). Ele abriu só para leitura, para nada se perder.`,
    });
  if (links.length)
    notices.push({
      code: "links",
      message: `${
        links.length === 1
          ? "1 link não permitido foi retirado"
          : `${links.length} links não permitidos foram retirados`
      }. São aceitos http, https e mailto.`,
    });
  return {
    book: { sheets, charts, axes },
    readOnly: version > SCHEMA_VERSION || issues.length > 0,
    notices,
  };
}

const opened = new WeakMap();
/** Mesma leitura, feita uma vez por conteúdo: quem abre confere e o editor usa. */
export function openSheets(raw) {
  if (raw == null || typeof raw !== "object") return readSheetsContent(raw);
  let result = opened.get(raw);
  if (!result) {
    result = readSheetsContent(raw);
    opened.set(raw, result);
  }
  return result;
}

const isSavable = (v) =>
  v instanceof Err ||
  typeof v === "string" ||
  typeof v === "boolean" ||
  (typeof v === "number" && Number.isFinite(v));

/**
 * Arquivo .msheet gravado no computador. Pode passar por JSON.stringify comum.
 * calculate(índice da página, linha, coluna): valor atual da fórmula, gravado em `v`
 * para quem abrir com uma função que o motor não conheça.
 */
export function buildSheetsPayload(book, { calculate } = {}) {
  const styles = [];
  const byObject = new Map();
  const byText = new Map();
  const styleIndex = (style) => {
    let i = byObject.get(style);
    if (i != null) return i;
    const text = JSON.stringify(style);
    i = byText.get(text);
    if (i == null) {
      i = styles.push(style) - 1;
      byText.set(text, i);
    }
    byObject.set(style, i);
    return i;
  };

  const sheets = book.sheets.map((sheet, si) => {
    const cells = {};
    for (const [k, cell] of sheet.cells) {
      let value = cell.v ?? null;
      if (cell.f != null && calculate) {
        const [r, c] = k.split(",").map(Number);
        const result = calculate(si, r, c);
        if (isSavable(result)) value = result;
      }
      const out = {};
      if (value != null) out.v = value;
      if (cell.f != null) out.f = cell.f;
      if (cell.s) out.s = styleIndex(cell.s);
      if (cell.link) out.link = cell.link;
      cells[k] = out;
    }
    return {
      id: sheet.id,
      name: sheet.name,
      rows: sheet.rows,
      cols: sheet.cols,
      cells,
      colW: sheet.colW,
      rowH: sheet.rowH,
      merges: sheet.merges,
      frozen: sheet.frozen,
      gridlines: sheet.gridlines !== false,
      color: sheet.color ?? null,
      ...(sheet.hidden ? { hidden: true } : {}),
      ...(sheet.filter ? { filter: sheet.filter } : {}),
      ...(sheet.rules ? { rules: sheet.rules } : {}),
      ...(sheet.notes ? { notes: sheet.notes } : {}),
      ...(sheet.comments ? { comments: sheet.comments } : {}),
    };
  });
  return {
    type: "msheet",
    schemaVersion: SCHEMA_VERSION,
    styles,
    sheets,
    axes: book.axes,
    charts: book.charts,
  };
}
