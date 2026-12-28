import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { saveAs } from 'file-saver';
import {
  Sheet, Star, Plus, Menu, ChevronDown, FilePlus, FolderOpen, Download, Pencil, Printer, Undo2, Redo2, Scissors, Copy,
  ClipboardPaste, Trash2, Search, Keyboard, Snowflake, Eye, Link as LinkIcon, ExternalLink, Palette, CopyPlus, EyeOff, Save, Home, BarChart3,
} from 'lucide-react';
import MenuBar, { ContextMenu } from '../docs/MenuBar.jsx';
import { Modal } from '../docs/DocsEditor.jsx';
import { PALETTE } from '../docs/Toolbar.jsx';
import '../docs/docs.css';
import './sheets.css';
import Grid, { canPoint } from './Grid.jsx';
import SheetsToolbar from './SheetsToolbar.jsx';
import ChartDialog from './ChartDialog.jsx';
import { CHART_TYPES, newChart, readChartData, chartSvg, chartSvgBlob, chartPngBlob } from './charts.js';
import {
  newWorkbook, newSheet, key, addr, rangeAddr, parseRange, norm, inRange, mergeAt, expandToMerges, setCells, styleRange,
  applyBorders, insertDelete, copyBlock, usedRange, forRange, colName, sheetNameOk, nextSheetName, uid, DEFAULT_FONT, DEFAULT_SIZE,
} from './model.js';
import { createEngine, renameSheetInFormula, shiftFormula, Err } from './formulas.js';
import { parseInput, editText, displayValue, changeDecimals, valueKind, generalNumber } from './format.js';
import { importXlsx, exportXlsx, importWithSheetJS, exportWithSheetJS, exportDelimited, toJSON, fromJSON } from './fileio.js';

const STORAGE_KEY = 'gedition-sheets:current';
const CLIP_TYPE = 'application/x-gedition-sheets';
const CHART_CLIP_TYPE = 'application/x-gedition-chart';
const safeName = (t) => (t || 'planilha').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'planilha';
const cell1 = (r, c) => ({ r1: r, c1: c, r2: r, c2: c });
const CHART_LABELS = Object.fromEntries(CHART_TYPES);

function loadSaved() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? fromJSON(raw) : null;
  } catch { return null; }
}

const SHORTCUTS = [
  ['Editar célula', 'F2 ou Enter'], ['Confirmar e descer / subir', 'Enter / Shift+Enter'], ['Confirmar e ir para a direita', 'Tab'],
  ['Cancelar edição', 'Esc'], ['Nova linha dentro da célula', 'Alt+Enter'], ['Ir até o fim dos dados', 'Ctrl+Setas'], ['Estender seleção', 'Shift+Setas'],
  ['Selecionar coluna / linha', 'Ctrl+Espaço / Shift+Espaço'], ['Selecionar tudo', 'Ctrl+A'], ['Copiar / Recortar / Colar', 'Ctrl+C / Ctrl+X / Ctrl+V'],
  ['Colar somente valores', 'Ctrl+Shift+V'], ['Excluir valores', 'Delete'], ['Desfazer / Refazer', 'Ctrl+Z / Ctrl+Y'], ['Negrito / Itálico / Sublinhado', 'Ctrl+B / Ctrl+I / Ctrl+U'],
  ['Inserir data de hoje', 'Ctrl+;'], ['Preencher para baixo', 'Ctrl+D'], ['Localizar e substituir', 'Ctrl+H'], ['Mostrar fórmulas', 'Ctrl+`'],
  ['Página anterior / seguinte', 'Alt+↑ / Alt+↓'], ['Imprimir', 'Ctrl+P'], ['Abrir', 'Ctrl+O'],
  ['Inserir gráfico', 'Inserir > Gráfico'], ['Mover / redimensionar gráfico', 'Arrastar / alças'], ['Copiar gráfico', 'Selecionar + Ctrl+C / Ctrl+V'],
];

function FindDialog({ onClose, find, replace, replaceAll }) {
  const [q, setQ] = useState('');
  const [rep, setRep] = useState('');
  const [mc, setMc] = useState(false);
  const [all, setAll] = useState(false);
  const [msg, setMsg] = useState('');
  return (
    <Modal title="Localizar e substituir" onClose={onClose} width={440}
      actions={<>
        <button className="gd-btn" onClick={() => setMsg(find(q, mc, all) ? '' : 'Nenhum resultado encontrado.')}>Localizar</button>
        <button className="gd-btn" onClick={() => setMsg(replace(q, rep, mc, all) ? '' : 'Nenhum resultado encontrado.')}>Substituir</button>
        <button className="gd-btn primary" onClick={() => { const n = replaceAll(q, rep, mc, all); setMsg(n ? `${n} ocorrência(s) substituída(s).` : 'Nenhum resultado encontrado.'); }}>Substituir tudo</button>
      </>}>
      <label className="gd-field"><span>Localizar</span><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && setMsg(find(q, mc, all) ? '' : 'Nenhum resultado encontrado.')} /></label>
      <label className="gd-field"><span>Substituir por</span><input value={rep} onChange={(e) => setRep(e.target.value)} /></label>
      <label className="gsh-check"><input type="checkbox" checked={mc} onChange={(e) => setMc(e.target.checked)} /> Diferenciar maiúsculas de minúsculas</label>
      <label className="gsh-check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Pesquisar em todas as páginas</label>
      {msg && <p className="gsh-note">{msg}</p>}
    </Modal>
  );
}

function LinkDialog({ initial, onClose, apply }) {
  const [url, setUrl] = useState(initial || '');
  const go = () => { let u = url.trim(); if (u && !/^[a-z]+:/i.test(u)) u = `https://${u}`; apply(u || null); onClose(); };
  return (
    <Modal title="Link" onClose={onClose}
      actions={<><button className="gd-btn" onClick={() => { apply(null); onClose(); }}>Remover</button><button className="gd-btn primary" onClick={go}>Aplicar</button></>}>
      <label className="gd-field"><span>Endereço</span><input autoFocus value={url} placeholder="https://…" onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} /></label>
    </Modal>
  );
}

export default function SheetsEditor({ onStatus, registerDownload, registerSave, initialFile, theme, onHome }) {
  const [book, setBook] = useState(() => loadSaved() || newWorkbook());
  const [filePath, setFilePath] = useState(initialFile || null);
  const [si, setSi] = useState(0);
  const [sel, setSelRaw] = useState({ active: { r: 0, c: 0 }, range: cell1(0, 0) });
  const [editing, setEditing] = useState(null);
  const [zoom, setZoom] = useState(100);
  const [showFormulas, setShowFormulas] = useState(false);
  const [painting, setPainting] = useState(null);
  const [copyInfo, setCopyInfo] = useState(null);
  const [ctx, setCtx] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [saveState, setSaveState] = useState('Todas as alterações foram salvas no navegador');
  const [starred, setStarred] = useState(false);
  const [renaming, setRenaming] = useState(null);
  const [printing, setPrinting] = useState(false);
  const [selectedChart, setSelectedChart] = useState(null);
  const [chartDialog, setChartDialog] = useState(null);
  const chartClip = useRef(null);
  const selectedChartRef = useRef(null);
  const [, bump] = useState(0);
  const bookRef = useRef(book); bookRef.current = book;
  const siRef = useRef(si); siRef.current = si;
  const undoStack = useRef([]);
  const redoStack = useRef([]);
  const sinkRef = useRef(null);
  const editorRef = useRef(null);
  const barRef = useRef(null);
  const openRef = useRef(null);
  const titleRef = useRef(null);
  const status = (s) => onStatus && onStatus(s);

  const sheetIdx = Math.min(si, book.sheets.length - 1);
  const sheet = book.sheets[sheetIdx];
  const engine = useMemo(() => createEngine(book), [book]);
  const setSel = useCallback((s) => setSelRaw((prev) => ({ ...s, scrollKey: s.noScroll ? prev.scrollKey : (prev.scrollKey || 0) + 1 })), []);
  const focusGrid = () => requestAnimationFrame(() => sinkRef.current?.focus({ preventScroll: true }));

  // ---------------- histórico
  const commit = (fn) => {
    const before = bookRef.current;
    const after = fn(before);
    if (!after || after === before) return;
    undoStack.current.push({ book: before, si: siRef.current });
    if (undoStack.current.length > 200) undoStack.current.shift();
    redoStack.current = [];
    bookRef.current = after;
    setBook(after);
    bump((n) => n + 1);
  };
  const updateSheet = (fn, idx = sheetIdx) => commit((b) => ({ ...b, sheets: b.sheets.map((s, i) => (i === idx ? fn(s) : s)) }));
  const undo = () => {
    const u = undoStack.current.pop();
    if (!u) return;
    redoStack.current.push({ book: bookRef.current, si: siRef.current });
    setBook(u.book); bookRef.current = u.book; setSi(Math.min(u.si, u.book.sheets.length - 1)); setEditing(null); bump((n) => n + 1);
  };
  const redo = () => {
    const r = redoStack.current.pop();
    if (!r) return;
    undoStack.current.push({ book: bookRef.current, si: siRef.current });
    setBook(r.book); bookRef.current = r.book; setSi(Math.min(r.si, r.book.sheets.length - 1)); setEditing(null); bump((n) => n + 1);
  };

  // ---------------- gráficos
  const charts = book.charts || [];
  const sheetCharts = charts.filter((c) => c.sheetId === sheet.id);
  const selectedChartObj = charts.find((c) => c.id === selectedChart) || null;
  selectedChartRef.current = selectedChartObj;
  const commitCharts = (fn) => commit((b) => ({ ...b, charts: fn(b.charts || []) }));
  const addChart = (type) => {
    const ch = newChart(sheet.id, type, chartDefaultRange, {
      x: 90 + (sheetCharts.length % 5) * 24,
      y: 50 + (sheetCharts.length % 5) * 24,
    });
    commitCharts((list) => [...list, ch]);
    setSelectedChart(ch.id);
    setChartDialog({ initial: null, type });
  };
  const saveChart = (ch) => {
    commitCharts((list) => list.some((c) => c.id === ch.id) ? list.map((c) => c.id === ch.id ? ch : c) : [...list, ch]);
    setSelectedChart(ch.id);
    setChartDialog(null);
  };
  const removeChart = (id) => {
    commitCharts((list) => list.filter((c) => c.id !== id));
    if (selectedChart === id) setSelectedChart(null);
    setChartDialog(null);
  };
  const duplicateChart = (ch) => {
    const copy = { ...JSON.parse(JSON.stringify(ch)), id: uid('ch'), x: ch.x + 24, y: ch.y + 24 };
    commitCharts((list) => [...list, copy]);
    setSelectedChart(copy.id);
    return copy;
  };
  const exportChart = async (ch, kind) => {
    const sh = book.sheets.find((s) => s.id === ch.sheetId);
    const shi = Math.max(0, book.sheets.findIndex((s) => s.id === ch.sheetId));
    const data = readChartData(ch, sh, shi, engine);
    const svg = chartSvg(ch, data, ch.w, ch.h);
    const base = safeName(ch.title || CHART_LABELS[ch.type] || 'grafico');
    if (kind === 'svg') { saveAs(chartSvgBlob(svg), `${base}.svg`); status('Gráfico exportado em SVG'); return; }
    try {
      const blob = await chartPngBlob(svg, ch.w, ch.h);
      if (blob) saveAs(blob, `${base}.png`);
      status('Gráfico exportado em PNG');
    } catch { status('Erro ao exportar PNG'); }
  };
  const chartMenu = (e, ch) => setCtx({
    x: e.clientX, y: e.clientY, items: [
      { label: 'Editar gráfico', onClick: () => setChartDialog({ initial: ch }) },
      { label: 'Duplicar gráfico', icon: CopyPlus, onClick: () => duplicateChart(ch) },
      { label: 'Copiar gráfico', icon: Copy, onClick: () => { chartClip.current = ch; status('Gráfico copiado'); } },
      { label: 'Exportar como SVG', icon: Download, onClick: () => exportChart(ch, 'svg') },
      { label: 'Exportar como PNG', icon: Download, onClick: () => exportChart(ch, 'png') },
      '-',
      { label: 'Excluir gráfico', icon: Trash2, onClick: () => removeChart(ch.id) },
    ],
  });

  // ---------------- salvamento automático
  useEffect(() => {
    setSaveState('Salvando…'); status('Salvando…');
    const t = setTimeout(() => {
      try { localStorage.setItem(STORAGE_KEY, toJSON(book)); setSaveState('Todas as alterações foram salvas no navegador'); status('Salvo'); } catch {
        setSaveState('Planilha grande demais para o navegador — baixe uma cópia'); status('Erro ao salvar');
      }
    }, 700);
    return () => clearTimeout(t);
  }, [book]);

  // ---------------- edição de célula
  const rg = sel.range;
  const active = sel.active;
  const activeCell = sheet.cells[key(active.r, active.c)];
  const chartDefaultRange = useMemo(() => {
    if (rg.r2 > rg.r1 || rg.c2 > rg.c1) return { ...rg };
    const u = usedRange(sheet);
    return u ? { r1: 0, c1: 0, r2: Math.min(u.r2, 20), c2: Math.min(u.c2, 6) } : null;
  }, [rg, sheet]);
  const startEdit = (text, mode = 'enter', fromBar = false) => {
    const m = mergeAt(sheet, active.r, active.c);
    const r = m ? m.r1 : active.r; const c = m ? m.c1 : active.c;
    setEditing({ r, c, text: text ?? editText(sheet.cells[key(r, c)]), mode, fromBar });
    if (!fromBar) requestAnimationFrame(() => { const ta = editorRef.current; if (ta) { ta.focus(); const n = ta.value.length; ta.setSelectionRange(n, n); } });
  };
  // Editor iniciado por clique duplo (Grid manda { start: true } sem texto).
  useEffect(() => {
    if (editing?.start) {
      setEditing({ r: editing.r, c: editing.c, text: editText(sheet.cells[key(editing.r, editing.c)]), mode: 'edit' });
      requestAnimationFrame(() => { const ta = editorRef.current; if (ta) { ta.focus(); const n = ta.value.length; ta.setSelectionRange(n, n); } });
    }
  }, [editing]);

  const moveActive = (dr, dc, base = active) => {
    let r = base.r; let c = base.c;
    const m = mergeAt(sheet, r, c);
    if (m) { if (dr > 0) r = m.r2; if (dc > 0) c = m.c2; if (dr < 0) r = m.r1; if (dc < 0) c = m.c1; }
    r = Math.max(0, Math.min(sheet.rows - 1, r + dr)); c = Math.max(0, Math.min(sheet.cols - 1, c + dc));
    const m2 = mergeAt(sheet, r, c);
    if (m2) { r = m2.r1; c = m2.c1; }
    setSel({ active: { r, c }, range: expandToMerges(sheet, cell1(r, c)) });
  };
  const commitEdit = (dir) => {
    const ed = editing;
    if (!ed) return;
    setEditing(null);
    const k = key(ed.r, ed.c);
    const cur = sheet.cells[k];
    const old = editText(cur);
    if (ed.text !== old) {
      const p = parseInput(ed.text, cur?.s?.fmt);
      updateSheet((s) => {
        const c0 = s.cells[k] || {};
        const s0 = p.fmt ? { ...(c0.s || {}), fmt: p.fmt } : c0.s;
        return setCells(s, [[k, { ...c0, v: p.f ? null : p.v, f: p.f, s: s0 }]]);
      });
    }
    if (dir === 'down') moveActive(1, 0, { r: ed.r, c: ed.c });
    else if (dir === 'up') moveActive(-1, 0, { r: ed.r, c: ed.c });
    else if (dir === 'right') moveActive(0, 1, { r: ed.r, c: ed.c });
    else if (dir === 'left') moveActive(0, -1, { r: ed.r, c: ed.c });
    if (dir !== null) focusGrid();
  };
  const cancelEdit = () => { setEditing(null); focusGrid(); };

  const editorKey = (e) => {
    if (e.key === 'Enter' && e.altKey) {
      e.preventDefault();
      const ta = e.currentTarget; const { selectionStart: a, selectionEnd: b } = ta;
      const text = `${editing.text.slice(0, a)}\n${editing.text.slice(b)}`;
      setEditing({ ...editing, text });
      requestAnimationFrame(() => ta.setSelectionRange(a + 1, a + 1));
      return;
    }
    if (e.key === 'Enter') { e.preventDefault(); commitEdit(e.shiftKey ? 'up' : 'down'); return; }
    if (e.key === 'Tab') { e.preventDefault(); commitEdit(e.shiftKey ? 'left' : 'right'); return; }
    if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); return; }
    if (editing.mode === 'enter' && !editing.fromBar && e.key.startsWith('Arrow') && !canPoint(editing.text, e.currentTarget.selectionStart)) {
      e.preventDefault();
      commitEdit({ ArrowDown: 'down', ArrowUp: 'up', ArrowLeft: 'left', ArrowRight: 'right' }[e.key]);
    }
  };

  // ---------------- estilos
  const firstStyle = activeCell?.s || {};
  const applyStyle = (patch) => {
    if (patch === null) { updateSheet((s) => styleRange(s, rg, (st) => Object.fromEntries(Object.keys(st).map((k) => [k, null])))); return; }
    updateSheet((s) => styleRange(s, rg, patch));
  };
  const decimals = (d) => updateSheet((s) => styleRange(s, rg, (st, r, c) => {
    const v = engine.value(sheetIdx, r, c);
    return { fmt: changeDecimals(st.fmt, d, typeof v === 'number' ? v : 0) };
  }));
  const merge = (kind) => updateSheet((s) => {
    let merges = s.merges.filter((m) => !(m.r1 <= rg.r2 && m.r2 >= rg.r1 && m.c1 <= rg.c2 && m.c2 >= rg.c1));
    if (kind === 'none') return { ...s, merges };
    const add = [];
    if (kind === 'all') add.push({ ...rg });
    else if (kind === 'h') for (let r = rg.r1; r <= rg.r2; r++) add.push({ r1: r, r2: r, c1: rg.c1, c2: rg.c2 });
    else for (let c = rg.c1; c <= rg.c2; c++) add.push({ r1: rg.r1, r2: rg.r2, c1: c, c2: c });
    const valid = add.filter((m) => m.r2 > m.r1 || m.c2 > m.c1);
    merges = [...merges, ...valid];
    // Só o valor do canto superior esquerdo fica (como no editor online).
    const clear = [];
    for (const m of valid) forRange(m, (r, c) => { if (r !== m.r1 || c !== m.c1) { const cc = s.cells[key(r, c)]; if (cc && (cc.v != null || cc.f)) clear.push([key(r, c), { s: cc.s, v: null }]); } });
    return { ...setCells(s, clear), merges };
  });

  // ---------------- valores
  const clearValues = (range = rg) => updateSheet((s) => {
    const list = [];
    forRange(clampRange(range), (r, c) => { const k = key(r, c); const cc = s.cells[k]; if (cc && (cc.v != null || cc.f != null)) list.push([k, { s: cc.s, v: null }]); });
    return list.length ? setCells(s, list) : s;
  });
  // Intervalos de linha/coluna inteira ficam limitados à área usada.
  const clampRange = (range) => {
    const u = usedRange(sheet) || { r2: 0, c2: 0 };
    return { ...range, r2: Math.min(range.r2, Math.max(u.r2, range.r1)), c2: Math.min(range.c2, Math.max(u.c2, range.c1)) };
  };

  const normText = (s) => String(s ?? '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().trim();
  const TEXT_LISTS = [
    ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'],
    ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'],
    ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'],
    ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'],
  ];
  const matchTextSeq = (value, list) => {
    const n = normText(value);
    for (let i = 0; i < list.length; i++) {
      const base = normText(list[i]);
      if (n === base) return { index: i, suffix: '' };
      if (n.startsWith(base) && n.length > base.length) {
        const suffix = String(value).trim().slice(list[i].length);
        return { index: i, suffix };
      }
    }
    return null;
  };

  const fill = (src, dest) => updateSheet((s) => {
    const list = [];
    const rowsChanged = dest.r1 !== src.r1 || dest.r2 !== src.r2;
    const colsChanged = dest.c1 !== src.c1 || dest.c2 !== src.c2;
    if (rowsChanged && colsChanged) {
      const srcRows = src.r2 - src.r1 + 1;
      const srcCols = src.c2 - src.c1 + 1;
      const vals = [];
      let allNum = true;
      for (let i = 0; i < srcRows; i++) {
        const row = [];
        for (let j = 0; j < srcCols; j++) {
          const cell = s.cells[key(src.r1 + i, src.c1 + j)];
          if (typeof cell?.v !== 'number') allNum = false;
          row.push(cell?.v);
        }
        vals.push(row);
      }
      if (allNum && srcRows >= 1 && srcCols >= 1) {
        const rowDiffs = [];
        for (let i = 0; i < srcRows - 1; i++) for (let j = 0; j < srcCols; j++) rowDiffs.push(vals[i + 1][j] - vals[i][j]);
        const colDiffs = [];
        for (let i = 0; i < srcRows; i++) for (let j = 0; j < srcCols - 1; j++) colDiffs.push(vals[i][j + 1] - vals[i][j]);
        const rowStep = rowDiffs.length ? rowDiffs[0] : 0;
        const colStep = colDiffs.length ? colDiffs[0] : 0;
        const consistent = rowDiffs.every((d) => d === rowStep) && colDiffs.every((d) => d === colStep);
        if (consistent) {
          const base = vals[0][0];
          const srcCell = s.cells[key(src.r1, src.c1)] || {};
          for (let r = dest.r1; r <= dest.r2; r++) {
            for (let c = dest.c1; c <= dest.c2; c++) {
              if (r >= src.r1 && r <= src.r2 && c >= src.c1 && c <= src.c2) continue;
              const v = base + rowStep * (r - src.r1) + colStep * (c - src.c1);
              list.push([key(r, c), { ...srcCell, v }]);
            }
          }
          return setCells(s, list);
        }
      }
      // Fallback: tile the source block for non-numeric (text) 2D expansions.
      for (let r = dest.r1; r <= dest.r2; r++) {
        for (let c = dest.c1; c <= dest.c2; c++) {
          if (r >= src.r1 && r <= src.r2 && c >= src.c1 && c <= src.c2) continue;
          const sr = src.r1 + ((r - src.r1) % srcRows + srcRows) % srcRows;
          const sc = src.c1 + ((c - src.c1) % srcCols + srcCols) % srcCols;
          const cell = s.cells[key(sr, sc)];
          if (cell) list.push([key(r, c), { ...cell }]);
        }
      }
      if (list.length) return setCells(s, list);
    }

    const vertical = dest.r1 !== src.r1 || dest.r2 !== src.r2;
    const len = vertical ? src.r2 - src.r1 + 1 : src.c2 - src.c1 + 1;
    const lines = vertical ? [src.c1, src.c2] : [src.r1, src.r2];
    for (let l = lines[0]; l <= lines[1]; l++) {
      const seq = [];
      for (let i = 0; i < len; i++) { const r = vertical ? src.r1 + i : l; const c = vertical ? l : src.c1 + i; seq.push({ r, c, cell: s.cells[key(r, c)] }); }
      const nums = seq.map((x) => x.cell?.v).filter((v) => typeof v === 'number');
      const allNumbers = len >= 1 && nums.length === len && seq.every((x) => x.cell?.f == null);
      const allNumericStrings = len >= 1 && seq.every((x) => typeof x.cell?.v === 'string' && /^-?\\d+(\\.\\d+)?$/.test(String(x.cell.v).trim()) && x.cell?.f == null);
      const numericSeries = allNumbers || allNumericStrings;
      const numericValues = allNumericStrings ? seq.map((x) => Number(String(x.cell.v).trim())) : nums;
      const series = len >= 2 && numericSeries;
      const step = series ? (numericValues[len - 1] - numericValues[0]) / (len - 1) : 1;

      // Formatação numérica (decimais e zeros à esquerda).
      let numDecimals = 0;
      let numWidth = 0;
      if (numericSeries) {
        for (const x of seq) {
          const raw = allNumericStrings ? String(x.cell.v).trim() : String(x.cell.v);
          if (raw.includes('.')) numDecimals = Math.max(numDecimals, raw.split('.')[1].length);
          const intPart = raw.split('.')[0].replace('-', '');
          numWidth = Math.max(numWidth, intPart.length);
        }
      }

      let textSeries = null;
      if (!numericSeries && seq.every((x) => typeof x.cell?.v === 'string')) {
        for (const list of TEXT_LISTS) {
          const isDays = list[0] === 'domingo' || list[0] === 'dom';
          const parsed = seq.map((x) => matchTextSeq(x.cell.v, list));
          if (!parsed.every((p) => p)) continue;
          const indices = parsed.map((p) => p.index);
          const st = indices.length >= 2 ? indices[1] - indices[0] : 1;
          if (!indices.every((idx, i) => i === 0 || idx - indices[i - 1] === st)) continue;
          // Suffix handling.
          let feiraMode = false;
          let feiraSuffix = '';
          if (isDays) {
            const feiraEntry = parsed.find((p) => p.suffix && /feira/i.test(p.suffix));
            feiraMode = !!feiraEntry;
            feiraSuffix = feiraEntry ? feiraEntry.suffix : (parsed[0].suffix || '');
          } else {
            if (!parsed.every((p) => p.suffix === parsed[0].suffix)) continue;
            feiraSuffix = parsed[0].suffix || '';
          }
          const srcText = String(seq[0].cell.v);
          const allUpper = srcText === srcText.toUpperCase() && /[A-ZÁÉÍÓÚÂÊÔÃÕÇ]/.test(srcText);
          const titleCase = /^[A-ZÁÉÍÓÚÂÊÔÃÕÇ]/.test(srcText) && srcText.slice(1) === srcText.slice(1).toLowerCase();
          textSeries = { list, step: st, feiraMode, feiraSuffix, startIndex: indices[0], allUpper, titleCase, isDays };
          break;
        }
      }
      const from = vertical ? dest.r1 : dest.c1; const to = vertical ? dest.r2 : dest.c2;
      const s0 = vertical ? src.r1 : src.c1; const s1 = vertical ? src.r2 : src.c2;
      for (let p = from; p <= to; p++) {
        if (p >= s0 && p <= s1) continue;
        const idx = ((p - s0) % len + len) % len;
        const srcCell = seq[idx];
        const r = vertical ? p : l; const c = vertical ? l : p;
        const k = key(r, c);
        if (!srcCell.cell) { list.push([k, null]); continue; }
        if (textSeries) {
          const offset = p - s0;
          const idx = ((textSeries.startIndex + textSeries.step * offset) % textSeries.list.length + textSeries.list.length) % textSeries.list.length;
          const baseDay = textSeries.list[idx];
          // -feira suffix applies only to weekdays (segunda..sexta), never to sábado/domingo.
          const isWeekend = baseDay === 'sábado' || baseDay === 'domingo' || baseDay === 'sab' || baseDay === 'dom';
          let suffix = (textSeries.isDays && isWeekend) ? '' : textSeries.feiraSuffix;
          let word = baseDay + suffix;
          if (textSeries.allUpper) word = word.toUpperCase();
          else if (textSeries.titleCase) word = word.charAt(0).toUpperCase() + word.slice(1);
          list.push([k, { ...srcCell.cell, v: word }]);
        } else if (numericSeries) {
          const offset = p - s0;
          const rawVal = numericValues[0] + step * offset;
          if (allNumericStrings) {
            const neg = rawVal < 0;
            const abs = Math.abs(rawVal);
            let intStr = Math.trunc(abs).toString();
            let fracStr = numDecimals > 0 ? abs.toFixed(numDecimals).split('.')[1] : '';
            if (numDecimals === 0 && numWidth > intStr.length) intStr = intStr.padStart(numWidth, '0');
            if (numDecimals > 0 && numWidth > intStr.length) intStr = intStr.padStart(numWidth, '0');
            let s = numDecimals > 0 ? `${intStr}.${fracStr}` : intStr;
            if (neg) s = '-' + s;
            list.push([k, { ...srcCell.cell, v: s }]);
          } else {
            const outVal = numDecimals > 0 ? Number(rawVal.toFixed(numDecimals)) : Math.round(rawVal);
            list.push([k, { ...srcCell.cell, v: outVal }]);
          }
        } else if (srcCell.cell.f != null) list.push([k, { ...srcCell.cell, v: null, f: shiftFormula(srcCell.cell.f, r - srcCell.r, c - srcCell.c) }]);
        else list.push([k, { ...srcCell.cell }]);
      }
    }
    return setCells(s, list);
  }, sheetIdx);
  const onFill = (src, dest) => { fill(src, dest); setSel({ active, range: norm({ r1: Math.min(src.r1, dest.r1), c1: Math.min(src.c1, dest.c1), r2: Math.max(src.r2, dest.r2), c2: Math.max(src.c2, dest.c2) }), noScroll: true }); };

  const resize = (dim, idx, px) => {
    const idxs = sel.whole === dim && (dim === 'col' ? idx >= rg.c1 && idx <= rg.c2 : idx >= rg.r1 && idx <= rg.r2)
      ? Array.from({ length: (dim === 'col' ? rg.c2 - rg.c1 : rg.r2 - rg.r1) + 1 }, (_, i) => (dim === 'col' ? rg.c1 : rg.r1) + i) : [idx];
    updateSheet((s) => {
      const sizes = { ...(dim === 'col' ? s.colW : s.rowH) };
      idxs.forEach((i) => { sizes[i] = px; });
      return dim === 'col' ? { ...s, colW: sizes } : { ...s, rowH: sizes };
    });
  };
  const autoFit = (dim, idx) => {
    if (dim === 'row') { updateSheet((s) => { const rowH = { ...s.rowH }; delete rowH[idx]; return { ...s, rowH }; }); return; }
    const cv = document.createElement('canvas').getContext('2d');
    let w = 40;
    for (const [k, cc] of Object.entries(sheet.cells)) {
      const [r, c] = k.split(',').map(Number);
      if (c !== idx || mergeAt(sheet, r, c)) continue;
      const t = displayValue(cc.f != null ? engine.value(sheetIdx, r, c) : cc.v, cc.s?.fmt, cc.f);
      cv.font = `${cc.s?.b ? 'bold ' : ''}${((cc.s?.size || DEFAULT_SIZE) * 4) / 3}px "${cc.s?.font || DEFAULT_FONT}"`;
      w = Math.max(w, ...t.split('\n').map((l) => cv.measureText(l).width + 12));
    }
    resize('col', idx, Math.ceil(w));
  };
  const insertRC = (dim, where) => {
    const isRow = dim === 'row';
    const count = isRow ? rg.r2 - rg.r1 + 1 : rg.c2 - rg.c1 + 1;
    const at = isRow ? (where === 'before' ? rg.r1 : rg.r2 + 1) : (where === 'before' ? rg.c1 : rg.c2 + 1);
    commit((b) => insertDelete(b, sheetIdx, dim, at, count));
  };
  const deleteRC = (dim) => {
    const isRow = dim === 'row';
    const at = isRow ? rg.r1 : rg.c1;
    const count = isRow ? rg.r2 - rg.r1 + 1 : rg.c2 - rg.c1 + 1;
    if ((isRow ? sheet.rows : sheet.cols) - count < 1) return;
    commit((b) => insertDelete(b, sheetIdx, dim, at, -count));
    setSel({ active: { r: isRow ? Math.min(at, sheet.rows - count - 1) : active.r, c: isRow ? active.c : Math.min(at, sheet.cols - count - 1) }, range: cell1(isRow ? Math.min(at, sheet.rows - count - 1) : active.r, isRow ? active.c : Math.min(at, sheet.cols - count - 1)) });
  };

  const sortRange = (asc) => {
    const r0 = clampRange(rg);
    if (r0.r2 <= r0.r1) return;
    updateSheet((s) => {
      const rows = [];
      for (let r = r0.r1; r <= r0.r2; r++) rows.push(r);
      const val = (r) => { const cc = s.cells[key(r, active.c)]; return cc ? (cc.f != null ? engine.value(sheetIdx, r, active.c) : cc.v) : null; };
      const order = [...rows].sort((a, b) => {
        const x = val(a); const y = val(b);
        if (x == null || x === '') return 1; if (y == null || y === '') return -1;
        const cmp = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR', { numeric: true });
        return asc ? cmp : -cmp;
      });
      const list = [];
      order.forEach((from, i) => {
        const to = r0.r1 + i;
        for (let c = r0.c1; c <= r0.c2; c++) {
          const cc = s.cells[key(from, c)];
          list.push([key(to, c), cc ? { ...cc, f: cc.f != null ? shiftFormula(cc.f, to - from, 0) : undefined } : null]);
        }
      });
      return setCells(s, list);
    });
  };
  const trimSpaces = () => updateSheet((s) => {
    const list = [];
    forRange(clampRange(rg), (r, c) => { const cc = s.cells[key(r, c)]; if (cc && typeof cc.v === 'string' && cc.f == null && cc.v !== cc.v.replace(/\s+/g, ' ').trim()) list.push([key(r, c), { ...cc, v: cc.v.replace(/\s+/g, ' ').trim() }]); });
    return list.length ? setCells(s, list) : s;
  });

  // ---------------- área de transferência
  const copySel = (cut) => {
    const r0 = clampRange(rg);
    const cells = {};
    forRange(r0, (r, c) => { const cc = sheet.cells[key(r, c)]; if (cc) cells[key(r - r0.r1, c - r0.c1)] = cc; });
    const tsv = [];
    for (let r = r0.r1; r <= r0.r2; r++) {
      const row = [];
      for (let c = r0.c1; c <= r0.c2; c++) { const cc = sheet.cells[key(r, c)]; row.push(cc ? displayValue(cc.f != null ? engine.value(sheetIdx, r, c) : cc.v, cc.s?.fmt, cc.f) : ''); }
      tsv.push(row.join('\t'));
    }
    const data = { range: r0, sheetId: sheet.id, cut: !!cut, cells, h: r0.r2 - r0.r1 + 1, w: r0.c2 - r0.c1 + 1, merges: sheet.merges.filter((m) => inRange(r0, m.r1, m.c1) && inRange(r0, m.r2, m.c2)).map((m) => ({ r1: m.r1 - r0.r1, c1: m.c1 - r0.c1, r2: m.r2 - r0.r1, c2: m.c2 - r0.c1 })) };
    setCopyInfo(data);
    return { data, text: tsv.join('\n') };
  };
  const pasteData = (data, mode = 'all') => {
    const r1 = active.r; const c1 = active.c;
    const dest = { r1, c1, r2: r1 + data.h - 1, c2: c1 + data.w - 1 };
    commit((b) => {
      let sheets = b.sheets.map((s, i) => {
        if (i !== sheetIdx) return s;
        const tmp = { ...newSheet('tmp'), cells: Object.fromEntries(Object.entries(data.cells).map(([k, v]) => [k, v])) };
        let out = copyBlock(tmp, { r1: 0, c1: 0, r2: data.h - 1, c2: data.w - 1 }, s, r1, c1, mode);
        // Ajusta fórmulas pelo deslocamento real (o bloco temporário começa em 0,0).
        if (mode === 'all') {
          const list = [];
          forRange(dest, (r, c) => { const cc = data.cells[key(r - r1, c - c1)]; if (cc?.f != null) list.push([key(r, c), { ...cc, v: null, f: shiftFormula(cc.f, r1 - data.range.r1, c1 - data.range.c1) }]); });
          out = setCells(out, list);
          if (data.merges.length) out = { ...out, merges: [...out.merges.filter((m) => !(m.r1 <= dest.r2 && m.r2 >= dest.r1 && m.c1 <= dest.c2 && m.c2 >= dest.c1)), ...data.merges.map((m) => ({ r1: m.r1 + r1, c1: m.c1 + c1, r2: m.r2 + r1, c2: m.c2 + c1 }))] };
        }
        return out;
      });
      if (data.cut) {
        const from = sheets.findIndex((s) => s.id === data.sheetId);
        if (from >= 0) {
          const list = [];
          forRange(data.range, (r, c) => { if (!(from === sheetIdx && inRange(dest, r, c))) list.push([key(r, c), null]); });
          sheets = sheets.map((s, i) => (i === from ? setCells(s, list) : s));
        }
      }
      return { ...b, sheets };
    });
    if (data.cut) setCopyInfo(null);
    setSel({ active, range: dest, noScroll: true });
  };
  const pasteText = (text) => {
    const rows = text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n').map((l) => l.split('\t'));
    const list = [];
    rows.forEach((row, i) => row.forEach((t, j) => {
      const k = key(active.r + i, active.c + j);
      const cur = sheet.cells[k];
      const p = parseInput(t, cur?.s?.fmt);
      list.push([k, { ...(cur || {}), v: p.f ? null : p.v, f: p.f, s: p.fmt ? { ...(cur?.s || {}), fmt: p.fmt } : cur?.s }]);
    }));
    updateSheet((s) => setCells(s, list));
    setSel({ active, range: { r1: active.r, c1: active.c, r2: active.r + rows.length - 1, c2: active.c + Math.max(...rows.map((r) => r.length)) - 1 }, noScroll: true });
  };
  const clipRef = useRef(null);
  const pasteFromSystem = async (mode) => {
    if (mode !== 'all' && clipRef.current) { pasteData(clipRef.current, mode); return; }
    try { const t = await navigator.clipboard.readText(); if (t) pasteText(t); } catch { status('Use Ctrl+V para colar'); }
  };
  useEffect(() => {
    const inGrid = () => document.activeElement === sinkRef.current;
    const onCopy = (e) => {
      if (!inGrid()) return;
      e.preventDefault();
      const ch = selectedChartRef.current;
      if (ch && e.type === 'copy') {
        chartClip.current = ch;
        e.clipboardData.setData(CHART_CLIP_TYPE, JSON.stringify(ch));
        e.clipboardData.setData('text/plain', '');
        status('Gráfico copiado');
        return;
      }
      const { data, text } = copySel(e.type === 'cut');
      clipRef.current = data;
      e.clipboardData.setData('text/plain', text);
      e.clipboardData.setData(CLIP_TYPE, JSON.stringify({ id: data.sheetId, stamp: Date.now() }));
    };
    const onPaste = (e) => {
      if (!inGrid()) return;
      e.preventDefault();
      const chartJson = e.clipboardData.getData(CHART_CLIP_TYPE);
      if (chartJson) {
        try { const ch = { ...JSON.parse(chartJson), id: uid('ch'), x: (JSON.parse(chartJson).x || 80) + 24, y: (JSON.parse(chartJson).y || 60) + 24 }; commitCharts((list) => [...list, ch]); setSelectedChart(ch.id); status('Gráfico colado'); } catch {}
        return;
      }
      const mine = e.clipboardData.getData(CLIP_TYPE);
      if (mine && clipRef.current) { pasteData(clipRef.current, pasteMode.current); pasteMode.current = 'all'; return; }
      const text = e.clipboardData.getData('text/plain');
      if (text) pasteText(text);
    };
    document.addEventListener('copy', onCopy);
    document.addEventListener('cut', onCopy);
    document.addEventListener('paste', onPaste);
    return () => { document.removeEventListener('copy', onCopy); document.removeEventListener('cut', onCopy); document.removeEventListener('paste', onPaste); };
  });
  const pasteMode = useRef('all');

  // ---------------- teclado na grade
  const dataEdge = (r, c, dr, dc) => {
    const has = (rr, cc) => { const x = sheet.cells[key(rr, cc)]; return x && (x.v != null || x.f != null); };
    let rr = r; let cc = c;
    const inside = (a, b) => a >= 0 && b >= 0 && a < sheet.rows && b < sheet.cols;
    if (has(rr, cc) && inside(rr + dr, cc + dc) && has(rr + dr, cc + dc)) {
      while (inside(rr + dr, cc + dc) && has(rr + dr, cc + dc)) { rr += dr; cc += dc; }
    } else {
      rr += dr; cc += dc;
      while (inside(rr, cc) && !has(rr, cc)) { rr += dr; cc += dc; }
      if (!inside(rr, cc)) { rr -= dr; cc -= dc; }
    }
    return { r: Math.max(0, rr), c: Math.max(0, cc) };
  };
  const gridKey = (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key;
    const lk = k.toLowerCase();
    const arrows = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowRight: [0, 1], ArrowLeft: [0, -1] };
    if (selectedChartObj) {
      const ch = selectedChartObj;
      if (mod && lk === 'c') { e.preventDefault(); chartClip.current = ch; status('Gráfico copiado'); return; }
      if (mod && lk === 'v' && chartClip.current) { e.preventDefault(); duplicateChart(chartClip.current); status('Gráfico colado'); return; }
      if (arrows[k]) {
        e.preventDefault();
        const step = e.shiftKey ? 1 : 10;
        const dx = arrows[k][1] * step; const dy = arrows[k][0] * step;
        commitCharts((list) => list.map((c) => c.id === ch.id ? { ...c, x: Math.max(0, c.x + dx), y: Math.max(0, c.y + dy) } : c));
        return;
      }
      if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); removeChart(ch.id); return; }
      if (k === 'Escape') { e.preventDefault(); setSelectedChart(null); return; }
      if (k === 'Enter') { e.preventDefault(); setChartDialog({ initial: ch }); return; }
    }
    if (e.altKey && (k === 'ArrowDown' || k === 'ArrowUp')) { e.preventDefault(); switchSheet(sheetIdx + (k === 'ArrowDown' ? 1 : -1)); return; }
    if (arrows[k]) {
      e.preventDefault();
      const [dr, dc] = arrows[k];
      if (e.shiftKey) {
        // Estende a partir da ponta oposta à célula ativa.
        const end = { r: rg.r1 === active.r ? rg.r2 : rg.r1, c: rg.c1 === active.c ? rg.c2 : rg.c1 };
        const t = mod ? dataEdge(end.r, end.c, dr, dc) : { r: Math.max(0, Math.min(sheet.rows - 1, end.r + dr)), c: Math.max(0, Math.min(sheet.cols - 1, end.c + dc)) };
        setSel({ active, range: expandToMerges(sheet, norm({ r1: active.r, c1: active.c, r2: t.r, c2: t.c })) });
      } else if (mod) { const t = dataEdge(active.r, active.c, dr, dc); setSel({ active: t, range: expandToMerges(sheet, cell1(t.r, t.c)) }); } else moveActive(dr, dc);
      return;
    }
    if (k === 'Enter') { e.preventDefault(); if (rg.r1 === rg.r2 && rg.c1 === rg.c2 || mergeAt(sheet, active.r, active.c)) { if (e.shiftKey) moveActive(-1, 0); else startEdit(undefined, 'edit'); } else moveActive(e.shiftKey ? -1 : 1, 0); return; }
    if (k === 'Tab') { e.preventDefault(); moveActive(0, e.shiftKey ? -1 : 1); return; }
    if (k === 'F2') { e.preventDefault(); startEdit(undefined, 'edit'); return; }
    if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); clearValues(); return; }
    if (k === 'Escape') { setCopyInfo(null); setPainting(null); return; }
    if (k === 'Home') { e.preventDefault(); const t = mod ? { r: 0, c: 0 } : { r: active.r, c: 0 }; setSel({ active: t, range: cell1(t.r, t.c) }); return; }
    if (k === 'End' && mod) { e.preventDefault(); const u = usedRange(sheet) || { r2: 0, c2: 0 }; setSel({ active: { r: u.r2, c: u.c2 }, range: cell1(u.r2, u.c2) }); return; }
    if (k === 'PageDown' || k === 'PageUp') { e.preventDefault(); moveActive(k === 'PageDown' ? 25 : -25, 0); return; }
    if (mod && k === ' ') { e.preventDefault(); setSel({ active, range: { r1: 0, r2: sheet.rows - 1, c1: rg.c1, c2: rg.c2 }, whole: 'col', noScroll: true }); return; }
    if (e.shiftKey && k === ' ') { e.preventDefault(); setSel({ active, range: { c1: 0, c2: sheet.cols - 1, r1: rg.r1, r2: rg.r2 }, whole: 'row', noScroll: true }); return; }
    if (!mod) return;
    if (lk === 'z' && !e.shiftKey) { e.preventDefault(); undo(); } else if (lk === 'y' || (lk === 'z' && e.shiftKey)) { e.preventDefault(); redo(); } else if (lk === 'b') { e.preventDefault(); applyStyle({ b: !firstStyle.b }); } else if (lk === 'i') { e.preventDefault(); applyStyle({ i: !firstStyle.i }); } else if (lk === 'u') { e.preventDefault(); applyStyle({ u: !firstStyle.u }); } else if (lk === 'a') { e.preventDefault(); setSel({ active, range: { r1: 0, c1: 0, r2: sheet.rows - 1, c2: sheet.cols - 1 }, whole: 'all', noScroll: true }); } else if (lk === 'd') { e.preventDefault(); if (rg.r2 > rg.r1) fill({ ...rg, r2: rg.r1 }, rg); } else if (lk === 'h' || lk === 'f') { e.preventDefault(); setDialog('find'); } else if (lk === 'k') { e.preventDefault(); setDialog('link'); } else if (lk === 'p') { e.preventDefault(); print(); } else if (lk === 'o') { e.preventDefault(); openPicker(); } else if (lk === 's') { e.preventDefault(); status('Salvo automaticamente no navegador'); } else if (k === ';') {
      e.preventDefault(); const d = new Date(); startEdit(`${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`);
    } else if (k === '`' || k === "'") { e.preventDefault(); setShowFormulas((x) => !x); } else if (k === '\\') { e.preventDefault(); applyStyle(null); } else if (lk === 'v' && e.shiftKey) { pasteMode.current = 'values'; }
  };

  // ---------------- abas
  const switchSheet = (i) => {
    if (i < 0 || i >= book.sheets.length) return;
    if (editing) commitEdit(null);
    setSi(i); setSel({ active: { r: 0, c: 0 }, range: cell1(0, 0) }); setCopyInfo(null); focusGrid();
  };
  const addSheet = () => { commit((b) => ({ ...b, sheets: [...b.sheets, newSheet(nextSheetName(b.sheets))] })); setSi(book.sheets.length); setSel({ active: { r: 0, c: 0 }, range: cell1(0, 0) }); focusGrid(); };
  const renameSheet = (i, name) => {
    const old = book.sheets[i].name;
    if (!sheetNameOk(name, book.sheets, book.sheets[i].id)) { if (name.trim() !== old) window.alert('Nome inválido ou já usado por outra página.'); return; }
    const nn = name.trim();
    if (nn === old) return;
    commit((b) => ({ ...b, sheets: b.sheets.map((s, j) => {
      const cells = {};
      let changed = false;
      for (const [k, cc] of Object.entries(s.cells)) { if (cc.f) { const f = renameSheetInFormula(cc.f, old, nn); if (f !== cc.f) { cells[k] = { ...cc, f }; changed = true; continue; } } cells[k] = cc; }
      return { ...s, ...(j === i ? { name: nn } : {}), ...(changed ? { cells } : {}) };
    }) }));
  };
  const deleteSheet = (i) => {
    if (book.sheets.filter((s) => !s.hidden).length <= 1) return;
    if (!window.confirm(`Excluir a página "${book.sheets[i].name}"?`)) return;
    commit((b) => ({ ...b, sheets: b.sheets.filter((_, j) => j !== i) }));
    setSi(Math.max(0, i - 1));
  };
  const dupSheet = (i) => {
    const src = book.sheets[i];
    let name = `Cópia de ${src.name}`; let n0 = 2;
    while (book.sheets.some((s) => s.name === name)) name = `Cópia de ${src.name} ${n0++}`;
    commit((b) => ({ ...b, sheets: [...b.sheets.slice(0, i + 1), { ...JSON.parse(JSON.stringify(src)), cells: { ...src.cells }, id: uid(), name }, ...b.sheets.slice(i + 1)] }));
    setSi(i + 1);
  };
  const moveSheet = (i, d) => commit((b) => { const j = i + d; if (j < 0 || j >= b.sheets.length) return b; const arr = [...b.sheets]; [arr[i], arr[j]] = [arr[j], arr[i]]; setSi(j); return { ...b, sheets: arr }; });
  const sheetMenu = (e, i) => {
    e.preventDefault();
    setCtx({ x: e.clientX, y: e.clientY - 300, items: [
      { label: 'Excluir', icon: Trash2, onClick: () => deleteSheet(i), disabled: book.sheets.length <= 1 },
      { label: 'Duplicar', icon: CopyPlus, onClick: () => dupSheet(i) },
      { label: 'Renomear', icon: Pencil, onClick: () => setRenaming(i) },
      { label: 'Mudar cor', icon: Palette, submenu: [{ label: 'Redefinir', onClick: () => updateSheet((s) => ({ ...s, color: null }), i) }, ...PALETTE[1].map((c) => ({ label: c, render: (close) => <div className="gd-menu-item" onClick={() => { updateSheet((s) => ({ ...s, color: c }), i); close(); }}><span className="gsh-swatch" style={{ background: c }} />{c}</div> }))] },
      { label: 'Ocultar página', icon: EyeOff, onClick: () => { updateSheet((s) => ({ ...s, hidden: true }), i); const nx = book.sheets.findIndex((s, j) => j !== i && !s.hidden); if (nx >= 0) setSi(nx); }, disabled: book.sheets.filter((s) => !s.hidden).length <= 1 },
      '-',
      { label: 'Mover para a direita', onClick: () => moveSheet(i, 1), disabled: i === book.sheets.length - 1 },
      { label: 'Mover para a esquerda', onClick: () => moveSheet(i, -1), disabled: i === 0 },
    ] });
  };

  // ---------------- arquivos
  const download = async (kind) => {
    if (editing) commitEdit(null);
    const name = safeName(book.title);
    try {
      if (kind === 'xlsx') saveAs(await exportXlsx(book), `${name}.xlsx`);
      else if (kind === 'ods') saveAs(exportWithSheetJS(book, 'ods'), `${name}.ods`);
      else if (kind === 'xls') saveAs(exportWithSheetJS(book, 'biff8'), `${name}.xls`);
      else if (kind === 'csv') saveAs(exportDelimited(book, sheetIdx, ','), `${name} - ${sheet.name}.csv`);
      else if (kind === 'tsv') saveAs(exportDelimited(book, sheetIdx, '\t'), `${name} - ${sheet.name}.tsv`);
      else if (kind === 'msheet') saveAs(new Blob([toJSON({ type: 'msheet', schemaVersion: 3, ...book })], { type: 'application/json' }), `${name}.msheet`);
      status(`Exportado .${kind}`);
    } catch (err) { console.error(err); status(`Erro ao exportar: ${err.message}`); }
  };
  useEffect(() => { registerDownload?.(() => download('xlsx')); });
  const openFile = async (file) => {
    if (!file) return;
    setFilePath(null);
    try {
      status(`Abrindo ${file.name}…`);
      const buf = await file.arrayBuffer();
      const ext = file.name.split('.').pop().toLowerCase();
      let res;
      if (ext === 'msheet') {
        const loaded = fromJSON(new TextDecoder().decode(buf));
        res = { sheets: loaded.sheets, charts: loaded.charts || [], title: loaded.title, truncated: false };
      } else if (ext === 'xlsx' || ext === 'xlsm') {
        try { res = await importXlsx(buf); }
        catch (e1) { console.warn('ExcelJS falhou, tentando SheetJS:', e1); res = importWithSheetJS(buf, file.name); }
      } else res = importWithSheetJS(buf, file.name);
      setEditing(null);
      setSelectedChart(null);
      commit(() => ({ title: res.title || file.name.replace(/\.[^.]+$/, ''), sheets: res.sheets, charts: res.charts || [] }));
      const first = Math.max(0, res.sheets.findIndex((s) => !s.hidden));
      setSi(first); setSel({ active: { r: 0, c: 0 }, range: cell1(0, 0) });
      status(res.truncated ? `Aberto ${file.name} (parte das células ficou de fora)` : `Aberto ${file.name}`);
      focusGrid();
    } catch (err) {
      console.error(`Erro ao abrir ${file.name}:`, err);
      status(`Erro ao abrir ${file.name}`);
      window.alert(`Não foi possível abrir ${file.name}.\n${err?.message || err}`);
    } finally { if (openRef.current) openRef.current.value = ''; }
  };
  const openPicker = async () => {
    if (!window.gedition?.showOpenDialog) { openRef.current?.click(); return; }
    try {
      const paths = await window.gedition.showOpenDialog({
        title: 'Abrir planilha',
        properties: ['openFile'],
        filters: [
          { name: 'Planilhas', extensions: ['xlsx', 'xlsm', 'xls', 'ods', 'csv', 'tsv', 'txt', 'msheet'] },
          { name: 'Todos os arquivos', extensions: ['*'] },
        ],
      });
      const p = paths?.[0];
      if (!p) return;
      const buf = await window.gedition.readFile(p);
      const name = String(p).split(/[\\/]/).pop() || 'planilha';
      await openFile(new File([buf], name));
      setFilePath(p);
    } catch (err) {
      console.error(err);
      status('Erro ao abrir arquivo');
      window.alert(`Não foi possível abrir o arquivo.\n${err.message}`);
    }
  };
  const openedInitialRef = useRef(false);
  useEffect(() => {
    if (!initialFile || openedInitialRef.current) return;
    openedInitialRef.current = true;
    (async () => {
      try {
        const buf = await window.gedition.readFile(initialFile);
        const name = String(initialFile).split(/[\\\\/]/).pop() || 'planilha';
        const file = new File([buf], name);
        await openFile(file);
        setFilePath(initialFile);
      } catch (e) {
        console.error(e);
        onStatus && onStatus(`Erro ao abrir ${initialFile}`);
      }
    })();
  }, [initialFile]);

  const saveToDisk = async () => {
    if (!window.gedition || !window.gedition.writeFile) {
      // fallback web
      try { localStorage.setItem(STORAGE_KEY, toJSON(book)); } catch {}
      status('Salvo');
      return;
    }
    const name = safeName(book.title);
    let target = filePath;
    if (!target) {
      target = await window.gedition.showSaveDialog({
        defaultPath: `${name}.xlsx`,
        filters: [
          { name: 'Excel', extensions: ['xlsx'] },
          { name: 'gEdition Sheets', extensions: ['msheet'] },
          { name: 'ODS', extensions: ['ods'] },
          { name: 'CSV', extensions: ['csv'] },
          { name: 'TSV', extensions: ['tsv'] },
        ],
      });
      if (!target) return;
    }
    const ext = String(target).split('.').pop().toLowerCase();
    try {
      if (ext === 'xlsx' || ext === 'xlsm') {
        const blob = await exportXlsx(book);
        await window.gedition.writeFile(target, await blob.arrayBuffer());
      } else if (ext === 'msheet') {
        await window.gedition.writeFile(target, toJSON({ type: 'msheet', schemaVersion: 3, ...book }));
      } else if (ext === 'ods') {
        await window.gedition.writeFile(target, await (exportWithSheetJS(book, 'ods')).arrayBuffer());
      } else if (ext === 'xls') {
        await window.gedition.writeFile(target, await (exportWithSheetJS(book, 'biff8')).arrayBuffer());
      } else if (ext === 'csv') {
        await window.gedition.writeFile(target, exportDelimited(book, sheetIdx, ','));
      } else if (ext === 'tsv') {
        await window.gedition.writeFile(target, exportDelimited(book, sheetIdx, '\t'));
      } else {
        const blob = await exportXlsx(book);
        await window.gedition.writeFile(target, await blob.arrayBuffer());
      }
      setFilePath(target);
      status('Salvo');
    } catch (e) {
      console.error(e);
      status('Erro ao salvar');
      window.alert(`Não foi possível salvar.\n${e.message}`);
    }
  };

  useEffect(() => { if (registerSave) registerSave(saveToDisk); });

  const newBook = () => {
    if (!window.confirm('Criar uma planilha em branco? A atual será substituída (baixe-a antes se quiser guardá-la).')) return;
    setEditing(null); setSelectedChart(null); setChartDialog(null); commit(() => newWorkbook()); setSi(0); setSel({ active: { r: 0, c: 0 }, range: cell1(0, 0) });
    setTimeout(() => titleRef.current?.select(), 0);
  };
  const print = () => {
    if (editing) commitEdit(null);
    const old = document.title;
    document.title = safeName(book.title);
    setPrinting(true);
    setTimeout(() => { window.print(); setPrinting(false); document.title = old; }, 300);
  };

  // ---------------- localizar
  const findPos = useRef(null);
  const matchCells = (q, mc, all) => {
    const out = [];
    const norm0 = (s) => (mc ? s : s.toLowerCase());
    const needle = norm0(q);
    const list = all ? book.sheets.map((_, i) => i) : [sheetIdx];
    for (const i of list) {
      const s = book.sheets[i];
      const keys = Object.keys(s.cells).map((k) => k.split(',').map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      for (const [r, c] of keys) {
        const cc = s.cells[key(r, c)];
        const t = cc.f != null ? `=${cc.f}` : displayValue(cc.v, cc.s?.fmt);
        if (needle && norm0(t).includes(needle)) out.push({ si: i, r, c });
      }
    }
    return out;
  };
  const find = (q, mc, all) => {
    const hits = matchCells(q, mc, all);
    if (!hits.length) return false;
    const cur = findPos.current;
    let idx = cur ? hits.findIndex((h) => h.si > cur.si || (h.si === cur.si && (h.r > cur.r || (h.r === cur.r && h.c > cur.c)))) : 0;
    if (idx < 0) idx = 0;
    const h = hits[idx];
    findPos.current = h;
    if (h.si !== sheetIdx) setSi(h.si);
    setSel({ active: { r: h.r, c: h.c }, range: cell1(h.r, h.c) });
    return true;
  };
  const replaceIn = (cc, q, rep, mc) => {
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), mc ? 'g' : 'gi');
    if (cc.f != null) return { ...cc, f: cc.f.replace(re, rep), v: null };
    if (typeof cc.v !== 'string') { const t = editText(cc).replace(re, rep); const p = parseInput(t, cc.s?.fmt); return { ...cc, v: p.v, f: p.f }; }
    return { ...cc, v: cc.v.replace(re, rep) };
  };
  const replace = (q, rep, mc, all) => {
    const cur = findPos.current;
    const cc = cur && book.sheets[cur.si]?.cells[key(cur.r, cur.c)];
    if (cc && cur.r === active.r && cur.c === active.c) updateSheet((s) => setCells(s, [[key(cur.r, cur.c), replaceIn(cc, q, rep, mc)]]), cur.si);
    return find(q, mc, all);
  };
  const replaceAll = (q, rep, mc, all) => {
    const hits = matchCells(q, mc, all);
    if (!hits.length) return 0;
    commit((b) => ({ ...b, sheets: b.sheets.map((s, i) => {
      const mine = hits.filter((h) => h.si === i);
      return mine.length ? setCells(s, mine.map((h) => [key(h.r, h.c), replaceIn(s.cells[key(h.r, h.c)], q, rep, mc)])) : s;
    }) }));
    return hits.length;
  };

  const insertFn = (name) => {
    const r0 = clampRange(rg);
    if (r0.r2 > r0.r1 || r0.c2 > r0.c1) {
      // Com um intervalo selecionado, a fórmula vai logo abaixo dele.
      const tr = r0.r2 + 1;
      setSel({ active: { r: tr, c: r0.c1 }, range: cell1(tr, r0.c1) });
      setTimeout(() => setEditing({ r: tr, c: r0.c1, text: `=${name}(${rangeAddr(r0)})`, mode: 'edit' }), 0);
      setTimeout(() => editorRef.current?.focus(), 30);
    } else startEdit(`=${name}(`, 'edit');
  };

  // ---------------- pintar formatação
  useEffect(() => {
    if (!painting) return;
    const same = rg.r1 === painting.from.r1 && rg.c1 === painting.from.c1 && rg.r2 === painting.from.r2 && rg.c2 === painting.from.c2;
    if (same) return;
    const src = painting;
    setPainting(null);
    updateSheet((s) => {
      const tmp = { ...newSheet('tmp'), cells: src.cells };
      let out = s;
      const h = src.from.r2 - src.from.r1 + 1; const w = src.from.c2 - src.from.c1 + 1;
      for (let r = rg.r1; r <= rg.r2; r += h) for (let c = rg.c1; c <= rg.c2; c += w) out = copyBlock(tmp, { r1: 0, c1: 0, r2: h - 1, c2: w - 1 }, out, r, c, 'format');
      return out;
    });
  }, [rg]);
  const startPaint = () => {
    if (painting) { setPainting(null); return; }
    const cells = {};
    forRange(rg, (r, c) => { const cc = sheet.cells[key(r, c)]; if (cc) cells[key(r - rg.r1, c - rg.c1)] = cc; });
    setPainting({ from: rg, cells });
  };

  // ---------------- menus
  const freezeItems = (dim) => {
    const k = dim === 'row' ? 'rows' : 'cols';
    const cur = sheet.frozen[k] || 0;
    const upto = dim === 'row' ? active.r + 1 : active.c + 1;
    const setF = (n) => updateSheet((s) => ({ ...s, frozen: { ...s.frozen, [k]: n } }));
    const word = dim === 'row' ? 'linha' : 'coluna';
    return [
      { label: `Nenhuma ${word}`, checked: cur === 0, onClick: () => setF(0) },
      { label: `1 ${word}`, checked: cur === 1, onClick: () => setF(1) },
      { label: `2 ${word}s`, checked: cur === 2, onClick: () => setF(2) },
      { label: `Até a ${word} ${dim === 'row' ? upto : colName(upto - 1)}`, checked: cur === upto && upto > 2, onClick: () => setF(upto) },
    ];
  };
  const fmtItems = [
    ['Automático', null], ['Texto simples', '@'], '-', ['Número', '#,##0.00'], ['Porcentagem', '0.00%'], ['Científico', '0.00E+00'], '-',
    ['Financeiro', '#,##0.00;(#,##0.00)'], ['Moeda', '"R$" #,##0.00'], ['Moeda arredondada', '"R$" #,##0'], '-', ['Data', 'dd/mm/yyyy'], ['Hora', 'hh:mm:ss'], ['Data e hora', 'dd/mm/yyyy hh:mm:ss'], ['Duração', '[h]:mm:ss'],
  ].map((x) => (x === '-' ? x : { label: x[0], checked: (firstStyle.fmt || null) === x[1], onClick: () => applyStyle({ fmt: x[1] }) }));
  const rowsLabel = rg.r2 - rg.r1 + 1; const colsLabel = rg.c2 - rg.c1 + 1;
  const rowWord = rowsLabel > 1 ? `${rowsLabel} linhas` : '1 linha';
  const colWord = colsLabel > 1 ? `${colsLabel} colunas` : '1 coluna';
  const menus = [
    { label: 'Arquivo', items: [
      { label: 'Início', icon: Home, onClick: () => onHome && onHome() },
      '-',
      { label: 'Nova planilha', icon: FilePlus, onClick: newBook },
      { label: 'Abrir', icon: FolderOpen, shortcut: 'Ctrl+O', onClick: openPicker },
      { label: 'Salvar', icon: Save, shortcut: 'Ctrl+S', onClick: saveToDisk },
      { label: 'Fazer download', icon: Download, submenu: [
        { label: 'Microsoft Excel (.xlsx)', onClick: () => download('xlsx') },
        { label: 'Planilha ODS (.ods)', onClick: () => download('ods') },
        { label: 'Excel 97-2003 (.xls) — só valores', onClick: () => download('xls') },
        { label: 'PDF (.pdf) — via impressão', onClick: print },
        { label: 'Valores separados por vírgula (.csv, página atual)', onClick: () => download('csv') },
        { label: 'Valores separados por tabulação (.tsv, página atual)', onClick: () => download('tsv') },
        { label: 'gEdition Sheets (.msheet)', onClick: () => download('msheet') },
      ] },
      { label: 'Renomear', icon: Pencil, onClick: () => titleRef.current?.select() }, '-',
      { label: 'Imprimir', icon: Printer, shortcut: 'Ctrl+P', onClick: print },
    ] },
    { label: 'Editar', items: [
      { label: 'Desfazer', icon: Undo2, shortcut: 'Ctrl+Z', onClick: undo, disabled: !undoStack.current.length },
      { label: 'Refazer', icon: Redo2, shortcut: 'Ctrl+Y', onClick: redo, disabled: !redoStack.current.length }, '-',
      { label: 'Recortar', icon: Scissors, shortcut: 'Ctrl+X', onClick: () => { clipRef.current = copySel(true).data; } },
      { label: 'Copiar', icon: Copy, shortcut: 'Ctrl+C', onClick: () => { if (selectedChartObj) { chartClip.current = selectedChartObj; status('Gráfico copiado'); return; } const { data, text } = copySel(false); clipRef.current = data; navigator.clipboard?.writeText(text).catch(() => {}); } },
      { label: 'Colar', icon: ClipboardPaste, shortcut: 'Ctrl+V', onClick: () => { if (chartClip.current) { duplicateChart(chartClip.current); status('Gráfico colado'); return; } clipRef.current ? pasteData(clipRef.current) : pasteFromSystem('all'); } },
      { label: 'Colar especial', submenu: [
        { label: 'Somente valores', shortcut: 'Ctrl+Shift+V', onClick: () => clipRef.current && pasteData(clipRef.current, 'values'), disabled: !clipRef.current },
        { label: 'Somente formatação', onClick: () => clipRef.current && pasteData(clipRef.current, 'format'), disabled: !clipRef.current },
      ] }, '-',
      { label: 'Excluir valores', icon: Trash2, shortcut: 'Delete', onClick: () => selectedChartObj ? removeChart(selectedChartObj.id) : clearValues() },
      { label: `Excluir ${rowWord}`, onClick: () => deleteRC('row') },
      { label: `Excluir ${colWord}`, onClick: () => deleteRC('col') }, '-',
      { label: 'Localizar e substituir', icon: Search, shortcut: 'Ctrl+H', onClick: () => setDialog('find') },
    ] },
    { label: 'Ver', items: [
      { label: 'Congelar', icon: Snowflake, submenu: [...freezeItems('row'), '-', ...freezeItems('col')] },
      { label: 'Linhas de grade', checked: sheet.gridlines !== false, onClick: () => updateSheet((s) => ({ ...s, gridlines: s.gridlines === false })) },
      { label: 'Fórmulas', icon: Eye, shortcut: 'Ctrl+`', checked: showFormulas, onClick: () => setShowFormulas(!showFormulas) }, '-',
      { label: 'Zoom', submenu: [50, 75, 90, 100, 125, 150, 200].map((z) => ({ label: `${z}%`, checked: zoom === z, onClick: () => setZoom(z) })) },
      { label: 'Tela cheia', onClick: () => document.querySelector('.gsheets')?.requestFullscreen?.() },
    ] },
    { label: 'Inserir', items: [
      { label: `${rowWord} acima`, onClick: () => insertRC('row', 'before') },
      { label: `${rowWord} abaixo`, onClick: () => insertRC('row', 'after') },
      { label: `${colWord} à esquerda`, onClick: () => insertRC('col', 'before') },
      { label: `${colWord} à direita`, onClick: () => insertRC('col', 'after') }, '-',
      { label: 'Página', icon: Plus, onClick: addSheet },
      { label: 'Função', submenu: ['SOMA', 'MÉDIA', 'CONT.NÚM', 'MÁXIMO', 'MÍNIMO', 'SE', 'PROCV', 'SOMASE', 'CONT.SE', 'SEERRO', 'HOJE', 'CONCATENAR'].map((n) => ({ label: n, onClick: () => insertFn(n) })) },
      { label: 'Link', icon: LinkIcon, shortcut: 'Ctrl+K', onClick: () => setDialog('link') },
      { label: 'Gráfico', icon: BarChart3, submenu: CHART_TYPES.map((t) => ({ label: CHART_LABELS[t], onClick: () => addChart(t) })) },
    ] },
    { label: 'Formatar', items: [
      { label: 'Número', submenu: fmtItems },
      { label: 'Texto', submenu: [
        { label: 'Negrito', shortcut: 'Ctrl+B', checked: firstStyle.b, onClick: () => applyStyle({ b: !firstStyle.b }) },
        { label: 'Itálico', shortcut: 'Ctrl+I', checked: firstStyle.i, onClick: () => applyStyle({ i: !firstStyle.i }) },
        { label: 'Sublinhado', shortcut: 'Ctrl+U', checked: firstStyle.u, onClick: () => applyStyle({ u: !firstStyle.u }) },
        { label: 'Tachado', checked: firstStyle.st, onClick: () => applyStyle({ st: !firstStyle.st }) },
      ] },
      { label: 'Alinhamento', submenu: [
        ...[['left', 'À esquerda'], ['center', 'Centro'], ['right', 'À direita']].map(([k, l]) => ({ label: l, checked: firstStyle.ha === k, onClick: () => applyStyle({ ha: k }) })), '-',
        ...[['top', 'Superior'], ['middle', 'Meio'], ['bottom', 'Inferior']].map(([k, l]) => ({ label: l, checked: (firstStyle.va || 'bottom') === k, onClick: () => applyStyle({ va: k === 'bottom' ? null : k }) })),
      ] },
      { label: 'Quebra de texto', checked: firstStyle.wrap, onClick: () => applyStyle({ wrap: !firstStyle.wrap }) },
      { label: 'Mesclar células', submenu: [{ label: 'Mesclar tudo', onClick: () => merge('all') }, { label: 'Mesclar horizontalmente', onClick: () => merge('h') }, { label: 'Mesclar verticalmente', onClick: () => merge('v') }, { label: 'Desfazer mesclagem', onClick: () => merge('none') }] }, '-',
      { label: 'Limpar formatação', shortcut: 'Ctrl+\\', onClick: () => applyStyle(null) },
    ] },
    { label: 'Dados', items: [
      { label: 'Classificar intervalo (A → Z)', onClick: () => sortRange(true) },
      { label: 'Classificar intervalo (Z → A)', onClick: () => sortRange(false) },
      { label: 'Cortar espaços em branco', onClick: trimSpaces },
    ] },
    ...(sheetCharts.length ? [{ label: 'Gráficos', items: sheetCharts.map((c, i) => ({
      label: c.title || `${CHART_LABELS[c.type] || 'Gráfico'} ${i + 1}`, icon: BarChart3,
      onClick: () => { setSelectedChart(c.id); setChartDialog({ initial: c }); },
    })) }] : []),
    { label: 'Ajuda', items: [{ label: 'Atalhos do teclado', icon: Keyboard, onClick: () => setDialog('shortcuts') }] },
  ];

  const gridMenu = (e, area) => {
    const items = [
      { label: 'Recortar', icon: Scissors, shortcut: 'Ctrl+X', onClick: () => { clipRef.current = copySel(true).data; } },
      { label: 'Copiar', icon: Copy, shortcut: 'Ctrl+C', onClick: () => { if (selectedChartObj) { chartClip.current = selectedChartObj; status('Gráfico copiado'); return; } const { data, text } = copySel(false); clipRef.current = data; navigator.clipboard?.writeText(text).catch(() => {}); } },
      { label: 'Colar', icon: ClipboardPaste, shortcut: 'Ctrl+V', onClick: () => { if (chartClip.current) { duplicateChart(chartClip.current); status('Gráfico colado'); return; } clipRef.current ? pasteData(clipRef.current) : pasteFromSystem('all'); } },
      { label: 'Colar especial', submenu: [{ label: 'Somente valores', onClick: () => clipRef.current && pasteData(clipRef.current, 'values') }, { label: 'Somente formatação', onClick: () => clipRef.current && pasteData(clipRef.current, 'format') }] }, '-',
      ...(area !== 'col' ? [{ label: `Inserir ${rowWord} acima`, onClick: () => insertRC('row', 'before') }, { label: `Inserir ${rowWord} abaixo`, onClick: () => insertRC('row', 'after') }] : []),
      ...(area !== 'row' ? [{ label: `Inserir ${colWord} à esquerda`, onClick: () => insertRC('col', 'before') }, { label: `Inserir ${colWord} à direita`, onClick: () => insertRC('col', 'after') }] : []), '-',
      ...(area !== 'col' ? [{ label: `Excluir ${rowWord}`, onClick: () => deleteRC('row') }] : []),
      ...(area !== 'row' ? [{ label: `Excluir ${colWord}`, onClick: () => deleteRC('col') }] : []),
      { label: 'Excluir valores', icon: Trash2, onClick: () => clearValues() }, '-',
      ...(area === 'col' ? [{ label: 'Classificar A → Z', onClick: () => sortRange(true) }, { label: 'Classificar Z → A', onClick: () => sortRange(false) }, { label: 'Ajustar à largura dos dados', onClick: () => { for (let c = rg.c1; c <= rg.c2; c++) autoFit('col', c); } }] : []),
      { label: 'Inserir link', icon: LinkIcon, onClick: () => setDialog('link') },
    ];
    setCtx({ x: e.clientX, y: e.clientY, items });
  };

  // ---------------- barra de fórmulas / caixa de nome
  const [nameBox, setNameBox] = useState(null);
  const barText = editing ? editing.text : editText(activeCell);
  const selAddr = sel.whole === 'all' ? 'A:' + colName(sheet.cols - 1) : sel.whole === 'col' ? `${colName(rg.c1)}:${colName(rg.c2)}` : sel.whole === 'row' ? `${rg.r1 + 1}:${rg.r2 + 1}` : (rg.r1 === rg.r2 && rg.c1 === rg.c2) || mergeAt(sheet, active.r, active.c) ? addr(active.r, active.c) : rangeAddr(rg);
  const goName = (t) => {
    const parsed = parseRange(t.toUpperCase());
    if (!parsed) { status('Referência inválida'); return; }
    setSel({ active: { r: parsed.r1, c: parsed.c1 }, range: parsed });
    focusGrid();
  };

  // Resumo da seleção (canto inferior direito).
  const summary = useMemo(() => {
    if (rg.r1 === rg.r2 && rg.c1 === rg.c2) return null;
    const r0 = clampRange(rg);
    let sum = 0; let count = 0; let nums = 0;
    const area = (r0.r2 - r0.r1 + 1) * (r0.c2 - r0.c1 + 1);
    if (area > 200000) return null;
    forRange(r0, (r, c) => {
      const cc = sheet.cells[key(r, c)];
      if (!cc) return;
      const v = cc.f != null ? engine.value(sheetIdx, r, c) : cc.v;
      if (v == null || v === '') return;
      count++;
      if (typeof v === 'number') { sum += v; nums++; }
    });
    if (!count) return null;
    return nums ? `Soma: ${generalNumber(Number(sum.toPrecision(15)))} · Média: ${generalNumber(Number((sum / nums).toPrecision(12)))} · Contagem: ${count}` : `Contagem: ${count}`;
  }, [rg, engine, sheet]);

  const visibleSheets = book.sheets.map((s, i) => ({ s, i })).filter(({ s }) => !s.hidden);
  return (
    <div className="gdocs gsheets">
      <header className="gd-header">
        <div className="gd-doc-icon gsh-doc-icon"><Sheet size={26} /></div>
        <div className="gd-header-main">
          <div className="gd-title-row">
            <input ref={titleRef} className="gd-title" value={book.title} spellCheck={false} style={{ width: `${Math.max(8, book.title.length + 1)}ch` }}
              onChange={(e) => setBook((b) => ({ ...b, title: e.target.value }))}
              onBlur={() => { if (!book.title.trim()) setBook((b) => ({ ...b, title: 'Planilha sem título' })); }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.currentTarget.blur(); focusGrid(); } }} />
            <button className={`gd-icon-btn${starred ? ' starred' : ''}`} title="Marcar com estrela" onClick={() => setStarred(!starred)}><Star size={18} fill={starred ? 'currentColor' : 'none'} /></button>
            <span className="gd-save-state">{saveState}</span>
          </div>
          <MenuBar menus={menus} />
        </div>
        <input ref={openRef} type="file" hidden accept=".xlsx,.xlsm,.xls,.ods,.csv,.tsv,.txt,.msheet" onChange={(e) => openFile(e.target.files?.[0])} />
      </header>

      <SheetsToolbar
        s={firstStyle} st={applyStyle} undo={undo} redo={redo} canUndo={!!undoStack.current.length} canRedo={!!redoStack.current.length}
        print={print} zoom={zoom} setZoom={setZoom} paint={startPaint} painting={!!painting} decimals={decimals} insertFn={insertFn}
        merge={merge} borders={(kind) => updateSheet((s) => applyBorders(s, rg, kind, { style: 'thin', color: '#000000' }))}
        link={() => setDialog('link')} filterSort={sortRange} insertChart={addChart}
      />

      <div className="gsh-fbar">
        <input className="gsh-namebox" value={nameBox ?? selAddr} onFocus={(e) => { setNameBox(selAddr); requestAnimationFrame(() => e.target.select()); }} onChange={(e) => setNameBox(e.target.value)}
          onBlur={() => setNameBox(null)} onKeyDown={(e) => { if (e.key === 'Enter') { goName(e.currentTarget.value); setNameBox(null); e.currentTarget.blur(); } if (e.key === 'Escape') { setNameBox(null); focusGrid(); } }} />
        <span className="gsh-fx">fx</span>
        <textarea
          ref={barRef} className="gsh-finput" rows={1} spellCheck={false} value={barText}
          onFocus={() => { if (!editing) startEdit(undefined, 'edit', true); else if (!editing.fromBar) setEditing({ ...editing, fromBar: true, mode: 'edit' }); }}
          onChange={(e) => setEditing({ ...(editing || { r: active.r, c: active.c, mode: 'edit' }), text: e.target.value, fromBar: true })}
          onKeyDown={(e) => { if (!editing) return; if (e.key === 'Enter' && !e.altKey) { e.preventDefault(); commitEdit('down'); } else if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); } else if (e.key === 'Tab') { e.preventDefault(); commitEdit('right'); } }}
        />
        {activeCell?.link && <a className="gsh-link-chip" href={activeCell.link} target="_blank" rel="noopener noreferrer" title={activeCell.link}><ExternalLink size={14} /> {activeCell.link.replace(/^https?:\/\//, '').slice(0, 40)}</a>}
      </div>

      <div className={`gsh-body${painting ? ' painting' : ''}`}>
        <Grid
          sheet={sheet} si={sheetIdx} engine={engine}           zoom={zoom / 100} sel={sel} setSel={(s) => { setSelectedChart(null); setSel(s); }}
          editing={editing && !editing.start ? editing : null} setEditing={setEditing} onCommit={commitEdit} onCancel={cancelEdit}
          showFormulas={showFormulas} onResize={resize} onAutoFit={autoFit} onFill={onFill} onContextMenu={gridMenu}
          onKeyDown={gridKey} onSinkInput={(t) => startEdit(t, 'enter')} sinkRef={sinkRef} editorRef={editorRef}
          copyRange={copyInfo && copyInfo.sheetId === sheet.id ? copyInfo.range : null} onEditorKey={editorKey}
          charts={sheetCharts} selectedChart={selectedChart} onSelectChart={(id) => { setSelectedChart(id); if (id) focusGrid(); }}
          onChartDouble={(ch) => setChartDialog({ initial: ch })} onChartContext={chartMenu}
          onChartCommit={(ch) => commitCharts((list) => list.map((c) => c.id === ch.id ? ch : c))}
        />
      </div>

      <footer className="gsh-tabs">
        <button className="gd-icon-btn" title="Adicionar página" onClick={addSheet}><Plus size={18} /></button>
        <button className="gd-icon-btn" title="Todas as páginas" onClick={(e) => setCtx({ x: e.clientX, y: e.clientY - 40 - book.sheets.length * 30, items: book.sheets.map((s, i) => ({ label: s.hidden ? `${s.name} (oculta)` : s.name, checked: i === sheetIdx, onClick: () => { if (s.hidden) updateSheet((x) => ({ ...x, hidden: false }), i); switchSheet(i); } })) })}><Menu size={18} /></button>
        <div className="gsh-tab-list">
          {visibleSheets.map(({ s, i }) => (
            <div key={s.id} className={`gsh-tab${i === sheetIdx ? ' active' : ''}`} style={s.color ? { '--tab': s.color } : undefined}
              onClick={() => i !== sheetIdx && switchSheet(i)} onDoubleClick={() => setRenaming(i)} onContextMenu={(e) => sheetMenu(e, i)}>
              {renaming === i ? (
                <input autoFocus defaultValue={s.name} className="gsh-tab-input" onClick={(e) => e.stopPropagation()}
                  onBlur={(e) => { renameSheet(i, e.target.value); setRenaming(null); focusGrid(); }}
                  onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setRenaming(null); focusGrid(); } }} />
              ) : <span>{s.name}</span>}
              <button className="gsh-tab-more" onClick={(e) => { e.stopPropagation(); sheetMenu(e, i); }}><ChevronDown size={14} /></button>
              {s.color && <span className="gsh-tab-color" />}
            </div>
          ))}
        </div>
        {summary && <span className="gsh-summary">{summary}</span>}
      </footer>

      {ctx && <ContextMenu menu={ctx} onClose={() => setCtx(null)} />}
      {chartDialog && <ChartDialog book={book} si={sheetIdx} engine={engine} initial={chartDialog.initial} type={chartDialog.type}
        defaultRange={chartDefaultRange} onSave={saveChart} onDelete={removeChart} onExport={exportChart}
        onClose={() => { setChartDialog(null); focusGrid(); }} />}
      {dialog === 'find' && <FindDialog onClose={() => { setDialog(null); focusGrid(); }} find={find} replace={replace} replaceAll={replaceAll} />}
      {dialog === 'link' && <LinkDialog initial={activeCell?.link} onClose={() => { setDialog(null); focusGrid(); }} apply={(u) => updateSheet((s) => { const cc = s.cells[key(active.r, active.c)] || {}; return setCells(s, [[key(active.r, active.c), { ...cc, v: cc.v ?? (u || null), link: u || undefined }]]); })} />}
      {dialog === 'shortcuts' && (
        <Modal title="Atalhos do teclado" onClose={() => { setDialog(null); focusGrid(); }} width={560}>
          <table className="gd-stats"><tbody>{SHORTCUTS.map(([a, b]) => <tr key={a}><td>{a}</td><td><kbd>{b}</kbd></td></tr>)}</tbody></table>
        </Modal>
      )}
      {printing && createPortal(<PrintView book={book} si={sheetIdx} engine={engine} />, document.body)}
    </div>
  );
}

// Impressão: a área usada da página atual como tabela, com estilos básicos.
function PrintView({ book, si, engine }) {
  const sh = book.sheets[si];
  const u = usedRange(sh);
  const sheetCharts = (book.charts || []).filter((ch) => ch.sheetId === sh.id);
  const charts = sheetCharts.map((ch) => (
    <div key={ch.id} style={{ pageBreakInside: 'avoid', margin: '14px 0' }}
      dangerouslySetInnerHTML={{ __html: chartSvg(ch, readChartData(ch, sh, si, engine), ch.w, ch.h) }} />
  ));
  if (!u) return <div className="gsh-print">{charts}</div>;
  const covered = new Set();
  sh.merges.forEach((m) => forRange(m, (r, c) => { if (r !== m.r1 || c !== m.c1) covered.add(key(r, c)); }));
  const rows = [];
  for (let r = 0; r <= u.r2; r++) {
    const tds = [];
    for (let c = 0; c <= u.c2; c++) {
      const k = key(r, c);
      if (covered.has(k)) continue;
      const cc = sh.cells[k];
      const m = sh.merges.find((x) => x.r1 === r && x.c1 === c);
      const v = cc ? (cc.f != null ? engine.value(si, r, c) : cc.v) : null;
      const s = cc?.s || {};
      const kind = valueKind(v);
      tds.push(
        <td key={c} rowSpan={m ? m.r2 - m.r1 + 1 : undefined} colSpan={m ? m.c2 - m.c1 + 1 : undefined}
          style={{ width: sh.colW[c] ?? 100, background: s.bg, color: s.color, fontWeight: s.b ? 700 : undefined, fontStyle: s.i ? 'italic' : undefined, fontFamily: s.font, fontSize: s.size ? `${s.size}pt` : undefined, textAlign: s.ha || (kind === 'number' ? 'right' : 'left'), whiteSpace: s.wrap ? 'pre-wrap' : 'pre' }}>
          {cc ? displayValue(v, s.fmt, cc.f) : ''}
        </td>,
      );
    }
    rows.push(<tr key={r} style={{ height: sh.rowH[r] ?? 21 }}>{tds}</tr>);
  }
  return <div className="gsh-print"><table><tbody>{rows}</tbody></table>{charts}</div>;
}

export { Err };
