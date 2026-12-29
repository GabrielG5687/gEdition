// Modelo da pasta de trabalho do gEdition Sheets (portado do gEdition Sheets).
// Aqui ficam só consultas e cálculos puros. Quem altera a pasta é sheetsOperations.logic.js.
// As células são esparsas: sheet.cells.get("r,c") = { v, f?, s? }
//   v: número | texto | booleano | null (valor digitado ou último valor calculado)
//   f: fórmula sem "=", na forma do Excel (ponto decimal, vírgula entre argumentos)
//   s: estilo { b, i, u, st, font, size, color, bg, ha, va, wrap, rot, indent, fmt, bd: { t, r, b, l } }
//   link: endereço http, https ou mailto
import { shiftFormula, adjustFormulaForInsert } from "./formulas.js";
import { Cells } from "./sheetsCells.logic.js";
import { newAxes } from "./sheetsAxes.logic.js";
import { withoutChipLink } from "./sheetsChips.logic.js";
import { shiftFilter } from "./sheetsFilter.logic.js";
import { shiftMarks } from "./sheetsMarks.logic.js";
import { shiftRules } from "./sheetsRules.logic.js";

export const DEFAULT_COL_W = 100;
export const DEFAULT_ROW_H = 21;
export const DEFAULT_ROWS = 1000;
export const DEFAULT_COLS = 26;
export const DEFAULT_FONT = "Arial";
export const DEFAULT_SIZE = 10;

let n = 0;
export const uid = (p = "sh") =>
  `${p}${Date.now().toString(36)}${(n++).toString(36)}${Math.random()
    .toString(36)
    .slice(2, 6)}`;

export const key = (r, c) => `${r},${c}`;
export const unkey = (k) => {
  const [r, c] = k.split(",");
  return { r: +r, c: +c };
};

export const colName = (n0) => {
  let s = "";
  for (let x = n0 + 1; x > 0; x = Math.floor((x - 1) / 26))
    s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
};
export const colIndex = (letters) =>
  [...letters.toUpperCase()].reduce(
    (acc, ch) => acc * 26 + ch.charCodeAt(0) - 64,
    0
  ) - 1;
export const addr = (r, c) => `${colName(c)}${r + 1}`;
export const parseAddr = (a) => {
  const m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(a.trim());
  return m ? { r: parseInt(m[2], 10) - 1, c: colIndex(m[1]) } : null;
};
export const rangeAddr = (rg) =>
  rg.r1 === rg.r2 && rg.c1 === rg.c2
    ? addr(rg.r1, rg.c1)
    : `${addr(rg.r1, rg.c1)}:${addr(rg.r2, rg.c2)}`;
export const parseRange = (s) => {
  const [a, b] = s.split(":");
  const p = parseAddr(a);
  const q = b ? parseAddr(b) : p;
  if (!p || !q) return null;
  return norm({ r1: p.r, c1: p.c, r2: q.r, c2: q.c });
};
export const norm = (rg) => ({
  r1: Math.min(rg.r1, rg.r2),
  c1: Math.min(rg.c1, rg.c2),
  r2: Math.max(rg.r1, rg.r2),
  c2: Math.max(rg.c1, rg.c2),
});
export const inRange = (rg, r, c) =>
  r >= rg.r1 && r <= rg.r2 && c >= rg.c1 && c <= rg.c2;
export const overlaps = (a, b) =>
  a.r1 <= b.r2 && b.r1 <= a.r2 && a.c1 <= b.c2 && b.c1 <= a.c2;

export function newSheet(name, extra = {}) {
  return {
    id: uid(),
    name,
    rows: DEFAULT_ROWS,
    cols: DEFAULT_COLS,
    cells: new Cells(),
    colW: {},
    rowH: {},
    merges: [],
    frozen: { rows: 0, cols: 0 },
    gridlines: true,
    color: null,
    ...extra,
  };
}
export function newWorkbook() {
  // Identificador fixo: duas pessoas que abrem o arquivo vazio veem a mesma página
  const sheet = newSheet("Página1", { id: "pagina1" });
  return { sheets: [sheet], charts: [], axes: { [sheet.id]: newAxes(sheet) } };
}

export const colWidth = (sh, c) => sh.colW[c] ?? DEFAULT_COL_W;
export const rowHeight = (sh, r) => sh.rowH[r] ?? DEFAULT_ROW_H;

// Posições acumuladas (rápidas para planilhas com milhares de linhas: só os tamanhos
// alterados entram no cálculo).
export function axis(count, sizes, def) {
  const custom = Object.keys(sizes)
    .map(Number)
    .filter((i) => i < count)
    .sort((a, b) => a - b);
  const pos = (i) => {
    let p = i * def;
    for (const k of custom) {
      if (k >= i) break;
      p += sizes[k] - def;
    }
    return p;
  };
  const size = (i) => sizes[i] ?? def;
  const total = pos(count);
  // Índice cuja faixa contém o pixel p (busca binária).
  const at = (p) => {
    let lo = 0;
    let hi = count - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (pos(mid) <= p) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  return { pos, size, total, at, count };
}

export function usedRange(sh) {
  let r2 = -1;
  let c2 = -1;
  for (const [k, cell] of sh.cells) {
    if (cell.v == null && cell.f == null && !cell.s) continue;
    const { r, c } = unkey(k);
    if (r > r2) r2 = r;
    if (c > c2) c2 = c;
  }
  for (const m of sh.merges) {
    r2 = Math.max(r2, m.r2);
    c2 = Math.max(c2, m.c2);
  }
  return r2 < 0 ? null : { r1: 0, c1: 0, r2, c2 };
}

// ---------------------------------------------------------------- mesclagens
export function mergeAt(sh, r, c) {
  return sh.merges.find((m) => inRange(m, r, c)) || null;
}
// Amplia um intervalo até cobrir inteiramente as mesclagens que ele toca.
export function expandToMerges(sh, rg) {
  let out = { ...rg };
  let changed = true;
  while (changed) {
    changed = false;
    for (const m of sh.merges) {
      if (
        overlaps(m, out) &&
        (m.r1 < out.r1 || m.c1 < out.c1 || m.r2 > out.r2 || m.c2 > out.c2)
      ) {
        out = {
          r1: Math.min(out.r1, m.r1),
          c1: Math.min(out.c1, m.c1),
          r2: Math.max(out.r2, m.r2),
          c2: Math.max(out.c2, m.c2),
        };
        changed = true;
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- intervalos e estilos
export function forRange(rg, fn) {
  for (let r = rg.r1; r <= rg.r2; r++)
    for (let c = rg.c1; c <= rg.c2; c++) fn(r, c);
}

// Células resultantes de aplicar um estilo parcial a um intervalo (null remove a chave).
export function stylePatches(sh, rg, patch) {
  const list = [];
  forRange(rg, (r, c) => {
    const k = key(r, c);
    const cell = sh.cells.get(k) || {};
    const s = { ...(cell.s || {}) };
    for (const [p, v] of Object.entries(
      typeof patch === "function" ? patch(s, r, c) : patch
    )) {
      if (v == null || v === false || v === "") delete s[p];
      else s[p] = v;
    }
    list.push([k, { ...cell, s: Object.keys(s).length ? s : undefined }]);
  });
  return list;
}

// Bordas do menu "Bordas": aplica nos lados corretos de cada célula do intervalo.
export function borderPatches(sh, rg, kind, line) {
  return stylePatches(sh, rg, (s, r, c) => {
    const bd = { ...(s.bd || {}) };
    const top = r === rg.r1;
    const bottom = r === rg.r2;
    const left = c === rg.c1;
    const right = c === rg.c2;
    const set = (side, on) => {
      if (on) bd[side] = line;
    };
    switch (kind) {
      case "all":
        set("t", true);
        set("b", true);
        set("l", true);
        set("r", true);
        break;
      case "outer":
        set("t", top);
        set("b", bottom);
        set("l", left);
        set("r", right);
        break;
      case "inner":
        set("t", !top);
        set("b", !bottom);
        set("l", !left);
        set("r", !right);
        break;
      case "horizontal":
        set("t", !top);
        set("b", !bottom);
        break;
      case "vertical":
        set("l", !left);
        set("r", !right);
        break;
      case "top":
        set("t", top);
        break;
      case "bottom":
        set("b", bottom);
        break;
      case "left":
        set("l", left);
        break;
      case "right":
        set("r", right);
        break;
      case "none":
        return { bd: null };
      default:
        break;
    }
    return { bd: Object.keys(bd).length ? bd : null };
  });
}

// ---------------------------------------------------------------- inserir / excluir linhas e colunas
// Novo trecho [a, b] depois de inserir (count > 0) ou excluir (count < 0); null se sumiu.
function shiftSpan(a, b, at, count) {
  if (count > 0) return [a >= at ? a + count : a, b >= at ? b + count : b];
  const end = at - count - 1;
  const na = a < at ? a : a > end ? a + count : at;
  const nb = b < at ? b : b > end ? b + count : at - 1;
  return nb < na ? null : [na, nb];
}

// Desloca células, tamanhos, mesclagens, dados dos gráficos e as referências de todas as fórmulas.
export function insertDelete(wb, sheetIdx, dim, at, count) {
  const target = wb.sheets[sheetIdx];
  const isRow = dim === "row";
  const shiftIdx = (i) => {
    if (count > 0) return i >= at ? i + count : i;
    const del = -count;
    if (i >= at && i < at + del) return null;
    return i >= at + del ? i + count : i;
  };
  const span = (a, b) => shiftSpan(a, b, at, count);
  const withRules = (sh) => {
    const rules = shiftRules(sh.rules, sh.id, target.id, dim, span);
    if (rules === sh.rules) return sh;
    const { rules: _old, ...rest } = sh;
    return rules.length ? { ...rest, rules } : rest;
  };
  const sheets = wb.sheets.map((sh, si) => {
    let cells = sh.cells;
    // Fórmulas de todas as abas que apontam para a aba alterada.
    const fixF = (f, own) =>
      adjustFormulaForInsert(f, {
        sheetName: target.name,
        own,
        dim,
        at,
        count,
      });
    if (si !== sheetIdx) {
      const changed = [];
      for (const [k, cell] of cells) {
        if (!cell.f?.includes("!")) continue;
        const f = fixF(cell.f, false);
        if (f !== cell.f) changed.push([k, { ...cell, f }]);
      }
      return withRules(
        changed.length ? { ...sh, cells: cells.with(changed) } : sh
      );
    }
    const next = [];
    for (const [k, cell] of cells) {
      const { r, c } = unkey(k);
      const nr = isRow ? shiftIdx(r) : r;
      const nc = isRow ? c : shiftIdx(c);
      if (nr == null || nc == null) continue;
      const f = cell.f ? fixF(cell.f, true) : cell.f;
      next.push([
        nr === r && nc === c ? k : key(nr, nc),
        f !== cell.f ? { ...cell, f } : cell,
      ]);
    }
    cells = Cells.from(next);
    const sizes = isRow ? sh.rowH : sh.colW;
    const nsizes = {};
    for (const [i, v] of Object.entries(sizes)) {
      const j = shiftIdx(+i);
      if (j != null) nsizes[j] = v;
    }
    const merges = sh.merges
      .map((m) => {
        const a = isRow ? m.r1 : m.c1;
        const b = isRow ? m.r2 : m.c2;
        const span = shiftSpan(a, b, at, count);
        if (!span) return null;
        const [na, nb] = span;
        return isRow ? { ...m, r1: na, r2: nb } : { ...m, c1: na, c2: nb };
      })
      .filter((m) => m && (m.r2 > m.r1 || m.c2 > m.c1));
    const total = (isRow ? sh.rows : sh.cols) + count;
    const frozen = { ...sh.frozen };
    const fk = isRow ? "rows" : "cols";
    if (frozen[fk] > at) frozen[fk] = Math.max(at, frozen[fk] + count);
    const { filter: oldFilter, ...page } = shiftMarks(
      withRules(sh),
      dim,
      shiftIdx
    );
    const filter = oldFilter && shiftFilter(oldFilter, dim, shiftIdx, span);
    return {
      ...page,
      ...(filter ? { filter } : {}),
      cells,
      merges,
      frozen,
      ...(isRow
        ? { rowH: nsizes, rows: Math.max(1, total) }
        : { colW: nsizes, cols: Math.max(1, total) }),
    };
  });
  const charts = (wb.charts || []).map((ch) => {
    if (ch.sheetId !== target.id || !ch.data) return ch;
    const span = isRow
      ? shiftSpan(ch.data.r1, ch.data.r2, at, count)
      : shiftSpan(ch.data.c1, ch.data.c2, at, count);
    if (!span) return { ...ch, data: null };
    const data = isRow
      ? { ...ch.data, r1: span[0], r2: span[1] }
      : { ...ch.data, c1: span[0], c2: span[1] };
    return rangeAddr(data) !== rangeAddr(ch.data) ? { ...ch, data } : ch;
  });
  return { ...wb, sheets, charts };
}

// Células resultantes de copiar um bloco (valores, fórmulas ajustadas, estilos e links) para outro lugar.
export function copyPatches(src, srcRg, dest, r0, c0, mode = "all") {
  const list = [];
  const h = srcRg.r2 - srcRg.r1 + 1;
  const w = srcRg.c2 - srcRg.c1 + 1;
  for (let i = 0; i < h; i++) {
    for (let j = 0; j < w; j++) {
      const from = src.cells.get(key(srcRg.r1 + i, srcRg.c1 + j));
      const k = key(r0 + i, c0 + j);
      const cur = dest.cells.get(k) || {};
      if (mode === "format") {
        list.push([k, { ...cur, s: from?.s }]);
        continue;
      }
      if (!from) {
        list.push([
          k,
          mode === "values"
            ? { ...withoutChipLink(cur), v: null, f: undefined }
            : null,
        ]);
        continue;
      }
      if (mode === "values") {
        list.push([k, { ...withoutChipLink(cur), v: from.v, f: undefined }]);
        continue;
      }
      const f = from.f
        ? shiftFormula(from.f, r0 - srcRg.r1, c0 - srcRg.c1)
        : undefined;
      list.push([
        k,
        { v: from.v, f, s: from.s, ...(from.link ? { link: from.link } : {}) },
      ]);
    }
  }
  return list;
}

export const sheetNameOk = (name, sheets, except) => {
  const n0 = name.trim();
  if (!n0 || n0.length > 100 || /[\\/?*[\]:]/.test(n0)) return false;
  return !sheets.some(
    (s) => s.id !== except && s.name.toLowerCase() === n0.toLowerCase()
  );
};
export const nextSheetName = (sheets) => {
  let i = sheets.length + 1;
  while (sheets.some((s) => s.name === `Página${i}`)) i++;
  return `Página${i}`;
};
