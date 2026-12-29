/**
 * Edição em conjunto da planilha (Yjs).
 *
 * Todos partem da mesma versão do arquivo (`base`) e a sala guarda só o que mudou:
 *   cells   "página|linha,coluna" → { v, f, link, x } | null
 *   styles  "página|linha,coluna" → estilo | null
 *   meta    páginas, nomes, tamanhos, mesclagens, congelamento, filtro, menus, gráficos,
 *           notas e comentários (cada resposta à parte: duas pessoas respondem juntas)
 *   rows:página e cols:página → a ordem dos números fixos das linhas e colunas
 * Linha e coluna são sempre o número fixo de `axes`, nunca a posição: se alguém insere
 * uma linha enquanto outra pessoa digita, cada valor continua na célula certa.
 * Conteúdo e estilo ficam separados: formatar não desfaz o que outra pessoa digitou.
 * Nada do que chega é aceito sem passar pela mesma limpeza da leitura do arquivo.
 */
import * as Y from "yjs";
import { editRefs } from "./formulas.js";
import { key, newSheet, sheetNameOk, unkey } from "./model.js";
import { Cells } from "./sheetsCells.logic.js";
import { toSpans } from "./sheetsFilter.logic.js";
import { GROUP_MS, HISTORY_MAX } from "./sheetsHistory.logic.js";
import {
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
} from "./sheetsSchema.logic.js";

const LOCAL = "sheets-local";
const UNDO = "sheets-undo";
/** Colar muito de uma vez sai em partes: o servidor aceita até 8 MB por envio. */
const CHUNK_BYTES = 1_500_000;
/** Página em que todas as linhas foram excluídas ao mesmo tempo por pessoas diferentes. */
const LAST_LINE = 2 ** 52;

const AXES = [
  ["rows", "rowH", "h"],
  ["cols", "colW", "w"],
];
const PROPS = ["name", "color", "gridlines", "hidden", "frozen"];

// ---------------- linhas e colunas
const axisCache = new WeakMap();
/** { ids: [número fixo por posição], at: Map(número → posição) } */
function axisOf(axis) {
  let found = axisCache.get(axis);
  if (!found) {
    const ids = [];
    for (const [a, b] of axis.ids) for (let id = a; id <= b; id++) ids.push(id);
    found = { ids, at: new Map(ids.map((id, i) => [id, i])) };
    axisCache.set(axis, found);
  }
  return found;
}
/**
 * Cada pessoa numera as linhas que inserir a partir de um ponto sorteado: duas
 * inserções ao mesmo tempo não recebem o mesmo número.
 */
const freshId = () => 2 ** 32 + Math.floor(Math.random() * 2 ** 51);
function axisFrom(list) {
  const ids = [];
  const seen = new Set();
  for (const id of list) {
    if (!Number.isSafeInteger(id) || id < 1 || seen.has(id)) continue;
    seen.add(id);
    const last = ids[ids.length - 1];
    if (last && last[1] + 1 === id) last[1] = id;
    else ids.push([id, id]);
  }
  if (!ids.length) ids.push([LAST_LINE, LAST_LINE]);
  return { ids, next: freshId() };
}

const lines = (book, sheetId) => ({
  rows: axisOf(book.axes[sheetId].rows),
  cols: axisOf(book.axes[sheetId].cols),
});
/** Posição → "linha,coluna" com números fixos. */
const idKey = (axes, r, c) => `${axes.rows.ids[r]},${axes.cols.ids[c]}`;
const split = (k) => {
  const { r, c } = unkey(k);
  return [r, c];
};

/** Onde foi parar a célula (r, c) da página depois de uma mudança; null se foi excluída. */
export function relocate(before, after, sheetId, { r, c }) {
  if (!before.axes[sheetId] || !after.axes[sheetId]) return null;
  const from = lines(before, sheetId);
  const to = lines(after, sheetId);
  const row = to.rows.at.get(from.rows.ids[r]);
  const col = to.cols.at.get(from.cols.ids[c]);
  return row == null || col == null ? null : { r: row, c: col };
}

/** Seleção com números fixos, para mostrar aos outros, e de volta. */
export function shareSelection(book, sheetId, active, range) {
  const { rows, cols } = lines(book, sheetId);
  return {
    sheet: sheetId,
    at: [rows.ids[active.r], cols.ids[active.c]],
    from: [rows.ids[range.r1], cols.ids[range.c1]],
    to: [rows.ids[range.r2], cols.ids[range.c2]],
  };
}
export function readSelection(book, cursor) {
  if (!cursor || !Object.hasOwn(book.axes, cursor.sheet ?? "")) return null;
  const { rows, cols } = lines(book, cursor.sheet);
  const place = (pair) => {
    const r = rows.at.get(pair?.[0]);
    const c = cols.at.get(pair?.[1]);
    return r == null || c == null ? null : { r, c };
  };
  const active = place(cursor.at);
  if (!active) return null;
  const a = place(cursor.from) || active;
  const b = place(cursor.to) || active;
  return {
    sheetId: cursor.sheet,
    active,
    range: {
      r1: Math.min(a.r, b.r),
      c1: Math.min(a.c, b.c),
      r2: Math.max(a.r, b.r),
      c2: Math.max(a.c, b.c),
    },
  };
}

// ---------------- fórmulas
/**
 * A fórmula é texto (A5). Junto vai o número fixo de cada ponta: se outra pessoa
 * inserir uma linha ao mesmo tempo, a referência é corrigida ao ler.
 * Cada referência: [página, linha a, coluna a, linha b, coluna b]; 0 = não se aplica.
 */
function refIds(book, sheetId, f) {
  const out = [];
  editRefs(f, (ref) => {
    const target =
      ref.sheet == null
        ? sheetId
        : book.sheets.find(
            (s) => s.name.toLowerCase() === ref.sheet.toLowerCase()
          )?.id;
    const entry = [target || 0, 0, 0, 0, 0];
    if (target) {
      const { rows, cols } = lines(book, target);
      [ref.a, ref.b].forEach((point, i) => {
        if (!point) return;
        entry[1 + i * 2] = (point.r != null && rows.ids[point.r]) || 0;
        entry[2 + i * 2] = (point.c != null && cols.ids[point.c]) || 0;
      });
    }
    out.push(entry);
    return false;
  });
  return out;
}

/** gone(id): nome e linhas de uma página excluída, para a referência continuar igual para todos. */
function fixRefs(f, x, book, sheetId, gone) {
  if (!Array.isArray(x) || !x.length) return f;
  let i = -1;
  return editRefs(f, (ref) => {
    i += 1;
    const entry = x[i];
    if (!Array.isArray(entry)) return false;
    const target = book.sheets.find((s) => s.id === entry[0]) || gone(entry[0]);
    if (!target) return false;
    let changed = false;
    if (ref.sheet != null && ref.sheet !== target.name) {
      ref.sheet = target.name;
      changed = true;
    } else if (ref.sheet == null && target.id !== sheetId) return false;
    const { rows, cols } = target.lines || lines(book, target.id);
    [ref.a, ref.b].forEach((point, end) => {
      if (!point) return;
      for (const [name, axis, id] of [
        ["r", rows, entry[1 + end * 2]],
        ["c", cols, entry[2 + end * 2]],
      ]) {
        if (point[name] == null || !id) continue;
        const now = axis.at.get(id);
        if (now === point[name]) continue;
        // Excluída por outra pessoa ao mesmo tempo. No intervalo a ponta fica onde estava
        if (now == null) {
          if (ref.b) continue;
          ref.invalid = true;
        } else point[name] = now;
        changed = true;
      }
    });
    return changed;
  });
}

// ---------------- o que vai para a sala
const same = (a, b) =>
  a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const plain = (v) =>
  v && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v;

/** Chaves em ordem: o mesmo gráfico montado por caminhos diferentes compara igual. */
const sorted = (o) =>
  Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));

const contentOf = (cell) =>
  !cell || (cell.v == null && cell.f == null && !cell.link) ? null : cell;
const sameContent = (a, b) => {
  const x = contentOf(a);
  const y = contentOf(b);
  if (!x || !y) return x === y;
  return x.f === y.f && x.link === y.link && same(x.v, y.v);
};
const packContent = (cell, book, sheetId) => {
  if (!contentOf(cell)) return null;
  const out = {};
  if (cell.v != null) out.v = plain(cell.v);
  if (cell.link) out.link = cell.link;
  if (cell.f != null) {
    out.f = cell.f;
    const x = refIds(book, sheetId, cell.f);
    if (x.length) out.x = x;
  }
  return out;
};

const propOf = (sheet, name) => {
  if (name === "gridlines") return sheet.gridlines !== false;
  if (name === "hidden") return Boolean(sheet.hidden);
  return sheet[name] ?? null;
};
const packChart = (chart, book, at) => {
  const { data } = chart;
  const { rows, cols } = lines(book, chart.sheetId);
  return {
    at,
    chart: plain(chart),
    x: data
      ? [
          rows.ids[data.r1],
          cols.ids[data.c1],
          rows.ids[data.r2],
          cols.ids[data.c2],
        ]
      : null,
  };
};
// ---------------- filtro e menus suspensos, com números fixos no lugar das posições
const rangeIds = ({ rows, cols }, rg) => [
  rows.ids[rg.r1],
  cols.ids[rg.c1],
  rows.ids[rg.r2],
  cols.ids[rg.c2],
];
/** Uma ponta excluída por outra pessoa ao mesmo tempo: o intervalo fica com a que restou. */
const placeRange = ({ rows, cols }, x) => {
  if (!Array.isArray(x)) return null;
  const [r1, c1, r2, c2] = x.map((id, i) => (i % 2 ? cols : rows).at.get(id));
  const rg = { r1: r1 ?? r2, c1: c1 ?? c2, r2: r2 ?? r1, c2: c2 ?? c1 };
  return rg.r1 == null || rg.c1 == null || rg.r1 > rg.r2 || rg.c1 > rg.c2
    ? null
    : rg;
};
const packFilter = (filter, axes) => {
  if (!filter) return null;
  const ids = [];
  for (const [a, b] of filter.hidden)
    for (let r = a; r <= b; r++) ids.push(axes.rows.ids[r]);
  return {
    x: rangeIds(axes, filter.range),
    columns: Object.entries(filter.columns).map(([c, rule]) => [
      axes.cols.ids[c],
      plain(rule),
    ]),
    hidden: axisFrom(ids.length ? ids : [LAST_LINE]).ids,
  };
};
const placeFilter = (entry, sheet, axes) => {
  // Sem a linha do cabeçalho não há filtro
  if (!entry || axes.rows.at.get(entry.x?.[0]) == null) return undefined;
  const range = placeRange(axes, entry.x);
  if (!range) return undefined;
  const columns = {};
  for (const [id, rule] of Array.isArray(entry.columns) ? entry.columns : []) {
    const c = axes.cols.at.get(id);
    if (c != null) columns[c] = rule;
  }
  const spans = (Array.isArray(entry.hidden) ? entry.hidden : [])
    .filter((span) => Array.isArray(span))
    .sort((a, b) => a[0] - b[0]);
  const isHidden = (id) => {
    let lo = 0;
    let hi = spans.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (id < spans[mid][0]) hi = mid - 1;
      else if (id > spans[mid][1]) lo = mid + 1;
      else return true;
    }
    return false;
  };
  const hidden = [];
  if (Object.keys(columns).length)
    for (let r = range.r1 + 1; r <= range.r2; r++)
      if (isHidden(axes.rows.ids[r])) hidden.push(r);
  return cleanFilter({ range, columns, hidden: toSpans(hidden) }, sheet, []);
};
const packRule = (rule, book, axes, at) => {
  const { ranges, source, ...rest } = plain(rule);
  return {
    at,
    rule: rest,
    x: ranges.map((rg) => rangeIds(axes, rg)),
    source,
    from:
      source && book.axes[source.sheetId]
        ? rangeIds(lines(book, source.sheetId), source)
        : null,
  };
};
const placeRule = ({ rule, x, source, from }, book, axes) => {
  const next = { ...rule, source };
  next.ranges = (Array.isArray(x) ? x : [])
    .map((ids) => placeRange(axes, ids))
    .filter(Boolean);
  if (source && from && book.axes[source.sheetId]) {
    const rg = placeRange(lines(book, source.sheetId), from);
    next.source = rg && { sheetId: source.sheetId, ...rg };
  }
  return next;
};
/** Comentários como gravações: texto, lugar, situação e cada resposta separados. */
const threadEntries = (id, sheet, axes) => {
  const out = new Map();
  for (const t of sheet.comments || []) {
    const { r, c, resolved, replies, ...entry } = t;
    const tail = `${id}:${t.id}`;
    out.set(`cm:${tail}`, entry);
    out.set(`cp:${tail}`, idKey(axes, r, c));
    out.set(`cs:${tail}`, resolved);
    for (const reply of replies) out.set(`cr:${tail}:${reply.id}`, reply);
  }
  return out;
};
const mergeEntries = (sheet, axes) =>
  new Map(
    sheet.merges.map((m) => [idKey(axes, m.r1, m.c1), idKey(axes, m.r2, m.c2)])
  );
const stillThere = (axes, at) => {
  const [row, col] = split(at);
  return axes.rows.at.has(row) && axes.cols.at.has(col);
};
const EMPTY = { merges: [], rowH: {}, colW: {}, cells: new Cells() };

/**
 * Diferença entre duas pastas de trabalho, como lista de gravações [mapa, chave, valor],
 * e edições das listas de linhas e colunas. Só o que mudou.
 * settled: o que a sala já resolve sozinha pelos números fixos (a referência que andou
 * porque entrou uma linha). Não é regravado, para não passar por cima de quem está
 * editando aquela fórmula ou aquele gráfico neste momento.
 */
function differences(before, after, settled = null) {
  const writes = [];
  const splices = [];
  const set = (map, k, value) => writes.push([map, k, value]);
  const oldSheets = new Map(before.sheets.map((s) => [s.id, s]));

  for (const sheet of after.sheets) {
    const { id } = sheet;
    const known = oldSheets.get(id);
    const old = known || EMPTY;
    if (known === sheet && before.axes[id] === after.axes[id]) {
      oldSheets.delete(id);
      continue;
    }
    const axes = lines(after, id);
    const oldAxes = known ? lines(before, id) : axes;
    if (!known) set("meta", `sheet:${id}`, true);
    for (const name of PROPS)
      if (!known || !same(propOf(known, name), propOf(sheet, name)))
        set("meta", `${name}:${id}`, plain(propOf(sheet, name)));

    for (const [axis, field, tag] of AXES) {
      const now = axes[axis];
      const was = known ? oldAxes[axis] : { ids: [], at: new Map() };
      if (now.ids !== was.ids) {
        let start = 0;
        const max = Math.min(now.ids.length, was.ids.length);
        while (start < max && now.ids[start] === was.ids[start]) start += 1;
        let end = 0;
        while (
          end < max - start &&
          now.ids[now.ids.length - 1 - end] ===
            was.ids[was.ids.length - 1 - end]
        )
          end += 1;
        const remove = was.ids.slice(start, was.ids.length - end);
        const add = now.ids.slice(start, now.ids.length - end);
        if (remove.length || add.length)
          splices.push({
            name: `${axis}:${id}`,
            remove,
            add,
            prev: now.ids[start - 1] ?? null,
            next: end ? now.ids[now.ids.length - end] : null,
          });
      }
      if (sheet[field] !== old[field]) {
        for (const [i, px] of Object.entries(sheet[field])) {
          const line = now.ids[i];
          if (!known || old[field][was.at.get(line)] !== px)
            set("meta", `${tag}:${id}:${line}`, px);
        }
        // Linha excluída não entra: se a exclusão for desfeita, o tamanho dela volta
        for (const i of Object.keys(old[field])) {
          const place = now.at.get(was.ids[i]);
          if (place != null && sheet[field][place] == null)
            set("meta", `${tag}:${id}:${was.ids[i]}`, null);
        }
      }
    }

    if (sheet.merges !== old.merges) {
      const now = mergeEntries(sheet, axes);
      const was = settled?.merges(id) || mergeEntries(old, oldAxes);
      for (const [k, end] of now)
        if (was.get(k) !== end) set("meta", `m:${id}:${k}`, end);
      for (const k of was.keys())
        if (!now.has(k)) set("meta", `m:${id}:${k}`, null);
    }

    if (
      sheet.filter !== old.filter &&
      !(sheet.filter && same(settled?.filter(id), sheet.filter))
    )
      set("meta", `filter:${id}`, packFilter(sheet.filter, axes));
    if (sheet.rules !== old.rules) {
      const was = new Map((old.rules || []).map((rule) => [rule.id, rule]));
      (sheet.rules || []).forEach((rule, i) => {
        const prev = was.get(rule.id);
        was.delete(rule.id);
        if (prev !== rule && !same(settled?.rule(id, rule.id), rule))
          set(
            "meta",
            `rule:${id}:${rule.id}`,
            packRule(rule, after, axes, settled?.ruleAt(id, rule.id) ?? i)
          );
      });
      for (const ruleId of was.keys())
        set("meta", `rule:${id}:${ruleId}`, null);
    }

    if (sheet.notes !== old.notes) {
      const now = new Map();
      for (const [k, text] of Object.entries(sheet.notes || {})) {
        const at = idKey(axes, ...split(k));
        now.set(at, text);
      }
      for (const [k, text] of Object.entries(old.notes || {})) {
        const at = idKey(oldAxes, ...split(k));
        if (now.get(at) === text) now.delete(at);
        // Linha excluída não entra: se a exclusão for desfeita, a nota volta
        else if (!now.has(at) && stillThere(axes, at))
          set("meta", `note:${id}:${at}`, null);
      }
      for (const [at, text] of now) set("meta", `note:${id}:${at}`, text);
    }
    if (sheet.comments !== old.comments) {
      const now = threadEntries(id, sheet, axes);
      const was = threadEntries(id, old, oldAxes);
      for (const [k, value] of now)
        if (!same(was.get(k), value)) set("meta", k, plain(value));
      for (const t of old.comments || []) {
        const tail = `${id}:${t.id}`;
        if (now.has(`cm:${tail}`)) {
          for (const { id: reply } of t.replies)
            if (!now.has(`cr:${tail}:${reply}`))
              set("meta", `cr:${tail}:${reply}`, null);
        } else if (stillThere(axes, was.get(`cp:${tail}`)))
          set("meta", `cm:${tail}`, null);
      }
    }

    const setCell = (k, cell, prev) => {
      if (cell === prev) return;
      const name = `${id}|${k}`;
      if (
        !sameContent(cell, prev) &&
        !(cell?.f != null && prev?.f != null && settled?.cell(name, cell))
      )
        set("cells", name, packContent(cell, after, id));
      if (!same(cell?.s, prev?.s)) set("styles", name, plain(cell?.s) ?? null);
    };
    const moved = AXES.some(([axis]) => axes[axis].ids !== oldAxes[axis].ids);
    if (sheet.cells !== old.cells) {
      if (!moved)
        for (const k of sheet.cells.changedFrom(old.cells)) {
          const [r, c] = split(k);
          setCell(idKey(axes, r, c), sheet.cells.get(k), old.cells.get(k));
        }
      else {
        for (const [k, cell] of sheet.cells) {
          const [r, c] = split(k);
          const row = oldAxes.rows.at.get(axes.rows.ids[r]);
          const col = oldAxes.cols.at.get(axes.cols.ids[c]);
          const prev =
            row == null || col == null
              ? undefined
              : old.cells.get(key(row, col));
          setCell(idKey(axes, r, c), cell, prev);
        }
        for (const [k, cell] of old.cells) {
          const [r, c] = split(k);
          const row = axes.rows.at.get(oldAxes.rows.ids[r]);
          const col = axes.cols.at.get(oldAxes.cols.ids[c]);
          if (row == null || col == null || sheet.cells.get(key(row, col)))
            continue;
          setCell(idKey(oldAxes, r, c), null, cell);
        }
      }
    }
    oldSheets.delete(id);
  }

  // Página excluída: só a marca some. O conteúdo fica, e desfazer a traz de volta inteira
  for (const id of oldSheets.keys()) set("meta", `sheet:${id}`, null);
  const order = after.sheets.map((s) => s.id);
  if (
    !same(
      order,
      before.sheets.map((s) => s.id)
    )
  )
    set("meta", "order", order);

  if (after.charts !== before.charts) {
    const old = new Map(before.charts.map((c) => [c.id, c]));
    after.charts.forEach((chart) => {
      const prev = old.get(chart.id);
      old.delete(chart.id);
      if (prev !== chart && !(prev && settled?.chart(chart)))
        set("meta", `chart:${chart.id}`, chart);
    });
    for (const [id, chart] of old)
      if (after.sheets.some((s) => s.id === chart.sheetId))
        set("meta", `chart:${id}`, null);
  }
  return { writes, splices };
}

/**
 * Pasta de trabalho compartilhada de uma sala.
 * onBook(book, { structural }): chegou alteração de outra pessoa, ou desfiz uma minha.
 */
export function createSharedBook({ ydoc, base, onBook = () => {} }) {
  const maps = {
    meta: ydoc.getMap("meta"),
    cells: ydoc.getMap("cells"),
    styles: ydoc.getMap("styles"),
  };
  const { meta } = maps;
  const listOf = (name) => ydoc.getArray(name);
  let book = null;

  const isReady = () => Array.isArray(meta.get("order"));

  const chartsOf = () => {
    const out = [];
    meta.forEach((entry, k) => {
      if (k.startsWith("chart:") && entry?.chart)
        out.push({ id: k.slice(6), ...entry });
    });
    return out.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  };

  /** Tira e põe linhas pelo número fixo: a posição pode ter mudado. */
  const spliceLines = ({ name, remove, add, prev, next }) => {
    const list = listOf(name);
    let ids = list.toArray();
    if (!ids.length && prev === LAST_LINE) list.push([LAST_LINE]);
    if (remove.length) {
      const out = new Set(remove);
      for (let end = ids.length; end > 0; end--) {
        if (!out.has(ids[end - 1])) continue;
        let start = end - 1;
        while (start > 0 && out.has(ids[start - 1])) start -= 1;
        list.delete(start, end - start);
        end = start + 1;
      }
    }
    ids = list.toArray();
    const known = new Set(ids);
    const fresh = add.filter((id) => !known.has(id));
    if (!fresh.length) return;
    const before = prev == null ? -1 : ids.indexOf(prev);
    const after = next == null ? -1 : ids.indexOf(next);
    let at = ids.length;
    if (before >= 0) at = before + 1;
    else if (after >= 0) at = after;
    else if (prev == null) at = 0;
    list.insert(at, fresh);
  };

  /**
   * Grava na sala, dividido para nenhum envio passar do que o servidor aceita.
   * Devolve o que precisa para desfazer: [mapa, chave, antes, depois].
   */
  const commit = ({ writes, splices }, origin, target) => {
    const done = { writes: [], splices };
    let i = 0;
    let first = true;
    while (first || i < writes.length) {
      const start = first;
      first = false;
      ydoc.transact(() => {
        if (start) splices.forEach(spliceLines);
        let bytes = 0;
        for (; i < writes.length && bytes < CHUNK_BYTES; i++) {
          const [map, k, raw] = writes[i];
          let value = raw;
          if (target && value && k.startsWith("chart:")) {
            const charts = chartsOf();
            const at =
              meta.get(k)?.at ?? (charts[charts.length - 1]?.at ?? 0) + 1;
            value = packChart(value, target, at);
          }
          const prev = maps[map].get(k);
          if (value === null && prev === undefined && map === "meta") continue;
          if (value === undefined) maps[map].delete(k);
          else maps[map].set(k, value);
          done.writes.push([map, k, prev, value]);
          bytes += k.length + 30 + (value ? JSON.stringify(value).length : 4);
        }
      }, origin);
    }
    return done;
  };

  /** Primeiro a entrar: leva para a sala o que não é célula (as células vêm da base). */
  const seed = () => {
    const bare = {
      ...base,
      sheets: base.sheets.map((s) => ({ ...s, cells: new Cells() })),
    };
    const changes = differences({ sheets: [], charts: [], axes: {} }, bare);
    ydoc.isSeeding = true;
    commit(changes, "sheets-seed", bare);
    ydoc.isSeeding = false;
  };

  // ---------------- da sala para a pasta de trabalho
  /** Gráfico com o intervalo de dados onde ele está agora. */
  const placeChart = ({ chart, x }, target) => {
    if (!chart.data || !Array.isArray(x)) return chart;
    const { rows, cols } = lines(target, chart.sheetId);
    const data = {
      r1: rows.at.get(x[0]),
      c1: cols.at.get(x[1]),
      r2: rows.at.get(x[2]),
      c2: cols.at.get(x[3]),
    };
    return Object.values(data).every((v) => v != null)
      ? { ...chart, data }
      : chart;
  };
  /** Menus suspensos de uma página, na ordem em que foram criados. */
  const rulesOf = (sheet, target) => {
    const axes = lines(target, sheet.id);
    const prefix = `rule:${sheet.id}:`;
    const found = [];
    meta.forEach((entry, k) => {
      if (entry?.rule && k.startsWith(prefix)) found.push({ k, ...entry });
    });
    if (!found.length) return undefined;
    found.sort((a, b) => a.at - b.at || (a.k < b.k ? -1 : 1));
    return cleanRules(
      found
        .map((entry) => placeRule(entry, target, axes))
        .filter((rule) => rule.ranges.length),
      sheet,
      []
    );
  };
  const readFrame = () => {
    const listed = (
      isReady() ? meta.get("order") : base.sheets.map((s) => s.id)
    ).filter(isId);
    const alive = [];
    meta.forEach((value, k) => {
      if (k.startsWith("sheet:") && value) alive.push(k.slice(6));
    });
    // Duas pessoas criaram páginas ao mesmo tempo: a que ficou fora da ordem vai ao fim
    let ids = [
      ...new Set([
        ...listed.filter((id) => alive.includes(id)),
        ...alive.filter((id) => isId(id) && !listed.includes(id)).sort(),
      ]),
    ];
    // Cada uma excluiu uma página diferente e não sobrou nenhuma: a última fica
    if (!ids.length) ids = listed.slice(-1);

    const axes = {};
    const sheets = [];
    for (const id of ids) {
      axes[id] = {
        rows: axisFrom(listOf(`rows:${id}`).toArray()),
        cols: axisFrom(listOf(`cols:${id}`).toArray()),
      };
      const count = {
        rows: axisOf(axes[id].rows).ids.length,
        cols: axisOf(axes[id].cols).ids.length,
      };
      let name = String(meta.get(`name:${id}`) || "Página").slice(0, 100);
      for (let n = 2; !sheetNameOk(name, sheets); n++)
        name = `${String(meta.get(`name:${id}`) || "Página").slice(
          0,
          90
        )} (${n})`;
      const hidden = Boolean(meta.get(`hidden:${id}`));
      sheets.push(
        newSheet(name, {
          id,
          ...count,
          color: cleanSheetColor(meta.get(`color:${id}`), []),
          gridlines: meta.get(`gridlines:${id}`) !== false,
          frozen: cleanFrozen(meta.get(`frozen:${id}`), count, []),
          ...(hidden ? { hidden } : {}),
        })
      );
    }
    if (sheets.every((s) => s.hidden)) delete sheets[0].hidden;

    const next = { sheets, charts: [], axes };
    const byId = new Map(sheets.map((s) => [s.id, s]));
    const merges = new Map(sheets.map((s) => [s.id, []]));
    const notes = new Map(sheets.map((s) => [s.id, {}]));
    const threads = new Map(sheets.map((s) => [s.id, []]));
    const replies = new Map();
    meta.forEach((value, k) => {
      if (value == null) return;
      const [tag, id, at] = k.split(":");
      const sheet = at && byId.get(id);
      if (!sheet) return;
      const { rows, cols } = lines(next, id);
      const size = AXES.find(([, , t]) => t === tag);
      if (size) {
        const i = (size[0] === "rows" ? rows : cols).at.get(Number(at));
        if (i != null) sheet[size[1]][i] = value;
      } else if (tag === "m") {
        const [r1, c1] = split(at);
        const [r2, c2] = split(String(value));
        merges.get(id).push({
          r1: rows.at.get(r1),
          c1: cols.at.get(c1),
          r2: rows.at.get(r2),
          c2: cols.at.get(c2),
        });
      } else if (tag === "note") {
        const [r, c] = split(at);
        if (rows.at.has(r) && cols.at.has(c))
          notes.get(id)[key(rows.at.get(r), cols.at.get(c))] = value;
      } else if (tag === "cm") {
        const [r, c] = split(String(meta.get(`cp:${id}:${at}`)));
        if (rows.at.has(r) && cols.at.has(c))
          threads.get(id).push({
            ...value,
            id: at,
            r: rows.at.get(r),
            c: cols.at.get(c),
            resolved: meta.get(`cs:${id}:${at}`) === true,
          });
      } else if (tag === "cr") {
        const thread = `${id}:${at}`;
        if (!replies.has(thread)) replies.set(thread, []);
        replies.get(thread).push(value);
      }
    });
    for (const sheet of sheets) {
      sheet.rowH = cleanSizes(sheet.rowH, sheet.rows, []);
      sheet.colW = cleanSizes(sheet.colW, sheet.cols, []);
      sheet.merges = cleanMerges(
        merges.get(sheet.id).sort((a, b) => a.r1 - b.r1 || a.c1 - b.c1),
        sheet,
        []
      );
      const filter = placeFilter(
        meta.get(`filter:${sheet.id}`),
        sheet,
        lines(next, sheet.id)
      );
      if (filter) sheet.filter = filter;
      const rules = rulesOf(sheet, next);
      if (rules) sheet.rules = rules;
      const texts = cleanNotes(notes.get(sheet.id), sheet, []);
      if (texts) sheet.notes = texts;
      const comments = cleanComments(
        threads.get(sheet.id).map((t) => ({
          ...t,
          replies: replies.get(`${sheet.id}:${t.id}`) || [],
        })),
        sheet,
        []
      );
      if (comments) sheet.comments = comments;
    }
    for (const entry of chartsOf()) {
      if (!byId.has(entry.chart.sheetId)) continue;
      const clean = cleanChart(placeChart(entry, next), sheets, []);
      if (clean) next.charts.push(clean);
    }
    return next;
  };

  const baseCells = new Map();
  for (const sheet of base.sheets) {
    const axes = lines(base, sheet.id);
    const cells = new Map();
    for (const [k, cell] of sheet.cells) {
      const [r, c] = split(k);
      cells.set(idKey(axes, r, c), cell);
    }
    baseCells.set(sheet.id, cells);
  }

  const ghosts = new Map();
  const gone = (id) => {
    if (!isId(id) || !meta.has(`name:${id}`)) return null;
    if (!ghosts.has(id))
      ghosts.set(id, {
        id,
        name: String(meta.get(`name:${id}`)),
        lines: {
          rows: axisOf(axisFrom(listOf(`rows:${id}`).toArray())),
          cols: axisOf(axisFrom(listOf(`cols:${id}`).toArray())),
        },
      });
    return ghosts.get(id);
  };

  // Fórmula que está no arquivo: as referências são as da versão de origem
  const baseRefs = new WeakMap();
  const formulaOf = (sheetId, k) => {
    const name = `${sheetId}|${k}`;
    if (maps.cells.has(name)) return maps.cells.get(name);
    const cell = baseCells.get(sheetId)?.get(k);
    if (cell?.f == null) return cell;
    if (!baseRefs.has(cell))
      baseRefs.set(cell, { f: cell.f, x: refIds(base, sheetId, cell.f) });
    return baseRefs.get(cell);
  };

  /** Conteúdo e estilo atuais de uma célula: o da sala ou, se ninguém mexeu, o da base. */
  const readCell = (target, sheetId, k) => {
    const name = `${sheetId}|${k}`;
    const from = baseCells.get(sheetId)?.get(k);
    const changed = maps.cells.has(name);
    const painted = maps.styles.has(name);
    if (!changed && !painted) {
      if (from?.f == null) return from || null;
      const { f, x } = formulaOf(sheetId, k);
      const now = fixRefs(f, x, target, sheetId, gone);
      return now === from.f ? from : { ...from, f: now };
    }
    const content = changed ? maps.cells.get(name) : from;
    const raw = {
      v: content?.v ?? null,
      f: content?.f,
      link: content?.link,
      s: painted ? maps.styles.get(name) : from?.s,
    };
    const cell = cleanCell(raw, []);
    if (cell?.f != null)
      cell.f = fixRefs(cell.f, formulaOf(sheetId, k)?.x, target, sheetId, gone);
    return cell;
  };

  const readAll = () => {
    ghosts.clear();
    const next = readFrame();
    const names = new Map(next.sheets.map((s) => [s.id, new Set()]));
    for (const [id, set] of names)
      for (const k of baseCells.get(id)?.keys() || []) set.add(k);
    for (const map of [maps.cells, maps.styles])
      map.forEach((_, name) => {
        const bar = name.indexOf("|");
        names.get(name.slice(0, bar))?.add(name.slice(bar + 1));
      });
    next.sheets = next.sheets.map((sheet) => {
      const { rows, cols } = lines(next, sheet.id);
      const list = [];
      for (const k of names.get(sheet.id)) {
        const [rowId, colId] = split(k);
        const r = rows.at.get(rowId);
        const c = cols.at.get(colId);
        if (r == null || c == null) continue;
        const cell = readCell(next, sheet.id, k);
        if (cell) list.push([key(r, c), cell]);
      }
      return { ...sheet, cells: Cells.from(list) };
    });
    return next;
  };

  /** Só células mudaram: troca as que mudaram, sem reler o resto. */
  const readChanged = (changed) => {
    const bySheet = new Map();
    for (const name of changed) {
      const bar = name.indexOf("|");
      const id = name.slice(0, bar);
      if (!book.axes[id]) continue;
      const { rows, cols } = lines(book, id);
      const k = name.slice(bar + 1);
      const [rowId, colId] = split(k);
      const r = rows.at.get(rowId);
      const c = cols.at.get(colId);
      if (r == null || c == null) continue;
      if (!bySheet.has(id)) bySheet.set(id, []);
      bySheet.get(id).push([key(r, c), readCell(book, id, k)]);
    }
    return {
      ...book,
      sheets: book.sheets.map((s) =>
        bySheet.has(s.id) ? { ...s, cells: s.cells.with(bySheet.get(s.id)) } : s
      ),
    };
  };

  const settledIn = (target) => ({
    cell: (name, cell) => {
      const bar = name.indexOf("|");
      const id = name.slice(0, bar);
      const raw = formulaOf(id, name.slice(bar + 1));
      return (
        raw?.f != null &&
        fixRefs(raw.f, raw.x, target, id, gone) === cell.f &&
        sameContent({ ...raw, f: cell.f }, cell)
      );
    },
    chart: (chart) => {
      const entry = meta.get(`chart:${chart.id}`);
      return (
        Boolean(entry?.chart) &&
        same(sorted(placeChart(entry, target)), sorted(chart))
      );
    },
    filter: (id) =>
      placeFilter(
        meta.get(`filter:${id}`),
        target.sheets.find((s) => s.id === id),
        lines(target, id)
      ),
    rule: (id, ruleId) => {
      const entry = meta.get(`rule:${id}:${ruleId}`);
      const sheet = target.sheets.find((s) => s.id === id);
      return (
        entry &&
        cleanRules(
          [placeRule(entry, target, lines(target, id))],
          sheet,
          []
        )?.[0]
      );
    },
    ruleAt: (id, ruleId) => {
      const entry = meta.get(`rule:${id}:${ruleId}`);
      if (entry) return entry.at;
      let last = -1;
      meta.forEach((value, k) => {
        if (value && k.startsWith(`rule:${id}:`))
          last = Math.max(last, value.at);
      });
      return last + 1;
    },
    merges: (id) => {
      const out = new Map();
      const prefix = `m:${id}:`;
      meta.forEach((end, k) => {
        if (end && k.startsWith(prefix)) out.set(k.slice(prefix.length), end);
      });
      return out;
    },
  });
  /**
   * O que a leitura corrigiu (nome repetido por duas pessoas, página que ficou visível
   * por ser a última) passa a valer na sala junto com a próxima alteração.
   */
  const settle = (next, { writes }) => {
    const seen = new Set(writes.map(([map, k]) => map === "meta" && k));
    const add = (k, value) => {
      if (!seen.has(k) && !same(meta.get(k), value))
        writes.push(["meta", k, value]);
    };
    for (const sheet of next.sheets) {
      add(`sheet:${sheet.id}`, true);
      for (const name of PROPS)
        add(`${name}:${sheet.id}`, plain(propOf(sheet, name)));
    }
    add(
      "order",
      next.sheets.map((s) => s.id)
    );
  };

  const onTransaction = (tr) => {
    if (!book || tr.origin === LOCAL || !tr.changed.size) return;
    const keys = new Set();
    let frame = false; // tamanhos, mesclagens, gráficos…
    let structural = false; // linhas, colunas ou páginas: posições e fórmulas mudam
    for (const [type, names] of tr.changed) {
      if (type === maps.cells || type === maps.styles)
        names.forEach((name) => name != null && keys.add(name));
      else if (type === meta) {
        frame = true;
        for (const name of names)
          if (/^(order$|sheet:|name:)/.test(name)) structural = true;
      } else structural = true;
    }
    if (structural) book = readAll();
    else {
      if (frame) {
        const next = readFrame();
        next.sheets = next.sheets.map((s, n) => ({
          ...s,
          cells: book.sheets[n].cells,
        }));
        book = next;
      }
      if (keys.size) book = readChanged(keys);
    }
    onBook(book, { structural });
  };
  ydoc.on("afterTransaction", onTransaction);

  // ---------------- desfazer: só o que eu fiz, e só onde ninguém mexeu depois
  const stacks = { undo: [], redo: [] };
  let last = { group: null, at: 0 };
  const push = (direction, step) => {
    const stack = stacks[direction];
    stack.push(step);
    if (stack.length > HISTORY_MAX) stack.shift();
  };
  /** Junta ao passo anterior: vale o "antes" do primeiro e o "depois" do último. */
  const join = (step, more) => {
    const all = new Map(step.writes.map((w) => [`${w[0]}|${w[1]}`, w]));
    for (const [map, k, prev, value] of more.writes) {
      const old = all.get(`${map}|${k}`);
      all.set(`${map}|${k}`, [map, k, old ? old[2] : prev, value]);
    }
    step.writes = [...all.values()];
    step.splices = [...step.splices, ...more.splices];
  };

  return {
    isReady,
    seed,
    /** Lê a sala pela primeira vez. */
    open: () => {
      book = readAll();
      return book;
    },
    /** Alteração minha, já aplicada: `next` veio de applyOperation sobre a atual. */
    write: (next, { group = null, sheetId = null } = {}) => {
      const now = Date.now();
      const joins =
        group != null && group === last.group && now - last.at <= GROUP_MS;
      last = { group, at: now };
      ghosts.clear();
      const changes = differences(book, next, settledIn(next));
      settle(next, changes);
      book = next;
      const done = commit(changes, LOCAL, next);
      const top = stacks.undo[stacks.undo.length - 1];
      if (joins && top) join(top, done);
      else push("undo", { ...done, sheetId });
      stacks.redo.length = 0;
    },
    canUndo: () => stacks.undo.length > 0,
    canRedo: () => stacks.redo.length > 0,
    /** Devolve a página em que o passo aconteceu, ou null se não havia o que desfazer. */
    travel: (direction) => {
      last = { group: null, at: 0 };
      const step = stacks[direction].pop();
      if (!step) return null;
      const back = {
        writes: step.writes
          .filter(([map, k, , value]) => same(maps[map].get(k), value))
          .map(([map, k, prev]) => [map, k, prev]),
        splices: [...step.splices]
          .reverse()
          .map(({ remove, add, ...rest }) => ({
            ...rest,
            remove: add,
            add: remove,
          })),
      };
      const done = commit(back, UNDO);
      push(direction === "undo" ? "redo" : "undo", {
        ...done,
        sheetId: step.sheetId,
      });
      return { sheetId: step.sheetId };
    },
    destroy: () => {
      ydoc.off("afterTransaction", onTransaction);
    },
  };
}
