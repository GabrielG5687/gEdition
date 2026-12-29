/**
 * Monta as operações pedidas pela tela (digitar, colar, classificar, localizar…).
 * Funções puras: recebem a página atual e devolvem uma operação de
 * sheetsOperations.logic.js, ou null quando não há nada a mudar.
 */
import { Cells } from "./sheetsCells.logic.js";
import { withoutChipLink } from "./sheetsChips.logic.js";
import { filteredRows, visibleSpans } from "./sheetsFilter.logic.js";
import { moveMarksOp, notesIn, pasteMarksOps } from "./sheetsMarks.logic.js";
import { assignRules, repeatRules, rulesIn } from "./sheetsRules.logic.js";
import { fromLocale, shiftFormula, toLocale } from "./formulas.js";
import {
  changeDecimals,
  displayValue,
  editText,
  parseInput,
} from "./format.js";
import {
  copyPatches,
  forRange,
  inRange,
  key,
  mergeAt,
  overlaps,
  stylePatches,
  unkey,
  usedRange,
} from "./model.js";

export const cell1 = (r, c) => ({ r1: r, c1: c, r2: r, c2: c });
export const areaOf = (rg) => (rg.r2 - rg.r1 + 1) * (rg.c2 - rg.c1 + 1);
export const isSingle = (rg) => rg.r1 === rg.r2 && rg.c1 === rg.c2;
const isFilled = (cell) => Boolean(cell) && (cell.v != null || cell.f != null);

export const cellsOp = (sheet, cells) =>
  cells.length ? { type: "cells", sheetId: sheet.id, cells } : null;

const batch = (ops) => {
  const list = ops.filter(Boolean);
  if (!list.length) return null;
  return list.length === 1 ? list[0] : { type: "batch", ops: list };
};

/** Linhas e colunas a acrescentar no fim para caber até (r2, c2). */
export function roomOps(sheet, r2, c2) {
  const ops = [];
  const add = (dim, total, last) => {
    if (last >= total)
      ops.push({
        type: "lines",
        sheetId: sheet.id,
        dim,
        at: total,
        count: last - total + 1,
      });
  };
  add("row", sheet.rows, r2);
  add("col", sheet.cols, c2);
  return ops;
}

/** Linha ou coluna inteira: limita à área usada. */
export function clampToUsed(sheet, range) {
  const used = { r2: 0, c2: 0, ...usedRange(sheet) };
  // Nota ou comentário em célula vazia também conta
  for (const { r, c } of [
    ...Object.keys(sheet.notes || {}).map(unkey),
    ...(sheet.comments || []),
  ]) {
    used.r2 = Math.max(used.r2, r);
    used.c2 = Math.max(used.c2, c);
  }
  return {
    ...range,
    r2: Math.min(range.r2, Math.max(used.r2, range.r1)),
    c2: Math.min(range.c2, Math.max(used.c2, range.c1)),
  };
}

/** Texto digitado → célula, mantendo estilo e link comum. */
export function typedCell(cell, text) {
  const cur = withoutChipLink(cell) || {};
  const input = parseInput(text, cur.s?.fmt);
  if (input.v == null && input.f == null)
    return cur.s ? { v: null, s: cur.s } : null;
  return {
    ...cur,
    v: input.f ? null : input.v,
    f: input.f,
    s: input.fmt ? { ...(cur.s || {}), fmt: input.fmt } : cur.s,
  };
}

export function editCellOp(sheet, r, c, text) {
  const k = key(r, c);
  const cell = sheet.cells.get(k);
  if (text === editText(cell)) return null;
  return cellsOp(sheet, [[k, typedCell(cell, text)]]);
}

export function clearOp(sheet, range) {
  const list = [];
  forRange(clampToUsed(sheet, range), (r, c) => {
    const k = key(r, c);
    const cell = sheet.cells.get(k);
    if (isFilled(cell) || cell?.link)
      list.push([k, cell.s ? { v: null, s: cell.s } : null]);
  });
  return cellsOp(sheet, list);
}

export const styleOp = (sheet, range, patch) =>
  cellsOp(sheet, stylePatches(sheet, range, patch));

/** Tira a formatação só de onde existe alguma. */
export function clearStyleOp(sheet, range) {
  const list = [];
  forRange(clampToUsed(sheet, range), (r, c) => {
    const k = key(r, c);
    const cell = sheet.cells.get(k);
    if (cell?.s) list.push([k, { ...cell, s: undefined }]);
  });
  return cellsOp(sheet, list);
}

export const decimalsOp = (sheet, range, delta, valueAt) =>
  styleOp(sheet, range, (s, r, c) => {
    const v = valueAt(r, c);
    return { fmt: changeDecimals(s.fmt, delta, typeof v === "number" ? v : 0) };
  });

export function trimOp(sheet, range) {
  const list = [];
  forRange(clampToUsed(sheet, range), (r, c) => {
    const cell = sheet.cells.get(key(r, c));
    if (typeof cell?.v !== "string" || cell.f != null) return;
    const v = cell.v.replace(/\s+/g, " ").trim();
    if (v !== cell.v) list.push([key(r, c), { ...cell, v: v || null }]);
  });
  return cellsOp(sheet, list);
}

export function linkOp(sheet, r, c, link) {
  const k = key(r, c);
  const cell = sheet.cells.get(k) || {};
  if ((cell.link || null) === (link || null)) return null;
  const v = cell.v ?? (cell.f == null && link ? link : null);
  return cellsOp(sheet, [[k, { ...cell, v, link: link || undefined }]]);
}

// ---------------------------------------------------------------- copiar e colar

/** Bloco copiado: retrato das células, com o valor já calculado das fórmulas. */
export function copyBlock(
  sheet,
  range,
  valueAt,
  cut = false,
  ownerAt = () => null
) {
  const used = clampToUsed(sheet, range);
  // Com filtro, só o que aparece: as linhas visíveis ficam juntas no bloco
  const hidden = filteredRows(sheet);
  const rows = [];
  for (let r = used.r1; r <= used.r2; r++) if (!hidden?.has(r)) rows.push(r);
  const rg = { ...used, r2: used.r1 + Math.max(rows.length, 1) - 1 };
  const packed = rg.r2 !== used.r2;
  const cells = [];
  const lines = [];
  for (const [i, r] of rows.entries()) {
    const to = used.r1 + i;
    const row = [];
    for (let c = rg.c1; c <= rg.c2; c++) {
      const cell = sheet.cells.get(key(r, c));
      if (!cell) {
        row.push("");
        continue;
      }
      const v = cell.f != null ? valueAt(r, c) : cell.v;
      // A fórmula copiada preenche de novo as células dela: levar os valores a bloquearia
      const owner = ownerAt(r, c);
      if (packed || !owner || !inRange(rg, owner.r, owner.c))
        cells.push([
          key(to, c),
          cell.f != null && to !== r
            ? { ...cell, v, f: shiftFormula(cell.f, to - r, 0) }
            : { ...cell, v },
        ]);
      row.push(quoteTsv(displayValue(v, cell.s?.fmt, cell.f)));
    }
    lines.push(row.join("\t"));
  }
  return {
    kind: "cells",
    sheetId: sheet.id,
    range: rg,
    // Onde fica o contorno do que foi copiado
    from: used,
    cut,
    cells: Cells.from(cells),
    notes: notesIn(sheet, used)
      .filter(([r]) => !hidden?.has(r))
      .map(([r, c, text]) => [packed ? used.r1 + rows.indexOf(r) : r, c, text]),
    rules: packed ? [] : rulesIn(sheet, rg),
    merges: packed
      ? []
      : sheet.merges.filter(
          (m) => inRange(rg, m.r1, m.c1) && inRange(rg, m.r2, m.c2)
        ),
    text: lines.join("\n"),
  };
}

const quoteTsv = (text) =>
  /[\n\t]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;

/** Texto do Excel ou de outra planilha → linhas e colunas. */
export function parseTsv(text) {
  const src = String(text).replace(/\r\n?/g, "\n").replace(/\n$/, "");
  const rows = [[]];
  let i = 0;
  for (;;) {
    // Aspas só delimitam a célula quando ela tem quebra de linha ou tabulação dentro
    const quoted = /^"((?:[^"]|"")*)"(?=\t|\n|$)/.exec(
      src.slice(i, i + 60_000)
    );
    let value;
    if (src[i] === '"' && quoted && /[\n\t]/.test(quoted[1])) {
      value = quoted[1].replace(/""/g, '"');
      i += quoted[0].length;
    } else {
      let end = i;
      while (end < src.length && src[end] !== "\t" && src[end] !== "\n")
        end += 1;
      value = src.slice(i, end);
      i = end;
    }
    rows[rows.length - 1].push(value);
    if (i >= src.length) return rows;
    if (src[i] === "\n") rows.push([]);
    i += 1;
  }
}

export function pasteTextOp(sheet, at, text) {
  const rows = parseTsv(text);
  const width = Math.max(...rows.map((row) => row.length));
  const range = {
    r1: at.r,
    c1: at.c,
    r2: at.r + rows.length - 1,
    c2: at.c + width - 1,
  };
  const list = [];
  rows.forEach((row, i) =>
    row.forEach((value, j) => {
      const k = key(at.r + i, at.c + j);
      const cell = sheet.cells.get(k);
      if (value !== "" || cell) list.push([k, typedCell(cell, value)]);
    })
  );
  return {
    range,
    op: batch([...roomOps(sheet, range.r2, range.c2), cellsOp(sheet, list)]),
  };
}

/** Muda as regras de menu suspenso da página: [{ range, rule | null }]. */
export function rulesOp(sheet, changes, otherPage = false) {
  if (!changes.length) return null;
  // De outra página: mesma regra, com o nome próprio dela aqui
  const own = ({ range, rule }) => {
    if (!rule || !otherPage) return { range, rule };
    const twin = sheet.rules?.find(
      (r) => contentOf(r) === contentOf(rule) || r.id === rule.id
    );
    return { range, rule: twin || rule };
  };
  return {
    type: "sheetProps",
    sheetId: sheet.id,
    props: { rules: assignRules(sheet.rules, changes.map(own)) },
  };
}
const contentOf = ({ id, ranges, ...rest }) => JSON.stringify(rest);

/** Regras que a alça de preenchimento leva junto. */
export const fillRulesOp = (sheet, src, dest) =>
  rulesOp(sheet, repeatRules(rulesIn(sheet, src), src, dest));

/** Exclui as linhas visíveis do intervalo; as filtradas ficam. */
export function removeRowsOp(sheet, r1, r2) {
  return batch(
    visibleSpans(sheet, r1, r2)
      .reverse()
      .map(([a, b]) => ({
        type: "lines",
        sheetId: sheet.id,
        dim: "row",
        at: a,
        count: a - b - 1,
      }))
  );
}

/**
 * Cola um bloco copiado aqui dentro.
 * mode: "all", "values" ou "format". A seleção múltipla do bloco é preenchida
 * repetindo-o. Recortar move: a fórmula continua apontando para as mesmas células.
 * from: a página de origem do recorte, de onde saem as notas e os comentários.
 */
export function pasteBlockOp(
  sheet,
  selection,
  block,
  mode = "all",
  from = null
) {
  const h = block.range.r2 - block.range.r1 + 1;
  const w = block.range.c2 - block.range.c1 + 1;
  const sh = selection.r2 - selection.r1 + 1;
  const sw = selection.c2 - selection.c1 + 1;
  const move = block.cut && mode === "all";
  const down = !move && sh % h === 0 && sw % w === 0 ? sh / h : 1;
  const across = !move && sh % h === 0 && sw % w === 0 ? sw / w : 1;
  const { r1, c1 } = selection;
  const range = { r1, c1, r2: r1 + h * down - 1, c2: c1 + w * across - 1 };

  const cells = [];
  const merges = [];
  const source = { cells: block.cells };
  for (let i = 0; i < down; i++)
    for (let j = 0; j < across; j++) {
      const r0 = r1 + i * h;
      const c0 = c1 + j * w;
      for (const patch of copyPatches(source, block.range, sheet, r0, c0, mode))
        cells.push(patch);
      for (const m of block.merges)
        merges.push({
          r1: m.r1 - block.range.r1 + r0,
          c1: m.c1 - block.range.c1 + c0,
          r2: m.r2 - block.range.r1 + r0,
          c2: m.c2 - block.range.c1 + c0,
        });
    }

  const ops = roomOps(sheet, range.r2, range.c2);
  if (move) {
    for (const patch of cells) {
      if (patch[1]?.f == null) continue;
      const { r, c } = unkey(patch[0]);
      const from = block.cells.get(
        key(r - r1 + block.range.r1, c - c1 + block.range.c1)
      );
      patch[1] = { ...patch[1], f: from.f };
    }
    ops.push({
      type: "cells",
      sheetId: block.sheetId,
      cells: [...block.cells].map(([k]) => [k, null]),
    });
  }
  ops.push(cellsOp(sheet, cells));
  if (mode === "all") {
    const same = move && block.sheetId === sheet.id;
    const kept = sheet.merges.filter(
      (m) => !overlaps(m, range) && !(same && overlaps(m, block.range))
    );
    if (merges.length || kept.length !== sheet.merges.length)
      ops.push({
        type: "merges",
        sheetId: sheet.id,
        merges: [...kept, ...merges],
      });
    if (block.rules?.length) {
      const gone = same ? [{ range: block.range }] : [];
      const added = repeatRules(block.rules, block.range, {
        ...block.range,
        r2: block.range.r1 + h * down - 1,
        c2: block.range.c1 + w * across - 1,
      }).map(({ rule, range: rg }) => {
        const dr = r1 - block.range.r1;
        const dc = c1 - block.range.c1;
        return {
          rule,
          range: {
            r1: rg.r1 + dr,
            r2: rg.r2 + dr,
            c1: rg.c1 + dc,
            c2: rg.c2 + dc,
          },
        };
      });
      ops.push(rulesOp(sheet, [...gone, ...added], block.sheetId !== sheet.id));
    }
  }
  if (mode === "all") {
    const places = [];
    for (let i = 0; i < down; i++)
      for (let j = 0; j < across; j++)
        places.push({ r: r1 + i * h, c: c1 + j * w });
    ops.push(...pasteMarksOps(sheet, block, places, move ? from : null));
  }
  return { range, op: batch(ops) };
}

/** Pintar formatação: repete o estilo do bloco por todo o intervalo. */
export function paintOp(sheet, range, block) {
  const h = block.range.r2 - block.range.r1 + 1;
  const w = block.range.c2 - block.range.c1 + 1;
  const list = [];
  forRange(range, (r, c) => {
    const from = block.cells.get(
      key(
        block.range.r1 + ((r - range.r1) % h),
        block.range.c1 + ((c - range.c1) % w)
      )
    );
    const cell = sheet.cells.get(key(r, c));
    if (cell || from?.s) list.push([key(r, c), { ...cell, s: from?.s }]);
  });
  return cellsOp(sheet, list);
}

// ---------------------------------------------------------------- classificar

/** Classifica as linhas do intervalo por uma coluna. Vazias ficam no fim. */
export function sortOp(sheet, range, col, asc, valueAt) {
  const rg = clampToUsed(sheet, range);
  if (rg.r2 <= rg.r1) return null;
  const rows = [];
  for (let r = rg.r1; r <= rg.r2; r++) rows.push({ r, v: valueAt(r, col) });
  const empty = (v) => v == null || v === "";
  rows.sort((a, b) => {
    if (empty(a.v) || empty(b.v))
      return Number(empty(a.v)) - Number(empty(b.v));
    const order =
      typeof a.v === "number" && typeof b.v === "number"
        ? a.v - b.v
        : String(a.v).localeCompare(String(b.v), "pt-BR", { numeric: true });
    return asc ? order : -order;
  });
  if (rows.every((row, i) => row.r === rg.r1 + i)) return null;
  const list = [];
  rows.forEach(({ r: from }, i) => {
    const to = rg.r1 + i;
    if (from === to) return;
    for (let c = rg.c1; c <= rg.c2; c++) {
      const cell = sheet.cells.get(key(from, c));
      if (!cell && !sheet.cells.get(key(to, c))) continue;
      list.push([
        key(to, c),
        cell?.f != null
          ? { ...cell, f: shiftFormula(cell.f, to - from, 0) }
          : cell || null,
      ]);
    }
  });
  // Notas e comentários seguem a linha deles
  const place = new Map(rows.map(({ r }, i) => [r, rg.r1 + i]));
  const marks = moveMarksOp(sheet, (r, c) =>
    place.has(r) && c >= rg.c1 && c <= rg.c2
      ? { r: place.get(r), c }
      : undefined
  );
  const cells = cellsOp(sheet, list);
  return marks ? batch([cells, marks]) : cells;
}

export const hasMergeIn = (sheet, range) =>
  sheet.merges.some((m) => overlaps(m, range));

// ---------------------------------------------------------------- navegar e localizar

/** Ctrl+seta: até o fim do bloco preenchido, ou até o próximo preenchido. */
export function dataEdge(sheet, r, c, dr, dc) {
  const has = (a, b) => isFilled(sheet.cells.get(key(a, b)));
  const inside = (a, b) => a >= 0 && b >= 0 && a < sheet.rows && b < sheet.cols;
  let a = r;
  let b = c;
  if (has(a, b) && inside(a + dr, b + dc) && has(a + dr, b + dc)) {
    while (inside(a + dr, b + dc) && has(a + dr, b + dc)) {
      a += dr;
      b += dc;
    }
    return visibleFrom(sheet, a, b, -dr);
  }
  while (inside(a + dr, b + dc)) {
    a += dr;
    b += dc;
    if (has(a, b)) break;
  }
  return visibleFrom(sheet, a, b, dr);
}

/** Linha filtrada: anda até a próxima que aparece; no fim, volta. */
function visibleFrom(sheet, r, c, dr) {
  const hidden = filteredRows(sheet);
  if (!hidden?.has(r)) return { r, c };
  const step = dr < 0 ? -1 : 1;
  for (const way of [step, -step]) {
    let to = r;
    while (hidden.has(to)) to += way;
    if (to >= 0 && to < sheet.rows) return { r: to, c };
  }
  return { r, c };
}

/** Célula vizinha, pulando a mesclagem inteira. */
export function neighbor(sheet, from, dr, dc) {
  let { r, c } = from;
  const m = mergeAt(sheet, r, c);
  if (m) {
    if (dr > 0) r = m.r2;
    if (dr < 0) r = m.r1;
    if (dc > 0) c = m.c2;
    if (dc < 0) c = m.c1;
  }
  r = Math.max(0, Math.min(sheet.rows - 1, r + dr));
  c = Math.max(0, Math.min(sheet.cols - 1, c + dc));
  ({ r, c } = visibleFrom(sheet, r, c, dr));
  const target = mergeAt(sheet, r, c);
  return target ? { r: target.r1, c: target.c1 } : { r, c };
}

const searchText = (cell) =>
  cell.f != null ? `=${toLocale(cell.f)}` : displayValue(cell.v, cell.s?.fmt);

/** Células que contêm o texto, na ordem de leitura. */
export function findCells(book, pages, query, matchCase) {
  if (!query) return [];
  const fold = (s) => (matchCase ? s : s.toLowerCase());
  const needle = fold(query);
  const hits = [];
  for (const si of pages) {
    const sheet = book.sheets[si];
    const mine = [];
    for (const [k, cell] of sheet.cells)
      if (isFilled(cell) && fold(searchText(cell)).includes(needle))
        mine.push({ si, ...unkey(k) });
    mine.sort((a, b) => a.r - b.r || a.c - b.c);
    hits.push(...mine);
  }
  return hits;
}

/** Próximo resultado depois da posição atual; volta ao começo no fim. */
export function nextHit(hits, cur) {
  const after = hits.find(
    (h) =>
      h.si > cur.si ||
      (h.si === cur.si && (h.r > cur.r || (h.r === cur.r && h.c > cur.c)))
  );
  return after || hits[0] || null;
}

export function replaceInCell(cell, query, replacement, matchCase) {
  const re = new RegExp(
    query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    matchCase ? "g" : "gi"
  );
  const swap = (s) => s.replace(re, () => replacement);
  if (cell.f != null)
    return { ...cell, v: null, f: fromLocale(swap(toLocale(cell.f))) };
  if (typeof cell.v === "string")
    return { ...withoutChipLink(cell), v: swap(cell.v) || null };
  // Número ou data: troca no que aparece ao editar e interpreta de novo
  return typedCell(cell, swap(editText(cell)));
}

/** Nome livre para a cópia de uma página. */
export function copyName(name, sheets) {
  const taken = new Set(sheets.map((s) => s.name.toLowerCase()));
  const base = `Cópia de ${name}`.slice(0, 94).trim();
  let out = base;
  for (let i = 2; taken.has(out.toLowerCase()); i++) out = `${base} ${i}`;
  return out;
}
