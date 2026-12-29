/**
 * Filtro da página, como no Excel: a primeira linha do intervalo é o cabeçalho.
 *   sheet.filter = { range, columns: { coluna: regra }, hidden: [[linha, linha], …] }
 *   regra = { only: [textos que aparecem] } ou { cond: { type, a, b } }
 * `hidden` é o retrato de quando o filtro foi aplicado: digitar numa linha não faz
 * ela sumir na hora; "Reaplicar filtro" confere de novo.
 */
import { isDateFmt, displayValue } from "./format.js";
import { filteredRows } from "./sheetsHiddenRows.logic.js";
import { inRange, key, rangeAddr, usedRange } from "./model.js";

/** [tipo, rótulo, quantos valores pede] */
export const CONDITIONS = [
  ["empty", "Está vazia", 0],
  ["notEmpty", "Não está vazia", 0],
  ["contains", "O texto contém", 1],
  ["notContains", "O texto não contém", 1],
  ["starts", "O texto começa com", 1],
  ["ends", "O texto termina com", 1],
  ["is", "O texto é exatamente", 1],
  ["gt", "Maior que", 1],
  ["gte", "Maior ou igual a", 1],
  ["lt", "Menor que", 1],
  ["lte", "Menor ou igual a", 1],
  ["eq", "É igual a", 1],
  ["neq", "Não é igual a", 1],
  ["between", "Está entre", 2],
  ["notBetween", "Não está entre", 2],
];
/** As mesmas regras com nomes de data; "day" vira um dia inteiro ao guardar. */
export const DATE_CONDITIONS = [
  ["empty", "Está vazia", 0],
  ["notEmpty", "Não está vazia", 0],
  ["day", "A data é", 1],
  ["lt", "A data é antes de", 1],
  ["gte", "A data é a partir de", 1],
  ["between", "A data está entre", 2],
];
const TEXT = new Set(["contains", "notContains", "starts", "ends", "is"]);
const SIZES = new Map(CONDITIONS.map(([type, , n]) => [type, n]));
export const isTextCondition = (type) => TEXT.has(type);

/** Condição completa e do tipo certo. */
export function isCondition(cond) {
  if (!cond || !SIZES.has(cond.type)) return false;
  const ok = (v) =>
    TEXT.has(cond.type)
      ? typeof v === "string" && v !== "" && v.length <= 500
      : typeof v === "number" && Number.isFinite(v);
  return [cond.a, cond.b].slice(0, SIZES.get(cond.type)).every(ok);
}

export function meets({ type, a, b }, value, text) {
  if (type === "empty") return text === "";
  if (type === "notEmpty") return text !== "";
  if (TEXT.has(type)) {
    const t = text.toLowerCase();
    const x = a.toLowerCase();
    if (type === "contains") return t.includes(x);
    if (type === "notContains") return !t.includes(x);
    if (type === "starts") return t.startsWith(x);
    if (type === "ends") return t.endsWith(x);
    return t === x;
  }
  if (type === "neq") return value !== a;
  if (typeof value !== "number") return false;
  switch (type) {
    case "gt":
      return value > a;
    case "gte":
      return value >= a;
    case "lt":
      return value < a;
    case "lte":
      return value <= a;
    case "eq":
      return value === a;
    case "between":
      return value >= Math.min(a, b) && value <= Math.max(a, b);
    default:
      return value < Math.min(a, b) || value > Math.max(a, b);
  }
}

export { filteredRows } from "./sheetsHiddenRows.logic.js";

// ---------------- linhas escondidas pelo filtro
/** Linhas em ordem → [[primeira, última], …] */
export function toSpans(rows) {
  const out = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last[1] + 1 === r) last[1] = r;
    else out.push([r, r]);
  }
  return out;
}
/** A página como aparece: linhas filtradas com altura zero. Só para mostrar. */
export function withFilteredRows(sheet) {
  const hidden = filteredRows(sheet);
  if (!hidden) return sheet;
  const rowH = { ...sheet.rowH };
  for (const r of hidden) rowH[r] = 0;
  return { ...sheet, rowH };
}
/** Tira da operação as células que o filtro escondeu: ninguém altera o que não vê. */
export function onlyVisible(sheet, op) {
  const hidden = filteredRows(sheet);
  if (!hidden || op?.type !== "cells") return op;
  const cells = op.cells.filter(([k]) => !hidden.has(parseInt(k, 10)));
  return cells.length ? { ...op, cells } : null;
}
/** Trechos visíveis de um intervalo de linhas, em ordem. */
export function visibleSpans(sheet, r1, r2) {
  const hidden = filteredRows(sheet);
  if (!hidden) return [[r1, r2]];
  const rows = [];
  for (let r = r1; r <= r2; r++) if (!hidden.has(r)) rows.push(r);
  return toSpans(rows);
}

// ---------------- criar e aplicar
const filled = (sheet, r, c) => {
  const cell = sheet.cells.get(key(r, c));
  return Boolean(cell) && ((cell.v != null && cell.v !== "") || cell.f != null);
};
/** Bloco de células preenchidas em volta de (r, c), sem linha ou coluna vazia no meio. */
export function dataRegion(sheet, r, c) {
  const rg = { r1: r, c1: c, r2: r, c2: c };
  const row = (i) => {
    if (i < 0 || i >= sheet.rows) return false;
    for (let j = Math.max(0, rg.c1 - 1); j <= rg.c2 + 1; j++)
      if (filled(sheet, i, j)) return true;
    return false;
  };
  const col = (j) => {
    if (j < 0 || j >= sheet.cols) return false;
    for (let i = Math.max(0, rg.r1 - 1); i <= rg.r2 + 1; i++)
      if (filled(sheet, i, j)) return true;
    return false;
  };
  for (;;) {
    if (row(rg.r1 - 1)) rg.r1 -= 1;
    else if (row(rg.r2 + 1)) rg.r2 += 1;
    else if (col(rg.c1 - 1)) rg.c1 -= 1;
    else if (col(rg.c2 + 1)) rg.c2 += 1;
    else break;
  }
  return rg;
}

/**
 * Leitor de uma coluna do filtro.
 * valueAt(linha, coluna): valor atual, com a fórmula calculada.
 */
export function columnReader(sheet, valueAt) {
  return (r, c) => {
    const cell = sheet.cells.get(key(r, c));
    if (!cell) return { value: null, text: "", date: false };
    const value = cell.f != null ? valueAt(r, c) : cell.v ?? null;
    const fmt = cell.s?.fmt;
    return {
      value,
      text: displayValue(value, fmt, cell.f),
      date: typeof value === "number" && Boolean(fmt) && isDateFmt(fmt),
    };
  };
}

/** Valores diferentes da coluna, em ordem: [{ text, count, value, date }]. Vazias no fim. */
export function columnValues(range, c, read) {
  const found = new Map();
  for (let r = range.r1 + 1; r <= range.r2; r++) {
    const { value, text, date } = read(r, c);
    const item = found.get(text);
    if (item) item.count += 1;
    else found.set(text, { text, count: 1, value, date });
  }
  return [...found.values()].sort((a, b) => {
    if (a.text === "" || b.text === "")
      return Number(a.text === "") - Number(b.text === "");
    const na = typeof a.value === "number";
    const nb = typeof b.value === "number";
    if (na && nb) return a.value - b.value;
    if (na !== nb) return na ? -1 : 1;
    return a.text.localeCompare(b.text, "pt-BR", { numeric: true });
  });
}

/** Refaz as linhas escondidas; alcança o que foi digitado logo abaixo do intervalo. */
export function applyFilter(sheet, filter, read) {
  const range = { ...filter.range };
  const used = usedRange(sheet)?.r2 ?? 0;
  const hasData = (r) => {
    for (let c = range.c1; c <= range.c2; c++)
      if (filled(sheet, r, c)) return true;
    return false;
  };
  range.r2 = Math.max(range.r1, Math.min(range.r2, used));
  while (range.r2 + 1 < sheet.rows && hasData(range.r2 + 1)) range.r2 += 1;

  const rules = Object.entries(filter.columns).map(([c, rule]) => ({
    c: Number(c),
    cond: rule.cond,
    only: rule.only && new Set(rule.only),
  }));
  const rows = [];
  if (rules.length)
    for (let r = range.r1 + 1; r <= range.r2; r++) {
      const shows = rules.every(({ c, cond, only }) => {
        const { value, text } = read(r, c);
        return only ? only.has(text) : meets(cond, value, text);
      });
      if (!shows) rows.push(r);
    }
  return { range, columns: filter.columns, hidden: toSpans(rows) };
}

/** Coluna do botão de filtro nesta célula, ou null. */
export const filterColumnAt = (sheet, r, c) =>
  sheet.filter &&
  r === sheet.filter.range.r1 &&
  inRange(sheet.filter.range, r, c)
    ? c
    : null;

/** "12 de 100 linhas", ou null quando nada está escondido. */
export function filterSummary(sheet) {
  const hidden = filteredRows(sheet);
  if (!hidden) return null;
  const total = sheet.filter.range.r2 - sheet.filter.range.r1;
  const n = (v) => v.toLocaleString("pt-BR");
  return `Filtro: ${n(total - hidden.size)} de ${n(total)} linhas`;
}

// ---------------- linhas e colunas inseridas ou excluídas
/** shift(posição) → nova posição, ou null se foi excluída. */
export function shiftFilter(filter, dim, shift, span) {
  if (dim === "row") {
    const r1 = shift(filter.range.r1);
    // Sem o cabeçalho não há onde ficar o filtro
    if (r1 == null) return null;
    const [, r2] = span(filter.range.r1, filter.range.r2);
    const hidden = [];
    for (const [a, b] of filter.hidden)
      for (let r = a; r <= b; r++) {
        const to = shift(r);
        if (to != null) hidden.push(to);
      }
    const next = {
      range: { ...filter.range, r1, r2 },
      columns: filter.columns,
      hidden: toSpans(hidden),
    };
    return JSON.stringify(next) === JSON.stringify(filter) ? filter : next;
  }
  const cols = span(filter.range.c1, filter.range.c2);
  if (!cols) return null;
  const range = { ...filter.range, c1: cols[0], c2: cols[1] };
  if (rangeAddr(range) === rangeAddr(filter.range)) return filter;
  const columns = {};
  for (const [c, rule] of Object.entries(filter.columns)) {
    const to = shift(Number(c));
    if (to != null) columns[to] = rule;
  }
  // A coluna que escondia linhas foi embora: elas voltam a aparecer
  const lost = Object.keys(columns).length < Object.keys(filter.columns).length;
  return {
    range,
    columns,
    hidden: lost && !Object.keys(columns).length ? [] : filter.hidden,
  };
}
