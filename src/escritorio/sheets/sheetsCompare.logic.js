/**
 * Diferenças entre a minha planilha e a versão que está no arquivo (conflito de versão).
 * Compara posição por posição: linha inserida em só uma delas aparece como
 * várias células diferentes, e a tela avisa quando o tamanho da página mudou.
 */
import { editText } from "./format.js";
import { addr, unkey } from "./model.js";

export const COMPARE_MAX = 500;

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const content = (cell) => {
  const text = editText(cell);
  return cell?.link && cell.link !== text ? `${text} (${cell.link})` : text;
};

/**
 * { cells: [{ sheet, addr, r, c, sheetId, mine, current }], total, formatOnly,
 *   notes: [texto] }. `cells` traz no máximo COMPARE_MAX; `total` conta todas.
 */
export function compareBooks(mine, current) {
  const cells = [];
  const notes = [];
  let total = 0;
  let formatOnly = 0;

  for (const sheet of mine.sheets) {
    const other = current.sheets.find((s) => s.id === sheet.id);
    if (!other) {
      notes.push(`A página “${sheet.name}” só existe na sua versão.`);
      continue;
    }
    if (other.name !== sheet.name)
      notes.push(
        `A página “${sheet.name}” se chama “${other.name}” na versão atual.`
      );
    if (other.rows !== sheet.rows || other.cols !== sheet.cols)
      notes.push(
        `A página “${sheet.name}” tem quantidade diferente de linhas ou colunas; por isso, células deslocadas podem aparecer na lista.`
      );
    if (
      !same(sheet.merges, other.merges) ||
      !same(sheet.colW, other.colW) ||
      !same(sheet.rowH, other.rowH) ||
      !same(sheet.frozen, other.frozen)
    )
      notes.push(
        `A página “${sheet.name}” tem mesclagens, tamanhos ou congelamento diferentes.`
      );

    if (!same(sheet.filter, other.filter) || !same(sheet.rules, other.rules))
      notes.push(
        `A página “${sheet.name}” tem filtro ou menus suspensos diferentes.`
      );

    if (
      !same(sheet.notes, other.notes) ||
      !same(sheet.comments, other.comments)
    )
      notes.push(
        `A página “${sheet.name}” tem notas ou comentários diferentes.`
      );

    const keys = [...new Set([...sheet.cells, ...other.cells].map(([k]) => k))]
      .map((k) => ({ k, ...unkey(k) }))
      .sort((a, b) => a.r - b.r || a.c - b.c);
    for (const { k, r, c } of keys) {
      const a = content(sheet.cells.get(k));
      const b = content(other.cells.get(k));
      if (a === b) {
        if (!same(sheet.cells.get(k)?.s, other.cells.get(k)?.s))
          formatOnly += 1;
        continue;
      }
      total += 1;
      if (cells.length < COMPARE_MAX)
        cells.push({
          sheetId: sheet.id,
          sheet: sheet.name,
          r,
          c,
          addr: addr(r, c),
          mine: a,
          current: b,
        });
    }
  }
  for (const sheet of current.sheets)
    if (!mine.sheets.some((s) => s.id === sheet.id))
      notes.push(`A página “${sheet.name}” só existe na versão atual.`);
  if (!same(mine.charts, current.charts))
    notes.push("Os gráficos são diferentes.");
  return { cells, total, formatOnly, notes };
}
