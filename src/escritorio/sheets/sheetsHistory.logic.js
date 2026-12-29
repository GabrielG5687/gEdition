/**
 * Passos de desfazer e refazer. Cada passo guarda só a operação contrária.
 * Ajustes seguidos do mesmo alvo (tamanho da fonte, largura, gráfico arrastado) chegam
 * com o mesmo `group` e viram um passo só: o primeiro já traz o conteúdo original.
 */
export const HISTORY_MAX = 200;
export const HISTORY_CELLS = 1_000_000;
export const GROUP_MS = 1000;

/** Quantas células a operação guarda: é o que ocupa memória. */
function weightOf(op) {
  if (!op) return 0;
  if (op.type === "batch") return op.ops.reduce((n, o) => n + weightOf(o), 1);
  let n = 1;
  if (Array.isArray(op.cells)) n += op.cells.length;
  if (op.sheet?.cells) n += op.sheet.cells.size;
  const restored = op.type === "lines" ? op.restore?.cells : op.restore;
  for (const list of Object.values(restored || {}))
    if (Array.isArray(list)) n += list.length;
  return n;
}

export function createHistory({
  max = HISTORY_MAX,
  maxCells = HISTORY_CELLS,
} = {}) {
  let undo = [];
  let redo = [];
  const trim = () => {
    let total = 0;
    let from = undo.length;
    while (from > 0 && undo.length - from < max) {
      total += undo[from - 1].weight;
      // O último passo sempre fica, mesmo grande
      if (total > maxCells && from < undo.length) break;
      from -= 1;
    }
    if (from) undo = undo.slice(from);
  };
  const stacks = { undo: () => undo, redo: () => redo };
  return {
    canUndo: () => undo.length > 0,
    canRedo: () => redo.length > 0,
    push({ inverse, sheetId, group = null }, now = Date.now()) {
      const last = undo[undo.length - 1];
      const joins =
        group != null &&
        !redo.length &&
        last?.group === group &&
        now - last.at <= GROUP_MS;
      redo = [];
      if (joins) {
        last.at = now;
        return;
      }
      undo.push({
        inverse,
        sheetId,
        group,
        at: now,
        weight: weightOf(inverse),
      });
      trim();
    },
    /** direction: "undo" ou "redo". revert(inverse) aplica e devolve o contrário. */
    travel(direction, revert) {
      const step = stacks[direction]().pop();
      if (!step) return null;
      const inverse = revert(step.inverse);
      const other = direction === "undo" ? redo : undo;
      other.push({
        inverse,
        sheetId: step.sheetId,
        group: null,
        at: 0,
        weight: weightOf(inverse),
      });
      return step;
    },
  };
}
