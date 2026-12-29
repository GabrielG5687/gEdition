/**
 * CSV → planilha, com as escolhas da prévia (5.3 do planejamento).
 * Na dúvida o valor fica como texto: código com zero à esquerda, número com mais de
 * 15 dígitos e "1E5" nunca são convertidos sozinhos, porque perderiam informação.
 * Texto que começa com "=" também fica texto: CSV não executa fórmula.
 */
import {
  detectEncoding,
  readTextBytes,
} from "../textEncoding.logic.js";
import { FMT } from "./format.js";
import { dateToSerial } from "./formulas.js";
import { DEFAULT_COLS, DEFAULT_ROWS, key, newSheet } from "./model.js";
import { newAxes } from "./sheetsAxes.logic.js";
import { Cells } from "./sheetsCells.logic.js";
import { buildSheetsPayload } from "./sheetsDocument.logic.js";
import { LIMITS } from "./sheetsSchema.logic.js";

export const CSV_MAX_BYTES = 20 * 1024 * 1024;
export const ENCODINGS = [
  ["utf-8", "UTF-8"],
  ["windows-1252", "Windows-1252 (Excel antigo)"],
  ["utf-16le", "UTF-16"],
  ["utf-16be", "UTF-16 BE"],
];
export const SEPARATORS = [
  [";", "Ponto e vírgula ( ; )"],
  [",", "Vírgula ( , )"],
  ["\t", "Tabulação"],
  ["|", "Barra ( | )"],
];
export const COLUMN_TYPES = [
  ["auto", "Automático"],
  ["text", "Texto"],
  ["number", "Número"],
  ["date", "Data (dia/mês)"],
  ["dateUs", "Data (mês/dia)"],
];

// ---------------------------------------------------------------- leitura

export { detectEncoding };
export const decodeCsv = (bytes, encoding) =>
  readTextBytes(bytes, encoding).text;

/** O Excel grava "sep=;" na primeira linha para dizer o separador. */
const SEP_LINE = /^sep=([;,\t|])(?:\r\n?|\n|$)/i;

/** Texto → linhas de campos. maxRows: só o começo, para detectar o formato. */
export function parseCsv(source, sep, maxRows = Infinity) {
  const text = source.replace(SEP_LINE, "");
  const rows = [];
  let row = [];
  let i = 0;
  while (i <= text.length && rows.length < maxRows) {
    let value;
    if (text[i] === '"') {
      value = "";
      i += 1;
      for (;;) {
        const end = text.indexOf('"', i);
        if (end < 0) {
          // Aspas sem fechamento: o resto do arquivo é este campo
          value += text.slice(i);
          i = text.length;
          break;
        }
        value += text.slice(i, end);
        i = end + 1;
        if (text[i] !== '"') break;
        value += '"';
        i += 1;
      }
    } else value = "";
    let end = i;
    while (
      end < text.length &&
      text[end] !== sep &&
      text[end] !== "\n" &&
      text[end] !== "\r"
    )
      end += 1;
    row.push(value + text.slice(i, end));
    i = end;
    if (text[i] === sep) {
      i += 1;
      continue;
    }
    rows.push(row);
    row = [];
    if (i >= text.length) break;
    i += text[i] === "\r" && text[i + 1] === "\n" ? 2 : 1;
    // Quebra no fim do arquivo não é mais uma linha
    if (i >= text.length) break;
  }
  return rows;
}

/** O separador que divide as primeiras linhas na mesma quantidade de campos. */
export function detectSeparator(text) {
  const told = SEP_LINE.exec(text);
  if (told) return told[1];
  let best = ";";
  let bestShare = 0;
  // A vírgula vem por último: "1,5;2,5" tem vírgulas regulares, mas separa por ";"
  for (const sep of ["\t", ";", "|", ","]) {
    const sizes = parseCsv(text.slice(0, 200_000), sep, 50)
      .filter((row) => row.length > 1 || row[0] !== "")
      .map((row) => row.length);
    const times = new Map();
    for (const n of sizes) times.set(n, (times.get(n) || 0) + 1);
    const [width, same] = [...times].sort((a, b) => b[1] - a[1])[0] || [1, 0];
    const share = width > 1 ? same / sizes.length : 0;
    if (share >= 0.9) return sep;
    if (share > bestShare) {
      best = sep;
      bestShare = share;
    }
  }
  return best;
}

// ---------------------------------------------------------------- valores

const BR = /^[-+]?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$/;
const US = /^[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/;
const EXP = /^[-+]?\d+(?:[.,]\d+)?E[-+]?\d+$/i;
const DATE =
  /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/;
const ISO =
  /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/;

/** Virar número apagaria algo: zero à esquerda, "+55…" ou dígitos demais. */
const losesAsNumber = (s) =>
  /^[-+]?0\d/.test(s) || s.startsWith("+") || s.replace(/\D/g, "").length > 15;

function readNumber(s, decimal) {
  if (!(decimal === "," ? BR : US).test(s)) return null;
  const plain =
    decimal === ","
      ? s.replace(/\./g, "").replace(",", ".")
      : s.replace(/,/g, "");
  return Number(plain);
}

function readDate(s, monthFirst) {
  let m = ISO.exec(s);
  let y;
  let mo;
  let d;
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else {
    m = DATE.exec(s);
    if (!m) return null;
    [d, mo, y] = monthFirst ? [+m[2], +m[1], +m[3]] : [+m[1], +m[2], +m[3]];
    if (m[3].length === 2) y += y < 30 ? 2000 : 1900;
  }
  // Antes de 1900 a contagem de dias do Excel não vale
  if (y < 1900 || mo < 1 || mo > 12 || d < 1) return null;
  if (d > new Date(y, mo, 0).getDate()) return null;
  const [h, min, sec] = [+(m[4] || 0), +(m[5] || 0), +(m[6] || 0)];
  if (h > 23 || min > 59 || sec > 59) return null;
  return {
    v: dateToSerial(y, mo, d) + (h * 3600 + min * 60 + sec) / 86400,
    fmt: m[4] != null ? FMT.datetime : FMT.date,
  };
}

const percentOf = (digits) =>
  /[.,]/.test(digits) ? FMT.percent : FMT.percentInt;
const asText = (raw) => ({ v: raw, fmt: "@" });

/** Campo → { v, fmt } ou null se vazio. kept: não deu para converter ao tipo pedido. */
export function convertField(raw, type, decimal) {
  if (raw === "") return null;
  const s = raw.trim();
  if (type === "text" || s === "") return asText(raw);
  if (type === "date" || type === "dateUs")
    return readDate(s, type === "dateUs") || { ...asText(raw), kept: true };

  const pct = /^(.*\d)\s*%$/.exec(s);
  const cur = /^(-?)\s*R\$\s*(.+)$/.exec(s);
  const digits = pct ? pct[1] : cur ? cur[1] + cur[2] : s;
  if (type === "number") {
    const n = EXP.test(digits)
      ? Number(digits.replace(",", "."))
      : readNumber(digits, decimal);
    if (
      n == null ||
      !Number.isFinite(n) ||
      digits.replace(/\D/g, "").length > 15
    )
      return { ...asText(raw), kept: true };
    if (pct)
      return { v: Number((n / 100).toPrecision(15)), fmt: percentOf(digits) };
    return { v: n, fmt: cur ? FMT.currency : null };
  }
  // Automático
  const n = losesAsNumber(digits) ? null : readNumber(digits, decimal);
  if (n != null) {
    if (pct)
      return { v: Number((n / 100).toPrecision(15)), fmt: percentOf(digits) };
    return { v: n, fmt: cur ? FMT.currency : null };
  }
  const date = readDate(s, false);
  if (date) return date;
  const up = s.toUpperCase();
  if (up === "VERDADEIRO" || up === "TRUE") return { v: true, fmt: null };
  if (up === "FALSO" || up === "FALSE") return { v: false, fmt: null };
  return { v: raw, fmt: null };
}

// ---------------------------------------------------------------- sugestões

export function detectDecimal(rows) {
  let br = 0;
  let us = 0;
  for (const row of rows)
    for (const field of row) {
      const s = field.trim();
      // "1.234" e "1,234" servem para os dois lados: não contam
      if (
        /^[-+]?[\d.]*,\d+$/.test(s) &&
        BR.test(s) &&
        !/^[-+]?\d{1,3},\d{3}$/.test(s)
      )
        br += 1;
      else if (
        /^[-+]?[\d,]*\.\d+$/.test(s) &&
        US.test(s) &&
        !/^[-+]?\d{1,3}\.\d{3}$/.test(s)
      )
        us += 1;
    }
  return us > br ? "." : ",";
}

const isPlainText = (s, decimal) => {
  const cell = convertField(s, "auto", decimal);
  return typeof cell?.v === "string" && !/^\d+$/.test(s.trim());
};

/** Primeira linha toda com nomes diferentes, e algo que não é nome abaixo dela. */
export function detectHeader(rows, decimal) {
  if (rows.length < 2) return false;
  const [first] = rows;
  if (!first.every((s) => s.trim() !== "" && isPlainText(s, decimal)))
    return false;
  if (new Set(first.map((s) => s.trim().toLowerCase())).size !== first.length)
    return false;
  return rows
    .slice(1, 50)
    .some((row) => row.some((s) => s !== "" && !isPlainText(s, decimal)));
}

/** Tipo sugerido por coluna. */
export function suggestTypes(rows, header) {
  const width = rows.reduce((n, row) => Math.max(n, row.length), 0);
  const types = [];
  for (let c = 0; c < width; c++) {
    let type = "auto";
    let dates = 0;
    let dayFirst = false;
    let monthFirst = false;
    for (let r = header ? 1 : 0; r < rows.length; r++) {
      const s = (rows[r][c] ?? "").trim();
      if (/^[-+]?\d+$/.test(s) && losesAsNumber(s)) {
        type = "text";
        break;
      }
      const m = DATE.exec(s);
      if (!m) continue;
      dates += 1;
      if (+m[1] > 12) dayFirst = true;
      if (+m[2] > 12) monthFirst = true;
    }
    if (type === "auto" && dates && monthFirst && !dayFirst) type = "dateUs";
    types.push(type);
  }
  return types;
}

/** Tudo o que a prévia abre já marcado. */
export function suggestOptions(rows) {
  const decimal = detectDecimal(rows.slice(0, 2000));
  const header = detectHeader(rows, decimal);
  return { decimal, header, types: suggestTypes(rows, header) };
}

// ---------------------------------------------------------------- planilha

/** Casas decimais e milhar da coluna: "10,50" continua com duas casas. */
function numberFormat(fields, decimal) {
  let places = null;
  let thousands = false;
  for (const s of fields) {
    const at = s.lastIndexOf(decimal);
    const n = at < 0 ? 0 : s.length - at - 1;
    if (places != null && places !== n) return null;
    places = n;
    if (s.includes(decimal === "," ? "." : ",")) thousands = true;
  }
  if (!places && !thousands) return null;
  const zeros = places ? `.${"0".repeat(places)}` : "";
  return `${thousands ? "#,##0" : "0"}${zeros}`;
}

/**
 * Converte as linhas com as escolhas da pessoa.
 * → { cells: [[chave, célula]], kept: [quantos ficaram texto, por coluna], count }
 */
export function convertRows(rows, { decimal, header, types }) {
  const cells = [];
  const kept = types.map(() => 0);
  const styles = new Map();
  const styleOf = (fmt, bold) => {
    const id = `${fmt}|${bold}`;
    if (!styles.has(id))
      styles.set(id, { ...(fmt ? { fmt } : {}), ...(bold ? { b: true } : {}) });
    return styles.get(id);
  };
  types.forEach((type, c) => {
    const plain = []; // números sem formato próprio: recebem o da coluna
    const fields = [];
    rows.forEach((row, r) => {
      const raw = row[c] ?? "";
      const title = header && r === 0;
      const got = convertField(raw, title ? "text" : type, decimal);
      if (!got) return;
      if (got.kept) kept[c] += 1;
      const cell = { v: got.v };
      if (got.fmt || title) cell.s = styleOf(title ? null : got.fmt, title);
      if (typeof got.v === "number" && !got.fmt) {
        plain.push(cell);
        fields.push(raw.trim());
      }
      cells.push([key(r, c), cell]);
    });
    const fmt = plain.length ? numberFormat(fields, decimal) : null;
    if (fmt) for (const cell of plain) cell.s = styleOf(fmt, false);
  });
  return { cells, kept, count: cells.length };
}

/** Motivo para não abrir como planilha, ou null. Nada é cortado sem avisar. */
export function csvProblem(rows, count) {
  const width = rows.reduce((n, row) => Math.max(n, row.length), 0);
  const br = (n) => n.toLocaleString("pt-BR");
  if (!count) return "O arquivo não tem nenhum valor.";
  if (count > LIMITS.maxCells)
    return `O arquivo tem ${br(
      count
    )} células preenchidas e a planilha aceita até ${br(
      LIMITS.maxCells
    )}. Divida o arquivo em partes e tente de novo.`;
  if (width > LIMITS.cols)
    return `O arquivo tem ${br(width)} colunas e a planilha aceita até ${br(
      LIMITS.cols
    )}. Confira o separador.`;
  const long = rows.findIndex((row) => row.some((s) => s.length > LIMITS.text));
  if (long >= 0)
    return `A linha ${br(long + 1)} tem um texto com mais de ${br(
      LIMITS.text
    )} letras. Confira o separador e as aspas do arquivo.`;
  return null;
}

const pageName = (name) =>
  String(name || "")
    .replace(/\.[^.]*$/, "")
    .replace(/[\\/?*[\]:]/g, " ")
    .trim()
    .slice(0, LIMITS.name) || "Página1";

/** Conteúdo do editor, pronto para virar .xlsx. */
export function csvToPayload(rows, options, fileName) {
  const { cells } = convertRows(rows, options);
  const width = options.types.length;
  const colW = {};
  for (let c = 0; c < width; c++) {
    let size = 0;
    for (const row of rows.slice(0, 1000))
      size = Math.max(size, Math.min((row[c] ?? "").length, 45));
    const px = size * 7 + 16;
    if (px > 100) colW[c] = px;
  }
  const sheet = newSheet(pageName(fileName), {
    rows: Math.max(DEFAULT_ROWS, rows.length),
    cols: Math.max(DEFAULT_COLS, width),
    cells: Cells.from(cells),
    colW,
    frozen: { rows: options.header ? 1 : 0, cols: 0 },
  });
  return buildSheetsPayload({
    sheets: [sheet],
    charts: [],
    axes: { [sheet.id]: newAxes(sheet) },
  });
}
