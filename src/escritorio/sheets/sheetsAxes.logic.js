/**
 * Identidade fixa de linhas e colunas (campo axes do .msheet).
 * Cada eixo é uma lista de faixas [primeiro, último]: 1.000 linhas novas = [[1, 1000]].
 * Inserir 2 linhas depois da 2ª: [[1, 2], [1001, 1002], [3, 1000]].
 * next é o próximo número livre; número de linha excluída não volta a ser usado.
 */
export const newAxis = (count) => ({ ids: [[1, count]], next: count + 1 });

export const newAxes = (sheet) => ({
  rows: newAxis(sheet.rows),
  cols: newAxis(sheet.cols),
});

export const axisLength = (axis) =>
  axis.ids.reduce((sum, [a, b]) => sum + b - a + 1, 0);

/** Junta faixas vizinhas para a lista não crescer sem necessidade. */
function compact(ids) {
  const out = [];
  for (const [a, b] of ids) {
    if (b < a) continue;
    const last = out[out.length - 1];
    if (last && last[1] + 1 === a) last[1] = b;
    else out.push([a, b]);
  }
  return out;
}

/** Divide as faixas na posição `at`. */
function splitAt(ids, at) {
  const left = [];
  const right = [];
  let pos = 0;
  for (const [a, b] of ids) {
    const size = b - a + 1;
    if (pos + size <= at) left.push([a, b]);
    else if (pos >= at) right.push([a, b]);
    else {
      left.push([a, a + at - pos - 1]);
      right.push([a + at - pos, b]);
    }
    pos += size;
  }
  return [left, right];
}

/** count > 0 insere números novos em `at`; count < 0 retira. */
export function shiftAxis(axis, at, count) {
  const [left, rest] = splitAt(axis.ids, at);
  if (count > 0) {
    const added = [axis.next, axis.next + count - 1];
    return { ids: compact([...left, added, ...rest]), next: axis.next + count };
  }
  const [, right] = splitAt(rest, -count);
  return { ids: compact([...left, ...right]), next: axis.next };
}

/** Número fixo da linha ou coluna que está na posição `index`. */
export function idAt(axis, index) {
  let pos = 0;
  for (const [a, b] of axis.ids) {
    if (index < pos + b - a + 1) return a + index - pos;
    pos += b - a + 1;
  }
  return null;
}

/** Posição atual de um número fixo; -1 se a linha ou coluna foi excluída. */
export function indexOfId(axis, id) {
  let pos = 0;
  for (const [a, b] of axis.ids) {
    if (id >= a && id <= b) return pos + id - a;
    pos += b - a + 1;
  }
  return -1;
}

/** Eixo lido do arquivo, ou um novo se faltar ou não combinar com o tamanho da página. */
export function readAxis(raw, count) {
  const ids = Array.isArray(raw?.ids) ? raw.ids : null;
  const ok =
    ids?.length &&
    ids.every(
      (range) =>
        Array.isArray(range) &&
        range.length === 2 &&
        range.every(Number.isSafeInteger) &&
        range[0] >= 1 &&
        range[1] >= range[0]
    );
  if (!ok) return newAxis(count);
  const sorted = [...ids].sort((a, b) => a[0] - b[0]);
  const overlaps = sorted.some((range, i) => i && range[0] <= sorted[i - 1][1]);
  const max = sorted[sorted.length - 1][1];
  const axis = {
    ids: ids.map(([a, b]) => [a, b]),
    next: Number.isSafeInteger(raw.next) && raw.next > max ? raw.next : max + 1,
  };
  return overlaps || axisLength(axis) !== count ? newAxis(count) : axis;
}
