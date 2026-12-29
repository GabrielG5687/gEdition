/**
 * Menus suspensos (validação de dados) da página.
 *   sheet.rules = [{ id, ranges, items, source, multiple, strict, style, help }]
 *   items   [{ text, color }]; color null = cinza
 *   source  { sheetId, r1, c1, r2, c2 } quando as opções vêm de um intervalo; senão null
 *   strict  true recusa o que não está na lista; false aceita e marca a célula
 *   style   "chip" (etiqueta colorida), "arrow" (só a seta) ou "plain" (sem nada)
 */
import { displayValue, editText, parseInput } from "./format.js";
import { inRange, key, overlaps, parseRange, rangeAddr } from "./model.js";
import { withoutChipLink } from "./sheetsChips.logic.js";

export const MULTI_SEP = ", ";
export const CHIP_GRAY = "#e8eaed";
/** Cores das opções: claras e fortes, como no Google Planilhas. */
export const CHIP_COLORS = [
  [
    [CHIP_GRAY, "Cinza"],
    ["#ffcfc9", "Vermelho claro"],
    ["#ffc8aa", "Laranja claro"],
    ["#ffe5a0", "Amarelo claro"],
    ["#d4edbc", "Verde claro"],
    ["#bfe1f6", "Azul claro"],
    ["#c6dbe1", "Petróleo claro"],
    ["#e6cff2", "Roxo claro"],
  ],
  [
    ["#3d3d3d", "Cinza escuro"],
    ["#b10202", "Vermelho"],
    ["#753800", "Marrom"],
    ["#473821", "Oliva"],
    ["#11734b", "Verde"],
    ["#0a53a8", "Azul"],
    ["#215a6c", "Petróleo"],
    ["#5a3286", "Roxo"],
  ],
];
/** Preto ou branco, o que der mais contraste sobre a cor. */
export function chipText(color) {
  const hex = (color || CHIP_GRAY).slice(1);
  const full = hex.length < 6 ? [...hex].map((x) => x + x).join("") : hex;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(full.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#1f1f1f" : "#ffffff";
}

export const ruleAt = (sheet, r, c) =>
  sheet.rules?.find((rule) => rule.ranges.some((rg) => inRange(rg, r, c))) ||
  null;

const MAX_OPTIONS = 5000;
/** Opções do menu: as digitadas na regra ou o que está no intervalo de origem. */
export function ruleOptions(rule, book, engine) {
  if (!rule.source) return rule.items;
  const { sheetId, r1, c1, r2, c2 } = rule.source;
  const si = book.sheets.findIndex((s) => s.id === sheetId);
  if (si < 0) return [];
  const sheet = engine.page(si) || book.sheets[si];
  const last = sheet.cells.last();
  const texts = new Set();
  for (let r = r1; r <= Math.min(r2, last.r); r++)
    for (let c = c1; c <= Math.min(c2, last.c); c++) {
      const cell = sheet.cells.get(key(r, c));
      if (!cell || texts.size >= MAX_OPTIONS) continue;
      const v = cell.f != null ? engine.value(si, r, c) : cell.v;
      const text = displayValue(v, cell.s?.fmt, cell.f);
      if (text !== "") texts.add(text);
    }
  return [...texts].map((text) => ({ text, color: null }));
}

/** Textos escolhidos numa célula. */
export function pickedTexts(rule, text, options) {
  if (text === "") return [];
  if (!rule.multiple || options.some((o) => o.text === text)) return [text];
  return text
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
}
const sameNumber = (value, text) =>
  typeof value === "number" && parseInput(text).v === value;
/** O valor está na lista? Célula vazia sempre pode. */
export function isAllowed(rule, value, text, options) {
  if (text === "") return true;
  const known = new Set(options.map((o) => o.text));
  return (
    pickedTexts(rule, text, options).every((t) => known.has(t)) ||
    options.some((o) => sameNumber(value, o.text))
  );
}
export const optionFor = (options, value, text) =>
  options.find((o) => o.text === text) ||
  options.find((o) => sameNumber(value, o.text)) ||
  null;

/** Opção escolhida → célula. Número continua número só se aparecer igual à opção. */
export function chosenCell(cell, text) {
  const cur = withoutChipLink(cell) || {};
  const out = { ...cur, f: undefined };
  if (text === "") return cur.s ? { v: null, s: cur.s } : null;
  const input = parseInput(text, cur.s?.fmt);
  const s = input.fmt ? { ...(cur.s || {}), fmt: input.fmt } : cur.s;
  if (input.f == null && displayValue(input.v, s?.fmt) === text)
    return { ...out, v: input.v, s };
  return { ...out, v: text };
}
export const cellText = (cell) => editText(cell).replace(/^'/, "");

// ---------------- endereços escritos pela pessoa ou pelo Excel
export const quoted = (name) => `'${name.replace(/'/g, "''")}'`;
/** 'Página 2'!$A$1:$B$3 → { name, range }; sem página, vale `own`. */
export function readAddress(text, own) {
  const m =
    /^=?(?:(?:'((?:[^']|'')+)'|([^'!]+))!)?(\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?)$/i.exec(
      text.trim()
    );
  if (!m) return null;
  return {
    name: m[1]?.replace(/''/g, "'") ?? m[2] ?? own,
    range: parseRange(m[3].replace(/\$/g, "").toUpperCase()),
  };
}
/** Endereço com a página na frente quando ela não é `ownId`. */
export const addressIn = (sheet, range, ownId) =>
  sheet.id === ownId
    ? rangeAddr(range)
    : `${
        /^[\p{L}_][\p{L}\d_]*$/u.test(sheet.name)
          ? sheet.name
          : quoted(sheet.name)
      }!${rangeAddr(range)}`;
/** "B2:B9; D1" ou "Página1!D6" → { sheet, range } de cada um; null se algum não serve. */
export function readAddresses(text, book, ownId) {
  const own = book.sheets.find((s) => s.id === ownId);
  const parts = text.split(/[;,\n]/).filter((t) => t.trim());
  const list = parts.map((part) => {
    const found = readAddress(part, own.name);
    const sheet =
      found?.range &&
      book.sheets.find(
        (s) => s.name.toLowerCase() === found.name.trim().toLowerCase()
      );
    const { range } = found || {};
    return sheet && range.r1 < sheet.rows && range.c1 < sheet.cols
      ? {
          sheet,
          range: {
            ...range,
            r2: Math.min(range.r2, sheet.rows - 1),
            c2: Math.min(range.c2, sheet.cols - 1),
          },
        }
      : null;
  });
  return list.length && list.every(Boolean) ? list : null;
}

// ---------------- intervalos
function cut(rg, hole) {
  if (!overlaps(rg, hole)) return [rg];
  const out = [];
  const r1 = Math.max(rg.r1, hole.r1);
  const r2 = Math.min(rg.r2, hole.r2);
  if (rg.r1 < r1) out.push({ ...rg, r2: r1 - 1 });
  if (rg.c1 < hole.c1) out.push({ r1, c1: rg.c1, r2, c2: hole.c1 - 1 });
  if (rg.c2 > hole.c2) out.push({ r1, c1: hole.c2 + 1, r2, c2: rg.c2 });
  if (rg.r2 > r2) out.push({ ...rg, r1: r2 + 1 });
  return out;
}
/** Junta vizinhos que formam um retângulo só. */
export function joinRanges(ranges) {
  const pass = (list, a1, a2, b1, b2) => {
    const sorted = [...list].sort(
      (x, y) => x[b1] - y[b1] || x[b2] - y[b2] || x[a1] - y[a1]
    );
    const out = [];
    for (const rg of sorted) {
      const last = out[out.length - 1];
      if (
        last &&
        last[b1] === rg[b1] &&
        last[b2] === rg[b2] &&
        rg[a1] <= last[a2] + 1
      )
        out[out.length - 1] = { ...last, [a2]: Math.max(last[a2], rg[a2]) };
      else out.push(rg);
    }
    return out;
  };
  let list = ranges;
  let before;
  do {
    before = list.length;
    list = pass(list, "r1", "r2", "c1", "c2");
    list = pass(list, "c1", "c2", "r1", "r2");
  } while (list.length < before);
  return list.map(({ r1, c1, r2, c2 }) => ({ r1, c1, r2, c2 }));
}
/**
 * Regras depois de mudar trechos: [{ range, rule | null }]. Cada célula fica com uma só.
 * A regra que já existe na página (mesmo id) ganha o intervalo e o conteúdo novo.
 */
export function assignRules(rules = [], changes = []) {
  let list = rules;
  for (const { range, rule } of changes) {
    list = list
      .map((old) =>
        old.ranges.some((rg) => overlaps(rg, range))
          ? { ...old, ranges: old.ranges.flatMap((rg) => cut(rg, range)) }
          : old
      )
      // A que vai receber o intervalo fica, mesmo sem nenhum neste momento
      .filter((old) => old.ranges.length || old.id === rule?.id);
    if (!rule) continue;
    const at = list.findIndex((old) => old.id === rule.id);
    if (at < 0) list = [...list, { ...rule, ranges: [range] }];
    else
      list = list.map((old, i) =>
        i === at ? { ...rule, ranges: joinRanges([...old.ranges, range]) } : old
      );
  }
  return list;
}
/** Regra em edição: sai de onde estava e vai para os intervalos escolhidos. */
export const replaceRule = (rules = [], rule, ranges) =>
  assignRules(
    rules.filter((old) => old.id !== rule.id),
    ranges.map((range) => ({ range, rule }))
  );

/** Partes das regras dentro de um intervalo: [{ rule, range }]. */
export function rulesIn(sheet, range) {
  const out = [];
  for (const rule of sheet.rules || [])
    for (const rg of rule.ranges)
      if (overlaps(rg, range))
        out.push({
          rule,
          range: {
            r1: Math.max(rg.r1, range.r1),
            c1: Math.max(rg.c1, range.c1),
            r2: Math.min(rg.r2, range.r2),
            c2: Math.min(rg.c2, range.c2),
          },
        });
  return out;
}
const MAX_COPIES = 2000;
/** Repete as regras de `src` por todo o `dest`, no mesmo passo das células. */
export function repeatRules(found, src, dest) {
  // Um eixo: os trechos de destino que correspondem a [a, b] da origem
  const along = (a, b, s1, s2, d1, d2) => {
    if (a === s1 && b === s2) return [[d1, d2]];
    const size = s2 - s1 + 1;
    const out = [];
    const start = a + Math.floor((d1 - a) / size) * size;
    for (let p = start; p <= d2 && out.length < MAX_COPIES; p += size) {
      const from = Math.max(p, d1);
      const to = Math.min(p + b - a, d2);
      if (from <= to) out.push([from, to]);
    }
    return out;
  };
  return found.flatMap(({ rule, range: { r1, c1, r2, c2 } }) =>
    along(r1, r2, src.r1, src.r2, dest.r1, dest.r2).flatMap(([a, b]) =>
      along(c1, c2, src.c1, src.c2, dest.c1, dest.c2).map(([x, y]) => ({
        rule,
        range: { r1: a, r2: b, c1: x, c2: y },
      }))
    )
  );
}

/** span(a, b) → novo trecho, ou null se sumiu. */
const shiftRange = (rg, dim, span) => {
  const got = dim === "row" ? span(rg.r1, rg.r2) : span(rg.c1, rg.c2);
  if (!got) return null;
  const next =
    dim === "row"
      ? { ...rg, r1: got[0], r2: got[1] }
      : { ...rg, c1: got[0], c2: got[1] };
  return rangeAddr(next) === rangeAddr(rg) ? rg : next;
};
/**
 * Regras depois de inserir ou excluir linhas ou colunas em `targetId`: as da própria
 * página mudam de lugar, e as de qualquer página acompanham o intervalo de origem.
 */
export function shiftRules(rules, sheetId, targetId, dim, span) {
  if (!rules) return rules;
  let changed = false;
  const list = [];
  for (const rule of rules) {
    let next = rule;
    if (sheetId === targetId) {
      const ranges = rule.ranges
        .map((rg) => shiftRange(rg, dim, span))
        .filter(Boolean);
      if (
        ranges.length !== rule.ranges.length ||
        ranges.some((rg, i) => rg !== rule.ranges[i])
      )
        next = { ...next, ranges };
    }
    if (rule.source?.sheetId === targetId) {
      const source = shiftRange(rule.source, dim, span);
      if (source !== rule.source) next = { ...next, source };
    }
    if (next !== rule) changed = true;
    if (next.ranges.length) list.push(next);
  }
  return changed ? list : rules;
}
