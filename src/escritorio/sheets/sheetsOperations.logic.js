/**
 * Única porta para alterar a pasta de trabalho.
 * applyOperation(book, op) valida, aplica e devolve { book, inverse }.
 * Aplicar `inverse` volta exatamente ao conteúdo anterior, e o inverse dele refaz.
 * A pasta recebida nunca é alterada. book = { sheets, charts, axes }.
 *
 * Operações:
 *   cells       { sheetId, cells: [["linha,coluna", célula | null]] }   valor, fórmula, estilo e link
 *   lines       { sheetId, dim: "row" | "col", at, count }              count < 0 exclui
 *   sizes       { sheetId, dim, sizes: [[posição, px | null]] }         0 oculta; null volta ao padrão
 *   sheetProps  { sheetId, props: { color, gridlines, hidden, frozen, filter, rules, notes, comments } }
 *   merges      { sheetId, merges, cells }                              cells: valores apagados ao mesclar
 *   addSheet    { sheet, index }      removeSheet { sheetId }
 *   moveSheet   { sheetId, index }    renameSheet { sheetId, name }
 *   chart       { id, chart | null }                                    cria, altera ou exclui
 *   batch       { ops }                                                 várias viram um passo só
 */
import { renameSheetInFormula } from "./formulas.js";
import {
  forRange,
  insertDelete,
  key,
  overlaps,
  sheetNameOk,
  unkey,
} from "./model.js";
import { Cells } from "./sheetsCells.logic.js";
import { newAxes, shiftAxis } from "./sheetsAxes.logic.js";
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

export class SheetsOperationError extends Error {
  constructor(message) {
    super(message);
    this.name = "SheetsOperationError";
  }
}
const refuse = (message) => {
  throw new SheetsOperationError(message);
};
/** Roda a limpeza e recusa a operação no primeiro problema. */
const strict = (fn) => {
  const issues = [];
  const out = fn(issues);
  if (issues.length) refuse(`Alteração recusada: ${issues[0]}.`);
  return out;
};

/** Células preenchidas ou formatadas na pasta inteira. */
export const countCells = (book) =>
  book.sheets.reduce((sum, sheet) => sum + sheet.cells.size, 0);

const indexOfSheet = (book, id) => {
  const i = book.sheets.findIndex((s) => s.id === id);
  return i < 0 ? refuse("A página não existe mais.") : i;
};
const withSheet = (book, i, sheet) => ({
  ...book,
  sheets: book.sheets.map((s, j) => (j === i ? sheet : s)),
});
const sizeField = (dim) => {
  if (dim === "row") return "rowH";
  if (dim === "col") return "colW";
  return refuse("Direção inválida.");
};
const checkGrowth = (before, after, ctx) => {
  if (ctx.restoring) return;
  const total = countCells(after);
  if (total > LIMITS.maxCells && total > countCells(before))
    refuse(
      `A planilha chegou ao limite de ${LIMITS.maxCells.toLocaleString(
        "pt-BR"
      )} células preenchidas.`
    );
};

/** Troca células e guarda o que havia antes em cada uma. */
function replaceCells(sheet, list) {
  const next = new Map(list);
  const before = [...next.keys()].map((k) => [k, sheet.cells.get(k) ?? null]);
  return { sheet: { ...sheet, cells: sheet.cells.with(next) }, before };
}

function cleanCellList(sheet, list, ctx) {
  if (!Array.isArray(list)) refuse("Lista de células inválida.");
  if (ctx.restoring) return list;
  return strict((issues) =>
    list.map(([k, cell]) => {
      if (typeof k !== "string" || !parseKey(k, sheet))
        issues.push("célula fora da página");
      return [k, cleanCell(cell, issues)];
    })
  );
}

const APPLY = {
  cells(book, op, ctx) {
    const i = indexOfSheet(book, op.sheetId);
    const list = cleanCellList(book.sheets[i], op.cells, ctx);
    const { sheet, before } = replaceCells(book.sheets[i], list);
    const next = withSheet(book, i, sheet);
    checkGrowth(book, next, ctx);
    return { book: next, inverse: { ...op, cells: before } };
  },

  lines(book, op) {
    const { sheetId, dim, at, count, restore } = op;
    const i = indexOfSheet(book, sheetId);
    const old = book.sheets[i];
    const field = sizeField(dim);
    const axisName = dim === "row" ? "rows" : "cols";
    const total = old[axisName];
    if (!Number.isInteger(at) || !Number.isInteger(count) || !count || at < 0)
      refuse("Posição inválida.");
    if (count > 0 && at > total) refuse("Posição fora da página.");
    if (count > 0 && total + count > LIMITS[axisName])
      refuse(
        `A página aceita até ${LIMITS[axisName].toLocaleString("pt-BR")} ${
          dim === "row" ? "linhas" : "colunas"
        }.`
      );
    if (count < 0 && at - count > total) refuse("Posição fora da página.");
    if (count < 0 && total + count < 1)
      refuse(
        `A página precisa ter ao menos uma ${
          dim === "row" ? "linha" : "coluna"
        }.`
      );

    let next = insertDelete(book, i, dim, at, count);
    next.axes = {
      ...book.axes,
      [sheetId]: {
        ...book.axes[sheetId],
        [axisName]: shiftAxis(book.axes[sheetId][axisName], at, count),
      },
    };

    // O que a operação contrária sozinha não traria de volta: células excluídas,
    // fórmulas reescritas, mesclas, tamanhos, congelamento, gráficos e identidade.
    const cells = {};
    const keep = (id, k, cell) => {
      cells[id] ??= [];
      cells[id].push([k, cell]);
    };
    book.sheets.forEach((sheet, j) => {
      const after = next.sheets[j].cells;
      if (after === sheet.cells) return;
      for (const [k, cell] of sheet.cells) {
        if (j !== i) {
          if (after.get(k) !== cell) keep(sheet.id, k, cell);
          continue;
        }
        const pos = unkey(k);
        const p = dim === "row" ? pos.r : pos.c;
        const gone = count < 0 && p >= at && p < at - count;
        const to = p >= at ? p + count : p;
        const moved = dim === "row" ? key(to, pos.c) : key(pos.r, to);
        if (gone || after.get(moved) !== cell) keep(sheet.id, k, cell);
      }
    });
    const inverse = {
      type: "lines",
      sheetId,
      dim,
      at,
      count: -count,
      restore: {
        cells,
        sheet: {
          [axisName]: total,
          [field]: old[field],
          merges: old.merges,
          frozen: old.frozen,
          ...(old.filter ? { filter: old.filter } : {}),
          ...(old.notes ? { notes: old.notes } : {}),
          ...(old.comments ? { comments: old.comments } : {}),
        },
        // Menus suspensos de qualquer página: a origem das opções também anda
        rules: book.sheets
          .filter((s, j) => s.rules !== next.sheets[j].rules)
          .map((s) => [s.id, s.rules]),
        axis: book.axes[sheetId][axisName],
        chartData: book.charts
          .filter((c) => c.sheetId === sheetId)
          .map((c) => [c.id, c.data]),
      },
    };

    if (restore) {
      const data = new Map(restore.chartData);
      const rules = new Map(restore.rules);
      next = {
        ...next,
        sheets: next.sheets.map((sheet, j) => {
          const list = restore.cells[sheet.id];
          let out = list ? replaceCells(sheet, list).sheet : sheet;
          if (rules.has(sheet.id)) {
            out = { ...out, rules: rules.get(sheet.id) };
            if (!out.rules) delete out.rules;
          }
          return j === i ? { ...out, ...restore.sheet } : out;
        }),
        charts: next.charts.map((c) =>
          data.has(c.id) && data.get(c.id) !== c.data
            ? { ...c, data: data.get(c.id) }
            : c
        ),
        axes: {
          ...next.axes,
          [sheetId]: { ...next.axes[sheetId], [axisName]: restore.axis },
        },
      };
    }
    return { book: next, inverse };
  },

  sizes(book, op) {
    const i = indexOfSheet(book, op.sheetId);
    const sheet = book.sheets[i];
    const field = sizeField(op.dim);
    const total = op.dim === "row" ? sheet.rows : sheet.cols;
    if (!Array.isArray(op.sizes)) refuse("Tamanhos inválidos.");
    const next = { ...sheet[field] };
    const before = new Map();
    for (const [index, px] of op.sizes) {
      if (px != null || !Number.isInteger(index) || index < 0 || index >= total)
        strict((issues) => cleanSizes({ [index]: px }, total, issues));
      if (!before.has(index)) before.set(index, sheet[field][index] ?? null);
      if (px == null) delete next[index];
      else next[index] = px;
    }
    return {
      book: withSheet(book, i, { ...sheet, [field]: next }),
      inverse: { ...op, sizes: [...before] },
    };
  },

  sheetProps(book, op, ctx) {
    const i = indexOfSheet(book, op.sheetId);
    const sheet = book.sheets[i];
    const props = {};
    const before = {};
    for (const [name, value] of Object.entries(op.props || {})) {
      if (ctx.restoring) props[name] = value;
      else if (name === "frozen")
        props.frozen = strict((issues) => cleanFrozen(value, sheet, issues));
      else if (name === "color")
        props.color = strict((issues) => cleanSheetColor(value, issues));
      else if (name === "filter")
        props.filter = strict((issues) => cleanFilter(value, sheet, issues));
      else if (name === "rules")
        props.rules = strict((issues) =>
          cleanRules(value?.length ? value : null, sheet, issues)
        );
      else if (name === "notes")
        props.notes = strict((issues) => cleanNotes(value, sheet, issues));
      else if (name === "comments")
        props.comments = strict((issues) =>
          cleanComments(value, sheet, issues)
        );
      else if (name === "gridlines") props.gridlines = Boolean(value);
      else if (name === "hidden") {
        const others = book.sheets.some((s, j) => j !== i && !s.hidden);
        if (value && !others)
          refuse("É preciso deixar ao menos uma página visível.");
        props.hidden = Boolean(value);
      } else refuse("Propriedade de página desconhecida.");
      before[name] = sheet[name];
    }
    const next = { ...sheet, ...props };
    // Ao desfazer: a propriedade que não existia volta a não existir
    for (const name of Object.keys(props))
      if (props[name] === undefined) delete next[name];
    return {
      book: withSheet(book, i, next),
      inverse: { ...op, props: before },
    };
  },

  merges(book, op, ctx) {
    const i = indexOfSheet(book, op.sheetId);
    const old = book.sheets[i];
    const merges = strict((issues) => cleanMerges(op.merges, old, issues));
    const list = cleanCellList(old, op.cells || [], ctx);
    const { sheet, before } = replaceCells(old, list);
    return {
      book: withSheet(book, i, { ...sheet, merges }),
      inverse: { ...op, merges: old.merges, cells: before },
    };
  },

  addSheet(book, op, ctx) {
    const { sheet } = op;
    const index = op.index ?? book.sheets.length;
    if (!Number.isInteger(index) || index < 0 || index > book.sheets.length)
      refuse("Posição inválida.");
    if (!ctx.restoring) {
      if (book.sheets.length >= LIMITS.sheets)
        refuse(`A planilha aceita até ${LIMITS.sheets} páginas.`);
      checkNewSheet(book, sheet);
    }
    const sheets = [...book.sheets];
    sheets.splice(index, 0, sheet);
    const charts = [...book.charts];
    for (const { at, chart } of op.charts || []) charts.splice(at, 0, chart);
    const next = {
      ...book,
      sheets,
      charts,
      axes: { ...book.axes, [sheet.id]: op.axes || newAxes(sheet) },
    };
    checkGrowth(book, next, ctx);
    return { book: next, inverse: { type: "removeSheet", sheetId: sheet.id } };
  },

  removeSheet(book, op, ctx) {
    const index = indexOfSheet(book, op.sheetId);
    const sheet = book.sheets[index];
    const others = book.sheets.filter((s) => s !== sheet);
    if (!others.length || (!ctx.restoring && others.every((s) => s.hidden)))
      refuse("É preciso deixar ao menos uma página visível.");
    const charts = book.charts
      .map((chart, at) => ({ at, chart }))
      .filter(({ chart }) => chart.sheetId === sheet.id);
    const { [sheet.id]: axes, ...rest } = book.axes;
    return {
      book: {
        ...book,
        sheets: others,
        charts: book.charts.filter((c) => c.sheetId !== sheet.id),
        axes: rest,
      },
      inverse: { type: "addSheet", sheet, index, axes, charts },
    };
  },

  moveSheet(book, op) {
    const from = indexOfSheet(book, op.sheetId);
    if (
      !Number.isInteger(op.index) ||
      op.index < 0 ||
      op.index >= book.sheets.length
    )
      refuse("Posição inválida.");
    const sheets = [...book.sheets];
    sheets.splice(op.index, 0, ...sheets.splice(from, 1));
    return { book: { ...book, sheets }, inverse: { ...op, index: from } };
  },

  renameSheet(book, op) {
    const i = indexOfSheet(book, op.sheetId);
    const old = book.sheets[i].name;
    const name = String(op.name ?? "").trim();
    if (!sheetNameOk(name, book.sheets, op.sheetId))
      refuse("Nome inválido ou já usado por outra página.");
    const cells = {};
    const sheets = book.sheets.map((sheet, j) => {
      let list = op.restore?.[sheet.id];
      if (!op.restore) {
        list = [];
        for (const [k, cell] of sheet.cells) {
          const f = cell.f && renameSheetInFormula(cell.f, old, name);
          if (f !== cell.f) list.push([k, { ...cell, f }]);
        }
      }
      let out = sheet;
      if (list?.length) {
        const changed = replaceCells(sheet, list);
        cells[sheet.id] = changed.before;
        out = changed.sheet;
      }
      return j === i ? { ...out, name } : out;
    });
    return {
      book: { ...book, sheets },
      inverse: {
        type: "renameSheet",
        sheetId: op.sheetId,
        name: old,
        restore: cells,
      },
    };
  },

  chart(book, op, ctx) {
    const at = book.charts.findIndex((c) => c.id === op.id);
    const before = at < 0 ? null : book.charts[at];
    const charts = [...book.charts];
    if (op.chart == null) {
      if (at < 0) refuse("O gráfico não existe mais.");
      charts.splice(at, 1);
    } else {
      if (op.chart.id !== op.id) refuse("Gráfico inválido.");
      if (at < 0 && !ctx.restoring && charts.length >= LIMITS.charts)
        refuse(`A planilha aceita até ${LIMITS.charts} gráficos.`);
      const chart = ctx.restoring
        ? op.chart
        : strict((issues) => cleanChart(op.chart, book.sheets, issues));
      if (at < 0) charts.splice(op.index ?? charts.length, 0, chart);
      else charts[at] = chart;
    }
    return {
      book: { ...book, charts },
      inverse: {
        type: "chart",
        id: op.id,
        chart: before,
        ...(before && op.chart == null ? { index: at } : {}),
      },
    };
  },

  batch(book, op, ctx) {
    if (!Array.isArray(op.ops)) refuse("Operação inválida.");
    let next = book;
    const inverses = [];
    for (const item of op.ops) {
      const done = run(next, item, ctx);
      next = done.book;
      inverses.unshift(done.inverse);
    }
    return { book: next, inverse: { type: "batch", ops: inverses } };
  },
};

/** Página nova: nome e identificador livres e conteúdo dentro das regras. */
function checkNewSheet(book, sheet) {
  if (
    !sheet ||
    !isId(sheet.id) ||
    book.sheets.some((s) => s.id === sheet.id) ||
    typeof sheet.name !== "string" ||
    !(sheet.cells instanceof Cells)
  )
    refuse("Página inválida.");
  if (sheet.name !== sheet.name.trim() || !sheetNameOk(sheet.name, book.sheets))
    refuse("Nome inválido ou já usado por outra página.");
  for (const axis of ["rows", "cols"]) {
    const n = sheet[axis];
    if (!Number.isInteger(n) || n < 1 || n > LIMITS[axis])
      refuse("Tamanho de página inválido.");
  }
  strict((issues) => {
    for (const [k, cell] of sheet.cells) {
      if (!parseKey(k, sheet)) issues.push("célula fora da página");
      cleanCell(cell, issues);
    }
    cleanMerges(sheet.merges, sheet, issues);
    cleanSizes(sheet.rowH, sheet.rows, issues);
    cleanSizes(sheet.colW, sheet.cols, issues);
    cleanFrozen(sheet.frozen, sheet, issues);
    cleanFilter(sheet.filter, sheet, issues);
    cleanRules(sheet.rules, sheet, issues);
    cleanNotes(sheet.notes, sheet, issues);
    cleanComments(sheet.comments, sheet, issues);
    cleanSheetColor(sheet.color, issues);
  });
}

function run(book, op, ctx) {
  const type = op?.type;
  if (!Object.hasOwn(APPLY, type ?? "")) refuse("Operação desconhecida.");
  return APPLY[type](book, op, ctx);
}

/** Aplica uma alteração da pessoa. `readOnly` recusa qualquer operação. */
export function applyOperation(book, op, { readOnly = false } = {}) {
  if (readOnly) refuse("Esta planilha está aberta somente para leitura.");
  return run(book, op, { restoring: false });
}

/** Desfaz ou refaz com o `inverse` devolvido antes. Só para o histórico. */
export function revertOperation(book, inverse, { readOnly = false } = {}) {
  if (readOnly) refuse("Esta planilha está aberta somente para leitura.");
  return run(book, inverse, { restoring: true });
}

/**
 * Mesclar ou desfazer mesclagem num intervalo.
 * kind: "all" (tudo), "h" (cada linha), "v" (cada coluna) ou "none".
 * Só o valor do canto superior esquerdo fica; o estilo das outras células continua.
 */
export function mergeOperation(sheet, range, kind) {
  const kept = sheet.merges.filter((m) => !overlaps(m, range));
  const { r1, c1, r2, c2 } = range;
  const added = [];
  if (kind === "all") added.push({ r1, c1, r2, c2 });
  else if (kind === "h")
    for (let r = r1; r <= r2; r++) added.push({ r1: r, r2: r, c1, c2 });
  else if (kind === "v")
    for (let c = c1; c <= c2; c++) added.push({ r1, r2, c1: c, c2: c });
  const valid = added.filter((m) => m.r2 > m.r1 || m.c2 > m.c1);
  const cells = [];
  for (const m of valid)
    forRange(m, (r, c) => {
      if (r === m.r1 && c === m.c1) return;
      const cell = sheet.cells.get(key(r, c));
      if (cell && (cell.v != null || cell.f != null || cell.link))
        cells.push([key(r, c), cell.s ? { v: null, s: cell.s } : null]);
    });
  return {
    type: "merges",
    sheetId: sheet.id,
    merges: [...kept, ...valid],
    cells,
  };
}
