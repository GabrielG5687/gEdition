import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  axis,
  colName,
  key,
  mergeAt,
  expandToMerges,
  norm,
  inRange,
  DEFAULT_COL_W,
  DEFAULT_ROW_H,
  DEFAULT_FONT,
  DEFAULT_SIZE,
  rangeAddr,
  addr,
} from "./model.js";
import { displayValue, fitNumber, shownFmt, valueKind } from "./format.js";
import { toLocale, formulaRefs } from "./formulas.js";
import { ChevronDown, Funnel, ListFilter, Plus } from "lucide-react";
import { AddLinesForm } from "./AddLines.jsx";
import ChartLayer from "./ChartLayer.jsx";
import ChipIcon, { Stars } from "./ChipIcon.jsx";
import { RATING_MAX, chipOf } from "./sheetsChips.logic.js";
import { markedCells } from "./sheetsMarks.logic.js";
import {
  chipText,
  isAllowed,
  optionFor,
  pickedTexts,
} from "./sheetsRules.logic.js";

// Grade do gEdition Sheets (portada do gEdition Sheets): desenha só o que está na tela.
// Não altera a pasta: avisa o controlador, que recusa tudo quando é somente leitura.

export const HEADER_W = 46;
export const HEADER_H = 24;
export const REF_COLORS = [
  "#1a73e8",
  "#d93025",
  "#9334e6",
  "#188038",
  "#e37400",
  "#c5221f",
  "#007b83",
  "#b06000",
];

const BORDER_CSS = {
  thin: "1px solid",
  medium: "2px solid",
  thick: "3px solid",
  dashed: "1px dashed",
  dotted: "1px dotted",
  double: "3px double",
};
const FILL_SLACK = 24;
/** Espaço depois da última linha e da última coluna, para os botões de adicionar. */
const ADD_H = 44;
const ADD_W = 40;
const ptPx = (pt) => (pt * 4) / 3;

// Pode inserir referência clicando numa célula? (texto de fórmula e cursor depois de operador)
export function canPoint(text, caret) {
  if (!text || text[0] !== "=") return false;
  const before = text.slice(0, caret).replace(/\s+$/, "");
  return /[=(;+\-*/^&<>:,]$/.test(before);
}

const measureCanvas =
  typeof document !== "undefined"
    ? document.createElement("canvas").getContext("2d")
    : null;
function textWidth(text, font) {
  if (!measureCanvas) return text.length * 7;
  measureCanvas.font = font;
  return Math.max(
    ...String(text)
      .split("\n")
      .map((l) => measureCanvas.measureText(l).width)
  );
}

export default function Grid({
  sheet,
  si,
  engine,
  zoom,
  sel,
  setSel,
  editing,
  setEditing,
  onStartEdit,
  onCommit,
  showFormulas,
  readOnly,
  onResize,
  onAutoFit,
  onFill,
  onContextMenu,
  onKeyDown,
  onSinkInput,
  sinkRef,
  editorRef,
  barRef,
  copyRange,
  onEditorKey,
  charts,
  selectedChart,
  onSelectChart,
  onChartDouble,
  onChartContext,
  onChartCommit,
  activeNote = null,
  drops = null,
  boxRef = null,
  onHoverCell = null,
  onOpenChip = null,
  onAddLines = null,
  onMoreCols = null,
}) {
  const z = zoom;
  const HW = Math.round(HEADER_W * Math.max(z, 0.8));
  const HH = Math.round(HEADER_H * Math.max(z, 0.8));
  const viewRef = useRef(null);
  const [scroll, setScroll] = useState({ left: 0, top: 0 });
  const [size, setSize] = useState({ w: 800, h: 500 });
  const [drag, setDrag] = useState(null); // { kind: 'resize'|'fill', ... }
  const dragRef = useRef(null);
  dragRef.current = drag;

  const scaled = (sizes) => {
    const o = {};
    for (const [k, v] of Object.entries(sizes)) o[k] = v * z;
    return o;
  };
  const X = useMemo(
    () => axis(sheet.cols, scaled(sheet.colW), DEFAULT_COL_W * z),
    [sheet.cols, sheet.colW, z]
  );
  const Y = useMemo(
    () => axis(sheet.rows, scaled(sheet.rowH), DEFAULT_ROW_H * z),
    [sheet.rows, sheet.rowH, z]
  );
  const fr = Math.min(sheet.frozen?.rows || 0, sheet.rows);
  const fc = Math.min(sheet.frozen?.cols || 0, sheet.cols);
  const fh = Y.pos(fr);
  const fw = X.pos(fc);
  const paneW = Math.max(0, size.w - HW - fw);
  const paneH = Math.max(0, size.h - HH - fh);

  useLayoutEffect(() => {
    const el = viewRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() =>
      setSize({ w: el.clientWidth, h: el.clientHeight })
    );
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  const onScroll = () => {
    const el = viewRef.current;
    setScroll({ left: el.scrollLeft, top: el.scrollTop });
  };

  // ---------------- valores exibidos
  const info = useCallback(
    (r, c) => {
      const cell = sheet.cells.get(key(r, c));
      if (!cell) return null;
      const v = cell.f != null ? engine.value(si, r, c) : cell.v;
      const text =
        showFormulas && cell.f != null
          ? `=${toLocale(cell.f)}`
          : displayValue(v, cell.s?.fmt, cell.f);
      return {
        cell,
        v,
        text,
        kind: showFormulas && cell.f != null ? "text" : valueKind(v),
        fromFile: cell.f != null && engine.state(si, r, c) === "file",
        s: cell.s || {},
      };
    },
    [sheet.cells, engine, si, showFormulas]
  );

  // ---------------- faixas visíveis
  const visCols = {
    a: X.at(fw + scroll.left),
    b: X.at(fw + scroll.left + paneW),
  };
  const visRows = {
    a: Y.at(fh + scroll.top),
    b: Y.at(fh + scroll.top + paneH),
  };
  visCols.a = Math.max(visCols.a, fc);
  visRows.a = Math.max(visRows.a, fr);

  // ---------------- coordenadas
  const toSheet = (clientX, clientY) => {
    const rect = viewRef.current.getBoundingClientRect();
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;
    // Direto do elemento: durante o arrasto a rolagem muda antes do próximo desenho
    const { scrollLeft, scrollTop } = viewRef.current;
    const sx = lx - HW < fw ? lx - HW : lx - HW + scrollLeft;
    const sy = ly - HH < fh ? ly - HH : ly - HH + scrollTop;
    return {
      lx,
      ly,
      sx,
      sy,
      c: Math.max(0, Math.min(sheet.cols - 1, X.at(Math.max(0, sx)))),
      r: Math.max(0, Math.min(sheet.rows - 1, Y.at(Math.max(0, sy)))),
    };
  };
  const rectOf = (rg) => ({
    x: X.pos(rg.c1),
    y: Y.pos(rg.r1),
    w: X.pos(rg.c2 + 1) - X.pos(rg.c1),
    h: Y.pos(rg.r2 + 1) - Y.pos(rg.r1),
  });
  // Retângulo na tela (camada fixa) de uma célula/intervalo.
  const screenRect = (rg) => {
    const rc = rectOf(rg);
    const x = HW + (rg.c1 < fc ? rc.x : rc.x - scroll.left);
    const y = HH + (rg.r1 < fr ? rc.y : rc.y - scroll.top);
    return { ...rc, x, y };
  };

  // Onde a célula está na janela, para abrir menus junto dela
  if (boxRef)
    boxRef.current = (r, c) => {
      const m = mergeAt(sheet, r, c) || { r1: r, c1: c, r2: r, c2: c };
      const rc = screenRect(m);
      const view = viewRef.current.getBoundingClientRect();
      return {
        left: view.left + rc.x,
        top: view.top + rc.y,
        width: rc.w,
        height: rc.h,
      };
    };

  // ---------------- notas e comentários
  const marked = useMemo(
    () => markedCells(sheet),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sheet.notes, sheet.comments, sheet.merges]
  );
  /** Célula marcada debaixo do ponteiro, ou null. */
  const hover = (e) => {
    if (!onHoverCell || !marked.size) return;
    if (e.buttons && e.pointerType !== "touch") {
      onHoverCell(null);
      return;
    }
    const p = toSheet(e.clientX, e.clientY);
    const inside =
      p.lx >= HW && p.ly >= HH && !e.target.closest?.(".gsh-chart-clip > *");
    const m = inside && mergeAt(sheet, p.r, p.c);
    const cell = m ? { r: m.r1, c: m.c1 } : { r: p.r, c: p.c };
    onHoverCell(inside && marked.has(key(cell.r, cell.c)) ? cell : null);
  };

  // Rolagem automática para manter a célula ativa visível.
  useEffect(() => {
    const el = viewRef.current;
    if (!el || !sel.active) return;
    const m = mergeAt(sheet, sel.active.r, sel.active.c) || {
      r1: sel.active.r,
      c1: sel.active.c,
      r2: sel.active.r,
      c2: sel.active.c,
    };
    const rc = rectOf(m);
    if (m.c1 >= fc) {
      if (rc.x - fw < el.scrollLeft) el.scrollLeft = rc.x - fw;
      else if (rc.x + rc.w - fw > el.scrollLeft + paneW)
        el.scrollLeft = Math.min(rc.x - fw, rc.x + rc.w - fw - paneW);
    }
    if (m.r1 >= fr) {
      if (rc.y - fh < el.scrollTop) el.scrollTop = rc.y - fh;
      else if (rc.y + rc.h - fh > el.scrollTop + paneH)
        el.scrollTop = rc.y + rc.h - fh - paneH;
    }
  }, [sel.active?.r, sel.active?.c, sel.scrollKey]);

  // ---------------- arrastar (seleção, alças, redimensionar) com rolagem automática
  const autoScroll = useRef(null);
  const stopTracking = useRef(null);
  useEffect(() => () => stopTracking.current?.(), []);
  const startTracking = (onMove, onUp) => {
    stopTracking.current?.();
    let last = null;
    const loop = () => {
      const el = viewRef.current;
      if (last && el) {
        const rect = el.getBoundingClientRect();
        const dx =
          last.clientX > rect.right - 16
            ? 18
            : last.clientX < rect.left + HW + fw + 4 && el.scrollLeft > 0
            ? -18
            : 0;
        const dy =
          last.clientY > rect.bottom - 16
            ? 18
            : last.clientY < rect.top + HH + fh + 4 && el.scrollTop > 0
            ? -18
            : 0;
        if (dx || dy) {
          el.scrollLeft += dx;
          el.scrollTop += dy;
          onMove(last);
        }
      }
      autoScroll.current = requestAnimationFrame(loop);
    };
    autoScroll.current = requestAnimationFrame(loop);
    const move = (e) => {
      last = e;
      onMove(e);
    };
    const stop = () => {
      cancelAnimationFrame(autoScroll.current);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      stopTracking.current = null;
    };
    function up() {
      stop();
      onUp?.();
    }
    function cancel() {
      stop();
      setDrag(null);
    }
    stopTracking.current = stop;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
  };

  // ---------------- edição: inserir referência clicando (modo de apontar)
  const pointRef = useRef(null); // { start, end } do trecho inserido por clique
  const inputOf = () => (editing?.fromBar ? barRef.current : editorRef.current);
  const insertPointed = (rg) => {
    const ta = inputOf();
    if (!ta || !editing) return;
    const text = editing.text;
    let start;
    let end;
    if (pointRef.current && pointRef.current.text === text)
      ({ start, end } = pointRef.current);
    else {
      start = ta.selectionStart;
      end = ta.selectionEnd;
    }
    const refText = rangeAddr(rg);
    const next = text.slice(0, start) + refText + text.slice(end);
    pointRef.current = { start, end: start + refText.length, text: next };
    setEditing({ ...editing, text: next, pointing: true });
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(start + refText.length, start + refText.length);
    });
  };

  const onCellDown = (e) => {
    if (e.button !== 0) return;
    const p = toSheet(e.clientX, e.clientY);
    if (p.lx < HW || p.ly < HH) return;
    const ta = inputOf();
    if (
      editing &&
      ta &&
      (editing.pointing || canPoint(editing.text, ta.selectionStart))
    ) {
      e.preventDefault();
      const anchor = { r: p.r, c: p.c };
      insertPointed(
        expandToMerges(sheet, { r1: p.r, c1: p.c, r2: p.r, c2: p.c })
      );
      startTracking((ev) => {
        const q = toSheet(ev.clientX, ev.clientY);
        insertPointed(
          expandToMerges(
            sheet,
            norm({ r1: anchor.r, c1: anchor.c, r2: q.r, c2: q.c })
          )
        );
      });
      return;
    }
    if (editing && !onCommit(null)) return;
    if (e.pointerType !== "touch") e.preventDefault();
    sinkRef.current?.focus({ preventScroll: true });
    const anchor = e.shiftKey && sel.active ? sel.active : { r: p.r, c: p.c };
    const mk = (r, c) =>
      expandToMerges(sheet, norm({ r1: anchor.r, c1: anchor.c, r2: r, c2: c }));
    setSel({ active: anchor, range: mk(p.r, p.c) });
    // No toque, arrastar rola a página; a seleção fica na célula tocada
    if (e.pointerType === "touch") return;
    startTracking((ev) => {
      const q = toSheet(ev.clientX, ev.clientY);
      setSel({ active: anchor, range: mk(q.r, q.c) });
    });
  };
  const onCellDouble = (e) => {
    const p = toSheet(e.clientX, e.clientY);
    if (p.lx < HW || p.ly < HH) return;
    onStartEdit();
  };

  const headerDown = (dim) => (e) => {
    if (e.button !== 0) return;
    const p = toSheet(e.clientX, e.clientY);
    const isCol = dim === "col";
    const idx = isCol ? p.c : p.r;
    const A = isCol ? X : Y;
    const pos = isCol ? p.sx : p.sy;
    // Perto da borda direita/inferior: redimensionar.
    const edgeIdx = readOnly
      ? null
      : Math.abs(pos - A.pos(idx + 1)) <= 4
      ? idx
      : Math.abs(pos - A.pos(idx)) <= 4 && idx > 0
      ? idx - 1
      : null;
    e.preventDefault();
    if (editing && (editing.pointing || !onCommit(null))) return;
    if (edgeIdx != null) {
      const start = isCol ? e.clientX : e.clientY;
      const base = A.size(edgeIdx);
      const st = {
        kind: "resize",
        dim,
        idx: edgeIdx,
        size: base,
        at: A.pos(edgeIdx),
      };
      setDrag(st);
      startTracking(
        (ev) => {
          const d = (isCol ? ev.clientX : ev.clientY) - start;
          setDrag({ ...st, size: Math.max(isCol ? 5 : 8, base + d) });
        },
        () => {
          const cur = dragRef.current;
          setDrag(null);
          if (cur && Math.abs(cur.size - base) > 0.5)
            onResize(dim, cur.idx, Math.round(cur.size / z));
        }
      );
      return;
    }
    sinkRef.current?.focus({ preventScroll: true });
    const anchorIdx =
      e.shiftKey && sel.range ? (isCol ? sel.active.c : sel.active.r) : idx;
    const mk = (i) =>
      isCol
        ? {
            r1: 0,
            r2: sheet.rows - 1,
            c1: Math.min(anchorIdx, i),
            c2: Math.max(anchorIdx, i),
          }
        : {
            c1: 0,
            c2: sheet.cols - 1,
            r1: Math.min(anchorIdx, i),
            r2: Math.max(anchorIdx, i),
          };
    const active = isCol
      ? {
          r: Y.at(fh + scroll.top) >= fr ? (fr > 0 ? 0 : Y.at(scroll.top)) : 0,
          c: anchorIdx,
        }
      : { r: anchorIdx, c: fc > 0 ? 0 : X.at(scroll.left) };
    setSel({ active, range: mk(idx), whole: dim, noScroll: true });
    startTracking((ev) => {
      const q = toSheet(ev.clientX, ev.clientY);
      setSel({
        active,
        range: mk(isCol ? q.c : q.r),
        whole: dim,
        noScroll: true,
      });
    });
  };
  const headerDouble = (dim) => (e) => {
    const p = toSheet(e.clientX, e.clientY);
    const isCol = dim === "col";
    const A = isCol ? X : Y;
    const idx = isCol ? p.c : p.r;
    const pos = isCol ? p.sx : p.sy;
    const edge =
      Math.abs(pos - A.pos(idx + 1)) <= 4
        ? idx
        : Math.abs(pos - A.pos(idx)) <= 4 && idx > 0
        ? idx - 1
        : null;
    if (edge != null && !readOnly) onAutoFit(dim, edge);
  };
  const headerMove = (dim) => (e) => {
    if (dragRef.current || readOnly) return;
    const p = toSheet(e.clientX, e.clientY);
    const isCol = dim === "col";
    const A = isCol ? X : Y;
    const idx = isCol ? p.c : p.r;
    const pos = isCol ? p.sx : p.sy;
    const near =
      Math.abs(pos - A.pos(idx + 1)) <= 4 ||
      (Math.abs(pos - A.pos(idx)) <= 4 && idx > 0);
    e.currentTarget.style.cursor = near
      ? isCol
        ? "col-resize"
        : "row-resize"
      : isCol
      ? "s-resize"
      : "e-resize";
  };

  const fillDown = (e) => {
    e.stopPropagation();
    e.preventDefault();
    const src = sel.range;
    const st = { kind: "fill", src, dest: src };
    setDrag(st);
    startTracking(
      (ev) => {
        const q = toSheet(ev.clientX, ev.clientY);
        const area = screenRect(src);
        let dr = q.r > src.r2 ? q.r - src.r2 : Math.min(0, q.r - src.r1);
        let dc = q.c > src.c2 ? q.c - src.c2 : Math.min(0, q.c - src.c1);
        // A alça fica na quina: um desvio pequeno não leva junto a linha ou coluna vizinha
        const near = (v, from, size) =>
          v > from - FILL_SLACK && v < from + size + FILL_SLACK;
        if (dr && dc) {
          if (near(q.lx, area.x, area.w)) dc = 0;
          else if (near(q.ly, area.y, area.h)) dr = 0;
        }
        let dest = src;
        if (dr && dc)
          dest = {
            r1: Math.min(src.r1, q.r),
            r2: Math.max(src.r2, q.r),
            c1: Math.min(src.c1, q.c),
            c2: Math.max(src.c2, q.c),
          };
        else if (dr) dest = dr > 0 ? { ...src, r2: q.r } : { ...src, r1: q.r };
        else if (dc) dest = dc > 0 ? { ...src, c2: q.c } : { ...src, c1: q.c };
        setDrag({ ...st, dest });
      },
      () => {
        const cur = dragRef.current;
        setDrag(null);
        if (
          cur &&
          (cur.dest.r1 !== src.r1 ||
            cur.dest.r2 !== src.r2 ||
            cur.dest.c1 !== src.c1 ||
            cur.dest.c2 !== src.c2)
        )
          onFill(src, cur.dest);
      }
    );
  };

  const ctx = (e) => {
    // Tecla de menu (sem mouse): usa a célula ativa
    if ((e.clientX === 0 && e.clientY === 0) || e.target === sinkRef.current) {
      e.preventDefault();
      if (editing) return;
      const rc = screenRect({
        r1: sel.active.r,
        c1: sel.active.c,
        r2: sel.active.r,
        c2: sel.active.c,
      });
      const box = viewRef.current.getBoundingClientRect();
      onContextMenu(
        { clientX: box.left + rc.x + rc.w, clientY: box.top + rc.y + rc.h },
        "cell"
      );
      return;
    }
    const p = toSheet(e.clientX, e.clientY);
    const area =
      p.lx < HW && p.ly < HH
        ? "corner"
        : p.lx < HW
        ? "row"
        : p.ly < HH
        ? "col"
        : "cell";
    e.preventDefault();
    if (editing) return;
    const inside =
      sel.range &&
      (area === "cell"
        ? inRange(sel.range, p.r, p.c)
        : area === "col"
        ? p.c >= sel.range.c1 && p.c <= sel.range.c2 && sel.whole === "col"
        : area === "row"
        ? p.r >= sel.range.r1 && p.r <= sel.range.r2 && sel.whole === "row"
        : true);
    if (!inside) {
      if (area === "col")
        setSel({
          active: { r: 0, c: p.c },
          range: { r1: 0, r2: sheet.rows - 1, c1: p.c, c2: p.c },
          whole: "col",
          noScroll: true,
        });
      else if (area === "row")
        setSel({
          active: { r: p.r, c: 0 },
          range: { c1: 0, c2: sheet.cols - 1, r1: p.r, r2: p.r },
          whole: "row",
          noScroll: true,
        });
      else if (area === "cell")
        setSel({
          active: { r: p.r, c: p.c },
          range: expandToMerges(sheet, { r1: p.r, c1: p.c, r2: p.r, c2: p.c }),
        });
    }
    onContextMenu(e, area);
  };

  // ---------------- referências coloridas durante a edição de fórmula
  const highlights = useMemo(() => {
    if (!editing || !editing.text?.startsWith("=")) return [];
    const out = [];
    const seen = new Map();
    for (const ref of formulaRefs(editing.text.slice(1))) {
      if (ref.sheet && ref.sheet.toLowerCase() !== sheet.name.toLowerCase())
        continue;
      let rg;
      if (ref.kind === "cols")
        rg = norm({ r1: 0, r2: sheet.rows - 1, c1: ref.a.c, c2: ref.b.c });
      else if (ref.kind === "rows")
        rg = norm({ c1: 0, c2: sheet.cols - 1, r1: ref.a.r, r2: ref.b.r });
      else
        rg = norm({
          r1: ref.a.r,
          c1: ref.a.c,
          r2: (ref.b || ref.a).r,
          c2: (ref.b || ref.a).c,
        });
      const k = rangeAddr(rg);
      if (!seen.has(k)) seen.set(k, REF_COLORS[seen.size % REF_COLORS.length]);
      out.push({ rg, color: seen.get(k) });
    }
    return out;
  }, [editing?.text, sheet.name, sheet.rows, sheet.cols]);

  // ---------------- desenho de um painel
  const mergesIn = (r0, r1, c0, c1) =>
    sheet.merges.filter(
      (m) => m.r1 <= r1 && m.r2 >= r0 && m.c1 <= c1 && m.c2 >= c0
    );
  const coveredSet = useMemo(() => {
    const set = new Set();
    for (const m of sheet.merges) {
      if ((m.r2 - m.r1 + 1) * (m.c2 - m.c1 + 1) > 20000) continue;
      for (let r = m.r1; r <= m.r2; r++)
        for (let c = m.c1; c <= m.c2; c++) set.add(key(r, c));
    }
    return set;
  }, [sheet.merges]);

  const cellStyle = (s, kind) => {
    const fam = s.font || DEFAULT_FONT;
    const st = {
      fontFamily: `"${fam}", Arial, sans-serif`,
      fontSize: `${ptPx(s.size || DEFAULT_SIZE) * z}px`,
      fontWeight: s.b ? 700 : undefined,
      fontStyle: s.i ? "italic" : undefined,
      textDecoration:
        [s.u && "underline", s.st && "line-through"]
          .filter(Boolean)
          .join(" ") || undefined,
      color: kind === "error" ? "#c5221f" : s.color || undefined,
    };
    return st;
  };
  const alignOf = (s, kind) =>
    s.ha ||
    (kind === "number"
      ? "right"
      : kind === "bool" || kind === "error"
      ? "center"
      : "left");

  function renderPane(id, rows, cols, box, tx, ty) {
    const [r0, r1] = rows;
    const [c0, c1] = cols;
    if (r1 < r0 || c1 < c0 || box.w <= 0 || box.h <= 0) return null;
    const lines = [];
    const bgs = [];
    const borders = [];
    const texts = [];
    if (sheet.gridlines !== false) {
      for (let c = c0; c <= c1; c++) {
        const x = X.pos(c + 1) - 1;
        lines.push(
          <div
            key={`vl${c}`}
            className="gsh-gl v"
            style={{
              left: x,
              top: Y.pos(r0),
              height: Y.pos(r1 + 1) - Y.pos(r0),
            }}
          />
        );
      }
      for (let r = r0; r <= r1; r++) {
        const y = Y.pos(r + 1) - 1;
        lines.push(
          <div
            key={`hl${r}`}
            className="gsh-gl h"
            style={{
              top: y,
              left: X.pos(c0),
              width: X.pos(c1 + 1) - X.pos(c0),
            }}
          />
        );
      }
    }
    // Células deste painel com menu suspenso
    const dropAt = new Map();
    const marks = [];
    for (const rule of sheet.rules || [])
      for (const at of rule.ranges)
        for (let r = Math.max(at.r1, r0); r <= Math.min(at.r2, r1); r++) {
          if (!Y.size(r)) continue;
          for (let c = Math.max(at.c1, c0); c <= Math.min(at.c2, c1); c++)
            if (!dropAt.has(key(r, c))) dropAt.set(key(r, c), rule);
        }
    /** Etiquetas da célula com menu; false quando o texto comum serve. */
    const drawDrop = (r, c, rg, inf) => {
      const rule = dropAt.get(key(r, c));
      if (!rule || !drops) return false;
      const rc = rectOf(rg);
      const s = inf?.s || {};
      const text = inf?.text ?? "";
      const options = drops.optionsOf(rule);
      const picked = pickedTexts(rule, text, options);
      if (inf && !isAllowed(rule, inf.v, text, options))
        marks.push(
          <span
            key={`iv${r},${c}`}
            className="gsh-invalid"
            style={{
              left: rc.x + rc.w - (marked.has(key(r, c)) ? 12 : 1),
              top: rc.y,
            }}
          />
        );
      if (!readOnly && rule.style !== "plain")
        marks.push(
          <button
            key={`dd${r},${c}`}
            type="button"
            tabIndex={-1}
            className="gsh-drop-btn"
            title="Abrir opções"
            style={{
              left: rc.x + rc.w - 20 * z,
              top: rc.y + (rc.h - 18 * z) / 2,
              width: 18 * z,
              height: 18 * z,
              color:
                rule.style === "chip" && !rule.multiple && text
                  ? chipText(optionFor(options, inf.v, text)?.color)
                  : undefined,
            }}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              e.preventDefault();
              drops.open(r, c);
            }}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <ChevronDown size={14 * z} />
          </button>
        );
      const formula = showFormulas && inf?.cell.f != null;
      if (rule.style !== "chip" || !picked.length || formula) return false;
      texts.push(
        <div
          key={`t${r},${c}`}
          className={`gsh-chips va-${s.va || "bottom"}${
            rule.multiple ? " many" : ""
          }${s.wrap ? " wrap" : ""}`}
          style={{
            left: rc.x,
            top: rc.y,
            // Vários itens: a seta tem o lugar dela, fora das etiquetas
            width: rc.w - 1 - (rule.multiple && !readOnly ? 20 * z : 0),
            height: rc.h - 1,
            ...cellStyle(s, inf.kind),
            color: undefined,
            padding: `${1.5 * z}px ${3 * z}px`,
            gap: 3 * z,
          }}
        >
          {picked.map((one) => {
            const color = optionFor(options, inf.v, one)?.color;
            return (
              <span
                key={one}
                style={{
                  background: color || undefined,
                  color: chipText(color),
                  padding: `0 ${7 * z}px`,
                }}
              >
                {one}
              </span>
            );
          })}
        </div>
      );
      return true;
    };
    /** Ícone inteligente; false quando o texto comum serve. */
    const drawChip = (r, c, rg, inf) => {
      if (!inf || (showFormulas && inf.cell.f != null)) return false;
      const chip = chipOf(inf.cell, inf.v);
      if (!chip) return false;
      const rc = rectOf(rg);
      const { s } = inf;
      const stars = chip.type === "classificacao";
      const side = ptPx(s.size || DEFAULT_SIZE) * z;
      texts.push(
        <div
          key={`t${r},${c}`}
          className={`gsh-chips smart va-${s.va || "bottom"} ha-${
            s.ha || (chip.type === "moeda" ? "right" : "left")
          }`}
          style={{
            left: rc.x,
            top: rc.y,
            width: rc.w - 1,
            height: rc.h - 1,
            ...cellStyle(s, inf.kind),
            color: undefined,
            padding: `${1.5 * z}px ${3 * z}px`,
          }}
        >
          <button
            type="button"
            tabIndex={-1}
            className={stars ? "gsh-smart stars" : "gsh-smart"}
            style={{ padding: stars ? 0 : `0 ${7 * z}px 0 ${5 * z}px` }}
            onClick={(e) => {
              // No segundo clique a célula abre para editar
              if (editing || e.detail > 1 || e.shiftKey) return;
              onOpenChip?.(r, c);
            }}
          >
            {stars ? (
              // Em coluna estreita diminuem: uma estrela cortada mudaria a nota
              <Stars
                value={chip.value}
                size={Math.min(side * 1.05, (rc.w - 1 - 6 * z) / RATING_MAX)}
              />
            ) : (
              <>
                <ChipIcon type={chip.type} name={inf.text} size={side} />
                <span>
                  {chip.type === "moeda" ? `${chip.code} ` : ""}
                  {inf.text}
                </span>
              </>
            )}
          </button>
        </div>
      );
      return true;
    };
    const drawCell = (r, c, rg) => {
      const inf = info(r, c);
      const rc = rectOf(rg);
      const s = inf?.s || {};
      const merged = rg.r2 > rg.r1 || rg.c2 > rg.c1;
      if (s.bg || (merged && sheet.gridlines !== false))
        bgs.push(
          <div
            key={`bg${r},${c}`}
            className="gsh-bg"
            style={{
              left: rc.x,
              top: rc.y,
              width: rc.w - (s.bg ? 0 : 1),
              height: rc.h - (s.bg ? 0 : 1),
              background: s.bg || "#fff",
            }}
          />
        );
      if (s.bd) {
        const b = {};
        for (const [k, side] of [
          ["t", "Top"],
          ["r", "Right"],
          ["b", "Bottom"],
          ["l", "Left"],
        ])
          if (s.bd[k])
            b[`border${side}`] = `${
              BORDER_CSS[s.bd[k].style] || BORDER_CSS.thin
            } ${s.bd[k].color || "#000"}`;
        borders.push(
          <div
            key={`bd${r},${c}`}
            className="gsh-bd"
            style={{
              left: rc.x - 1,
              top: rc.y - 1,
              width: rc.w + 1,
              height: rc.h + 1,
              ...b,
            }}
          />
        );
      }
      if (drawDrop(r, c, rg, inf) || drawChip(r, c, rg, inf)) return;
      if (!inf || inf.text === "") return;
      const ha = alignOf(s, inf.kind);
      const va = s.va || "bottom";
      let x = rc.x;
      let w = rc.w;
      const font = `${s.i ? "italic " : ""}${s.b ? "bold " : ""}${
        ptPx(s.size || DEFAULT_SIZE) * z
      }px "${s.font || DEFAULT_FONT}"`;
      let { text } = inf;
      if (inf.kind === "number") {
        const room = w - 1 - (3 + (s.indent || 0) * 10) * z;
        text = fitNumber(
          inf.v,
          text,
          shownFmt(s.fmt, inf.cell.f),
          (shown) => textWidth(shown, font) <= room
        );
      }
      // Texto que não cabe invade as células vazias vizinhas (sem quebra de linha).
      if (!s.wrap && !merged && inf.kind === "text") {
        const est = textWidth(inf.text, font) + 8 * z;
        if (est > w) {
          const free = (k) =>
            k >= 0 &&
            k < sheet.cols &&
            !sheet.cells.get(key(r, k))?.v &&
            sheet.cells.get(key(r, k))?.v !== 0 &&
            sheet.cells.get(key(r, k))?.f == null &&
            !coveredSet.has(key(r, k));
          if (ha === "left") {
            let k = c + 1;
            while (w < est && free(k) && k <= c1 + 30) {
              w += X.size(k);
              k++;
            }
          } else if (ha === "right") {
            let k = c - 1;
            while (w < est && free(k) && k >= Math.max(0, c0 - 30)) {
              x -= X.size(k);
              w += X.size(k);
              k--;
            }
          } else {
            let kl = c - 1;
            let kr = c + 1;
            while (w < est && (free(kl) || free(kr))) {
              if (free(kl) && free(kr)) {
                x -= X.size(kl);
                w += X.size(kl) + X.size(kr);
                kl--;
                kr++;
              } else break;
            }
          }
        }
      }
      const cls = `gsh-text ha-${ha} va-${va}${s.wrap ? " wrap" : ""}${
        inf.cell.link ? " link" : ""
      }`;
      texts.push(
        <div
          key={`t${r},${c}`}
          className={cls}
          style={{
            left: x,
            top: rc.y,
            width: w - 1,
            height: rc.h - 1,
            ...cellStyle(s, inf.kind),
            paddingLeft: (3 + (s.indent || 0) * 10) * z,
            paddingRight: 3 * z,
          }}
        >
          <span>{text}</span>
        </div>
      );
      if (inf.fromFile)
        texts.push(
          <span
            key={`n${r},${c}`}
            className="gsh-stale"
            style={{ left: rc.x, top: rc.y }}
          />
        );
    };
    // Células visíveis (e um pouco antes, para textos que invadem a área).
    const startC = Math.max(id.endsWith("r") ? fc : 0, c0 - 12);
    for (let r = r0; r <= r1; r++) {
      for (let c = startC; c <= c1; c++) {
        const k = key(r, c);
        if (coveredSet.has(k)) continue;
        if (c < c0) {
          const inf = sheet.cells.get(k);
          if (!inf || inf.v == null || typeof inf.v === "number" || inf.s?.wrap)
            continue;
        }
        if (!sheet.cells.get(k) && !dropAt.has(k)) continue;
        if (!Y.size(r)) continue;
        drawCell(r, c, { r1: r, c1: c, r2: r, c2: c });
      }
    }
    for (const m of mergesIn(r0, r1, c0, c1)) drawCell(m.r1, m.c1, m);

    // Cantos das notas e dos comentários
    for (const [k, kinds] of marked) {
      const [r, c] = k.split(",").map(Number);
      const spot = mergeAt(sheet, r, c) || { r1: r, c1: c, r2: r, c2: c };
      if (spot.r1 > r1 || spot.r2 < r0 || spot.c1 > c1 || spot.c2 < c0)
        continue;
      const rc = rectOf(spot);
      if (!rc.w || !rc.h) continue;
      marks.push(
        <span
          key={`mk${k}`}
          className={`gsh-mark ${kinds.comment ? "comment" : "note"}`}
          style={{ left: rc.x + rc.w - 1, top: rc.y }}
        />
      );
    }

    // Botões do filtro no cabeçalho da tabela
    const { filter } = sheet;
    if (filter && filter.range.r1 >= r0 && filter.range.r1 <= r1)
      for (
        let c = Math.max(filter.range.c1, c0);
        c <= Math.min(filter.range.c2, c1);
        c++
      ) {
        const on = Boolean(filter.columns[c]);
        if (!X.size(c) || !Y.size(filter.range.r1) || (readOnly && !on))
          continue;
        const side = Math.min(18 * z, Y.size(filter.range.r1) - 2);
        const label = on
          ? `Coluna ${colName(c)} filtrada`
          : `Filtrar coluna ${colName(c)}`;
        marks.push(
          <button
            key={`fl${c}`}
            type="button"
            tabIndex={-1}
            className={`gsh-filter-btn${on ? " on" : ""}`}
            title={label}
            disabled={readOnly}
            style={{
              left: X.pos(c + 1) - side - 2,
              top: Y.pos(filter.range.r1 + 1) - side - 2,
              width: side,
              height: side,
            }}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              e.preventDefault();
              drops?.openFilter(c);
            }}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            {on ? <Funnel size={side - 5} /> : <ListFilter size={side - 5} />}
          </button>
        );
      }

    // Seleção
    const overlays = [];
    const rg = sel.range;
    if (rg) {
      const rc = rectOf(rg);
      const multi = rg.r2 > rg.r1 || rg.c2 > rg.c1;
      if (multi && !(rg.r1 === rg.r2 && rg.c1 === rg.c2)) {
        const am = mergeAt(sheet, sel.active.r, sel.active.c);
        const single =
          am &&
          am.r1 === rg.r1 &&
          am.r2 === rg.r2 &&
          am.c1 === rg.c1 &&
          am.c2 === rg.c2;
        if (!single)
          overlays.push(
            <div
              key="rg"
              className="gsh-range"
              style={{ left: rc.x, top: rc.y, width: rc.w, height: rc.h }}
            />
          );
      }
      const am = mergeAt(sheet, sel.active.r, sel.active.c) || {
        r1: sel.active.r,
        c1: sel.active.c,
        r2: sel.active.r,
        c2: sel.active.c,
      };
      const ac = rectOf(am);
      overlays.push(
        <div
          key="ac"
          className={`gsh-active${editing ? " editing" : ""}`}
          style={{
            left: ac.x - 1,
            top: ac.y - 1,
            width: ac.w + 1,
            height: ac.h + 1,
          }}
        />
      );
      if (!editing && !sel.whole && !readOnly)
        overlays.push(
          <div
            key="fh"
            className="gsh-fill-handle"
            style={{ left: rc.x + rc.w - 4, top: rc.y + rc.h - 4 }}
            onPointerDown={fillDown}
            title="Arraste para preencher"
          />
        );
    }
    if (copyRange) {
      const cr = rectOf(copyRange);
      overlays.push(
        <div
          key="copy"
          className="gsh-copy"
          style={{
            left: cr.x - 1,
            top: cr.y - 1,
            width: cr.w + 1,
            height: cr.h + 1,
          }}
        />
      );
    }
    if (drag?.kind === "fill") {
      const dr = rectOf(drag.dest);
      overlays.push(
        <div
          key="fill"
          className="gsh-fill-preview"
          style={{
            left: dr.x - 1,
            top: dr.y - 1,
            width: dr.w + 1,
            height: dr.h + 1,
          }}
        />
      );
    }
    highlights.forEach((h, i) => {
      const hr = rectOf(h.rg);
      overlays.push(
        <div
          key={`hl${i}`}
          className="gsh-ref"
          style={{
            left: hr.x - 1,
            top: hr.y - 1,
            width: hr.w + 1,
            height: hr.h + 1,
            borderColor: h.color,
            background: `${h.color}14`,
          }}
        />
      );
    });

    return (
      <div
        key={id}
        className="gsh-pane"
        aria-hidden="true"
        style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
      >
        <div
          className="gsh-pane-inner"
          style={{ transform: `translate(${tx}px, ${ty}px)` }}
        >
          {lines}
          {bgs}
          {borders}
          {texts}
          {overlays}
          {marks}
        </div>
      </div>
    );
  }

  // ---------------- cabeçalhos
  const selRg = sel.range;
  function colHeaders(c0, c1, box, tx) {
    if (c1 < c0) return null;
    const out = [];
    for (let c = c0; c <= c1; c++) {
      const w = X.size(c);
      if (!w) continue;
      const on = selRg && c >= selRg.c1 && c <= selRg.c2;
      out.push(
        <div
          key={c}
          className={`gsh-ch${on ? " on" : ""}${
            on && sel.whole === "col" ? " full" : ""
          }`}
          style={{ left: X.pos(c), width: w, height: HH }}
        >
          {colName(c)}
        </div>
      );
    }
    return (
      <div
        className="gsh-pane gsh-hdr"
        style={{ left: box.x, top: 0, width: box.w, height: HH }}
        onPointerDown={headerDown("col")}
        onDoubleClick={headerDouble("col")}
        onPointerMove={headerMove("col")}
      >
        <div
          className="gsh-pane-inner"
          style={{ transform: `translate(${tx}px,0)` }}
        >
          {out}
        </div>
      </div>
    );
  }
  function rowHeaders(r0, r1, box, ty) {
    if (r1 < r0) return null;
    const out = [];
    for (let r = r0; r <= r1; r++) {
      const h = Y.size(r);
      if (!h) continue;
      const on = selRg && r >= selRg.r1 && r <= selRg.r2;
      out.push(
        <div
          key={r}
          className={`gsh-rh${on ? " on" : ""}${
            on && sel.whole === "row" ? " full" : ""
          }`}
          style={{ top: Y.pos(r), height: h, width: HW }}
        >
          {r + 1}
        </div>
      );
    }
    return (
      <div
        className="gsh-pane gsh-hdr"
        style={{ left: 0, top: box.y, width: HW, height: box.h }}
        onPointerDown={headerDown("row")}
        onDoubleClick={headerDouble("row")}
        onPointerMove={headerMove("row")}
      >
        <div
          className="gsh-pane-inner"
          style={{ transform: `translate(0,${ty}px)` }}
        >
          {out}
        </div>
      </div>
    );
  }

  // ---------------- editor sobre a célula
  const edRect = editing
    ? (() => {
        const m = mergeAt(sheet, editing.r, editing.c) || {
          r1: editing.r,
          c1: editing.c,
          r2: editing.r,
          c2: editing.c,
        };
        return screenRect(m);
      })()
    : null;
  const edCell = editing ? sheet.cells.get(key(editing.r, editing.c)) : null;
  const edS = edCell?.s || {};
  const edFont = `${edS.i ? "italic " : ""}${edS.b ? "bold " : ""}${
    ptPx(edS.size || DEFAULT_SIZE) * z
  }px "${edS.font || DEFAULT_FONT}"`;
  const edW =
    editing && edRect
      ? Math.min(
          Math.max(
            edRect.w + 1,
            textWidth(editing.text || "", edFont) + 14 * z
          ),
          Math.max(edRect.w + 1, size.w - edRect.x - 4)
        )
      : 0;
  const edLines = editing ? (editing.text || "").split("\n").length : 1;

  useEffect(() => {
    if (!editing) pointRef.current = null;
  }, [editing]);
  const takeSink = (el) => {
    // Enter dado num campo que acabou de fechar chega aqui como quebra de linha
    const text = el.value.replace(/[\r\n]/g, "");
    el.value = "";
    if (text) onSinkInput(text);
  };

  const activeMerge = mergeAt(sheet, sel.active.r, sel.active.c);
  const activeText = info(
    activeMerge?.r1 ?? sel.active.r,
    activeMerge?.c1 ?? sel.active.c
  )?.text;
  const canAdd = !readOnly && Boolean(onAddLines);
  const totalW = HW + X.total + (canAdd ? ADD_W : 0);
  const totalH = HH + Y.total + (canAdd ? ADD_H : 0);
  const endX = totalW - ADD_W - (fc < sheet.cols ? scroll.left : 0);
  const endY = totalH - ADD_H - (fr < sheet.rows ? scroll.top : 0);
  // Botões dentro da grade: não selecionam a célula de baixo nem abrem o menu dela
  const apart = {
    onPointerDown: (e) => e.stopPropagation(),
    onPointerMove: (e) => e.stopPropagation(),
    onDoubleClick: (e) => e.stopPropagation(),
    onContextMenu: (e) => e.stopPropagation(),
  };
  const panes = [];
  // fixo-fixo, fixo-rolável, rolável-fixo, rolável-rolável
  if (fr && fc)
    panes.push(
      renderPane(
        "tl",
        [0, fr - 1],
        [0, fc - 1],
        { x: HW, y: HH, w: fw, h: fh },
        0,
        0
      )
    );
  if (fr)
    panes.push(
      renderPane(
        "tr",
        [0, fr - 1],
        [visCols.a, visCols.b],
        { x: HW + fw, y: HH, w: paneW, h: fh },
        -(fw + scroll.left),
        0
      )
    );
  if (fc)
    panes.push(
      renderPane(
        "bl",
        [visRows.a, visRows.b],
        [0, fc - 1],
        { x: HW, y: HH + fh, w: fw, h: paneH },
        0,
        -(fh + scroll.top)
      )
    );
  panes.push(
    renderPane(
      "br",
      [visRows.a, visRows.b],
      [visCols.a, visCols.b],
      { x: HW + fw, y: HH + fh, w: paneW, h: paneH },
      -(fw + scroll.left),
      -(fh + scroll.top)
    )
  );

  return (
    <div
      className="gsh-view"
      ref={viewRef}
      onScroll={onScroll}
      onContextMenu={ctx}
      role="grid"
      aria-label={sheet.name}
      aria-readonly={readOnly || undefined}
      aria-rowcount={sheet.rows}
      aria-colcount={sheet.cols}
    >
      <div
        role="row"
        aria-rowindex={sel.active.r + 1}
        className="visually-hidden"
      >
        <div
          role="gridcell"
          aria-colindex={sel.active.c + 1}
          aria-selected="true"
        >
          <span aria-live="polite" aria-atomic="true">
            {editing
              ? ""
              : `${addr(sel.active.r, sel.active.c)}, ${activeText || "vazia"}${
                  activeNote ? `. ${activeNote}` : ""
                }`}
          </span>
        </div>
      </div>
      <div className="gsh-spacer" style={{ width: totalW, height: totalH }}>
        <div
          className="gsh-sticky"
          style={{ width: size.w, height: size.h, marginBottom: -size.h }}
          onPointerDown={(e) => {
            onCellDown(e);
            // No toque não há como passar por cima: tocar já mostra
            if (e.pointerType === "touch") hover(e);
          }}
          onPointerMove={(e) => {
            if (e.pointerType !== "touch") hover(e);
          }}
          onPointerLeave={(e) => {
            if (e.pointerType !== "touch") onHoverCell?.(null);
          }}
          onDoubleClick={onCellDouble}
        >
          {panes}
          {fc > 0 && colHeaders(0, fc - 1, { x: HW, w: fw }, 0)}
          {colHeaders(
            visCols.a,
            visCols.b,
            { x: HW + fw, w: paneW },
            -(fw + scroll.left)
          )}
          {fr > 0 && rowHeaders(0, fr - 1, { y: HH, h: fh }, 0)}
          {rowHeaders(
            visRows.a,
            visRows.b,
            { y: HH + fh, h: paneH },
            -(fh + scroll.top)
          )}
          <div className="gsh-chart-clip" style={{ left: HW, top: HH }}>
            <ChartLayer
              readOnly={readOnly}
              charts={charts}
              selectedChart={selectedChart}
              onSelect={onSelectChart}
              onDouble={onChartDouble}
              onContext={onChartContext}
              onCommit={onChartCommit}
              sheet={sheet}
              si={si}
              engine={engine}
              z={z}
              left={scroll.left + HW}
              top={scroll.top + HH}
            />
          </div>
          <div
            className="gsh-corner"
            style={{ width: HW, height: HH }}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (editing && !onCommit(null)) return;
              sinkRef.current?.focus();
              setSel({
                active: { r: 0, c: 0 },
                range: { r1: 0, c1: 0, r2: sheet.rows - 1, c2: sheet.cols - 1 },
                whole: "all",
                noScroll: true,
              });
            }}
          />
          {fr > 0 && (
            <div
              className="gsh-freeze h"
              style={{ top: HH + fh - 2, width: size.w }}
            />
          )}
          {fc > 0 && (
            <div
              className="gsh-freeze v"
              style={{ left: HW + fw - 2, height: size.h }}
            />
          )}
          {canAdd && endY < size.h && (
            <div
              className="gsh-add-rows"
              style={{ left: HW, top: endY, height: ADD_H }}
              {...apart}
            >
              <AddLinesForm
                dim="row"
                onAdd={(count) => onAddLines("row", count)}
                onCancel={() => sinkRef.current?.focus({ preventScroll: true })}
              />
            </div>
          )}
          {canAdd && endX < size.w && (
            <button
              type="button"
              className="gsh-add-cols"
              style={{ left: endX, width: ADD_W, height: HH }}
              aria-label="Adicionar colunas"
              title="Adicionar colunas"
              {...apart}
              onClick={(e) => {
                const b = e.currentTarget.getBoundingClientRect();
                onMoreCols({
                  left: b.left,
                  top: b.top,
                  width: b.width,
                  height: b.height,
                });
              }}
            >
              <Plus size={16} aria-hidden="true" />
            </button>
          )}
          {drag?.kind === "resize" &&
            (drag.dim === "col" ? (
              <div
                className="gsh-resize-guide v"
                style={{
                  left:
                    HW +
                    drag.at +
                    drag.size -
                    (drag.idx >= fc ? scroll.left : 0) -
                    1,
                  height: size.h,
                }}
              >
                <span>{Math.round(drag.size / z)} px</span>
              </div>
            ) : (
              <div
                className="gsh-resize-guide h"
                style={{
                  top:
                    HH +
                    drag.at +
                    drag.size -
                    (drag.idx >= fr ? scroll.top : 0) -
                    1,
                  width: size.w,
                }}
              >
                <span>{Math.round(drag.size / z)} px</span>
              </div>
            ))}
          {editing && edRect && (
            <textarea
              ref={editorRef}
              className={`gsh-editor ha-${edS.ha || "left"}`}
              aria-label={`Editar célula ${addr(editing.r, editing.c)}`}
              spellCheck={false}
              value={editing.text}
              style={{
                left: edRect.x - 1,
                top: edRect.y - 1,
                width: edW,
                minHeight: edRect.h + 1,
                height: Math.max(
                  edRect.h + 1,
                  edLines * ptPx(edS.size || DEFAULT_SIZE) * z * 1.35 + 6 * z
                ),
                font: edFont,
                color: edS.color || "#000",
                background: edS.bg || "#fff",
                textDecoration:
                  [edS.u && "underline", edS.st && "line-through"]
                    .filter(Boolean)
                    .join(" ") || undefined,
              }}
              onPointerDown={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              onChange={(e) => {
                pointRef.current = null;
                setEditing({
                  ...editing,
                  text: e.target.value,
                  pointing: false,
                });
              }}
              onSelect={() => {
                if (
                  pointRef.current &&
                  editorRef.current &&
                  editorRef.current.selectionStart !== pointRef.current.end
                )
                  pointRef.current = null;
              }}
              onKeyDown={onEditorKey}
            />
          )}
          {editing && edRect && editing.r !== undefined && (
            <div
              className="gsh-edit-tag"
              style={{ left: edRect.x - 1, top: Math.max(0, edRect.y - 20) }}
            >
              {addr(editing.r, editing.c)}
            </div>
          )}
        </div>
      </div>
      {/* Recebe o teclado da grade. Sem value controlado, para o acento composto funcionar */}
      <textarea
        ref={sinkRef}
        className="gsh-sink"
        aria-label="Células da planilha"
        autoComplete="off"
        spellCheck={false}
        inputMode={readOnly ? "none" : undefined}
        onKeyDown={onKeyDown}
        onInput={(e) => {
          if (!e.nativeEvent.isComposing) takeSink(e.currentTarget);
        }}
        onCompositionEnd={(e) => takeSink(e.currentTarget)}
      />
    </div>
  );
}
