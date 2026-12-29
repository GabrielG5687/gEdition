/**
 * O que é aceito em cada parte da planilha. Usado pelas operações (que recusam)
 * e pela leitura do arquivo (que separa o que não entendeu).
 * Cada função devolve a parte limpa e anota os problemas em `issues`.
 */
import { CHART_TYPES, LEGEND_POS, PALETTES, newChart } from "./charts.js";
import { Err, errFromText } from "./formulas.js";
import { isCondition } from "./sheetsFilter.logic.js";
import { normalizeLink } from "./sheetsLinks.logic.js";

export const LIMITS = Object.freeze({
  rows: 1_048_576,
  cols: 16_384,
  sheets: 200,
  charts: 200,
  text: 50_000,
  formula: 8_192,
  name: 100,
  rules: 1_000,
  ranges: 5_000,
  options: 500,
  option: 500,
  notes: 20_000,
  comments: 5_000,
  replies: 1_000,
  // Folga para os nomes que vão junto: o Excel aceita 32.767 numa anotação
  mark: 30_000,
  // Decisão P6: aviso e limite da pasta inteira; rever com a medição da fase 3
  warnCells: 50_000,
  maxCells: 100_000,
});

const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const RESERVED = new Set(["__proto__", "constructor", "prototype"]);
const LINES = new Set([
  "thin",
  "medium",
  "thick",
  "dashed",
  "dotted",
  "double",
]);
const isObject = (v) =>
  Boolean(v) && typeof v === "object" && !Array.isArray(v);
const isIndex = (v, max) => Number.isInteger(v) && v >= 0 && v < max;
const between = (min, max) => (v) =>
  typeof v === "number" && v >= min && v <= max;
const oneOf =
  (...list) =>
  (v) =>
    list.includes(v);
const isColor = (v) => typeof v === "string" && HEX.test(v);

export const isId = (v) =>
  typeof v === "string" && ID.test(v) && !RESERVED.has(v);

const STYLE = {
  b: oneOf(true),
  i: oneOf(true),
  u: oneOf(true),
  st: oneOf(true),
  wrap: oneOf(true),
  // A fonte vai para o CSS: sem caracteres que encerram a regra
  font: (v) => typeof v === "string" && /^[^;{}<>"\\\n]{1,64}$/.test(v),
  size: between(1, 409),
  color: isColor,
  bg: isColor,
  ha: oneOf("left", "center", "right"),
  va: oneOf("top", "middle", "bottom"),
  rot: between(-180, 180),
  indent: between(0, 250),
  fmt: (v) => typeof v === "string" && v.length <= 255,
  bd: (v) =>
    isObject(v) &&
    Object.entries(v).every(
      ([side, line]) =>
        ["t", "r", "b", "l"].includes(side) &&
        isObject(line) &&
        LINES.has(line.style) &&
        isColor(line.color)
    ),
};

/** Estilo limpo, ou undefined se não sobrar nada. */
export function cleanStyle(raw, issues) {
  if (raw == null) return undefined;
  if (!isObject(raw)) {
    issues.push("estilo inválido");
    return undefined;
  }
  let out = raw;
  let size = 0;
  for (const [name, value] of Object.entries(raw)) {
    const empty = value == null || value === false || value === "";
    const known = Object.hasOwn(STYLE, name);
    if (!empty && known && STYLE[name](value)) {
      size += 1;
      continue;
    }
    if (!empty || !known) issues.push(`estilo "${name}" inválido`);
    if (out === raw) out = { ...raw };
    delete out[name];
  }
  return size ? out : undefined;
}

function cleanValue(raw, issues) {
  if (raw == null) return null;
  if (typeof raw === "boolean" || raw instanceof Err) return raw;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "string") {
    if (raw.length <= LIMITS.text) return raw;
    issues.push("texto grande demais para uma célula");
    return raw.slice(0, LIMITS.text);
  }
  const err = isObject(raw) ? errFromText(raw.$err) : null;
  if (!err) issues.push("valor de célula inválido");
  return err;
}

const CELL_KEYS = new Set(["v", "f", "s", "link"]);

/**
 * Célula limpa, ou null se estiver vazia.
 * Links recusados vão para `links`, porque retirá-los não é perda de dados.
 */
export function cleanCell(raw, issues, links = issues) {
  if (raw == null) return null;
  if (!isObject(raw)) {
    issues.push("célula inválida");
    return null;
  }
  for (const name of Object.keys(raw)) {
    if (!CELL_KEYS.has(name))
      issues.push(`campo "${name}" desconhecido na célula`);
  }
  const cell = { v: cleanValue(raw.v, issues) };
  if (raw.f != null) {
    if (
      typeof raw.f === "string" &&
      raw.f.trim() &&
      raw.f.length <= LIMITS.formula
    )
      cell.f = raw.f;
    else issues.push("fórmula inválida ou grande demais");
  }
  const style = cleanStyle(raw.s, issues);
  if (style) cell.s = style;
  if (raw.link != null && raw.link !== "") {
    const link = normalizeLink(raw.link);
    if (link) cell.link = link;
    else links.push("endereço de link não permitido");
  }
  return cell.v == null && cell.f == null && !cell.s && !cell.link
    ? null
    : cell;
}

/** "linha,coluna" dentro da página → [linha, coluna]; senão null. */
export function parseKey(value, sheet) {
  const m = /^(0|[1-9]\d{0,6}),(0|[1-9]\d{0,4})$/.exec(value);
  if (!m) return null;
  const r = Number(m[1]);
  const c = Number(m[2]);
  return r < sheet.rows && c < sheet.cols ? [r, c] : null;
}

export function cleanRange(raw, sheet) {
  if (!isObject(raw)) return null;
  const { r1, c1, r2, c2 } = raw;
  const ok =
    isIndex(r1, sheet.rows) &&
    isIndex(r2, sheet.rows) &&
    isIndex(c1, sheet.cols) &&
    isIndex(c2, sheet.cols) &&
    r1 <= r2 &&
    c1 <= c2;
  return ok ? { r1, c1, r2, c2 } : null;
}

/** Mesclagens dentro da página, com 2 células ou mais e sem sobreposição. */
export function cleanMerges(raw, sheet, issues) {
  if (raw == null) return [];
  if (!Array.isArray(raw)) {
    issues.push("mesclagens inválidas");
    return [];
  }
  const ranges = [];
  for (const item of raw) {
    const rg = cleanRange(item, sheet);
    if (rg && (rg.r2 > rg.r1 || rg.c2 > rg.c1)) ranges.push(rg);
    else issues.push("mesclagem fora da página");
  }
  // Varre por linha: só compara com as mesclagens ainda abertas
  const order = ranges.map((rg, i) => ({ rg, i }));
  order.sort((a, b) => a.rg.r1 - b.rg.r1);
  const bad = new Set();
  let open = [];
  for (const { rg, i } of order) {
    open = open.filter((o) => o.r2 >= rg.r1);
    if (open.some((o) => o.c1 <= rg.c2 && rg.c1 <= o.c2)) {
      bad.add(i);
      issues.push("mesclagens sobrepostas");
    } else open.push(rg);
  }
  return ranges.filter((_, i) => !bad.has(i));
}

/** Larguras ou alturas alteradas: { posição: pixels }; 0 = oculta. */
export function cleanSizes(raw, count, issues) {
  if (raw == null) return {};
  if (!isObject(raw)) {
    issues.push("tamanhos inválidos");
    return {};
  }
  const out = {};
  for (const [index, px] of Object.entries(raw)) {
    if (/^\d+$/.test(index) && Number(index) < count && between(0, 5000)(px))
      out[index] = px;
    else issues.push("largura ou altura inválida");
  }
  return out;
}

export function cleanFrozen(raw, sheet, issues) {
  if (raw == null) return { rows: 0, cols: 0 };
  const rows = raw.rows ?? 0;
  const cols = raw.cols ?? 0;
  if (isIndex(rows, sheet.rows + 1) && isIndex(cols, sheet.cols + 1))
    return { rows, cols };
  issues.push("congelamento inválido");
  return { rows: 0, cols: 0 };
}

export const cleanSheetColor = (raw, issues) => {
  if (raw == null || isColor(raw)) return raw ?? null;
  issues.push("cor de página inválida");
  return null;
};

/** Filtro da página (sheetsFilter.logic.js), sempre com os campos na mesma ordem. */
export function cleanFilter(raw, sheet, issues) {
  if (raw == null) return undefined;
  const range = isObject(raw) && cleanRange(raw.range, sheet);
  if (!range) {
    issues.push("filtro fora da página");
    return undefined;
  }
  const columns = {};
  for (const [c, rule] of Object.entries(raw.columns || {})) {
    const inside =
      /^\d+$/.test(c) && Number(c) >= range.c1 && Number(c) <= range.c2;
    const { only, cond } = isObject(rule) ? rule : {};
    if (
      inside &&
      Array.isArray(only) &&
      only.every((t) => typeof t === "string" && t.length <= LIMITS.text)
    )
      columns[c] = { only: [...only] };
    else if (inside && isCondition(cond)) {
      columns[c] = { cond: { type: cond.type } };
      for (const name of ["a", "b"])
        if (cond[name] != null) columns[c].cond[name] = cond[name];
    } else issues.push("regra de filtro inválida");
  }
  const hidden = [];
  for (const span of Array.isArray(raw.hidden) ? raw.hidden : []) {
    const [a, b] = Array.isArray(span) ? span : [];
    const after = hidden.length ? hidden[hidden.length - 1][1] : range.r1;
    if (
      Number.isInteger(a) &&
      Number.isInteger(b) &&
      a > after &&
      b >= a &&
      b <= range.r2
    )
      hidden.push([a, b]);
    else issues.push("linhas do filtro inválidas");
  }
  return { range, columns, hidden };
}

const RULE_STYLES = ["chip", "arrow", "plain"];
/** Menus suspensos da página (sheetsRules.logic.js). undefined quando não há nenhum. */
export function cleanRules(raw, sheet, issues) {
  if (raw == null) return undefined;
  if (!Array.isArray(raw) || raw.length > LIMITS.rules) {
    issues.push("menus suspensos inválidos ou em excesso");
    return undefined;
  }
  const out = [];
  for (const rule of raw) {
    const ranges = (Array.isArray(rule?.ranges) ? rule.ranges : [])
      .slice(0, LIMITS.ranges)
      .map((rg) => cleanRange(rg, sheet));
    const items = Array.isArray(rule?.items) ? rule.items : [];
    const texts = new Set(items.map((item) => item?.text));
    const ok =
      isId(rule?.id) &&
      !out.some((other) => other.id === rule.id) &&
      ranges.length > 0 &&
      ranges.every(Boolean) &&
      items.length <= LIMITS.options &&
      texts.size === items.length &&
      items.every(
        ({ text, color } = {}) =>
          typeof text === "string" &&
          text.trim() !== "" &&
          text.length <= LIMITS.option &&
          (color == null || isColor(color))
      );
    // A página de origem pode não existir mais: aí o menu fica sem opções
    const source = rule?.source
      ? isId(rule.source.sheetId) &&
        cleanRange(rule.source, { rows: LIMITS.rows, cols: LIMITS.cols })
      : null;
    if (!ok || source === false || (rule.source && !source)) {
      issues.push("menu suspenso inválido");
      continue;
    }
    out.push({
      id: rule.id,
      ranges,
      items: items.map(({ text, color }) => ({ text, color: color ?? null })),
      source: source && { sheetId: rule.source.sheetId, ...source },
      multiple: rule.multiple === true,
      strict: rule.strict === true,
      style: RULE_STYLES.includes(rule.style) ? rule.style : "chip",
      help: typeof rule.help === "string" ? rule.help.slice(0, 255) : "",
    });
  }
  return out.length ? out : undefined;
}

/** Notas da página (sheetsMarks.logic.js), na ordem das células. */
export function cleanNotes(raw, sheet, issues) {
  if (raw == null) return undefined;
  if (!isObject(raw)) {
    issues.push("notas inválidas");
    return undefined;
  }
  const found = [];
  for (const [k, text] of Object.entries(raw)) {
    const pos = parseKey(k, sheet);
    if (!pos || typeof text !== "string" || text.length > LIMITS.mark)
      issues.push(
        pos ? "nota inválida ou grande demais" : "nota fora da página"
      );
    else if (text.trim()) found.push([k, text, pos]);
  }
  if (found.length > LIMITS.notes) issues.push("notas demais na página");
  found.sort(([, , a], [, , b]) => a[0] - b[0] || a[1] - b[1]);
  return found.length
    ? Object.fromEntries(found.slice(0, LIMITS.notes).map(([k, t]) => [k, t]))
    : undefined;
}

const isTime = between(0, 8.64e15);
/** Autor, data e texto de um comentário ou de uma resposta; null se não servir. */
function cleanEntry(raw) {
  if (
    !isObject(raw) ||
    !isId(raw.id) ||
    typeof raw.text !== "string" ||
    !raw.text.trim() ||
    raw.text.length > LIMITS.mark ||
    !isTime(raw.createdAt)
  )
    return null;
  const { authorId } = raw;
  const known =
    Number.isSafeInteger(authorId) ||
    (typeof authorId === "string" && authorId && authorId.length <= 64);
  return {
    id: raw.id,
    author:
      (typeof raw.author === "string" && raw.author.trim().slice(0, 200)) ||
      "Sem nome",
    authorId: known ? authorId : null,
    createdAt: raw.createdAt,
    ...(isTime(raw.editedAt) ? { editedAt: raw.editedAt } : {}),
    text: raw.text,
  };
}
const byTime = (a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1);

/** Comentários da página, do mais antigo para o mais novo. */
export function cleanComments(raw, sheet, issues) {
  if (raw == null) return undefined;
  if (!Array.isArray(raw)) {
    issues.push("comentários inválidos");
    return undefined;
  }
  const seen = new Set();
  const keep = (entry) => {
    if (entry && !seen.has(entry.id)) {
      seen.add(entry.id);
      return true;
    }
    issues.push("comentário inválido ou grande demais");
    return false;
  };
  const out = [];
  for (const item of raw) {
    const entry = cleanEntry(item);
    if (!keep(entry)) continue;
    if (!isIndex(item.r, sheet.rows) || !isIndex(item.c, sheet.cols)) {
      issues.push("comentário fora da página");
      continue;
    }
    const replies = (Array.isArray(item.replies) ? item.replies : [])
      .map(cleanEntry)
      .filter(keep)
      .sort(byTime);
    if (replies.length > LIMITS.replies) issues.push("respostas demais");
    out.push({
      ...entry,
      r: item.r,
      c: item.c,
      resolved: item.resolved === true,
      replies: replies.slice(0, LIMITS.replies),
    });
  }
  if (out.length > LIMITS.comments) issues.push("comentários demais na página");
  return out.length ? out.sort(byTime).slice(0, LIMITS.comments) : undefined;
}

const TYPES = CHART_TYPES.map(([id]) => id);
const LEGENDS = LEGEND_POS.map(([id]) => id);
const isTitle = (v) => typeof v === "string" && v.length <= 500;
const isBool = (v) => typeof v === "boolean";
const isColorOrNone = (v) => v == null || v === "" || isColor(v);
const mapOf = (check) => (v) =>
  isObject(v) &&
  Object.entries(v).every(([i, item]) => /^\d{1,5}$/.test(i) && check(item));
const CHART = {
  type: oneOf(...TYPES),
  title: isTitle,
  xTitle: isTitle,
  yTitle: isTitle,
  y2Title: isTitle,
  legend: isBool,
  legendPos: oneOf(...LEGENDS),
  hasHeader: isBool,
  hasCategories: isBool,
  byRow: isBool,
  palette: (v) => Object.hasOwn(PALETTES, v),
  colorOverrides: mapOf(isColor),
  showGrid: isBool,
  showValues: isBool,
  smooth: isBool,
  stacked: isBool,
  comboTypes: mapOf((v) => TYPES.includes(v)),
  secondary: (v) =>
    Array.isArray(v) && v.length <= 1000 && v.every(Number.isInteger),
  bg: isColorOrNone,
  border: isColorOrNone,
  x: between(-100_000, 100_000_000),
  y: between(-100_000, 100_000_000),
  w: between(20, 20_000),
  h: between(20, 20_000),
};

/** Gráfico limpo, ou null se não der para saber a que página pertence. */
export function cleanChart(raw, sheets, issues) {
  const sheet = isObject(raw) && sheets.find((s) => s.id === raw.sheetId);
  if (!sheet || !isId(raw.id)) {
    issues.push("gráfico sem página");
    return null;
  }
  const chart = { ...newChart(sheet.id), id: raw.id };
  for (const [name, value] of Object.entries(raw)) {
    if (name === "id" || name === "sheetId") continue;
    if (name === "data") {
      chart.data = cleanRange(value, sheet);
      if (value != null && !chart.data)
        issues.push("dados do gráfico fora da página");
    } else if (Object.hasOwn(CHART, name) && CHART[name](value))
      chart[name] = value;
    else issues.push(`campo "${name}" inválido no gráfico`);
  }
  return chart;
}
