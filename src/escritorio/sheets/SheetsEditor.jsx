import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ChevronDown,
  ExternalLink,
  Menu,
  MessageSquareText,
  Plus,
  X,
} from "lucide-react";
import { appNotify } from "../desktop/notify.js";
import MenuBar, { ContextMenu } from "../docs/MenuBar.jsx";
import { CommentsHistory } from "../docs/Comments.jsx";
import { PALETTE } from "../docs/Toolbar.jsx";
import useCompact, { COMPACT } from "../useCompact.js";
import "../docs/docs.css";
import "./sheets.css";
import { CommentWindow, MarkHover, NoteWindow } from "./CellMarks.jsx";
import { AddLinesPop } from "./AddLines.jsx";
import ChartDialog from "./ChartDialog.jsx";
import ChipCard from "./ChipCard.jsx";
import ChipPicker from "./ChipPicker.jsx";
import Grid, { canPoint } from "./Grid.jsx";
import PrintView from "./PrintView.jsx";
import {
  ConfirmDialog,
  FindDialog,
  LinkDialog,
  ShortcutsDialog,
} from "./SheetsDialogs.jsx";
import DropdownMenu from "./DropdownMenu.jsx";
import FilterMenu from "./FilterMenu.jsx";
import FunctionsDialog from "./FunctionsDialog.jsx";
import RulesPanel from "./RulesPanel.jsx";
import SheetsToolbar from "./SheetsToolbar.jsx";
import TablesPanel from "./TablesPanel.jsx";
import {
  CHART_TYPES,
  chartPngBlob,
  chartSvg,
  chartSvgBlob,
  readChartData,
} from "./charts.js";
import { displayValue, generalNumber } from "./format.js";
import {
  addr,
  colName,
  expandToMerges,
  key,
  mergeAt,
  norm,
  parseRange,
  rangeAddr,
  uid,
  usedRange,
} from "./model.js";
import { openSheets } from "./sheetsDocument.logic.js";
import {
  areaOf,
  cell1,
  clampToUsed,
  dataEdge,
  isSingle,
} from "./sheetsEdit.logic.js";
import {
  buildMenus,
  chartMenuItems,
  gridMenuItems,
  sheetMenuItems,
} from "./sheetsMenus.js";
import { delimitedBlob, sheetToDelimited } from "./csvExport.logic.js";
import {
  filterColumnAt,
  filterSummary,
  filteredRows,
  withFilteredRows,
} from "./sheetsFilter.logic.js";
import {
  addressIn,
  isAllowed,
  readAddresses,
  ruleAt,
  ruleOptions,
} from "./sheetsRules.logic.js";
import { CHIP_TYPES, chipOf } from "./sheetsChips.logic.js";
import { newMarkId, noteAt, threadsAt } from "./sheetsMarks.logic.js";
import useSheetsController from "./useSheetsController.js";

const ARROWS = {
  ArrowDown: [1, 0],
  ArrowUp: [-1, 0],
  ArrowRight: [0, 1],
  ArrowLeft: [0, -1],
};
const HOVER_IN = 300;
const HOVER_OUT = 250;
const HOVER_W = 270;
const CHIP_NAMES = Object.fromEntries(CHIP_TYPES);
const CHART_NAMES = Object.fromEntries(CHART_TYPES);

const download = (blob, name) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name.replace(/[\\/:*?"<>|]+/g, "-");
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** Ao lado da célula, para o aviso não cobrir as de baixo. */
const besideBox = (box) => {
  const right = box.left + box.width + 2;
  const fits = right + HOVER_W <= window.innerWidth;
  return {
    left: fits ? right : box.left - HOVER_W,
    top: box.top - 2,
    width: 0,
    height: 0,
  };
};

/**
 * gEdition Sheets sobre o núcleo do Escritório.
 * Contrato: recebe o conteúdo, registra getSnapshot e avisa mudanças.
 */
export default function SheetsEditor({
  content,
  readOnly: fileReadOnly,
  theme,
  fileName,
  registerSnapshot,
  notifyChange,
  registerCommands,
  author = "",
  authorId = null,
  fileId = null,
}) {
  const compact = useCompact();
  const opened = openSheets(content);
  const ctlRef = useRef(null);
  const readOnly = fileReadOnly || opened.readOnly || compact;
  const ctl = useSheetsController({
    content,
    readOnly,
    notifyChange,
  });
  const { book, sheet, sheetIndex, engine, sel, editing } = ctl;
  // Com o que as fórmulas espalharam nas células vazias: só para mostrar, somar e imprimir
  const page = engine.page(sheetIndex) || sheet;
  // Linha filtrada tem altura zero só na tela; a altura dela continua guardada
  const shown = useMemo(() => withFilteredRows(page), [page]);
  const { active, range } = sel;

  const [zoom, setZoom] = useState(100);
  const [showFormulas, setShowFormulas] = useState(false);
  const [menu, setMenu] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [chartForm, setChartForm] = useState(null);
  const [renaming, setRenaming] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [printing, setPrinting] = useState(false);
  const [nameBox, setNameBox] = useState(null);
  // Janela presa a uma célula: opções do menu suspenso ou filtro da coluna
  const [pop, setPop] = useState(null);
  // Painel ao lado: { kind: "comments" | "tables" }, ou o das regras,
  // { sheetId, draft }; draft null mostra a lista da página
  const [panel, setPanel] = useState(null);
  // Célula marcada debaixo do ponteiro: { r, c, sheetId, box }
  const [hover, setHover] = useState(null);
  const hoverRef = useRef({ timer: null, at: null });
  const [removingThread, setRemovingThread] = useState(null);
  const [notices, setNotices] = useState(opened.notices);

  const rootRef = useRef(null);
  const sinkRef = useRef(null);
  const editorRef = useRef(null);
  const boxRef = useRef(null);
  const barRef = useRef(null);
  const pasteModeRef = useRef("all");
  ctlRef.current = ctl;

  const baseName = String(fileName || "Planilha").replace(
    /\.(msheet|xlsx)$/i,
    ""
  );
  const focusGrid = useCallback(() => {
    // Já, para não perder a próxima tecla; e de novo se o campo com foco sair da tela
    sinkRef.current?.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      if (document.activeElement === document.body)
        sinkRef.current?.focus({ preventScroll: true });
    });
  }, []);

  // ---------------- contrato com o Escritório
  useEffect(() => {
    registerSnapshot(
      () => ctlRef.current.snapshot(),
      () => ctlRef.current.commitPending()
    );
    return () => registerSnapshot(null);
  }, [registerSnapshot]);

  const exportPage = useCallback(
    (sep, extension) => {
      const current = ctlRef.current;
      if (!current.commitPending()) return;
      const page = current.currentPage();
      const text = sheetToDelimited(page.sheet, page.valueAt, sep);
      download(
        delimitedBlob(text, sep),
        `${baseName} - ${page.sheet.name}.${extension}`
      );
    },
    [baseName]
  );
  const exportCsv = useCallback(() => exportPage(";", "csv"), [exportPage]);
  const exportTsv = useCallback(() => exportPage("\t", "tsv"), [exportPage]);
  const exportXlsx = useCallback(async () => {
    if (!ctlRef.current.commitPending()) return;
    try {
      const { exportXlsx: build } = await import("./xlsxExport.js");
      download(await build(ctlRef.current.snapshot()), `${baseName}.xlsx`);
    } catch (err) {
      appNotify.error("Não foi possível exportar para o Excel", err.message);
    }
  }, [baseName]);
  const print = useCallback(() => {
    if (ctlRef.current.commitPending()) setPrinting(true);
  }, []);
  useEffect(() => {
    registerCommands?.({
      downloadCopy: exportXlsx,
      exports: [
        { id: "xlsx", label: "Excel (.xlsx)", run: exportXlsx },
        { id: "csv", label: "CSV, só esta página", run: exportCsv },
        { id: "tsv", label: "TSV, só esta página", run: exportTsv },
        { id: "pdf", label: "PDF, pela impressão", run: print },
      ],
    });
    return () => registerCommands?.(null);
  }, [exportCsv, exportTsv, exportXlsx, print, registerCommands]);

  useEffect(() => {
    if (!printing) return undefined;
    const title = document.title;
    document.title = baseName;
    const timer = setTimeout(() => {
      window.print();
      setPrinting(false);
    }, 100);
    return () => {
      clearTimeout(timer);
      document.title = title;
    };
  }, [baseName, printing]);

  useEffect(() => {
    focusGrid();
  }, [focusGrid]);
  // Outra página é outra grade: o foco acompanha
  useLayoutEffect(() => {
    if (document.activeElement === document.body)
      sinkRef.current?.focus({ preventScroll: true });
  }, [sheet.id]);
  // A tela ficou estreita com uma célula aberta: guarda o texto antes de travar
  useEffect(() => {
    const query = window.matchMedia(COMPACT);
    const onChange = () => ctlRef.current.commitPending();
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  // ---------------- digitação
  const editKey = editing
    ? `${editing.sheetId}:${editing.r},${editing.c}:${Boolean(editing.fromBar)}`
    : null;
  const fromBar = Boolean(editing?.fromBar);
  useLayoutEffect(() => {
    if (!editKey) return;
    const input = fromBar ? barRef.current : editorRef.current;
    if (!input || document.activeElement === input) return;
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
  }, [editKey, fromBar]);

  const finishEdit = (move) => {
    if (ctl.commitEdit(move)) focusGrid();
  };
  const cancelEdit = () => {
    ctl.setEditing(null);
    focusGrid();
  };
  const editorKey = (e) => {
    if (e.nativeEvent.isComposing || !editing) return;
    if (e.key === "Enter" && e.altKey) {
      e.preventDefault();
      const input = e.currentTarget;
      const { selectionStart: a, selectionEnd: b } = input;
      ctl.setEditing({
        ...editing,
        text: `${editing.text.slice(0, a)}\n${editing.text.slice(b)}`,
      });
      requestAnimationFrame(() => input.setSelectionRange(a + 1, a + 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      finishEdit([e.shiftKey ? -1 : 1, 0]);
    } else if (e.key === "Tab") {
      e.preventDefault();
      finishEdit([0, e.shiftKey ? -1 : 1]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      cancelEdit();
    } else if (
      ARROWS[e.key] &&
      editing.mode === "enter" &&
      !editing.fromBar &&
      !canPoint(editing.text, e.currentTarget.selectionStart)
    ) {
      e.preventDefault();
      finishEdit(ARROWS[e.key]);
    }
  };

  // ---------------- gráficos
  const charts = useMemo(
    () => book.charts.filter((c) => c.sheetId === sheet.id),
    [book.charts, sheet.id]
  );
  const chart = charts.find((c) => c.id === ctl.selectedChart) || null;
  const openChart = (target) => {
    ctl.setSelectedChart(target.id);
    if (!readOnly) setChartForm({ initial: target });
  };
  const exportChart = async (target, kind) => {
    const data = readChartData(target, shown, sheetIndex, engine);
    const svg = chartSvg(target, data, target.w, target.h);
    const name = target.title || CHART_NAMES[target.type];
    try {
      const blob =
        kind === "svg"
          ? chartSvgBlob(svg)
          : await chartPngBlob(svg, target.w, target.h);
      download(blob, `${name}.${kind}`);
    } catch {
      appNotify.error(
        "Não foi possível baixar o gráfico",
        "Tente baixar em SVG."
      );
    }
  };

  // ---------------- filtro e menus suspensos
  const optionsOf = useMemo(() => {
    const known = new Map();
    return (rule) => {
      if (!known.has(rule)) known.set(rule, ruleOptions(rule, book, engine));
      return known.get(rule);
    };
  }, [book, engine]);
  /** Abre junto da célula, depois que a grade rolar até ela. */
  const openPop = (kind, r, c, extra) => {
    const reads = ["note", "comment", "chip"].includes(kind);
    if ((readOnly && !reads) || !ctl.commitPending()) return;
    leaveHover();
    const m = mergeAt(sheet, r, c);
    ctl.setSelectedChart(null);
    ctl.setSel({ active: { r, c }, range: m || cell1(r, c) });
    requestAnimationFrame(() =>
      setPop({
        kind,
        r,
        c,
        sheetId: sheet.id,
        box: boxRef.current(r, c),
        ...extra,
      })
    );
  };
  const openFilter = (c) => {
    if (!ctl.commitPending()) return;
    const info = ctl.filterInfo(c);
    if (info) openPop("filter", sheet.filter.range.r1, c, { info });
  };
  const openAddLines = (dim, box) => {
    if (!box) openPop("lines", active.r, active.c, { dim });
    // Junto do botão "+": marcar a célula ativa rolaria a página de volta até ela
    else if (!readOnly && ctl.commitPending())
      setPop({ kind: "lines", ...active, sheetId: sheet.id, box, dim });
  };
  const addLines = (dim, count) => {
    if (!ctl.addLines(dim, count)) return;
    setPop(null);
    focusGrid();
  };
  const drops = {
    optionsOf,
    open: (r, c) => openPop("drop", r, c),
    openFilter,
  };

  // ---------------- notas e comentários
  function leaveHover() {
    clearTimeout(hoverRef.current.timer);
    hoverRef.current = { timer: null, at: null };
    setHover(null);
  }
  const hoverCell = (cell) => {
    const now = hoverRef.current;
    const at = cell && key(cell.r, cell.c);
    if (at === now.at) return;
    clearTimeout(now.timer);
    now.at = at;
    if (cell && (pop || menu || editing)) return;
    now.timer = setTimeout(
      () =>
        setHover(
          cell && {
            ...cell,
            sheetId: sheet.id,
            box: besideBox(boxRef.current(cell.r, cell.c)),
          }
        ),
      cell ? HOVER_IN : HOVER_OUT
    );
  };
  useEffect(() => () => clearTimeout(hoverRef.current.timer), []);
  const openMark = (kind, r = active.r, c = active.c) => {
    const note = noteAt(sheet, r, c);
    const threads = threadsAt(sheet, r, c);
    const mine = kind === "note" ? note : threads.length;
    if (!mine && readOnly) return;
    if (!mine && (note || threads.length)) {
      // O Excel guarda um ou outro em cada célula
      appNotify.info(
        note
          ? "Esta célula já tem uma nota"
          : "Esta célula já tem um comentário",
        note
          ? "Para comentar aqui, exclua a nota primeiro."
          : "Escreva uma resposta nele, ou exclua o comentário para pôr uma nota."
      );
      openPop(note ? "note" : "comment", r, c);
      return;
    }
    openPop(kind, r, c);
  };
  const me = { name: author, id: authorId };
  const stamp = (text) => ({
    id: newMarkId(),
    author,
    authorId,
    createdAt: Date.now(),
    text,
  });
  const commentActions = {
    submitDraft: (_, text) => {
      if (ctl.addThread(pop.sheetId, pop.r, pop.c, stamp(text))) closePop(true);
    },
    cancelDraft: () => closePop(true),
    edit: (id, text) =>
      ctl.changeThread(id, (t) => ({ ...t, text, editedAt: Date.now() })),
    remove: (id) => {
      setPop(null);
      setRemovingThread(id);
    },
    resolve: (id, resolved) => {
      const ok = ctl.changeThread(id, (t) => ({ ...t, resolved }));
      if (ok && resolved && pop) closePop(true);
    },
    reply: (id, text) =>
      ctl.changeThread(id, (t) => ({
        ...t,
        replies: [...t.replies, stamp(text)],
      })),
    editReply: (id, replyId, text) =>
      ctl.changeThread(id, (t) => ({
        ...t,
        replies: t.replies.map((r) =>
          r.id === replyId ? { ...r, text, editedAt: Date.now() } : r
        ),
      })),
    removeReply: (id, replyId) =>
      ctl.changeThread(id, (t) => ({
        ...t,
        replies: t.replies.filter((r) => r.id !== replyId),
      })),
  };
  const openCount = book.sheets.reduce(
    (sum, s) => sum + (s.comments || []).filter((t) => !t.resolved).length,
    0
  );
  /** Todas as conversas da pasta, na ordem das páginas e das células. */
  const history = useMemo(() => {
    if (panel?.kind !== "comments") return null;
    const list = book.sheets.flatMap((s, si) =>
      (s.comments || []).map((t) => {
        const cell = s.cells.get(key(t.r, t.c));
        const text = displayValue(
          engine.value(si, t.r, t.c),
          cell?.s?.fmt,
          cell?.f
        );
        const where =
          book.sheets.length > 1
            ? `${s.name}, ${addr(t.r, t.c)}`
            : addr(t.r, t.c);
        return { ...t, si, quote: text ? `${where}: ${text}` : where };
      })
    );
    list.sort((a, b) => a.si - b.si || a.r - b.r || a.c - b.c);
    return {
      list,
      places: Object.fromEntries(list.map((t, i) => [t.id, { from: i }])),
    };
  }, [book, engine, panel?.kind]);
  const openFromHistory = (id) => {
    const thread = history.list.find((t) => t.id === id);
    if (!thread || !ctl.commitPending()) return;
    const page = book.sheets[thread.si];
    ctl.goTo(cell1(thread.r, thread.c), page.id);
    // Outra página é outra grade: espera ela medir o próprio tamanho
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        setPop({
          kind: "comment",
          r: thread.r,
          c: thread.c,
          sheetId: page.id,
          box: boxRef.current(thread.r, thread.c),
        })
      )
    );
  };
  const chipAt = (r, c) =>
    chipOf(sheet.cells.get(key(r, c)), engine.value(sheetIndex, r, c));
  const popHere = pop?.sheetId === sheet.id ? pop : null;
  const popChip = popHere?.kind === "chip" ? chipAt(pop.r, pop.c) : null;
  const hoverHere =
    hover?.sheetId === sheet.id && !pop && !menu && !editing ? hover : null;
  const hoverNote = hoverHere && noteAt(sheet, hoverHere.r, hoverHere.c);
  const hoverThreads = hoverHere
    ? threadsAt(sheet, hoverHere.r, hoverHere.c, { resolved: false })
    : [];

  const closePop = (refocus) => {
    setPop(null);
    if (refocus) focusGrid();
  };
  // ---------------- ícones inteligentes
  const openChip = (r, c) => {
    if (!ctl.painting) openPop("chip", r, c);
  };
  const insertChip = (type) => {
    if (readOnly || !ctl.commitPending()) return;
    if (type === "classificacao") {
      ctl.applyRating();
      return;
    }
    const m = mergeAt(sheet, active.r, active.c);
    const r = m?.r1 ?? active.r;
    const c = m?.c1 ?? active.c;
    if (ruleAt(sheet, r, c)) {
      appNotify.info(
        "Esta célula tem um menu suspenso",
        "Escolha outra célula ou remova o menu suspenso antes."
      );
      return;
    }
    openPop("pick", r, c, { chip: type });
  };
  /** Menu da célula ativa, se houver: filtro no cabeçalho, opções ou ícone. */
  const openCellMenu = () => {
    if (readOnly) {
      if (!chipAt(anchor.r, anchor.c)) return false;
      openChip(anchor.r, anchor.c);
      return true;
    }
    const m = mergeAt(sheet, active.r, active.c);
    const r = m?.r1 ?? active.r;
    const c = m?.c1 ?? active.c;
    if (filterColumnAt(sheet, r, c) != null) openFilter(c);
    else if (ruleAt(sheet, r, c)) drops.open(r, c);
    else if (chipAt(r, c)) openChip(r, c);
    else return false;
    return true;
  };
  const popRule =
    pop?.kind === "drop" && pop.sheetId === sheet.id
      ? ruleAt(sheet, pop.r, pop.c)
      : null;
  const textAt = (r, c) => {
    const cell = shown.cells.get(key(r, c));
    if (!cell) return "";
    return displayValue(engine.value(sheetIndex, r, c), cell.s?.fmt, cell.f);
  };
  const draftOf = (rule, sheetId) => {
    const from =
      rule.source && book.sheets.find((s) => s.id === rule.source.sheetId);
    return {
      rule,
      where: rule.ranges.map(rangeAddr).join(", "),
      from: from ? addressIn(from, rule.source, sheetId) : "",
      items: rule.items,
    };
  };
  const openRule = (rule) =>
    setPanel({ sheetId: sheet.id, draft: draftOf(rule, sheet.id) });
  const newRule = () => {
    // Já com o que foi digitado na seleção, se forem poucos valores
    const rg = clampToUsed(shown, range);
    const texts = new Set();
    if (areaOf(rg) <= 20_000)
      for (let r = rg.r1; r <= rg.r2; r++)
        for (let c = rg.c1; c <= rg.c2; c++) {
          const text = textAt(r, c).trim();
          if (text) texts.add(text);
        }
    const found = texts.size && texts.size <= 30;
    setPanel({
      sheetId: sheet.id,
      isNew: true,
      draft: {
        rule: {
          id: uid("dv"),
          ranges: [],
          items: [],
          source: null,
          multiple: false,
          strict: true,
          style: "chip",
          help: "",
        },
        where: rangeAddr(range),
        from: "",
        items: (found ? [...texts] : ["Opção 1", "Opção 2"]).map((text) => ({
          text,
          color: null,
        })),
      },
    });
  };
  /** Pelo menu: a regra da célula ativa ou, se não há, uma nova. */
  const editDropdown = () => {
    if (readOnly || !ctl.commitPending()) return;
    const rule = ruleAt(sheet, active.r, active.c);
    if (rule) openRule(rule);
    else newRule();
  };
  const panelSheet =
    panel && !readOnly && book.sheets.find((s) => s.id === panel.sheetId);
  // Com a lista aberta, ela acompanha a página; uma regra aberta fica na dela
  const rulesSheet = panel?.draft ? panelSheet : panelSheet && sheet;
  const closePanel = () => {
    setPanel(null);
    focusGrid();
  };

  // ---------------- comandos usados pelos menus
  const copy = (cut) => {
    const block = ctl.copySelection(cut);
    if (block) navigator.clipboard?.writeText(block.text).catch(() => {});
  };
  const pasteFromMenu = async (mode) => {
    let text = null;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      if (!ctl.hasClip) {
        appNotify.info(
          "O sistema não permitiu ler a área de transferência",
          "Use Ctrl+V para colar."
        );
        return;
      }
    }
    ctlRef.current.paste(text, mode);
  };
  const insertFunction = (
    name,
    { range: useRange = true, args = true } = {}
  ) => {
    if (!ctl.commitPending()) return;
    const rg = clampToUsed(shown, range);
    const row = rg.r2 + 1;
    if (!useRange || isSingle(rg) || row >= sheet.rows) {
      ctl.startEdit(args ? `=${name}(` : `=${name}()`, { mode: "edit" });
      return;
    }
    // Com um intervalo selecionado, a fórmula vai logo abaixo dele
    ctl.goTo(cell1(row, rg.c1));
    ctl.startEdit(`=${name}(${rangeAddr(rg)})`, {
      mode: "edit",
      at: { r: row, c: rg.c1 },
    });
  };
  const clear = () => {
    if (chart) ctl.removeChart(chart.id);
    else ctl.clearValues();
  };
  const ui = {
    readOnly,
    zoom,
    setZoom,
    showFormulas,
    toggleFormulas: () => setShowFormulas((on) => !on),
    openDialog: (name) => {
      if (ctl.commitPending()) setDialog(name);
    },
    openChart,
    exportChart,
    insertChart: (type) => {
      if (ctl.commitPending()) setChartForm({ draft: ctl.draftChart(type) });
    },
    insertFunction,
    copy,
    pasteFromMenu,
    clear,
    print,
    exportCsv,
    exportTsv,
    exportXlsx,
    fullscreen: () => rootRef.current?.requestFullscreen?.(),
    editDropdown,
    openRules: () => {
      if (ctl.commitPending()) setPanel({ sheetId: sheet.id, draft: null });
    },
    openMark,
    insertChip,
    openAddLines,
    openTables: () => {
      if (ctl.commitPending()) setPanel({ kind: "tables" });
    },
    startRename: setRenaming,
    confirmRemoveSheet: setRemoving,
  };
  const closeDialog = () => {
    setDialog(null);
    focusGrid();
  };
  const openMenu = (e, items) => {
    if (items.length) setMenu({ x: e.clientX, y: e.clientY, items });
  };

  // ---------------- copiar e colar pelo teclado
  useEffect(() => {
    const inGrid = () => document.activeElement === sinkRef.current;
    const onCopy = (e) => {
      if (!inGrid()) return;
      e.preventDefault();
      const block = ctlRef.current.copySelection(e.type === "cut");
      if (block) e.clipboardData.setData("text/plain", block.text);
    };
    const onPaste = (e) => {
      if (!inGrid()) return;
      e.preventDefault();
      ctlRef.current.paste(
        e.clipboardData.getData("text/plain"),
        pasteModeRef.current
      );
    };
    document.addEventListener("copy", onCopy);
    document.addEventListener("cut", onCopy);
    document.addEventListener("paste", onPaste);
    return () => {
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("cut", onCopy);
      document.removeEventListener("paste", onPaste);
    };
  }, []);

  // ---------------- teclado da grade
  const select = (from, to) =>
    ctl.setSel({
      active: from,
      range: expandToMerges(
        sheet,
        norm({ r1: from.r, c1: from.c, r2: to.r, c2: to.c })
      ),
    });
  const selectLines = (whole) =>
    ctl.setSel({
      active,
      whole,
      noScroll: true,
      range: {
        r1: whole === "row" ? range.r1 : 0,
        r2: whole === "row" ? range.r2 : sheet.rows - 1,
        c1: whole === "col" ? range.c1 : 0,
        c2: whole === "col" ? range.c2 : sheet.cols - 1,
      },
    });
  const chartKey = (e) => {
    const step = e.shiftKey ? 1 : 10;
    const move = ARROWS[e.key];
    if (move) {
      ctl.putChart({
        ...chart,
        x: Math.max(0, chart.x + move[1] * step),
        y: Math.max(0, chart.y + move[0] * step),
      });
    } else if (e.key === "Delete" || e.key === "Backspace")
      ctl.removeChart(chart.id);
    else if (e.key === "Escape") ctl.setSelectedChart(null);
    else if (e.key === "Enter") openChart(chart);
    else return false;
    return true;
  };
  const arrowKey = (e, [dr, dc], mod) => {
    if (e.shiftKey) {
      // Estende a partir da ponta oposta à célula ativa
      const end = {
        r: range.r1 === active.r ? range.r2 : range.r1,
        c: range.c1 === active.c ? range.c2 : range.c1,
      };
      select(
        active,
        mod ? dataEdge(sheet, end.r, end.c, dr, dc) : extendTo(end, dr, dc)
      );
    } else if (mod) {
      const to = dataEdge(sheet, active.r, active.c, dr, dc);
      select(to, to);
    } else ctl.moveActive(dr, dc);
  };
  const extendTo = (end, dr, dc) => {
    // Pula as linhas que o filtro escondeu
    const hidden = filteredRows(sheet);
    let r = end.r + dr;
    while (dr && hidden?.has(r)) r += dr;
    return {
      r: Math.max(0, Math.min(sheet.rows - 1, r)),
      c: Math.max(0, Math.min(sheet.cols - 1, end.c + dc)),
    };
  };
  const shortcuts = {
    z: (e) => (e.shiftKey ? ctl.redo() : ctl.undo()),
    y: ctl.redo,
    b: () => ctl.toggleStyle("b"),
    i: () => ctl.toggleStyle("i"),
    u: () => ctl.toggleStyle("u"),
    a: () => selectLines("all"),
    d: ctl.fillDown,
    h: () => ui.openDialog("find"),
    f: () => ui.openDialog("find"),
    k: () => {
      if (!readOnly) ui.openDialog("link");
    },
    p: print,
    ";": () => {
      const d = new Date();
      const two = (n) => String(n).padStart(2, "0");
      ctl.startEdit(
        `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`
      );
    },
    "`": ui.toggleFormulas,
    "'": ui.toggleFormulas,
    "\\": () => ctl.applyStyle(null),
  };
  const opensOnEnter = () => {
    const { r, c } = anchor;
    const rule = ruleAt(sheet, r, c);
    if (rule) return !readOnly && rule.style !== "plain";
    return Boolean(chipAt(r, c));
  };
  const plainKey = (e, mod) => {
    const single = isSingle(range) || mergeAt(sheet, active.r, active.c);
    switch (e.key) {
      case "Enter":
        if (e.shiftKey) ctl.moveActive(-1, 0);
        else if (single && opensOnEnter()) openCellMenu();
        else if (single && !readOnly)
          ctl.startEdit(undefined, { mode: "edit" });
        else ctl.moveActive(1, 0);
        return true;
      case "Tab":
        ctl.moveActive(0, e.shiftKey ? -1 : 1);
        return true;
      case "F2":
        if (e.shiftKey) {
          openMark("note");
          return true;
        }
        ctl.startEdit(undefined, { mode: "edit" });
        return true;
      case "Delete":
      case "Backspace":
        ctl.clearValues();
        return true;
      case "Escape":
        ctl.cancelMarks();
        return true;
      case "Home": {
        const to = { r: mod ? 0 : active.r, c: 0 };
        select(to, to);
        return true;
      }
      case "End": {
        const used = usedRange(shown) || { r2: 0, c2: 0 };
        const to = { r: mod ? used.r2 : active.r, c: used.c2 };
        select(to, to);
        return true;
      }
      case "PageDown":
      case "PageUp":
        ctl.moveActive(e.key === "PageDown" ? 25 : -25, 0);
        return true;
      case " ":
        if (mod) selectLines("col");
        else if (e.shiftKey) selectLines("row");
        else return false;
        return true;
      default:
        return false;
    }
  };
  const gridKey = (e) => {
    if (e.nativeEvent.isComposing) return;
    // AltGr chega como Ctrl+Alt e serve para digitar caracteres
    const mod = (e.ctrlKey || e.metaKey) && !e.altKey;
    if (chart && !mod && chartKey(e)) {
      e.preventDefault();
      return;
    }
    // Pelo lugar da tecla: em alguns teclados o AltGr troca a letra
    if (e.altKey && (e.ctrlKey || e.metaKey) && e.code === "KeyM") {
      e.preventDefault();
      openMark("comment");
      return;
    }
    if (e.altKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      if (e.key === "ArrowDown" && openCellMenu()) return;
      ctl.stepSheet(e.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (ARROWS[e.key]) {
      e.preventDefault();
      arrowKey(e, ARROWS[e.key], mod);
      return;
    }
    if (plainKey(e, mod)) {
      e.preventDefault();
      return;
    }
    if (!mod) return;
    const letter = e.key.toLowerCase();
    if (letter === "l" && e.shiftKey) {
      e.preventDefault();
      ctl.toggleFilter();
      return;
    }
    if (letter === "v") pasteModeRef.current = e.shiftKey ? "values" : "all";
    if (Object.hasOwn(shortcuts, letter)) {
      e.preventDefault();
      shortcuts[letter](e);
    }
  };
  /** F6 leva o foco da grade aos menus e de volta: o Tab anda pelas células. */
  const rootKey = (e) => {
    const modal = rootRef.current?.querySelector(".gd-modal");
    if (modal) {
      if (e.key !== "Tab") return;
      // O Tab circula dentro da janela aberta
      const fields = [
        ...modal.querySelectorAll("button, input, select, textarea, a[href]"),
      ].filter((el) => !el.disabled);
      const edge = e.shiftKey ? fields[0] : fields[fields.length - 1];
      if (document.activeElement !== edge) return;
      e.preventDefault();
      (e.shiftKey ? fields[fields.length - 1] : fields[0]).focus();
      return;
    }
    if (e.key === "Escape" && e.target.closest?.(".gd-toolbar")) {
      focusGrid();
      return;
    }
    if (e.key !== "F6") return;
    e.preventDefault();
    if (document.activeElement === sinkRef.current)
      rootRef.current?.querySelector(".gd-menubar-btn")?.focus();
    else if (ctl.commitPending()) focusGrid();
  };

  // Janela aberta: o teclado sai da grade
  const modalOpen = Boolean(dialog || chartForm || removing || removingThread);
  useEffect(() => {
    if (!modalOpen) return;
    const modal = rootRef.current?.querySelector(".gd-modal");
    if (!modal || modal.contains(document.activeElement)) return;
    (
      modal.querySelector(".gsh-chart-type.active") ||
      modal.querySelector("input, button")
    )?.focus();
  }, [modalOpen]);
  // O item usado sumiu da tela (menu, botão): o foco volta para a grade
  const recoverFocus = () =>
    requestAnimationFrame(() => {
      if (document.activeElement === document.body)
        sinkRef.current?.focus({ preventScroll: true });
    });

  // ---------------- caixa de nome, barra de fórmulas e resumo
  const activeMerge = mergeAt(sheet, active.r, active.c);
  const anchor = activeMerge
    ? { r: activeMerge.r1, c: activeMerge.c1 }
    : active;
  const activeCell = sheet.cells.get(key(anchor.r, anchor.c));
  let selectionName = rangeAddr(range);
  if (sel.whole === "all") selectionName = `A:${colName(sheet.cols - 1)}`;
  else if (sel.whole === "col")
    selectionName = `${colName(range.c1)}:${colName(range.c2)}`;
  else if (sel.whole === "row")
    selectionName = `${range.r1 + 1}:${range.r2 + 1}`;
  else if (activeMerge && rangeAddr(activeMerge) === selectionName)
    selectionName = addr(anchor.r, anchor.c);
  const goToName = (text) => {
    const target = parseRange(text.trim().toUpperCase());
    if (!target || target.r1 < 0) {
      appNotify.warning(
        "Endereço não encontrado",
        "Digite uma célula ou intervalo, como B2 ou A1:C10."
      );
      return;
    }
    if (ctl.commitPending()) ctl.goTo(target);
  };
  const summary = useMemo(() => {
    if (isSingle(range)) return null;
    const rg = clampToUsed(shown, range);
    if (areaOf(rg) > 200_000) return null;
    let sum = 0;
    let count = 0;
    let numbers = 0;
    const hidden = filteredRows(shown);
    for (let r = rg.r1; r <= rg.r2; r++)
      for (let c = rg.c1; c <= rg.c2 && !hidden?.has(r); c++) {
        const v = shown.cells.get(key(r, c))
          ? engine.value(sheetIndex, r, c)
          : null;
        if (v == null || v === "") continue;
        count += 1;
        if (typeof v === "number") {
          sum += v;
          numbers += 1;
        }
      }
    if (!count) return null;
    if (!numbers) return `Contagem: ${count}`;
    const total = generalNumber(Number(sum.toPrecision(15)));
    const mean = generalNumber(Number((sum / numbers).toPrecision(12)));
    return `Soma: ${total} · Média: ${mean} · Contagem: ${count}`;
  }, [engine, range, shown, sheetIndex]);

  // Explica o valor da célula ativa quando ele não é um resultado comum
  const cellNote = useMemo(() => {
    const { r, c } = anchor;
    const owner = engine.ownerOf(sheetIndex, r, c);
    if (owner)
      return `Faz parte do resultado da fórmula em ${addr(owner.r, owner.c)}`;
    const rule = ruleAt(sheet, r, c);
    if (rule) {
      const v = engine.value(sheetIndex, r, c);
      const text = displayValue(v, activeCell?.s?.fmt, activeCell?.f);
      if (!isAllowed(rule, v, text, optionsOf(rule)))
        return "Este valor não está nas opções do menu suspenso";
    }
    if (activeCell?.f == null) return null;
    const stop = engine.blockedBy(sheetIndex, r, c);
    if (stop)
      return stop.edge
        ? "O resultado não cabe: faltam linhas ou colunas até o fim da página"
        : `O resultado não cabe: libere a célula ${addr(stop.r, stop.c)}`;
    if (engine.state(sheetIndex, r, c) === "file")
      return "Valor do arquivo, não recalculado: a fórmula usa uma função que o Planilhas não conhece";
    if (engine.value(sheetIndex, r, c)?.code === "#CICLO!")
      return "Referência circular: a fórmula depende dela mesma";
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCell, anchor.r, anchor.c, engine, optionsOf, sheet, sheetIndex]);
  // Lido em voz alta com a célula: quem não vê a marca fica sabendo dela
  const openThreads = threadsAt(sheet, anchor.r, anchor.c, { resolved: false });
  const activeChip = chipAt(anchor.r, anchor.c);
  const spokenNote =
    [
      cellNote,
      activeChip && `Ícone de ${CHIP_NAMES[activeChip.type]}, Enter para abrir`,
      noteAt(sheet, anchor.r, anchor.c) && "Tem nota, Shift+F2 para abrir",
      openThreads.length > 0 && "Tem comentário, Ctrl+Alt+M para abrir",
    ]
      .filter(Boolean)
      .join(". ") || null;
  const footNote =
    summary ||
    (isSingle(range) || activeMerge ? cellNote : null) ||
    filterSummary(sheet);

  const pageMenu = (e, page, index) =>
    openMenu(
      e,
      sheetMenuItems(ctl, ui, page, index, [
        {
          label: "Sem cor",
          onClick: () => ctl.setSheetProps(page.id, { color: null }),
        },
        ...PALETTE[1].map((color) => ({
          render: (close) => (
            <button
              type="button"
              className="gd-menu-item gsh-item"
              onClick={() => {
                ctl.setSheetProps(page.id, { color });
                close();
              }}
            >
              <span className="gsh-swatch" style={{ background: color }} />
              {color}
            </button>
          ),
        })),
      ])
    );
  const belowButton = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    return { clientX: box.left, clientY: box.top };
  };

  return (
    <div
      ref={rootRef}
      className={`gdocs gsheets${theme === "dark" ? " gdocs--dark" : ""}`}
      data-testid="office-sheets"
      onKeyDown={rootKey}
      onClick={recoverFocus}
    >
      {notices.map((notice) => (
        <div key={notice.code} className="gsh-notice" role="status">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{notice.message}</span>
          <button
            type="button"
            className="gd-icon-btn"
            aria-label="Fechar aviso"
            title="Fechar aviso"
            onClick={() => setNotices(notices.filter((n) => n !== notice))}
          >
            <X size={16} />
          </button>
        </div>
      ))}
      {compact && !fileReadOnly && !opened.readOnly && (
        <div className="gsh-notice gsh-notice--info" role="status">
          <span>
            Nesta tela a planilha abre para consulta. Para editar, use uma tela
            mais larga.
          </span>
        </div>
      )}
      <div className="gd-chrome">
        <div className="gd-header">
          <div className="gd-header-main">
            <MenuBar menus={buildMenus(ctl, ui)} />
          </div>
          <div className="gd-header-aside">
            <button
              type="button"
              className="gd-header-btn"
              title="Comentários"
              aria-label={`Comentários${
                openCount ? ` (${openCount} abertos)` : ""
              }`}
              aria-expanded={panel?.kind === "comments"}
              onClick={() =>
                setPanel(
                  panel?.kind === "comments" ? null : { kind: "comments" }
                )
              }
            >
              <MessageSquareText size={20} aria-hidden="true" />
              {openCount > 0 && <span className="gd-badge">{openCount}</span>}
            </button>
          </div>
          <SheetsToolbar
            s={activeCell?.s || {}}
            st={ctl.applyStyle}
            undo={ctl.undo}
            redo={ctl.redo}
            canUndo={ctl.canUndo || Boolean(editing)}
            canRedo={ctl.canRedo}
            print={print}
            zoom={zoom}
            setZoom={setZoom}
            openFunctions={() => ui.openDialog("functions")}
            paint={ctl.startPaint}
            painting={Boolean(ctl.painting)}
            decimals={ctl.decimals}
            insertFn={insertFunction}
            merge={ctl.merge}
            borders={ctl.borders}
            link={() => ui.openDialog("link")}
            sort={ctl.sort}
            filter={ctl.toggleFilter}
            filtering={Boolean(sheet.filter)}
            insertChart={ui.insertChart}
            readOnly={readOnly}
          />
        </div>
      </div>

      <div className="gsh-fbar">
        <input
          className="gsh-namebox"
          aria-label="Ir para a célula ou intervalo"
          value={nameBox ?? selectionName}
          onMouseDown={(e) => {
            // O primeiro clique seleciona o endereço inteiro, para digitar por cima
            if (document.activeElement === e.currentTarget) return;
            e.preventDefault();
            e.currentTarget.focus();
          }}
          onFocus={(e) => {
            setNameBox(selectionName);
            e.target.select();
          }}
          onChange={(e) => setNameBox(e.target.value)}
          onBlur={() => setNameBox(null)}
          onKeyDown={(e) => {
            // Sem isto o Enter cai também na grade, que acabou de receber o foco
            if (e.key === "Enter") e.preventDefault();
            if (e.key === "Enter") goToName(e.currentTarget.value);
            if (e.key === "Enter" || e.key === "Escape") {
              setNameBox(null);
              focusGrid();
            }
          }}
        />
        <span className="gsh-fx" aria-hidden="true">
          fx
        </span>
        <textarea
          ref={barRef}
          className="gsh-finput"
          aria-label={`Conteúdo da célula ${addr(anchor.r, anchor.c)}`}
          rows={1}
          spellCheck={false}
          readOnly={readOnly}
          value={editing ? editing.text : ctl.formulaAt(anchor.r, anchor.c)}
          onFocus={() =>
            ctl.startEdit(undefined, { mode: "edit", fromBar: true })
          }
          onChange={(e) => {
            if (editing)
              ctl.setEditing({
                ...editing,
                text: e.target.value,
                fromBar: true,
                pointing: false,
              });
            else ctl.startEdit(e.target.value, { mode: "edit", fromBar: true });
          }}
          onKeyDown={editorKey}
        />
        {activeCell?.link && !activeChip && (
          <a
            className="gsh-link-chip"
            href={activeCell.link}
            target="_blank"
            rel="noopener noreferrer"
            title={activeCell.link}
          >
            <ExternalLink size={14} aria-hidden="true" />
            {activeCell.link.replace(/^(https?:\/\/|mailto:)/, "").slice(0, 40)}
          </a>
        )}
      </div>

      <div className="gsh-main">
        <div
          className={`gsh-body${ctl.painting ? " painting" : ""}`}
          onPointerUp={() => {
            // Depois que a grade terminar de marcar o intervalo
            if (ctl.painting) setTimeout(() => ctlRef.current.finishPaint(), 0);
          }}
        >
          <Grid
            key={sheet.id}
            sheet={shown}
            si={sheetIndex}
            engine={engine}
            zoom={zoom / 100}
            readOnly={readOnly}
            sel={sel}
            setSel={(next) => {
              ctl.setSelectedChart(null);
              ctl.setSel(next);
            }}
            editing={editing}
            setEditing={ctl.setEditing}
            onStartEdit={() => {
              setPop(null);
              ctl.startEdit(undefined, { mode: "edit" });
            }}
            onCommit={() => ctl.commitPending()}
            showFormulas={showFormulas}
            onResize={ctl.resize}
            onAutoFit={(dim, i) => ctl.autoFit(dim, i)}
            onFill={ctl.fill}
            onContextMenu={(e, area) =>
              openMenu(e, gridMenuItems(ctl, ui, area))
            }
            onKeyDown={gridKey}
            onSinkInput={(text) => ctl.startEdit(text)}
            sinkRef={sinkRef}
            editorRef={editorRef}
            barRef={barRef}
            copyRange={ctl.copied}
            onEditorKey={editorKey}
            charts={charts}
            selectedChart={ctl.selectedChart}
            onSelectChart={(id) => {
              if (!ctl.commitPending()) return;
              ctl.setSelectedChart(id);
              focusGrid();
            }}
            onChartDouble={openChart}
            onChartContext={(e, target) =>
              openMenu(e, chartMenuItems(ctl, ui, target))
            }
            activeNote={spokenNote}
            onChartCommit={ctl.putChart}
            drops={drops}
            boxRef={boxRef}
            onHoverCell={hoverCell}
            onOpenChip={openChip}
            onAddLines={addLines}
            onMoreCols={(box) => openAddLines("col", box)}
          />
        </div>
        {history && (
          <CommentsHistory
            comments={history.list}
            places={history.places}
            readOnly={readOnly}
            actions={commentActions}
            onOpen={openFromHistory}
            onClose={closePanel}
          />
        )}
        {panel?.kind === "tables" && !readOnly && (
          <TablesPanel
            cell={addr(anchor.r, anchor.c)}
            onPick={(table) => {
              if (ctl.insertTable(table)) closePanel();
            }}
            onClose={closePanel}
          />
        )}
        {rulesSheet && (
          <RulesPanel
            draft={panel.draft}
            isNew={Boolean(panel.isNew)}
            rules={rulesSheet.rules || []}
            selectionName={addressIn(sheet, range, rulesSheet.id)}
            sourceName={(rule) => {
              const from =
                rule.source &&
                book.sheets.find((s) => s.id === rule.source.sheetId);
              return from
                ? addressIn(from, rule.source, rulesSheet.id)
                : "um intervalo que foi excluído";
            }}
            parse={{
              page: rulesSheet.name,
              ranges: (text) => {
                const list = readAddresses(text, book, rulesSheet.id);
                return list?.every((a) => a.sheet.id === rulesSheet.id)
                  ? list.map((a) => a.range)
                  : null;
              },
              source: (text) => {
                const list = readAddresses(text, book, rulesSheet.id);
                return list?.length === 1
                  ? { sheetId: list[0].sheet.id, ...list[0].range }
                  : null;
              },
            }}
            onOpen={openRule}
            onNew={newRule}
            onSave={(rule, ranges) => {
              if (ctl.saveRule(rulesSheet.id, rule, ranges))
                setPanel({ sheetId: rulesSheet.id, draft: null });
            }}
            onRemove={() => {
              if (panel.isNew) closePanel();
              else if (ctl.removeRule(rulesSheet.id, panel.draft.rule.id))
                setPanel({ sheetId: rulesSheet.id, draft: null });
            }}
            onClose={closePanel}
          />
        )}
      </div>

      <footer className="gsh-tabs">
        {!readOnly && (
          <button
            type="button"
            className="gd-icon-btn"
            title="Adicionar página"
            aria-label="Adicionar página"
            onClick={() => {
              ctl.addSheet();
              focusGrid();
            }}
          >
            <Plus size={18} />
          </button>
        )}
        <button
          type="button"
          className="gd-icon-btn"
          title="Todas as páginas"
          aria-label="Todas as páginas"
          onClick={(e) =>
            openMenu(
              belowButton(e),
              book.sheets.map((s) => ({
                label: s.hidden ? `${s.name} (oculta)` : s.name,
                checked: s.id === sheet.id,
                onClick: () => ctl.showSheet(s.id),
              }))
            )
          }
        >
          <Menu size={18} />
        </button>
        <nav className="gsh-tab-list" aria-label="Páginas da planilha">
          {book.sheets.map((page, index) =>
            page.hidden && page.id !== sheet.id ? null : (
              <div
                key={page.id}
                className={`gsh-tab${page.id === sheet.id ? " active" : ""}`}
                onContextMenu={(e) => {
                  e.preventDefault();
                  pageMenu(e, page, index);
                }}
              >
                {renaming === page.id ? (
                  <input
                    autoFocus
                    aria-label="Nome da página"
                    className="gsh-tab-input"
                    defaultValue={page.name}
                    maxLength={100}
                    onFocus={(e) => e.target.select()}
                    onBlur={(e) => {
                      setRenaming(null);
                      ctl.renameSheet(page.id, e.target.value);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") e.currentTarget.value = page.name;
                      if (e.key === "Enter" || e.key === "Escape") {
                        e.preventDefault();
                        focusGrid();
                      }
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    className="gsh-tab-name"
                    aria-current={page.id === sheet.id ? "page" : undefined}
                    onClick={() => {
                      ctl.openSheet(page.id);
                      if (!editing) focusGrid();
                    }}
                    onDoubleClick={() => {
                      if (!readOnly) setRenaming(page.id);
                    }}
                  >
                    {page.name}
                  </button>
                )}
                {!readOnly && (
                  <button
                    type="button"
                    className="gsh-tab-more"
                    aria-label={`Opções da página ${page.name}`}
                    onClick={(e) => pageMenu(belowButton(e), page, index)}
                  >
                    <ChevronDown size={14} />
                  </button>
                )}
                {page.color && (
                  <span
                    className="gsh-tab-color"
                    style={{ background: page.color }}
                  />
                )}
              </div>
            )
          )}
        </nav>
        {footNote && (
          <span className="gsh-summary" role="status">
            {footNote}
          </span>
        )}
      </footer>

      {menu && (
        <ContextMenu
          menu={menu}
          container={rootRef.current}
          takeFocus
          onClose={() => {
            setMenu(null);
            recoverFocus();
          }}
        />
      )}
      {popHere?.kind === "note" && (
        <NoteWindow
          box={pop.box}
          container={rootRef.current}
          cell={addr(pop.r, pop.c)}
          text={noteAt(sheet, pop.r, pop.c)?.text || ""}
          readOnly={readOnly}
          onSave={(text) => ctl.setNote(pop.sheetId, pop.r, pop.c, text)}
          onClose={closePop}
        />
      )}
      {popHere?.kind === "comment" && (
        <CommentWindow
          box={pop.box}
          container={rootRef.current}
          cell={addr(pop.r, pop.c)}
          threads={threadsAt(sheet, pop.r, pop.c)}
          me={me}
          readOnly={readOnly}
          actions={commentActions}
          onClose={closePop}
        />
      )}
      {(hoverNote || hoverThreads.length > 0) && (
        <MarkHover
          box={hoverHere.box}
          container={rootRef.current}
          note={hoverNote}
          threads={hoverThreads}
          onOpen={(kind) => openMark(kind, hoverHere.r, hoverHere.c)}
          onStay={() => {
            clearTimeout(hoverRef.current.timer);
            hoverRef.current.at = key(hoverHere.r, hoverHere.c);
          }}
          onLeave={() => hoverCell(null)}
          onClose={leaveHover}
        />
      )}
      {removingThread && (
        <ConfirmDialog
          title="Excluir comentário"
          message="O comentário e as respostas serão excluídos."
          confirmLabel="Excluir"
          onConfirm={() => ctl.changeThread(removingThread, () => null)}
          onClose={() => {
            setRemovingThread(null);
            focusGrid();
          }}
        />
      )}
      {popChip && (
        <ChipCard
          key={`${pop.r},${pop.c}`}
          box={pop.box}
          container={rootRef.current}
          cell={addr(pop.r, pop.c)}
          chip={popChip}
          link={sheet.cells.get(key(pop.r, pop.c)).link}
          readOnly={readOnly || sheet.cells.get(key(pop.r, pop.c)).f != null}
          onRate={(value) => {
            ctl.rate(pop.sheetId, pop.r, pop.c, value);
            closePop(true);
          }}
          onUpdate={(chip) => ctl.putChip(pop.sheetId, pop.r, pop.c, chip)}
          onSwap={() => setPop({ ...pop, kind: "pick", chip: popChip.type })}
          onRemove={() => {
            ctl.removeChip(pop.sheetId, pop.r, pop.c);
            closePop(true);
          }}
          onClose={closePop}
        />
      )}
      {popHere?.kind === "lines" && !readOnly && (
        <AddLinesPop
          key={pop.dim}
          box={pop.box}
          container={rootRef.current}
          dim={pop.dim}
          onAdd={(count) => addLines(pop.dim, count)}
          onClose={closePop}
        />
      )}
      {popHere?.kind === "pick" && !readOnly && (
        <ChipPicker
          box={pop.box}
          container={rootRef.current}
          type={pop.chip}
          me={me}
          onPick={(chip) => {
            if (ctl.putChip(pop.sheetId, pop.r, pop.c, chip)) closePop(true);
          }}
          onClose={closePop}
        />
      )}
      {popRule && !readOnly && (
        <DropdownMenu
          key={`${pop.r},${pop.c}`}
          box={pop.box}
          container={rootRef.current}
          rule={popRule}
          options={optionsOf(popRule)}
          text={textAt(pop.r, pop.c)}
          onPick={(text) => ctl.chooseOption(pop.r, pop.c, text)}
          onEdit={() => {
            setPop(null);
            openRule(popRule);
          }}
          onClose={closePop}
        />
      )}
      {pop?.kind === "filter" &&
        pop.sheetId === sheet.id &&
        sheet.filter &&
        !readOnly && (
          <FilterMenu
            key={pop.c}
            box={pop.box}
            container={rootRef.current}
            column={colName(pop.c)}
            info={pop.info}
            onSort={(asc) => {
              ctl.sortFilter(pop.c, asc);
              closePop(true);
            }}
            onApply={(rule) => {
              ctl.filterColumn(pop.c, rule);
              closePop(true);
            }}
            onClose={closePop}
          />
        )}
      {chartForm && (
        <ChartDialog
          book={book}
          si={sheetIndex}
          engine={engine}
          initial={chartForm.initial}
          draft={chartForm.draft}
          onSave={(next) => {
            if (!ctl.putChart(next)) return;
            ctl.setSelectedChart(next.id);
            setChartForm(null);
            focusGrid();
          }}
          onDelete={(id) => {
            ctl.removeChart(id);
            setChartForm(null);
            focusGrid();
          }}
          onExport={exportChart}
          onClose={() => {
            setChartForm(null);
            focusGrid();
          }}
        />
      )}
      {dialog === "find" && (
        <FindDialog
          readOnly={readOnly}
          onClose={closeDialog}
          find={ctl.find}
          replace={ctl.replace}
          replaceAll={ctl.replaceAll}
        />
      )}
      {dialog === "link" && (
        <LinkDialog
          initial={activeCell?.link}
          onClose={closeDialog}
          apply={ctl.setLink}
        />
      )}
      {dialog === "functions" && (
        <FunctionsDialog
          onClose={closeDialog}
          onPick={
            readOnly
              ? undefined
              : (f) => {
                  setDialog(null);
                  insertFunction(f.name, {
                    range: f.range,
                    args: Boolean(f.args),
                  });
                }
          }
        />
      )}
      {dialog === "shortcuts" && <ShortcutsDialog onClose={closeDialog} />}
      {removing && (
        <ConfirmDialog
          title="Excluir página"
          message={`A página “${removing.name}” e os gráficos dela serão excluídos. Dá para desfazer enquanto a planilha estiver aberta.`}
          confirmLabel="Excluir"
          onConfirm={() => ctl.removeSheet(removing.id)}
          onClose={() => {
            setRemoving(null);
            focusGrid();
          }}
        />
      )}
      {printing &&
        createPortal(
          <PrintView
            book={book}
            sheet={shown}
            si={sheetIndex}
            engine={engine}
          />,
          document.body
        )}
    </div>
  );
}
