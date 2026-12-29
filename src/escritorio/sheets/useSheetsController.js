import { useCallback, useMemo, useRef, useState } from "react";
import { appNotify } from "../desktop/notify.js";
import { newChart } from "./charts.js";
import { displayValue, editText } from "./format.js";
import { createEngine, toLocale } from "./formulas.js";
import {
  DEFAULT_FONT,
  DEFAULT_SIZE,
  borderPatches,
  expandToMerges,
  key,
  mergeAt,
  newSheet,
  nextSheetName,
  norm,
  rangeAddr,
  sheetNameOk,
  uid,
  unkey,
  usedRange,
} from "./model.js";
import { buildSheetsPayload, openSheets } from "./sheetsDocument.logic.js";
import {
  areaOf,
  cell1,
  cellsOp,
  clampToUsed,
  clearOp,
  clearStyleOp,
  copyBlock,
  copyName,
  decimalsOp,
  editCellOp,
  fillRulesOp,
  findCells,
  hasMergeIn,
  isSingle,
  linkOp,
  neighbor,
  nextHit,
  paintOp,
  pasteBlockOp,
  pasteTextOp,
  removeRowsOp,
  replaceInCell,
  sortOp,
  styleOp,
  trimOp,
} from "./sheetsEdit.logic.js";
import { fillPatches } from "./sheetsFill.logic.js";
import {
  applyFilter,
  columnReader,
  columnValues,
  dataRegion,
  filteredRows,
  onlyVisible,
} from "./sheetsFilter.logic.js";
import {
  SheetsOperationError,
  applyOperation,
  countCells,
  mergeOperation,
  revertOperation,
} from "./sheetsOperations.logic.js";
import { addThreadOp, noteOp, threadOp } from "./sheetsMarks.logic.js";
import { relocate } from "./sheetsCollab.logic.js";
import { createHistory } from "./sheetsHistory.logic.js";
import {
  chosenCell,
  isAllowed,
  replaceRule,
  ruleAt,
  ruleOptions,
} from "./sheetsRules.logic.js";
import {
  RATING_FMT,
  chipCell,
  chipOf,
  plainCell,
  withoutChipLink,
} from "./sheetsChips.logic.js";
import { LIMITS } from "./sheetsSchema.logic.js";
import { isFree, tableOp, tableRange } from "./sheetsTables.logic.js";

/** Espaço do desenho e das bordas do ícone, ao ajustar a largura. */
const CHIP_ROOM = 70;
const START = { active: { r: 0, c: 0 }, range: cell1(0, 0) };

/** Seleção sempre dentro da página (que pode ter encolhido ao desfazer). */
function clampSelection(sel, sheet) {
  const r = (v) => Math.min(v, sheet.rows - 1);
  const c = (v) => Math.min(v, sheet.cols - 1);
  const { active, range } = sel;
  if (range.r2 < sheet.rows && range.c2 < sheet.cols) return sel;
  return {
    ...sel,
    active: { r: r(active.r), c: c(active.c) },
    range: {
      r1: r(range.r1),
      c1: c(range.c1),
      r2: r(range.r2),
      c2: c(range.c2),
    },
  };
}

/**
 * Estado e comandos do gEdition Sheets.
 * Toda alteração passa por `act`, que confirma a célula em digitação, recusa
 * tudo em somente leitura e guarda o passo de desfazer. A tela só desenha.
 * shared: pasta de trabalho da edição em conjunto (createSharedBook), ou null.
 */
export default function useSheetsController({
  content,
  readOnly,
  notifyChange,
  shared = null,
}) {
  const [book, setBookState] = useState(() => openSheets(content).book);
  const [activeId, setActiveIdState] = useState(
    () => (book.sheets.find((s) => !s.hidden) || book.sheets[0]).id
  );
  const [selState, setSelState] = useState(START);
  const [editing, setEditingState] = useState(null);
  const [selectedChart, setSelectedChart] = useState(null);
  const [painting, setPainting] = useState(null);
  const [copied, setCopied] = useState(null);
  const [, redraw] = useState(0);

  // Os comandos leem daqui: valem na hora, sem esperar o próximo desenho
  const bookRef = useRef(book);
  const activeRef = useRef(activeId);
  const selRef = useRef(selState);
  const editingRef = useRef(null);
  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;
  const sharedRef = useRef(shared);
  sharedRef.current = shared;
  const historyRef = useRef(null);
  historyRef.current ??= createHistory();
  const clipRef = useRef(null);
  const engineRef = useRef(null);
  const payloadRef = useRef(null);
  const warnedRef = useRef(countCells(book) >= LIMITS.warnCells);

  const engineOf = (target) => {
    if (engineRef.current?.book !== target)
      engineRef.current = {
        book: target,
        engine: engineRef.current
          ? engineRef.current.engine.update(target)
          : createEngine(target),
      };
    return engineRef.current.engine;
  };
  const engine = engineOf(book);

  const pageOf = () => {
    const { sheets } = bookRef.current;
    const si = Math.max(
      0,
      sheets.findIndex((s) => s.id === activeRef.current)
    );
    const sheet = sheets[si];
    return { sheet, si, ...clampSelection(selRef.current, sheet) };
  };
  const valueReader = (si) => {
    const calc = engineOf(bookRef.current);
    return (r, c) => calc.value(si, r, c);
  };

  const setEditing = useCallback((next) => {
    editingRef.current = next;
    setEditingState(next);
  }, []);
  const setSel = useCallback((next) => {
    const prev = selRef.current;
    selRef.current = {
      ...next,
      scrollKey: (prev.scrollKey || 0) + (next.noScroll ? 0 : 1),
    };
    setSelState(selRef.current);
  }, []);
  const setActiveId = (id) => {
    activeRef.current = id;
    setActiveIdState(id);
  };
  const setBook = (next) => {
    bookRef.current = next;
    setBookState(next);
  };

  /** Aplica uma operação pronta. Devolve false se foi recusada. */
  const apply = (op, group) => {
    if (!op || readOnlyRef.current) return false;
    try {
      const { book: next, inverse } = applyOperation(bookRef.current, op);
      const sheetId = activeRef.current;
      if (sharedRef.current) sharedRef.current.write(next, { group, sheetId });
      else historyRef.current.push({ inverse, sheetId, group });
      setBook(next);
    } catch (err) {
      if (!(err instanceof SheetsOperationError)) throw err;
      appNotify.warning("Alteração não aplicada", err.message);
      return false;
    }
    notifyChange();
    if (!warnedRef.current && countCells(bookRef.current) >= LIMITS.warnCells) {
      warnedRef.current = true;
      appNotify.info(
        "Planilha grande",
        `Com mais de ${LIMITS.warnCells.toLocaleString(
          "pt-BR"
        )} células a edição pode ficar lenta. O limite é ${LIMITS.maxCells.toLocaleString(
          "pt-BR"
        )}.`
      );
    }
    return true;
  };

  /**
   * Chegou uma versão nova da sala. A seleção e a célula em digitação seguem o
   * conteúdo: se alguém inseriu uma linha acima, descem junto.
   */
  const receive = useCallback(
    (next, { structural = true } = {}) => {
      const before = bookRef.current;
      bookRef.current = next;
      setBookState(next);
      if (!structural || before === next) return;
      const id = activeRef.current;
      const page = next.sheets.find((s) => s.id === id);
      const editingNow = editingRef.current;
      if (editingNow) {
        const place = relocate(before, next, editingNow.sheetId, editingNow);
        if (!place) {
          setEditing(null);
          appNotify.info(
            "A célula que você digitava foi excluída",
            "Outra pessoa excluiu a linha, a coluna ou a página."
          );
        } else if (place.r !== editingNow.r || place.c !== editingNow.c)
          setEditing({ ...editingNow, ...place });
      }
      if (!page || page.hidden) {
        const target = next.sheets.find((s) => !s.hidden);
        activeRef.current = target.id;
        setActiveIdState(target.id);
        selRef.current = START;
        setSelState(START);
        setSelectedChart(null);
      } else {
        const { active, range, whole } = selRef.current;
        const at = relocate(before, next, id, active);
        const a = relocate(before, next, id, { r: range.r1, c: range.c1 });
        const b = relocate(before, next, id, { r: range.r2, c: range.c2 });
        const moved =
          at &&
          a &&
          b &&
          !whole &&
          (at.r !== active.r ||
            a.r !== range.r1 ||
            b.r !== range.r2 ||
            at.c !== active.c ||
            a.c !== range.c1 ||
            b.c !== range.c2);
        if (moved) {
          selRef.current = {
            ...selRef.current,
            active: at,
            range: { r1: a.r, c1: a.c, r2: b.r, c2: b.c },
          };
          setSelState(selRef.current);
        }
      }
      // As posições mudaram: a marca do que foi copiado já não vale
      if (before.axes[id] !== next.axes[id]) {
        setCopied(null);
        if (clipRef.current?.cut)
          clipRef.current = { ...clipRef.current, cut: false };
      }
    },
    [setEditing]
  );

  /** O menu suspenso da célula recusa este conteúdo? Fórmula sempre pode. */
  const isRefused = (sheet, { r, c }, cell) => {
    const rule = ruleAt(sheet, r, c);
    if (!rule?.strict || !cell || cell.f != null) return false;
    const target = bookRef.current;
    return !isAllowed(
      rule,
      cell.v,
      displayValue(cell.v, cell.s?.fmt),
      ruleOptions(rule, target, engineOf(target))
    );
  };

  /**
   * Confirma a célula em digitação, sem mover a seleção.
   * false: o texto foi recusado e continua aberto na célula.
   */
  const commitPending = () => {
    const cur = editingRef.current;
    if (!cur) return true;
    const sheet = bookRef.current.sheets.find((s) => s.id === cur.sheetId);
    const op = sheet && editCellOp(sheet, cur.r, cur.c, cur.text);
    if (op && !readOnlyRef.current && isRefused(sheet, cur, op.cells[0][1])) {
      appNotify.warning(
        "Valor fora da lista",
        "Escolha uma das opções do menu suspenso, ou use Esc para cancelar."
      );
      return false;
    }
    if (op && !readOnlyRef.current && !apply(op)) return false;
    setEditing(null);
    return true;
  };

  /**
   * group: ajustes seguidos com o mesmo nome viram um passo só de desfazer.
   * Precisa dizer exatamente o que é alterado, porque só o primeiro contrário fica.
   */
  /** build(página, livro) → operação. Sempre sobre o conteúdo já confirmado. */
  const act = (build, group = null) => {
    if (readOnlyRef.current || !commitPending()) return false;
    return apply(build(pageOf(), bookRef.current), group);
  };
  /** Igual a act, recusando intervalos que travariam o navegador. */
  const actOnRange = (build, group) =>
    act((page, target) => {
      if (areaOf(page.range) <= LIMITS.maxCells) return build(page, target);
      appNotify.warning(
        "Intervalo grande demais",
        "Selecione menos linhas ou colunas e tente de novo."
      );
      return null;
    }, group);

  /** O mesmo, sem tocar nas linhas que o filtro escondeu. */
  const actOnVisible = (build, group) =>
    actOnRange(
      (page, target) => onlyVisible(page.sheet, build(page, target)),
      group
    );

  const travel = (direction) => {
    if (readOnlyRef.current) return;
    // Texto ainda na célula: desfazer descarta só ele
    if (editingRef.current) {
      setEditing(null);
      return;
    }
    let next;
    const room = sharedRef.current;
    if (room) {
      // A sala já trouxe o resultado por receive
      const step = room.travel(direction);
      if (!step) return;
      const page = bookRef.current.sheets.find((s) => s.id === step.sheetId);
      if (page && !page.hidden) setActiveId(page.id);
      setCopied(null);
      redraw((n) => n + 1);
      return;
    }
    const step = historyRef.current.travel(direction, (op) => {
      const done = revertOperation(bookRef.current, op);
      next = done.book;
      return done.inverse;
    });
    if (!step) return;
    setBook(next);
    const target = next.sheets.find((s) => s.id === step.sheetId);
    if (target && !target.hidden) setActiveId(target.id);
    else if (!next.sheets.some((s) => s.id === activeRef.current && !s.hidden))
      setActiveId(next.sheets.find((s) => !s.hidden).id);
    setCopied(null);
    redraw((n) => n + 1);
    notifyChange();
  };
  const undo = () => travel("undo");
  const redo = () => travel("redo");

  // ---------------- digitação
  const startEdit = (text, { mode = "enter", fromBar = false, at } = {}) => {
    if (readOnlyRef.current) return;
    const cur = editingRef.current;
    if (cur && !at) {
      // Tecla que chegou antes de o editor receber o foco: continua o texto
      if (text != null) setEditing({ ...cur, text: cur.text + text });
      else if (fromBar) setEditing({ ...cur, fromBar: true, mode: "edit" });
      return;
    }
    const { sheet, active } = pageOf();
    const { r, c } = at || active;
    const m = mergeAt(sheet, r, c);
    const pos = m ? { r: m.r1, c: m.c1 } : { r, c };
    setSelectedChart(null);
    setEditing({
      ...pos,
      sheetId: sheet.id,
      text: text ?? editText(sheet.cells.get(key(pos.r, pos.c))),
      mode,
      fromBar,
    });
  };
  const moveActive = (dr, dc) => {
    const { sheet, active } = pageOf();
    const next = neighbor(sheet, active, dr, dc);
    setSel({
      active: next,
      range: expandToMerges(sheet, cell1(next.r, next.c)),
    });
  };
  /** move: [linhas, colunas] a andar depois de confirmar. */
  const commitEdit = (move) => {
    if (!commitPending()) return false;
    if (move) moveActive(...move);
    return true;
  };

  // ---------------- seleção e páginas
  const goTo = (range, sheetId) => {
    if (sheetId && sheetId !== activeRef.current) setActiveId(sheetId);
    const { sheet } = pageOf();
    const r = (v) => Math.min(v, sheet.rows - 1);
    const c = (v) => Math.min(v, sheet.cols - 1);
    const rg = {
      r1: r(range.r1),
      c1: c(range.c1),
      r2: r(range.r2),
      c2: c(range.c2),
    };
    setSelectedChart(null);
    setSel({
      active: { r: rg.r1, c: rg.c1 },
      range: expandToMerges(sheet, rg),
    });
  };
  const openSheet = (id) => {
    if (id === activeRef.current) return;
    if (!commitPending()) return;
    setActiveId(id);
    setSelectedChart(null);
    setPainting(null);
    setSel(START);
  };
  const stepSheet = (delta) => {
    const list = bookRef.current.sheets.filter((s) => !s.hidden);
    const i = list.findIndex((s) => s.id === activeRef.current) + delta;
    if (list[i]) openSheet(list[i].id);
  };
  const addSheet = () => {
    const sheet = newSheet(nextSheetName(bookRef.current.sheets));
    if (act(() => ({ type: "addSheet", sheet }))) openSheet(sheet.id);
  };
  const duplicateSheet = (id) => {
    const nid = uid();
    const ok = act((_, { sheets, charts }) => {
      const index = sheets.findIndex((s) => s.id === id);
      // As conversas ficam na página original; as notas vão para a cópia
      const { hidden, comments, ...source } = sheets[index];
      const sheet = { ...source, id: nid, name: copyName(source.name, sheets) };
      // Opções que vinham da própria página passam a vir da cópia
      if (sheet.rules)
        sheet.rules = sheet.rules.map((rule) =>
          rule.source?.sheetId === id
            ? { ...rule, source: { ...rule.source, sheetId: nid } }
            : rule
        );
      return {
        type: "batch",
        ops: [
          { type: "addSheet", sheet, index: index + 1 },
          ...charts
            .filter((ch) => ch.sheetId === id)
            .map((ch) => ({ ...ch, id: uid("ch"), sheetId: nid }))
            .map((chart) => ({ type: "chart", id: chart.id, chart })),
        ],
      };
    });
    if (ok) openSheet(nid);
  };
  const leaveSheet = (id, op) => {
    const { sheets } = bookRef.current;
    const at = sheets.findIndex((s) => s.id === id);
    const near = [...sheets.slice(at + 1), ...sheets.slice(0, at).reverse()];
    const target = near.find((s) => !s.hidden);
    if (act(() => op) && id === activeRef.current && target)
      openSheet(target.id);
  };
  const removeSheet = (id) =>
    leaveSheet(id, { type: "removeSheet", sheetId: id });
  const setSheetProps = (id, props) => {
    const op = { type: "sheetProps", sheetId: id, props };
    if (props.hidden) leaveSheet(id, op);
    else act(() => op);
  };
  const showSheet = (id) => {
    const sheet = bookRef.current.sheets.find((s) => s.id === id);
    if (sheet?.hidden) setSheetProps(id, { hidden: false });
    openSheet(id);
  };
  const renameSheet = (id, name) =>
    act((_, { sheets }) =>
      sheets.find((s) => s.id === id)?.name === name.trim()
        ? null
        : { type: "renameSheet", sheetId: id, name }
    );
  const moveSheet = (id, delta) =>
    act((_, { sheets }) => ({
      type: "moveSheet",
      sheetId: id,
      index: sheets.findIndex((s) => s.id === id) + delta,
    }));

  // ---------------- células
  const applyStyle = (patch, { group = true } = {}) => {
    const { sheet: page, range: rg } = pageOf();
    return actOnVisible(
      ({ sheet, range }) =>
        patch ? styleOp(sheet, range, patch) : clearStyleOp(sheet, range),
      group && patch
        ? `style|${page.id}|${rangeAddr(rg)}|${Object.keys(patch)}`
        : null
    );
  };
  const toggleStyle = (name) => {
    const { sheet, active } = pageOf();
    const on = sheet.cells.get(key(active.r, active.c))?.s?.[name];
    return applyStyle({ [name]: !on }, { group: false });
  };
  const decimals = (delta) =>
    actOnVisible(({ sheet, range, si }) =>
      decimalsOp(sheet, clampToUsed(sheet, range), delta, valueReader(si))
    );
  const borders = (kind) =>
    actOnVisible(({ sheet, range }) =>
      cellsOp(
        sheet,
        borderPatches(sheet, range, kind, { style: "thin", color: "#000000" })
      )
    );
  const merge = (kind) =>
    actOnRange(({ sheet, range }) => {
      const op = mergeOperation(sheet, range, kind);
      return op.merges.length === sheet.merges.length &&
        op.merges.every((m) => sheet.merges.includes(m))
        ? null
        : op;
    });
  const clearValues = () =>
    act(({ sheet, range }) => onlyVisible(sheet, clearOp(sheet, range)));
  const trimSpaces = () =>
    act(({ sheet, range }) => onlyVisible(sheet, trimOp(sheet, range)));
  const setLink = (link) =>
    act(({ sheet, active }) => linkOp(sheet, active.r, active.c, link));
  const sort = (asc) =>
    act(({ sheet, si, active, range }) => {
      const rg = clampToUsed(sheet, range);
      if (hasMergeIn(sheet, rg)) {
        appNotify.warning(
          "Não foi possível classificar",
          "Desfaça as mesclagens do intervalo e tente de novo."
        );
        return null;
      }
      const op = sortOp(sheet, rg, active.c, asc, valueReader(si));
      // As linhas trocaram de lugar: o filtro confere de novo quais aparecem
      return op && sheet.filter ? withFilter(op) : op;
    });

  // ---------------- filtro
  const filterOp = (sheet, filter) => ({
    type: "sheetProps",
    sheetId: sheet.id,
    props: { filter },
  });
  const readerOf = (target, si) => {
    const calc = engineOf(target);
    const page = calc.page(si) || target.sheets[si];
    return { page, read: columnReader(page, (r, c) => calc.value(si, r, c)) };
  };
  /** Operação seguida do filtro refeito sobre o resultado dela. */
  const withFilter = (op, change = (filter) => filter) => {
    const { si } = pageOf();
    let target = bookRef.current;
    try {
      if (op) target = applyOperation(target, op).book;
    } catch (err) {
      if (err instanceof SheetsOperationError) return op; // quem avisa é o apply
      throw err;
    }
    const { page, read } = readerOf(target, si);
    const next = filterOp(page, applyFilter(page, change(page.filter), read));
    return op ? { type: "batch", ops: [op, next] } : next;
  };
  /** Cria o filtro na seleção, ou no bloco de dados em volta da célula; ou tira o que existe. */
  const toggleFilter = () => {
    const { sheet: page, si } = pageOf();
    if (page.filter) return act(({ sheet }) => filterOp(sheet, null));
    return act(({ sheet, range, active }) => {
      const { page: shown } = readerOf(bookRef.current, si);
      const single = isSingle(range) || mergeAt(sheet, active.r, active.c);
      const rg = single
        ? dataRegion(shown, active.r, active.c)
        : clampToUsed(shown, range);
      if (!usedRange(shown) || rg.r2 <= rg.r1) {
        appNotify.info(
          "Não há dados para filtrar",
          "Selecione a tabela, com o cabeçalho na primeira linha."
        );
        return null;
      }
      return filterOp(sheet, { range: rg, columns: {}, hidden: [] });
    });
  };
  /** rule: { only } | { cond } | null (mostra tudo desta coluna). */
  const filterColumn = (c, rule) => {
    const ok = act(({ sheet }) =>
      sheet.filter
        ? withFilter(null, (filter) => {
            const { [c]: _old, ...columns } = filter.columns;
            return {
              ...filter,
              columns: rule ? { ...columns, [c]: rule } : columns,
            };
          })
        : null
    );
    // A célula ativa sumiu com o filtro: a seleção vai para o cabeçalho
    const { sheet, active } = pageOf();
    if (ok && filteredRows(sheet)?.has(active.r))
      setSel({
        active: { r: sheet.filter.range.r1, c },
        range: cell1(sheet.filter.range.r1, c),
      });
    return ok;
  };
  const reapplyFilter = () =>
    act(({ sheet }) => (sheet.filter ? withFilter(null) : null));
  const sortFilter = (c, asc) =>
    act(({ sheet, si }) => {
      if (!sheet.filter) return null;
      const { page, read } = readerOf(bookRef.current, si);
      const { range } = applyFilter(page, sheet.filter, read);
      const rg = { ...range, r1: range.r1 + 1 };
      if (hasMergeIn(sheet, rg)) {
        appNotify.warning(
          "Não foi possível classificar",
          "Desfaça as mesclagens da tabela e tente de novo."
        );
        return null;
      }
      const op = sortOp(sheet, rg, c, asc, valueReader(si));
      return op && withFilter(op);
    });
  /** O que a janela do filtro mostra: valores da coluna e a regra atual. */
  const filterInfo = (c) => {
    const { sheet, si } = pageOf();
    if (!sheet.filter) return null;
    const { page, read } = readerOf(bookRef.current, si);
    const { range } = applyFilter(page, sheet.filter, read);
    const values = columnValues(range, c, read);
    const typed = values.filter((v) => v.text !== "");
    return {
      title: read(range.r1, c).text,
      values,
      rule: sheet.filter.columns[c] || null,
      dates:
        typed.length > 0 &&
        typed.filter((v) => v.date).length * 2 > typed.length,
    };
  };

  // ---------------- notas e comentários
  const setNote = (sheetId, r, c, text) =>
    act((_, { sheets }) => {
      const page = sheets.find((s) => s.id === sheetId);
      return page && noteOp(page, r, c, text);
    });
  const addThread = (sheetId, r, c, entry) =>
    act((_, { sheets }) => {
      const page = sheets.find((s) => s.id === sheetId);
      return page && addThreadOp(page, r, c, entry);
    });
  /** change(conversa) → conversa nova, ou null para excluir. Em qualquer página. */
  const changeThread = (id, change) =>
    act((_, { sheets }) => {
      const page = sheets.find((s) => s.comments?.some((t) => t.id === id));
      return page && threadOp(page, id, change);
    });

  /** Tabela pré-criada na célula ativa ou, se houver algo ali, numa página nova. */
  const insertTable = (table) => {
    let created = null;
    let at = { r: 0, c: 0 };
    const ok = act(({ sheet, si, active }, { sheets }) => {
      const spot = mergeAt(sheet, active.r, active.c);
      at = { r: spot?.r1 ?? active.r, c: spot?.c1 ?? active.c };
      const page = engineOf(bookRef.current).page(si) || sheet;
      const newId = () => uid("dv");
      if (isFree(page, tableRange(table, at.r, at.c)))
        return tableOp(sheet, at.r, at.c, table, newId);
      at = { r: 0, c: 0 };
      let { name } = table;
      for (let n = 2; !sheetNameOk(name, sheets); n++)
        name = `${table.name} (${n})`;
      created = newSheet(name);
      return {
        type: "batch",
        ops: [
          { type: "addSheet", sheet: created },
          ...tableOp(created, 0, 0, table, newId).ops,
        ],
      };
    });
    if (!ok) return false;
    if (created) {
      openSheet(created.id);
      appNotify.info(
        "Tabela criada numa página nova",
        `Já havia conteúdo no lugar escolhido. Ela está em “${created.name}”.`
      );
    }
    setSel({ active: { r: at.r + 1, c: at.c }, range: cell1(at.r + 1, at.c) });
    return true;
  };

  // ---------------- ícones inteligentes
  const cellIn = (sheetId, r, c, change) =>
    act((_, { sheets }) => {
      const page = sheets.find((s) => s.id === sheetId);
      const k = key(r, c);
      return page && cellsOp(page, [[k, change(page.cells.get(k))]]);
    });
  const putChip = (sheetId, r, c, chip) =>
    cellIn(sheetId, r, c, (cell) => chipCell(cell, chip));
  const removeChip = (sheetId, r, c) => cellIn(sheetId, r, c, plainCell);
  const rate = (sheetId, r, c, value) =>
    cellIn(sheetId, r, c, (cell) => ({ v: value, s: cell?.s }));
  /** Estrelas em toda a seleção; o que já é texto fica como está. */
  const applyRating = () =>
    actOnVisible(({ sheet, range, si }) => {
      const valueAt = valueReader(si);
      const op = styleOp(sheet, range, { fmt: RATING_FMT });
      const cells = (op?.cells || []).filter(([k, cell]) => {
        const { r, c } = unkey(k);
        const old = sheet.cells.get(k);
        // Outro ícone já ocupa a célula
        if (withoutChipLink(old) !== old) return false;
        return chipOf({ ...cell, link: undefined }, valueAt(r, c));
      });
      if (!cells.length) {
        appNotify.info(
          "Nada para classificar aqui",
          "Selecione células vazias ou com números de 0 a 5."
        );
        return null;
      }
      return { ...op, cells };
    });

  // ---------------- menus suspensos
  /** text: uma opção; em regras de vários itens, a lista já montada. "" limpa. */
  const chooseOption = (r, c, text) =>
    act(({ sheet }) =>
      cellsOp(sheet, [
        [key(r, c), chosenCell(sheet.cells.get(key(r, c)), text)],
      ])
    );
  const rulesOn = (sheetId, change) =>
    act((_, { sheets }) => {
      const page = sheets.find((s) => s.id === sheetId);
      return {
        type: "sheetProps",
        sheetId,
        props: { rules: change(page?.rules || []) },
      };
    });
  const saveRule = (sheetId, rule, ranges) =>
    rulesOn(sheetId, (rules) => replaceRule(rules, rule, ranges));
  const removeRule = (sheetId, id) =>
    rulesOn(sheetId, (rules) => rules.filter((rule) => rule.id !== id));
  const fill = (src, dest, options) => {
    const ok = act(({ sheet }) => {
      if (areaOf(dest) > LIMITS.maxCells) return null;
      const cells = onlyVisible(
        sheet,
        cellsOp(sheet, fillPatches(sheet, src, dest, options))
      );
      const rules = fillRulesOp(sheet, src, dest);
      return rules && cells ? { type: "batch", ops: [cells, rules] } : cells;
    });
    if (ok) setSel({ active: pageOf().active, range: dest, noScroll: true });
  };
  const fillDown = () => {
    const { range } = pageOf();
    if (range.r2 > range.r1)
      fill({ ...range, r2: range.r1 }, range, { copy: true });
  };

  // ---------------- linhas e colunas
  const span = (range, dim) =>
    dim === "row" ? [range.r1, range.r2] : [range.c1, range.c2];
  const insertLines = (dim, where) =>
    act(({ sheet, range }) => {
      const [a, b] = span(range, dim);
      const at = where === "before" ? a : b + 1;
      return { type: "lines", sheetId: sheet.id, dim, at, count: b - a + 1 };
    });
  /** Linhas ou colunas vazias depois da última; a seleção vai para a primeira nova. */
  const addLines = (dim, count) => {
    const { sheet } = pageOf();
    const at = dim === "row" ? sheet.rows : sheet.cols;
    if (!act(() => ({ type: "lines", sheetId: sheet.id, dim, at, count })))
      return false;
    const { r, c } = selRef.current.active;
    const cell = dim === "row" ? { r: at, c } : { r, c: at };
    setSel({ active: cell, range: cell1(cell.r, cell.c) });
    return true;
  };
  const removeLines = (dim) =>
    act(({ sheet, range }) => {
      const [a, b] = span(range, dim);
      if (dim === "row") return removeRowsOp(sheet, a, b);
      return { type: "lines", sheetId: sheet.id, dim, at: a, count: a - b - 1 };
    });
  const sizeLines = (dim, from, to, px) =>
    act(
      ({ sheet }) => ({
        type: "sizes",
        sheetId: sheet.id,
        dim,
        sizes: Array.from({ length: to - from + 1 }, (_, i) => [from + i, px]),
      }),
      px ? `size|${activeRef.current}|${dim}|${from}|${to}` : null
    );
  /** Arrastar a borda: vale para todas as linhas ou colunas selecionadas. */
  const resize = (dim, index, px) => {
    const { range, whole } = pageOf();
    const [a, b] = span(range, dim);
    if (whole === dim && index >= a && index <= b) sizeLines(dim, a, b, px);
    else sizeLines(dim, index, index, px);
  };
  const hideLines = (dim, hide) => {
    const { sheet, range } = pageOf();
    const [a, b] = span(range, dim);
    if (hide) return sizeLines(dim, a, b, 0);
    const sizes = dim === "row" ? sheet.rowH : sheet.colW;
    const hidden = Object.keys(sizes)
      .map(Number)
      .filter((i) => sizes[i] === 0 && i >= a - 1 && i <= b + 1);
    return act(() =>
      hidden.length
        ? {
            type: "sizes",
            sheetId: sheet.id,
            dim,
            sizes: hidden.map((i) => [i, null]),
          }
        : null
    );
  };
  const autoFit = (dim, from, to = from) =>
    act(({ sheet, si }) => {
      const sizes = [];
      if (dim === "row") {
        for (let i = from; i <= to; i++)
          if (sheet.rowH[i] != null) sizes.push([i, null]);
      } else {
        const valueAt = valueReader(si);
        const canvas = document.createElement("canvas").getContext("2d");
        const widths = new Map();
        const page = engineOf(bookRef.current).page(si) || sheet;
        for (const [k, cell] of page.cells) {
          const { r, c } = unkey(k);
          if (c < from || c > to || mergeAt(sheet, r, c)) continue;
          const s = cell.s || {};
          const text = displayValue(valueAt(r, c), s.fmt, cell.f);
          if (!text) continue;
          canvas.font = `${s.b ? "bold " : ""}${
            ((s.size || DEFAULT_SIZE) * 4) / 3
          }px "${s.font || DEFAULT_FONT}"`;
          for (const line of text.split("\n"))
            widths.set(
              c,
              Math.max(
                widths.get(c) || 40,
                Math.ceil(canvas.measureText(line).width) +
                  (chipOf(cell, valueAt(r, c)) ? CHIP_ROOM : 12)
              )
            );
        }
        for (const [c, w] of widths) sizes.push([c, Math.min(w, 2000)]);
      }
      return sizes.length
        ? { type: "sizes", sheetId: sheet.id, dim, sizes }
        : null;
    });
  const freeze = (dim, n) =>
    act(({ sheet }) => ({
      type: "sheetProps",
      sheetId: sheet.id,
      props: {
        frozen: { ...sheet.frozen, [dim === "row" ? "rows" : "cols"]: n },
      },
    }));

  // ---------------- gráficos
  const putChart = (chart) => {
    const old = bookRef.current.charts.find((c) => c.id === chart.id);
    // Mover e redimensionar em seguida são passos diferentes: o grupo diz o que mudou
    const changed =
      old && Object.keys(chart).filter((name) => chart[name] !== old[name]);
    return act(
      () => ({ type: "chart", id: chart.id, chart }),
      old ? `chart|${chart.id}|${changed}` : null
    );
  };
  const removeChart = (id) => {
    if (act(() => ({ type: "chart", id, chart: null }))) setSelectedChart(null);
  };
  const defaultChartRange = () => {
    const { si, sheet: raw, range } = pageOf();
    const sheet = engineOf(bookRef.current).page(si) || raw;
    if (!isSingle(range)) return clampToUsed(sheet, range);
    const used = usedRange(sheet);
    return used
      ? { r1: 0, c1: 0, r2: Math.min(used.r2, 20), c2: Math.min(used.c2, 6) }
      : cell1(0, 0);
  };
  /** Cópia de um gráfico na página atual, um pouco deslocada. */
  const cloneChart = (source) => {
    const { sheet } = pageOf();
    const chart = {
      ...source,
      id: uid("ch"),
      x: source.x + 24,
      y: source.y + 24,
      sheetId: sheet.id,
    };
    // Dados de outra página não acompanham: o gráfico lê a página em que está
    if (
      chart.data &&
      (chart.data.r2 >= sheet.rows || chart.data.c2 >= sheet.cols)
    )
      chart.data = null;
    if (putChart(chart)) setSelectedChart(chart.id);
  };
  const draftChart = (type) => {
    const { sheet } = pageOf();
    const n = bookRef.current.charts.filter(
      (c) => c.sheetId === sheet.id
    ).length;
    return newChart(sheet.id, type, defaultChartRange(), {
      x: 90 + (n % 5) * 24,
      y: 50 + (n % 5) * 24,
    });
  };

  // ---------------- área de transferência
  const copySelection = (cut = false) => {
    if (!commitPending()) return null;
    const chart = bookRef.current.charts.find((c) => c.id === selectedChart);
    if (chart) {
      clipRef.current = {
        kind: "chart",
        chart,
        text: `[Gráfico] ${chart.title || chart.id}`,
      };
      setCopied(null);
      if (cut) removeChart(chart.id);
      return clipRef.current;
    }
    const { sheet, si, range } = pageOf();
    if (areaOf(clampToUsed(sheet, range)) > LIMITS.maxCells * 10) return null;
    const calc = engineOf(bookRef.current);
    const block = copyBlock(
      calc.page(si) || sheet,
      range,
      valueReader(si),
      cut && !readOnlyRef.current,
      (r, c) => calc.ownerOf(si, r, c)
    );
    if (block.cut && block.from.r2 !== block.range.r2) {
      appNotify.warning(
        "Não dá para recortar linhas filtradas",
        "Copie e cole, ou remova o filtro antes de recortar."
      );
      return null;
    }
    clipRef.current = block;
    setCopied({ sheetId: sheet.id, range: block.from });
    return block;
  };
  /**
   * text: o que está na área de transferência do sistema (null se não deu para ler).
   * Se for o mesmo texto que saiu daqui, cola com fórmulas e formatação.
   */
  const paste = (text, mode = "all") => {
    if (readOnlyRef.current) return;
    const clip = clipRef.current;
    const same = (s) => s.replace(/\r\n?/g, "\n").replace(/\n+$/, "");
    const mine =
      clip && (text == null || same(text) === same(clip.text)) ? clip : null;
    if (mine?.kind === "chart") {
      cloneChart(mine.chart);
      return;
    }
    if (!mine && !text) return;
    if (!commitPending()) return;
    let range = null;
    const ok = act(({ sheet, active, range: target }, { sheets }) => {
      const from = mine?.cut && sheets.find((s) => s.id === mine.sheetId);
      const done = mine
        ? pasteBlockOp(sheet, target, mine, mode, from || null)
        : pasteTextOp(sheet, active, text);
      range = done.range;
      return done.op;
    });
    if (!ok) return;
    if (mine?.cut) {
      clipRef.current = null;
      setCopied(null);
    }
    setSel({
      active: { r: range.r1, c: range.c1 },
      range: expandToMerges(pageOf().sheet, range),
      noScroll: true,
    });
  };
  const startPaint = () => {
    if (readOnlyRef.current) return;
    if (painting) {
      setPainting(null);
      return;
    }
    const { sheet, range } = pageOf();
    setPainting(copyBlock(sheet, range, () => null));
  };
  /** Chamado quando a pessoa termina de escolher onde pintar. */
  const finishPaint = () => {
    if (!painting) return;
    setPainting(null);
    const h = painting.range.r2 - painting.range.r1;
    const w = painting.range.c2 - painting.range.c1;
    const { range } = pageOf();
    if (rangeAddr(range) === rangeAddr(painting.range)) return;
    const target = norm({
      r1: range.r1,
      c1: range.c1,
      r2: Math.max(range.r2, range.r1 + h),
      c2: Math.max(range.c2, range.c1 + w),
    });
    act(({ sheet }) =>
      onlyVisible(
        sheet,
        paintOp(
          sheet,
          {
            ...target,
            r2: Math.min(target.r2, sheet.rows - 1),
            c2: Math.min(target.c2, sheet.cols - 1),
          },
          painting
        )
      )
    );
  };
  const cancelMarks = () => {
    setCopied(null);
    setPainting(null);
  };

  // ---------------- localizar e substituir
  const pagesOf = (all) => {
    const { sheets } = bookRef.current;
    return all
      ? sheets.map((_, i) => i).filter((i) => !sheets[i].hidden)
      : [pageOf().si];
  };
  /** Resultados fora das linhas que o filtro escondeu. */
  const search = (target, pages, query, matchCase) =>
    findCells(target, pages, query, matchCase).filter(
      (h) => !filteredRows(target.sheets[h.si])?.has(h.r)
    );
  const find = (query, { matchCase, all }) => {
    if (!commitPending()) return false;
    const { si, active } = pageOf();
    const hit = nextHit(
      search(bookRef.current, pagesOf(all), query, matchCase),
      { si, ...active }
    );
    if (hit) goTo(cell1(hit.r, hit.c), bookRef.current.sheets[hit.si].id);
    return Boolean(hit);
  };
  const replace = (query, text, options) => {
    act(({ sheet, si, active }) => {
      const k = key(active.r, active.c);
      const here = search(bookRef.current, [si], query, options.matchCase).some(
        (h) => h.r === active.r && h.c === active.c
      );
      return here
        ? cellsOp(sheet, [
            [
              k,
              replaceInCell(sheet.cells.get(k), query, text, options.matchCase),
            ],
          ])
        : null;
    });
    return find(query, options);
  };
  const replaceAll = (query, text, { matchCase, all }) => {
    let count = 0;
    const ok = act((_, target) => {
      const byPage = new Map();
      for (const h of search(target, pagesOf(all), query, matchCase)) {
        const sheet = target.sheets[h.si];
        const k = key(h.r, h.c);
        if (!byPage.has(sheet)) byPage.set(sheet, []);
        byPage
          .get(sheet)
          .push([k, replaceInCell(sheet.cells.get(k), query, text, matchCase)]);
        count += 1;
      }
      if (!count) return null;
      return {
        type: "batch",
        ops: [...byPage].map(([sheet, cells]) => cellsOp(sheet, cells)),
      };
    });
    return ok ? count : 0;
  };

  /** Conteúdo para salvar; a célula em digitação entra por commitPending. */
  const snapshot = () => {
    const target = bookRef.current;
    if (payloadRef.current?.book !== target) {
      const calc = engineOf(target);
      payloadRef.current = {
        book: target,
        payload: buildSheetsPayload(target, {
          calculate: (si, r, c) => calc.value(si, r, c),
        }),
      };
    }
    return payloadRef.current.payload;
  };

  /** Página atual já com o que acabou de ser confirmado, para exportar. */
  const currentPage = () => {
    const { sheet: page, si } = pageOf();
    return {
      sheet: engineOf(bookRef.current).page(si) || page,
      valueAt: valueReader(si),
    };
  };

  const sheetIndex = Math.max(
    0,
    book.sheets.findIndex((s) => s.id === activeId)
  );
  const sheet = book.sheets[sheetIndex];
  const sel = useMemo(() => clampSelection(selState, sheet), [selState, sheet]);

  return {
    book,
    sheet,
    sheetIndex,
    engine,
    sel,
    editing,
    selectedChart,
    painting,
    copied: copied?.sheetId === sheet.id ? copied.range : null,
    canUndo: (shared || historyRef.current).canUndo(),
    canRedo: (shared || historyRef.current).canRedo(),
    hasClip: Boolean(clipRef.current),
    formulaAt: (r, c) => {
      const cell = sheet.cells.get(key(r, c));
      return cell?.f != null ? `=${toLocale(cell.f)}` : editText(cell);
    },
    bookNow: () => bookRef.current,
    setSel,
    setEditing,
    setSelectedChart,
    receive,
    commitPending,
    commitEdit,
    startEdit,
    moveActive,
    currentPage,
    undo,
    redo,
    goTo,
    openSheet,
    showSheet,
    stepSheet,
    addSheet,
    duplicateSheet,
    removeSheet,
    renameSheet,
    moveSheet,
    setSheetProps,
    applyStyle,
    toggleStyle,
    decimals,
    borders,
    merge,
    clearValues,
    trimSpaces,
    setLink,
    sort,
    toggleFilter,
    filterColumn,
    reapplyFilter,
    sortFilter,
    filterInfo,
    setNote,
    addThread,
    changeThread,
    insertTable,
    chooseOption,
    saveRule,
    removeRule,
    fill,
    fillDown,
    insertLines,
    addLines,
    removeLines,
    resize,
    hideLines,
    putChip,
    removeChip,
    rate,
    applyRating,
    autoFit,
    freeze,
    putChart,
    removeChart,
    cloneChart,
    draftChart,
    defaultChartRange,
    copySelection,
    paste,
    startPaint,
    finishPaint,
    cancelMarks,
    find,
    replace,
    replaceAll,
    snapshot,
  };
}
