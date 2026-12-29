/**
 * Alça de preenchimento: continua números, dias da semana e meses,
 * ajusta fórmulas e repete o que não forma série.
 */
import { shiftFormula } from "./formulas.js";
import { isDateFmt } from "./format.js";
import { key } from "./model.js";
import { chipOf } from "./sheetsChips.logic.js";

const DAYS = [
  ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"],
  ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"],
];
const MONTHS = [
  [
    "janeiro",
    "fevereiro",
    "março",
    "abril",
    "maio",
    "junho",
    "julho",
    "agosto",
    "setembro",
    "outubro",
    "novembro",
    "dezembro",
  ],
  [
    "jan",
    "fev",
    "mar",
    "abr",
    "mai",
    "jun",
    "jul",
    "ago",
    "set",
    "out",
    "nov",
    "dez",
  ],
];
const WEEKEND = new Set(["domingo", "sábado", "dom", "sáb"]);
const plain = (s) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** Posição do texto na lista e o que vem depois ("-feira"), ou null. */
function matchList(value, list, suffixOk) {
  const text = plain(value);
  for (let i = 0; i < list.length; i++) {
    const base = plain(list[i]);
    if (!text.startsWith(base)) continue;
    const suffix = value.trim().slice(list[i].length);
    if (suffixOk.test(suffix)) return { index: i, suffix };
  }
  return null;
}

const mod = (n, m) => ((n % m) + m) % m;

function wordSeries(values) {
  const lists = [
    ...DAYS.map((list) => ({ list, days: true, ok: /^(?:[- ]feira|\.)?$/i })),
    ...MONTHS.map((list) => ({ list, days: false, ok: /^\.?$/ })),
  ];
  for (const { list, days, ok } of lists) {
    const found = values.map((v) => matchList(v, list, ok));
    if (found.some((f) => !f)) continue;
    const step =
      found.length > 1 ? mod(found[1].index - found[0].index, list.length) : 1;
    const regular = found.every(
      (f, i) =>
        i === 0 || mod(f.index - found[i - 1].index, list.length) === step
    );
    if (!regular) continue;
    const suffix = found.find((f) => f.suffix)?.suffix || "";
    const first = values[0].trim();
    const letters = first.replace(/[^\p{L}]/gu, "");
    const upper = letters.length > 1 && letters === letters.toUpperCase();
    const title = !upper && /^\p{Lu}/u.test(first);
    return (offset) => {
      const word = list[mod(found[0].index + step * offset, list.length)];
      const noSuffix = days && WEEKEND.has(word) && suffix !== ".";
      const text = word + (noSuffix ? "" : suffix);
      if (upper) return text.toUpperCase();
      return title ? text[0].toUpperCase() + text.slice(1) : text;
    };
  }
  return null;
}

const isNumberText = (v) =>
  typeof v === "string" && /^-?\d{1,15}(?:\.\d+)?$/.test(v.trim());

const isNumberCell = (c) =>
  Boolean(c) && c.f == null && (typeof c.v === "number" || isNumberText(c.v));

/** Razão da progressão aritmética formada pelas células; null se não formam uma. */
function commonStep(cells) {
  if (cells.length < 2 || !cells.every(isNumberCell)) return null;
  const nums = cells.map((c) => Number(c.v));
  const step = nums[1] - nums[0];
  const slack = 1e-9 * Math.max(1, ...nums.map(Math.abs));
  return nums.every((n, i) => Math.abs(nums[0] + step * i - n) <= slack)
    ? step
    : null;
}

/** Até 3 números seguidos a partir de uma célula, para um dos lados. */
function numbersFrom(cellAt, direction) {
  const isDate = (c) => Boolean(isDateFmt(c.s?.fmt));
  const run = [];
  for (let i = 0; i < 3; i++) {
    const cell = cellAt(i * direction);
    if (!isNumberCell(cell)) break;
    // Data ao lado de número não é a mesma sequência
    if (run.length && isDate(cell) !== isDate(run[0])) break;
    run.push(cell);
  }
  return run;
}

/**
 * Razão para continuar um número só, comparando com os vizinhos na direção puxada.
 * before e after: números antes e depois dele; side: razão entre os
 * selecionados lado a lado, quando há mais de um.
 */
function neighborStep(before, after, side) {
  const back = commonStep(before);
  const known = back == null ? null : -back;
  const ahead = commonStep(after);
  if (side != null) return known ?? side;
  // Três números valem mais que dois
  if (before.length < 3 && after.length === 3) return ahead ?? known;
  return known ?? ahead;
}

/** loneStep: razão usada quando há um número só. */
function numberSeries(cells, loneStep) {
  const texts = cells.every((c) => isNumberText(c.v));
  if (!texts && !cells.every((c) => typeof c.v === "number")) return null;
  const nums = cells.map((c) => Number(c.v));
  const last = nums.length - 1;
  const step = last ? (nums[last] - nums[0]) / last : loneStep;
  const at = (offset) => Number((nums[0] + step * offset).toPrecision(14));
  // Data com hora perderia os segundos com o arredondamento
  if (!texts)
    return isDateFmt(cells[0].s?.fmt)
      ? (offset) => nums[0] + step * offset
      : at;
  // Número guardado como texto: mantém zeros à esquerda e casas decimais
  const raw = cells.map((c) => c.v.trim().replace("-", "").split("."));
  const width = Math.max(...raw.map(([int]) => int.length));
  const decimals = Math.max(...raw.map(([, dec]) => (dec || "").length));
  return (offset) => {
    const v = at(offset);
    const [int, dec] = Math.abs(v).toFixed(decimals).split(".");
    return `${v < 0 ? "-" : ""}${int.padStart(width, "0")}${
      dec ? `.${dec}` : ""
    }`;
  };
}

/** Estende uma linha (ou coluna) de células de origem para as posições pedidas. */
function fillLine(source, positions, place, copy, loneStep) {
  const cells = source.map((s) => s.cell);
  const values = cells.map((c) => c?.v);
  // Ícone se repete: "4 estrelas" ou uma cotação não formam sequência
  const constant = cells.every((c) => c && c.f == null && !chipOf(c));
  const series =
    !copy && constant
      ? numberSeries(cells, loneStep) ||
        (values.every((v) => typeof v === "string") ? wordSeries(values) : null)
      : null;
  return positions.map((offset) => {
    const { r, c } = place(offset);
    const from = source[mod(offset, source.length)];
    if (!from.cell) return [key(r, c), null];
    if (series) return [key(r, c), { ...from.cell, v: series(offset) }];
    if (from.cell.f != null)
      return [
        key(r, c),
        {
          ...from.cell,
          v: null,
          f: shiftFormula(from.cell.f, r - from.r, c - from.c),
        },
      ];
    return [key(r, c), { ...from.cell }];
  });
}

function fillAxis(sheet, src, dest, vertical, copy) {
  const [s1, s2] = vertical ? [src.r1, src.r2] : [src.c1, src.c2];
  const [d1, d2] = vertical ? [dest.r1, dest.r2] : [dest.c1, dest.c2];
  const [l1, l2] = vertical ? [src.c1, src.c2] : [src.r1, src.r2];
  const positions = [];
  for (let p = d1; p <= d2; p++) if (p < s1 || p > s2) positions.push(p - s1);
  // 10 e 20 um embaixo do outro, puxados para o lado: cada linha tem um número só,
  // e a razão vem da seleção (10 → 20, 20 → 30)
  const across = [];
  if (!copy && s1 === s2)
    for (let line = l1; line <= l2; line++)
      across.push(sheet.cells.get(vertical ? key(s1, line) : key(line, s1)));
  const side = commonStep(across);
  // Puxando para baixo, "antes" é a célula de cima; para cima, a de baixo
  const forward = positions[0] < 0 ? -1 : 1;
  const out = [];
  for (let line = l1; line <= l2; line++) {
    const place = (offset) =>
      vertical ? { r: s1 + offset, c: line } : { r: line, c: s1 + offset };
    const source = [];
    for (let i = 0; i <= s2 - s1; i++) {
      const { r, c } = place(i);
      source.push({ r, c, cell: sheet.cells.get(key(r, c)) });
    }
    let loneStep = 1;
    if (!copy && s1 === s2 && isNumberCell(source[0].cell)) {
      const cellAt = (offset) => {
        const { r, c } = place(offset);
        return sheet.cells.get(key(r, c));
      };
      const step = neighborStep(
        numbersFrom(cellAt, -forward),
        numbersFrom(cellAt, forward),
        side == null ? null : side * forward
      );
      // A série conta para baixo e para a direita; puxando ao contrário, inverte
      if (step != null) loneStep = step * forward;
    }
    for (const patch of fillLine(source, positions, place, copy, loneStep))
      out.push(patch);
  }
  return out;
}

/** Células de `dest` fora de `src`. copy: repete sem formar série (Ctrl+D). */
export function fillPatches(sheet, src, dest, { copy = false } = {}) {
  const rows = dest.r1 !== src.r1 || dest.r2 !== src.r2;
  const cols = dest.c1 !== src.c1 || dest.c2 !== src.c2;
  const down = rows
    ? fillAxis(sheet, src, { ...src, r1: dest.r1, r2: dest.r2 }, true, copy)
    : [];
  if (!cols) return down;
  // Nas duas direções: primeiro para baixo, depois o bloco crescido para o lado
  const grown = { ...src, r1: dest.r1, r2: dest.r2 };
  const cells = sheet.cells.with(down);
  return [...down, ...fillAxis({ cells }, grown, dest, false, copy)];
}
