// Separado do resto do filtro porque o motor de cálculo também usa e não depende de nada.
const rowSets = new WeakMap();
/** Set com as linhas que o filtro escondeu, ou null se não há nenhuma. */
export function filteredRows(sheet) {
  const hidden = sheet?.filter?.hidden;
  if (!hidden?.length) return null;
  let set = rowSets.get(hidden);
  if (!set) {
    set = new Set();
    for (const [a, b] of hidden) for (let r = a; r <= b; r++) set.add(r);
    rowSets.set(hidden, set);
  }
  return set;
}
