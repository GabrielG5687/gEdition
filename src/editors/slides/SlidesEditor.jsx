import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useEditor } from '@tiptap/react';
import Placeholder from '@tiptap/extension-placeholder';
import { saveAs } from 'file-saver';
import {
  Presentation, Star, Play, ChevronDown, Undo2, Redo2, Scissors, Copy, ClipboardPaste, Trash2, Download,
  FolderOpen, FilePlus, Pencil, Printer, FileCog, Keyboard, Image as ImageIcon, Type, Shapes, Slash,
  LayoutGrid, StickyNote, Maximize, Plus, EyeOff, Palette, Clapperboard, SlidersHorizontal, CopyPlus, Save, Home,
} from 'lucide-react';
import MenuBar, { ContextMenu } from '../docs/MenuBar.jsx';
import { Modal } from '../docs/DocsEditor.jsx';
import '../docs/docs.css';
import './slides.css';
import Canvas from './Canvas.jsx';
import SlideView from './SlideView.jsx';
import SlidesToolbar, { LayoutGrid as LayoutPicker } from './SlidesToolbar.jsx';
import SidePanel from './SidePanel.jsx';
import Present from './Present.jsx';
import { slideTextExtensions, transformText, firstRunMarks } from './textkit.js';
import {
  newPresentation, newSlide, applyLayout, LAYOUTS, SLIDE_SIZES, uid, bbox, setBox, moveEl, cloneEl,
  fontOf, emptyText, textDoc, plainText, isEmptyText, shapeEl, themeOf,
} from './model.js';
import { SHAPES } from './shapes.js';
import { exportPptx } from './pptxExport.js';
import { importPptx } from './pptxImport.js';
import { exportOdp, importOdp } from './odp.js';
import { PALETTE } from '../docs/Toolbar.jsx';

const STORAGE_KEY = 'gedition-slides:current';
const CLIP_TYPE = 'application/x-gedition-slides';
const safeName = (t) => (t || 'apresentacao').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'apresentacao';

function loadSaved() {
  try {
    const d = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return d?.pres?.slides?.length ? d : null;
  } catch { return null; }
}

function welcome() {
  const p = newPresentation();
  const s = p.slides[0];
  s.elements[0].text = textDoc('gEdition Slides', { textAlign: 'center' });
  s.elements[1].text = textDoc('Clique duas vezes num texto para editar · Ctrl+M cria um slide · Ctrl+Enter apresenta', { textAlign: 'center' });
  return p;
}

// ---------------------------------------------------------------- diálogos
function ImageUrlDialog({ onClose, onInsert }) {
  const [url, setUrl] = useState('');
  return (
    <Modal title="Inserir imagem por URL" onClose={onClose}
      actions={<><button className="gd-btn" onClick={onClose}>Cancelar</button><button className="gd-btn primary" disabled={!/^https?:\/\//.test(url)} onClick={() => { onInsert(url); onClose(); }}>Inserir</button></>}>
      <label className="gd-field"><span>Endereço da imagem</span><input autoFocus value={url} placeholder="https://…" onChange={(e) => setUrl(e.target.value)} /></label>
      {/^https?:\/\//.test(url) && <img src={url} alt="" className="gs-url-preview" />}
    </Modal>
  );
}

function LinkDialog({ editor, onClose }) {
  const [href, setHref] = useState(editor.getAttributes('link').href || '');
  const apply = () => {
    let u = href.trim();
    if (u && !/^[a-z]+:/i.test(u)) u = `https://${u}`;
    if (!u) editor.chain().focus().extendMarkRange('link').unsetLink().run();
    else if (editor.state.selection.empty && !editor.isActive('link')) editor.chain().focus().insertContent({ type: 'text', text: u, marks: [{ type: 'link', attrs: { href: u } }] }).run();
    else editor.chain().focus().extendMarkRange('link').setLink({ href: u }).run();
    onClose();
  };
  return (
    <Modal title="Link" onClose={onClose}
      actions={<><button className="gd-btn" onClick={onClose}>Cancelar</button><button className="gd-btn primary" onClick={apply}>Aplicar</button></>}>
      <label className="gd-field"><span>Endereço</span><input autoFocus value={href} placeholder="https://…" onChange={(e) => setHref(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && apply()} /></label>
    </Modal>
  );
}

function BackgroundDialog({ slide, theme, onClose, apply }) {
  const [bg, setBg] = useState(slide.bg);
  const [img, setImg] = useState(slide.bgImage || null);
  const fileRef = useRef(null);
  const pick = (f) => { if (!f) return; const r = new FileReader(); r.onload = () => setImg(r.result); r.readAsDataURL(f); };
  return (
    <Modal title="Plano de fundo" onClose={onClose} width={460}
      actions={<>
        <button className="gd-btn" onClick={() => { apply({ bg: null, bgImage: null }, true); onClose(); }}>Redefinir para o tema</button>
        <button className="gd-btn" onClick={() => { apply({ bg, bgImage: img }, true); onClose(); }}>Aplicar a todos</button>
        <button className="gd-btn primary" onClick={() => { apply({ bg, bgImage: img }, false); onClose(); }}>Concluído</button>
      </>}>
      <div className="gs-bg-preview" style={{ background: bg || theme.bg, backgroundImage: img ? `url(${img})` : undefined }} />
      <div className="gd-field"><span>Cor</span></div>
      <div className="gd-palette gs-inline-palette">
        {PALETTE.map((row, i) => (
          <div key={i} className="gd-palette-row">
            {row.map((c) => <button key={c} className="gd-swatch" title={c} style={{ background: c, outline: bg === c ? '2px solid #1a73e8' : undefined }} onClick={() => setBg(c)} />)}
          </div>
        ))}
        <label className="gd-palette-custom">Personalizada <input type="color" value={bg || theme.bg} onChange={(e) => setBg(e.target.value)} /></label>
      </div>
      <div className="gd-field"><span>Imagem</span></div>
      <div className="gs-row">
        <button className="gd-btn small" onClick={() => fileRef.current?.click()}>Escolher imagem</button>
        {img && <button className="gd-btn small" onClick={() => setImg(null)}>Remover imagem</button>}
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
      </div>
    </Modal>
  );
}

function PageSetupDialog({ pres, onClose, apply }) {
  const match = SLIDE_SIZES.find((s) => s.w === pres.size.w && s.h === pres.size.h);
  const [id, setId] = useState(match?.id || 'custom');
  const [cw, setCw] = useState(Math.round((pres.size.w / 96) * 254) / 100);
  const [chh, setCh] = useState(Math.round((pres.size.h / 96) * 254) / 100);
  const size = id === 'custom' ? { w: Math.round((cw / 2.54) * 96), h: Math.round((chh / 2.54) * 96) } : SLIDE_SIZES.find((s) => s.id === id);
  return (
    <Modal title="Configuração da página" onClose={onClose}
      actions={<><button className="gd-btn" onClick={onClose}>Cancelar</button><button className="gd-btn primary" onClick={() => { apply({ w: size.w, h: size.h }); onClose(); }}>Aplicar</button></>}>
      <label className="gd-field"><span>Tamanho do slide</span>
        <select value={id} onChange={(e) => setId(e.target.value)}>
          {SLIDE_SIZES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          <option value="custom">Personalizado</option>
        </select>
      </label>
      {id === 'custom' && (
        <div className="gd-margins">
          <label className="gd-field"><span>Largura (cm)</span><input type="number" step="0.1" min="2" value={cw} onChange={(e) => setCw(Number(e.target.value))} /></label>
          <label className="gd-field"><span>Altura (cm)</span><input type="number" step="0.1" min="2" value={chh} onChange={(e) => setCh(Number(e.target.value))} /></label>
        </div>
      )}
      <p className="gs-note">Os objetos são reposicionados na mesma proporção.</p>
    </Modal>
  );
}

const SHORTCUTS = [
  ['Novo slide', 'Ctrl+M'], ['Apresentar', 'Ctrl+Enter ou F5'], ['Apresentar a partir do início', 'Ctrl+Shift+Enter'],
  ['Duplicar', 'Ctrl+D'], ['Copiar / Recortar / Colar', 'Ctrl+C / Ctrl+X / Ctrl+V'], ['Excluir', 'Delete'],
  ['Selecionar tudo', 'Ctrl+A'], ['Mover 1 px / 10 px', 'Setas / Shift+Setas'], ['Editar texto do objeto', 'Enter ou clique duplo'],
  ['Sair da edição / desmarcar', 'Esc'], ['Desfazer / Refazer', 'Ctrl+Z / Ctrl+Y'], ['Slide anterior / seguinte', 'Page Up / Page Down'],
  ['Negrito / Itálico / Sublinhado', 'Ctrl+B / Ctrl+I / Ctrl+U'], ['Aumentar / diminuir fonte', 'Ctrl+Shift+. / Ctrl+Shift+,'],
  ['Trazer para frente / Enviar para trás', 'Ctrl+Shift+↑ / Ctrl+Shift+↓'], ['Agrupar seleção: girar 15°', 'Shift ao girar'],
  ['Desenhar com proporção fixa', 'Shift ao desenhar ou redimensionar'], ['Mover sem guias', 'Alt ao arrastar'],
  ['Imprimir', 'Ctrl+P'], ['Abrir', 'Ctrl+O'], ['Na apresentação: notas do apresentador', 'S'],
];

// ---------------------------------------------------------------- editor
export default function SlidesEditor({ onStatus, registerDownload, registerSave, initialFile, onHome }) {
  const saved = useMemo(loadSaved, []);
  const [pres, setPres] = useState(() => saved?.pres || welcome());
  const [filePath, setFilePath] = useState(initialFile || null);
  const [cur, setCur] = useState(() => Math.min(saved?.cur || 0, (saved?.pres?.slides?.length || 1) - 1));
  const [selection, setSelection] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [tool, setTool] = useState('select');
  const [zoom, setZoom] = useState('fit');
  const [fitScale, setFitScale] = useState(0.8);
  const [panel, setPanel] = useState(null);
  const [showNotes, setShowNotes] = useState(true);
  const [notesH, setNotesH] = useState(96);
  const [grid, setGrid] = useState(false);
  const [snapOn, setSnapOn] = useState(true);
  const [starred, setStarred] = useState(!!saved?.starred);
  const [present, setPresent] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [ctx, setCtx] = useState(null);
  const [saveState, setSaveState] = useState('Todas as alterações foram salvas no navegador');
  const [printing, setPrinting] = useState(false);
  const [focusArea, setFocusArea] = useState('canvas');
  const [dragSlide, setDragSlide] = useState(null);
  const [spell, setSpell] = useState(true);
  const [, bump] = useState(0);
  const presRef = useRef(pres);
  presRef.current = pres;
  const curRef = useRef(cur);
  curRef.current = cur;
  const undoStack = useRef([]);
  const redoStack = useRef([]);
  const pending = useRef(null);
  const clipboard = useRef(null);
  const openRef = useRef(null);
  const imageRef = useRef(null);
  const replaceRef = useRef(null);
  const areaRef = useRef(null);
  const titleRef = useRef(null);
  const editingRef = useRef(null);
  editingRef.current = editingId;
  const status = (s) => onStatus && onStatus(s);

  const slide = pres.slides[cur] || pres.slides[0];
  const selected = slide.elements.filter((e) => selection.includes(e.id));
  const single = selected.length === 1 ? selected[0] : null;

  // ---------------- histórico
  const pushUndo = (snapshot) => {
    undoStack.current.push({ pres: snapshot, cur: curRef.current });
    if (undoStack.current.length > 150) undoStack.current.shift();
    redoStack.current = [];
    bump((n) => n + 1);
  };
  const history = useMemo(() => ({
    begin: () => { if (!pending.current) pending.current = presRef.current; },
    end: () => {
      const p = pending.current;
      pending.current = null;
      if (p && p !== presRef.current) pushUndo(p);
    },
  }), []);
  const commit = (fn) => {
    const before = presRef.current;
    const after = fn(before);
    if (after === before) return;
    if (!pending.current) pushUndo(before);
    presRef.current = after;
    setPres(after);
  };
  const live = (fn) => setPres((p) => { const n = fn(p); presRef.current = n; return n; });
  const updateSlide = useCallback((fn, record = true) => {
    const apply = (p) => ({ ...p, slides: p.slides.map((s, i) => (i === curRef.current ? fn(s) : s)) });
    if (record) commit(apply); else live(apply);
  }, []);
  const undo = () => {
    if (editingRef.current) stopEditing();
    const u = undoStack.current.pop();
    if (!u) return;
    redoStack.current.push({ pres: presRef.current, cur: curRef.current });
    presRef.current = u.pres;
    setPres(u.pres);
    setCur(Math.min(u.cur, u.pres.slides.length - 1));
    setSelection([]);
    bump((n) => n + 1);
  };
  const redo = () => {
    const r = redoStack.current.pop();
    if (!r) return;
    undoStack.current.push({ pres: presRef.current, cur: curRef.current });
    presRef.current = r.pres;
    setPres(r.pres);
    setCur(Math.min(r.cur, r.pres.slides.length - 1));
    setSelection([]);
    bump((n) => n + 1);
  };

  // ---------------- salvamento automático
  useEffect(() => {
    setSaveState('Salvando…');
    status('Salvando…');
    const t = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ pres, cur, starred }));
        setSaveState('Todas as alterações foram salvas no navegador');
        status('Salvo');
      } catch {
        setSaveState('Não foi possível salvar no navegador (apresentação grande demais — baixe uma cópia)');
        status('Erro ao salvar');
      }
    }, 600);
    return () => clearTimeout(t);
  }, [pres, cur, starred]);

  // ---------------- texto em edição (um editor só, que entra na caixa clicada)
  const textEditor = useEditor({
    extensions: [...slideTextExtensions(), Placeholder.configure({ placeholder: '' })],
    content: emptyText(),
    onUpdate: ({ editor }) => {
      const id = editingRef.current;
      if (!id) return;
      const json = editor.getJSON();
      updateSlide((s) => ({ ...s, elements: s.elements.map((e) => (e.id === id ? { ...e, text: json } : e)) }), false);
    },
  });
  useEffect(() => { textEditor?.view.dom.setAttribute('spellcheck', spell ? 'true' : 'false'); }, [textEditor, spell]);

  const startEditing = (id, ev) => {
    const el = presRef.current.slides[curRef.current].elements.find((e) => e.id === id);
    if (!el || el.type !== 'shape' || !textEditor) return;
    history.begin();
    if (!el.text) updateSlide((s) => ({ ...s, elements: s.elements.map((e) => (e.id === id ? { ...e, text: emptyText() } : e)) }), false);
    textEditor.commands.setContent(el.text || emptyText(), false);
    setSelection([id]);
    setEditingId(id);
    setTool('select');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const pos = ev && 'clientX' in ev ? textEditor.view.posAtCoords({ left: ev.clientX, top: ev.clientY }) : null;
      if (pos) textEditor.chain().focus().setTextSelection(pos.pos).run();
      else textEditor.commands.focus(ev === 'all' ? 'all' : 'end');
    }));
  };
  const stopEditing = () => {
    const id = editingRef.current;
    if (!id) return;
    setEditingId(null);
    editingRef.current = null;
    textEditor?.commands.blur();
    // Caixa de texto (não espaço reservado) que ficou vazia some, como no editor online.
    const el = presRef.current.slides[curRef.current]?.elements.find((e) => e.id === id);
    if (el && !el.ph && !el.fill && !el.stroke && isEmptyText(el.text)) {
      updateSlide((s) => ({ ...s, elements: s.elements.filter((e) => e.id !== id) }), false);
      setSelection([]);
    }
    history.end();
  };
  const goSlide = (i) => {
    stopEditing();
    setSelection([]);
    setCur(Math.max(0, Math.min(presRef.current.slides.length - 1, i)));
  };

  // ---------------- zoom "Ajustar"
  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el) return undefined;
    const fit = () => {
      const { w, h } = presRef.current.size;
      setFitScale(Math.max(0.1, Math.min((el.clientWidth - 48) / w, (el.clientHeight - 48) / h)));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [grid, pres.size, showNotes, panel, notesH]);
  const scale = zoom === 'fit' ? fitScale : zoom / 100;

  // ---------------- operações em slides
  const addSlide = (layoutId) => {
    stopEditing();
    const lay = layoutId || (slide.layout && slide.layout !== 'title' ? slide.layout : 'titleBody');
    const s = newSlide(lay, pres.size);
    commit((p) => ({ ...p, slides: [...p.slides.slice(0, cur + 1), s, ...p.slides.slice(cur + 1)] }));
    setCur(cur + 1);
    setSelection([]);
  };
  const dupSlide = (i = cur) => {
    const src = pres.slides[i];
    const copy = { ...JSON.parse(JSON.stringify(src)), id: uid('s') };
    copy.elements = copy.elements.map((e) => ({ ...e, id: uid() }));
    commit((p) => ({ ...p, slides: [...p.slides.slice(0, i + 1), copy, ...p.slides.slice(i + 1)] }));
    setCur(i + 1);
  };
  const delSlide = (i = cur) => {
    if (pres.slides.length <= 1) return;
    stopEditing();
    commit((p) => ({ ...p, slides: p.slides.filter((_, k) => k !== i) }));
    setCur(Math.max(0, Math.min(i, pres.slides.length - 2)));
    setSelection([]);
  };
  const moveSlide = (from, to) => {
    if (to < 0 || to >= pres.slides.length || from === to) return;
    commit((p) => {
      const arr = [...p.slides];
      const [s] = arr.splice(from, 1);
      arr.splice(to, 0, s);
      return { ...p, slides: arr };
    });
    setCur(to);
  };
  const toggleHidden = (i = cur) => commit((p) => ({ ...p, slides: p.slides.map((s, k) => (k === i ? { ...s, hidden: !s.hidden } : s)) }));
  const setLayout = (id) => updateSlide((s) => applyLayout(s, id, pres.size));

  // ---------------- operações em elementos
  const patchSelected = (fn, box = false) => updateSlide((s) => ({
    ...s,
    elements: s.elements.map((e) => {
      if (!selection.includes(e.id)) return e;
      const patch = fn(e);
      if (box) return setBox(e, patch);
      if (e.type === 'line') { const { rot, flipH, flipV, ...rest } = patch; return { ...e, ...rest }; }
      return { ...e, ...patch };
    }),
  }));
  const deleteSelected = () => {
    if (!selection.length) return;
    updateSlide((s) => ({ ...s, elements: s.elements.filter((e) => !selection.includes(e.id)) }));
    setSelection([]);
  };
  const addElements = (els) => {
    updateSlide((s) => ({ ...s, elements: [...s.elements, ...els] }));
    setSelection(els.map((e) => e.id));
  };
  const duplicate = () => {
    if (!selected.length) return;
    addElements(selected.map((e) => cloneEl(e, 10)));
  };
  const copySel = () => { if (selected.length) clipboard.current = JSON.parse(JSON.stringify(selected)); };
  const cutSel = () => { copySel(); deleteSelected(); };
  const paste = (els = clipboard.current) => {
    if (!els?.length) return;
    stopEditing();
    const same = els.every((e) => slide.elements.some((x) => x.id === e.id));
    addElements(els.map((e) => cloneEl(e, same ? 10 : 0)));
  };
  const order = (kind) => updateSlide((s) => {
    const els = [...s.elements];
    const isSel = (e) => selection.includes(e.id);
    if (kind === 'front') return { ...s, elements: [...els.filter((e) => !isSel(e)), ...els.filter(isSel)] };
    if (kind === 'back') return { ...s, elements: [...els.filter(isSel), ...els.filter((e) => !isSel(e))] };
    if (kind === 'forward') {
      for (let i = els.length - 2; i >= 0; i--) if (isSel(els[i]) && !isSel(els[i + 1])) [els[i], els[i + 1]] = [els[i + 1], els[i]];
    } else {
      for (let i = 1; i < els.length; i++) if (isSel(els[i]) && !isSel(els[i - 1])) [els[i], els[i - 1]] = [els[i - 1], els[i]];
    }
    return { ...s, elements: els };
  });
  // Alinhar: um objeto → ao slide; vários → à seleção.
  const align = (kind) => {
    if (!selected.length) return;
    const boxes = selected.map(bbox);
    const ref = selected.length === 1
      ? { x: 0, y: 0, w: pres.size.w, h: pres.size.h }
      : (() => { const x = Math.min(...boxes.map((b) => b.x)); const y = Math.min(...boxes.map((b) => b.y)); return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y }; })();
    patchSelected((e) => {
      const b = bbox(e);
      return {
        left: { x: ref.x }, center: { x: ref.x + (ref.w - b.w) / 2 }, right: { x: ref.x + ref.w - b.w },
        top: { y: ref.y }, middle: { y: ref.y + (ref.h - b.h) / 2 }, bottom: { y: ref.y + ref.h - b.h },
      }[kind];
    }, true);
  };
  const centerOnPage = (axis) => patchSelected((e) => {
    const b = bbox(e);
    return axis === 'h' ? { x: (pres.size.w - b.w) / 2 } : { y: (pres.size.h - b.h) / 2 };
  }, true);
  const distribute = (axis) => {
    if (selected.length < 3) return;
    const k = axis === 'h' ? 'x' : 'y'; const d = axis === 'h' ? 'w' : 'h';
    const sorted = [...selected].sort((a, b) => bbox(a)[k] - bbox(b)[k]);
    const first = bbox(sorted[0]); const last = bbox(sorted[sorted.length - 1]);
    const total = sorted.reduce((t, e) => t + bbox(e)[d], 0);
    const gap = (last[k] + last[d] - first[k] - total) / (sorted.length - 1);
    let pos = first[k];
    const target = {};
    sorted.forEach((e) => { target[e.id] = pos; pos += bbox(e)[d] + gap; });
    patchSelected((e) => ({ [k]: target[e.id] }), true);
  };
  const nudge = (dx, dy) => updateSlide((s) => ({ ...s, elements: s.elements.map((e) => (selection.includes(e.id) ? moveEl(e, dx, dy) : e)) }));

  // ---------------- formatação de texto (em edição ou na caixa selecionada)
  const textTargets = selected.filter((e) => e.type === 'shape');
  const editing = editingId && textEditor;
  const textCtx = (editing || textTargets.length) ? (() => {
    const first = editing ? slide.elements.find((e) => e.id === editingId) : textTargets[0];
    const font = first ? fontOf(first, pres.theme) : { family: 'Arial', size: 18, color: '#000000' };
    const state = editing ? {
      bold: textEditor.isActive('bold'), italic: textEditor.isActive('italic'), underline: textEditor.isActive('underline'), strike: textEditor.isActive('strike'),
      color: textEditor.getAttributes('textStyle').color || null, fontSize: Number(textEditor.getAttributes('textStyle').fontSize) || null,
      fontFamily: textEditor.getAttributes('textStyle').fontFamily || null, highlight: textEditor.getAttributes('highlight').color || null,
      align: textEditor.getAttributes('paragraph').textAlign || 'left', lineHeight: textEditor.getAttributes('paragraph').lineHeight || null,
      list: textEditor.isActive('bulletList') ? 'bulletList' : textEditor.isActive('orderedList') ? 'orderedList' : null,
    } : firstRunMarks(first?.text);
    const applyAll = (fn, fontPatch) => updateSlide((s) => ({
      ...s,
      elements: s.elements.map((e) => {
        if (!selection.includes(e.id) || e.type !== 'shape') return e;
        const text = transformText(e.text || emptyText(), (c) => fn(c).run());
        const font2 = fontPatch ? { ...(e.font || {}), ...fontPatch } : e.font;
        if (fontPatch) Object.keys(fontPatch).forEach((k) => { if (fontPatch[k] == null) delete font2[k]; });
        return { ...e, text, font: font2 && Object.keys(font2).length ? font2 : null };
      }),
    }));
    return {
      editing: !!editing, state, font, valign: first?.valign || 'top',
      cmd: (fn) => (editing ? fn(textEditor.chain().focus()).run() : applyAll(fn)),
      setFont: (field, v) => {
        const fn = {
          family: (c) => (v ? c.setFontFamily(v) : c.unsetFontFamily()),
          size: (c) => (v ? c.setFontSize(v) : c.unsetFontSize()),
          color: (c) => (v ? c.setColor(v) : c.unsetColor()),
        }[field];
        if (editing) fn(textEditor.chain().focus()).run();
        else applyAll(fn, { [field]: v });
      },
      setValign: (v) => patchSelected(() => ({ valign: v })),
      clear: () => (editing ? textEditor.chain().focus().clearFormatting().run() : applyAll((c) => c.clearFormatting(), { family: null, color: null })),
    };
  })() : null;

  const shapeSel = selected.filter((e) => e.type === 'shape');
  const imageSel = selected.filter((e) => e.type === 'image');
  const lineSel = selected.filter((e) => e.type === 'line');
  const selKind = !selected.length && !editingId ? 'none' : 'some';
  const replaceImage = (file) => {
    if (!file || !imageSel.length) return;
    const r = new FileReader();
    r.onload = () => patchSelected((e) => (e.type === 'image' ? { src: r.result } : {}));
    r.readAsDataURL(file);
  };

  // ---------------- inserir imagem
  const insertImageSrc = (src) => {
    const i = new window.Image();
    i.onload = () => {
      const { w, h } = presRef.current.size;
      const k = Math.min(1, (w * 0.6) / i.width, (h * 0.6) / i.height);
      const el = { id: uid(), type: 'image', src, x: (w - i.width * k) / 2, y: (h - i.height * k) / 2, w: i.width * k, h: i.height * k, rot: 0 };
      addElements([el]);
    };
    i.onerror = () => status('Não foi possível carregar a imagem');
    i.src = src;
  };
  const insertImageFile = (file) => {
    if (!file) return;
    const r = new FileReader();
    r.onload = () => insertImageSrc(r.result);
    r.readAsDataURL(file);
  };
  const insertImageUrl = async (url) => {
    try {
      const blob = await (await fetch(url)).blob();
      const r = new FileReader();
      r.onload = () => insertImageSrc(r.result);
      r.readAsDataURL(blob);
    } catch {
      insertImageSrc(url); // sem CORS: guarda o endereço (ao exportar, o arquivo aponta para a URL)
    }
  };

  // ---------------- arquivos
  const download = async (kind) => {
    stopEditing();
    const name = safeName(pres.title);
    try {
      if (kind === 'pptx') saveAs(await exportPptx(pres), `${name}.pptx`);
      else if (kind === 'odp') saveAs(await exportOdp(pres), `${name}.odp`);
      else if (kind === 'mslide') saveAs(new Blob([JSON.stringify({ type: 'mslide', schemaVersion: 3, ...pres })], { type: 'application/json' }), `${name}.mslide`);
      else if (kind === 'txt') {
        const txt = pres.slides.map((s, i) => [`Slide ${i + 1}`, ...s.elements.filter((e) => e.text).map((e) => plainText(e.text)), s.notes ? `Notas: ${s.notes}` : ''].filter(Boolean).join('\n')).join('\n\n');
        saveAs(new Blob([txt], { type: 'text/plain;charset=utf-8' }), `${name}.txt`);
      }
      status(`Exportado .${kind}`);
    } catch (e) {
      console.error(e);
      status(`Erro ao exportar: ${e.message}`);
    }
  };
  useEffect(() => { registerDownload?.(() => download('pptx')); });

  const openFile = async (file) => {
    if (!file) return;
    setFilePath(null);
    const ext = file.name.split('.').pop().toLowerCase();
    try {
      status(`Abrindo ${file.name}…`);
      const buf = await file.arrayBuffer();
      let data;
      if (ext === 'mslide') {
        const j = JSON.parse(new TextDecoder().decode(buf));
        data = j.size ? j : { size: { w: 960, h: 540 }, slides: j.slides.map((s) => ({ id: uid('s'), bg: s.bg || '#ffffff', elements: (s.elements || []).map((e) => (e.type === 'text' ? shapeEl({ x: e.x, y: e.y, w: e.width, h: e.height || e.fontSize * 1.4, text: textDoc(e.text.split('\n')), font: { size: Math.round(e.fontSize * 0.75), color: e.fill } }) : e.type === 'image' ? { id: uid(), type: 'image', src: e.src, x: e.x, y: e.y, w: e.width, h: e.height } : shapeEl({ shape: e.type === 'ellipse' ? 'ellipse' : 'rect', x: e.x, y: e.y, w: e.width, h: e.height, fill: e.fill, stroke: e.stroke }))) })) };
      } else if (ext === 'odp') data = await importOdp(buf);
      else data = await importPptx(buf);
      stopEditing();
      const next = {
        title: data.title || file.name.replace(/\.[^.]+$/, ''), size: data.size, theme: data.theme || 'simples',
        slides: data.slides.map((s) => ({ notes: '', hidden: false, transition: { type: 'none', duration: 0.5 }, layout: 'blank', ...s })),
      };
      commit(() => next);
      setCur(0);
      setSelection([]);
      status(`Aberto ${file.name} (${next.slides.length} slides)`);
    } catch (e) {
      console.error(e);
      status(`Erro ao abrir ${file.name}: ${e.message}`);
      window.alert(`Não foi possível abrir ${file.name}.\n${e.message}`);
    } finally {
      if (openRef.current) openRef.current.value = '';
    }
  };
  const openedInitialRef = useRef(false);
  useEffect(() => {
    if (!initialFile || openedInitialRef.current) return;
    openedInitialRef.current = true;
    (async () => {
      try {
        const buf = await window.gedition.readFile(initialFile);
        const name = String(initialFile).split(/[\\\\/]/).pop() || 'apresentacao';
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
      status('Salvo');
      return;
    }
    const name = safeName(pres.title);
    let target = filePath;
    if (!target) {
      target = await window.gedition.showSaveDialog({
        defaultPath: `${name}.pptx`,
        filters: [
          { name: 'PowerPoint', extensions: ['pptx'] },
          { name: 'ODP', extensions: ['odp'] },
          { name: 'gEdition Slides', extensions: ['mslide'] },
        ],
      });
      if (!target) return;
    }
    const ext = String(target).split('.').pop().toLowerCase();
    try {
      if (ext === 'pptx') {
        const blob = await exportPptx(pres);
        await window.gedition.writeFile(target, await blob.arrayBuffer());
      } else if (ext === 'odp') {
        const blob = await exportOdp(pres);
        await window.gedition.writeFile(target, await blob.arrayBuffer());
      } else if (ext === 'mslide') {
        await window.gedition.writeFile(target, JSON.stringify({ type: 'mslide', schemaVersion: 3, ...pres }));
      } else {
        const blob = await exportPptx(pres);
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

  const newPres = () => {
    if (!window.confirm('Criar uma apresentação em branco? A atual será substituída (baixe-a antes se quiser guardá-la).')) return;
    stopEditing();
    commit(() => newPresentation());
    setCur(0);
    setSelection([]);
    setTimeout(() => titleRef.current?.select(), 0);
  };
  const setSize = (size) => commit((p) => {
    const sx = size.w / p.size.w; const sy = size.h / p.size.h;
    return {
      ...p, size,
      slides: p.slides.map((s) => ({
        ...s,
        elements: s.elements.map((e) => (e.type === 'line'
          ? { ...e, x1: e.x1 * sx, x2: e.x2 * sx, y1: e.y1 * sy, y2: e.y2 * sy }
          : { ...e, x: e.x * sx, y: e.y * sy, w: e.w * sx, h: e.h * sy })),
      })),
    };
  });

  const print = () => {
    stopEditing();
    const style = document.createElement('style');
    style.textContent = `@page { size: ${pres.size.w}px ${pres.size.h}px; margin: 0; }`;
    document.head.appendChild(style);
    const old = document.title;
    document.title = safeName(pres.title);
    setPrinting(true);
    setTimeout(() => {
      window.print();
      setPrinting(false);
      style.remove();
      document.title = old;
    }, 300);
  };
  const startPresent = (from = cur, presenter = false) => { stopEditing(); setPresent({ from, presenter }); };

  // ---------------- teclado e área de transferência
  useEffect(() => {
    const inField = () => {
      const a = document.activeElement;
      return a && (['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName) || a.isContentEditable);
    };
    const onKey = (e) => {
      if (present || dialog) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (editingRef.current) {
        if (k === 'escape') { e.preventDefault(); stopEditing(); }
        else if (mod && k === 'k') { e.preventDefault(); setDialog('link'); }
        else if (mod && e.shiftKey && (k === '>' || k === '.')) { e.preventDefault(); textCtx?.setFont('size', (textCtx.state.fontSize || textCtx.font.size) + 1); }
        else if (mod && e.shiftKey && (k === '<' || k === ',')) { e.preventDefault(); textCtx?.setFont('size', Math.max(1, (textCtx.state.fontSize || textCtx.font.size) - 1)); }
        return;
      }
      if (inField()) return;
      if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
      if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo(); return; }
      if (mod && k === 'm') { e.preventDefault(); addSlide(); return; }
      if ((mod && k === 'enter') || e.key === 'F5') { e.preventDefault(); startPresent(e.shiftKey ? 0 : cur); return; }
      if (mod && k === 'p') { e.preventDefault(); print(); return; }
      if (mod && k === 'o') { e.preventDefault(); openRef.current?.click(); return; }
      if (mod && k === 's') { e.preventDefault(); status('Salvo automaticamente no navegador'); return; }
      if (e.key === 'PageDown') { e.preventDefault(); goSlide(cur + 1); return; }
      if (e.key === 'PageUp') { e.preventDefault(); goSlide(cur - 1); return; }
      if (focusArea === 'film') {
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); goSlide(cur + 1); }
        else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); goSlide(cur - 1); }
        else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); delSlide(); }
        else if (mod && k === 'd') { e.preventDefault(); dupSlide(); }
        return;
      }
      if (mod && k === 'a') { e.preventDefault(); setSelection(slide.elements.map((x) => x.id)); return; }
      if (mod && k === 'd') { e.preventDefault(); duplicate(); return; }
      if (k === 'escape') { setSelection([]); setTool('select'); return; }
      if (!selection.length) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelected(); return; }
      if (e.key === 'Enter' && single?.type === 'shape') { e.preventDefault(); startEditing(single.id, 'all'); return; }
      if (mod && e.shiftKey && e.key === 'ArrowUp') { e.preventDefault(); order('front'); return; }
      if (mod && e.shiftKey && e.key === 'ArrowDown') { e.preventDefault(); order('back'); return; }
      const step = e.shiftKey ? 10 : 1;
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (d) { e.preventDefault(); nudge(...d); }
    };
    const onCopy = (e) => {
      if (editingRef.current || inField() || !selected.length || focusArea === 'film') return;
      e.preventDefault();
      copySel();
      e.clipboardData.setData(CLIP_TYPE, JSON.stringify(selected));
      e.clipboardData.setData('text/plain', selected.map((x) => plainText(x.text)).filter(Boolean).join('\n'));
      if (e.type === 'cut') deleteSelected();
    };
    const onPaste = (e) => {
      if (editingRef.current || inField() || present) return;
      const data = e.clipboardData;
      const mine = data.getData(CLIP_TYPE);
      if (mine) { e.preventDefault(); paste(JSON.parse(mine)); return; }
      const file = Array.from(data.files || []).find((f) => f.type.startsWith('image/'));
      if (file) { e.preventDefault(); insertImageFile(file); return; }
      const text = data.getData('text/plain');
      if (text) {
        e.preventDefault();
        const el = shapeEl({ x: 80, y: 80, w: presRef.current.size.w - 160, h: 40, text: textDoc(text.split(/\r?\n/)), autoHeight: true });
        addElements([el]);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('copy', onCopy);
    window.addEventListener('cut', onCopy);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('copy', onCopy);
      window.removeEventListener('cut', onCopy);
      window.removeEventListener('paste', onPaste);
    };
  });

  // Seleção some quando o elemento deixa de existir (desfazer, trocar de slide).
  useEffect(() => {
    const ids = new Set(slide.elements.map((e) => e.id));
    if (selection.some((id) => !ids.has(id))) setSelection(selection.filter((id) => ids.has(id)));
    if (editingId && !ids.has(editingId)) { setEditingId(null); pending.current = null; }
  }, [slide]);

  if (!textEditor) return <div className="gd-loading">Carregando editor…</div>;

  // ---------------- menus
  const shapeItems = SHAPES.map((s) => ({ label: s.label, onClick: () => setTool(`shape:${s.id}`) }));
  const layoutItems = LAYOUTS.map((l) => ({ label: l.name, checked: slide.layout === l.id, onClick: () => setLayout(l.id) }));
  const orderItems = [
    { label: 'Trazer para frente', shortcut: 'Ctrl+Shift+↑', onClick: () => order('front'), disabled: !selected.length },
    { label: 'Avançar', onClick: () => order('forward'), disabled: !selected.length },
    { label: 'Recuar', onClick: () => order('backward'), disabled: !selected.length },
    { label: 'Enviar para trás', shortcut: 'Ctrl+Shift+↓', onClick: () => order('back'), disabled: !selected.length },
  ];
  const alignItems = [
    { label: 'À esquerda', onClick: () => align('left') }, { label: 'Ao centro', onClick: () => align('center') }, { label: 'À direita', onClick: () => align('right') }, '-',
    { label: 'Na parte superior', onClick: () => align('top') }, { label: 'No meio', onClick: () => align('middle') }, { label: 'Na parte inferior', onClick: () => align('bottom') },
  ].map((i) => (i === '-' ? i : { ...i, disabled: !selected.length }));
  const rotateItems = [
    { label: 'Girar 90° no sentido horário', onClick: () => patchSelected((e) => ({ rot: ((e.rot || 0) + 90) % 360 })) },
    { label: 'Girar 90° no sentido anti-horário', onClick: () => patchSelected((e) => ({ rot: (((e.rot || 0) - 90) % 360 + 360) % 360 })) }, '-',
    { label: 'Inverter horizontalmente', onClick: () => patchSelected((e) => ({ flipH: !e.flipH })) },
    { label: 'Inverter verticalmente', onClick: () => patchSelected((e) => ({ flipV: !e.flipV })) },
  ].map((i) => (i === '-' ? i : { ...i, disabled: !selected.length }));
  const T = textCtx;
  const menus = [
    {
      label: 'Arquivo', items: [
        { label: 'Início', icon: Home, onClick: () => onHome && onHome() },
        '-',
        { label: 'Nova apresentação', icon: FilePlus, onClick: newPres },
        { label: 'Abrir', icon: FolderOpen, shortcut: 'Ctrl+O', onClick: () => openRef.current?.click() },
        { label: 'Salvar', icon: Save, shortcut: 'Ctrl+S', onClick: saveToDisk },
        { label: 'Fazer download', icon: Download, submenu: [
          { label: 'Microsoft PowerPoint (.pptx)', onClick: () => download('pptx') },
          { label: 'Apresentação ODP (.odp)', onClick: () => download('odp') },
          { label: 'Documento PDF (.pdf) — via impressão', onClick: print },
          { label: 'Texto simples (.txt)', onClick: () => download('txt') },
          { label: 'gEdition Slides (.mslide)', onClick: () => download('mslide') },
        ] },
        { label: 'Renomear', icon: Pencil, onClick: () => titleRef.current?.select() }, '-',
        { label: 'Configuração da página', icon: FileCog, onClick: () => setDialog('page') },
        { label: 'Imprimir', icon: Printer, shortcut: 'Ctrl+P', onClick: print },
      ],
    },
    {
      label: 'Editar', items: [
        { label: 'Desfazer', icon: Undo2, shortcut: 'Ctrl+Z', onClick: undo, disabled: !undoStack.current.length },
        { label: 'Refazer', icon: Redo2, shortcut: 'Ctrl+Y', onClick: redo, disabled: !redoStack.current.length }, '-',
        { label: 'Recortar', icon: Scissors, shortcut: 'Ctrl+X', onClick: cutSel, disabled: !selected.length },
        { label: 'Copiar', icon: Copy, shortcut: 'Ctrl+C', onClick: copySel, disabled: !selected.length },
        { label: 'Colar', icon: ClipboardPaste, shortcut: 'Ctrl+V', onClick: () => paste(), disabled: !clipboard.current },
        { label: 'Duplicar', icon: CopyPlus, shortcut: 'Ctrl+D', onClick: duplicate, disabled: !selected.length },
        { label: 'Excluir', icon: Trash2, shortcut: 'Delete', onClick: deleteSelected, disabled: !selected.length }, '-',
        { label: 'Selecionar tudo', shortcut: 'Ctrl+A', onClick: () => setSelection(slide.elements.map((x) => x.id)) },
      ],
    },
    {
      label: 'Ver', items: [
        { label: 'Apresentar', icon: Play, shortcut: 'Ctrl+Enter', onClick: () => startPresent(cur) },
        { label: 'Apresentar do início', shortcut: 'Ctrl+Shift+Enter', onClick: () => startPresent(0) },
        { label: 'Visualização do apresentador', onClick: () => startPresent(cur, true) }, '-',
        { label: 'Visualização em grade', icon: LayoutGrid, checked: grid, onClick: () => setGrid(!grid) },
        { label: 'Mostrar notas do apresentador', checked: showNotes, onClick: () => setShowNotes(!showNotes) },
        { label: 'Ajustar às guias', checked: snapOn, onClick: () => setSnapOn(!snapOn) }, '-',
        { label: 'Zoom', submenu: ['fit', 50, 75, 100, 150, 200].map((z) => ({ label: z === 'fit' ? 'Ajustar' : `${z}%`, checked: zoom === z, onClick: () => setZoom(z) })) },
        { label: 'Tela cheia', icon: Maximize, onClick: () => document.querySelector('.gslides')?.requestFullscreen?.() },
      ],
    },
    {
      label: 'Inserir', items: [
        { label: 'Imagem', icon: ImageIcon, submenu: [
          { label: 'Fazer upload do computador', onClick: () => imageRef.current?.click() },
          { label: 'Por URL', onClick: () => setDialog('imageUrl') },
        ] },
        { label: 'Caixa de texto', icon: Type, onClick: () => setTool('text') },
        { label: 'Forma', icon: Shapes, submenu: shapeItems },
        { label: 'Linha', icon: Slash, submenu: [{ label: 'Linha', onClick: () => setTool('line') }, { label: 'Seta', onClick: () => setTool('arrow') }] }, '-',
        { label: 'Link', shortcut: 'Ctrl+K', onClick: () => setDialog('link'), disabled: !editingId }, '-',
        { label: 'Novo slide', icon: Plus, shortcut: 'Ctrl+M', onClick: () => addSlide() },
      ],
    },
    {
      label: 'Formatar', items: [
        { label: 'Texto', disabled: !T, submenu: T && [
          { label: 'Negrito', shortcut: 'Ctrl+B', checked: T.state.bold, onClick: () => T.cmd((c) => c.toggleBold()) },
          { label: 'Itálico', shortcut: 'Ctrl+I', checked: T.state.italic, onClick: () => T.cmd((c) => c.toggleItalic()) },
          { label: 'Sublinhado', shortcut: 'Ctrl+U', checked: T.state.underline, onClick: () => T.cmd((c) => c.toggleUnderline()) },
          { label: 'Tachado', checked: T.state.strike, onClick: () => T.cmd((c) => c.toggleStrike()) },
          { label: 'Sobrescrito', onClick: () => T.cmd((c) => c.toggleSuperscript()) },
          { label: 'Subscrito', onClick: () => T.cmd((c) => c.toggleSubscript()) }, '-',
          { label: 'Aumentar o tamanho da fonte', shortcut: 'Ctrl+Shift+.', onClick: () => T.setFont('size', (T.state.fontSize || T.font.size) + 1) },
          { label: 'Diminuir o tamanho da fonte', shortcut: 'Ctrl+Shift+,', onClick: () => T.setFont('size', Math.max(1, (T.state.fontSize || T.font.size) - 1)) },
        ] },
        { label: 'Alinhar e recuar', disabled: !T, submenu: T && [
          ...[['left', 'Esquerda'], ['center', 'Centro'], ['right', 'Direita'], ['justify', 'Justificado']].map(([a, l]) => ({ label: l, checked: T.state.align === a, onClick: () => T.cmd((c) => c.setTextAlign(a)) })), '-',
          ...[['top', 'Topo'], ['middle', 'Meio'], ['bottom', 'Base']].map(([v, l]) => ({ label: `Vertical: ${l}`, checked: T.valign === v, onClick: () => T.setValign(v) })),
        ] },
        { label: 'Espaçamento entre linhas', disabled: !T, submenu: T && [['1', 'Simples'], ['1.15', '1,15'], ['1.5', '1,5'], ['2', 'Duplo']].map(([v, l]) => ({ label: l, checked: String(T.state.lineHeight) === v, onClick: () => T.cmd((c) => c.setLineHeight(v)) })) },
        { label: 'Marcadores e numeração', disabled: !T, submenu: T && [
          { label: 'Lista com marcadores', checked: T.state.list === 'bulletList', onClick: () => T.cmd((c) => c.toggleBulletList()) },
          { label: 'Lista numerada', checked: T.state.list === 'orderedList', onClick: () => T.cmd((c) => c.toggleOrderedList()) },
        ] }, '-',
        { label: 'Limpar formatação', shortcut: 'Ctrl+\\', onClick: () => T?.clear(), disabled: !T }, '-',
        { label: 'Opções de formatação', icon: SlidersHorizontal, onClick: () => setPanel('format'), disabled: !selected.length },
      ],
    },
    {
      label: 'Slide', items: [
        { label: 'Novo slide', icon: Plus, shortcut: 'Ctrl+M', onClick: () => addSlide() },
        { label: 'Duplicar slide', onClick: () => dupSlide() },
        { label: 'Excluir slide', onClick: () => delSlide(), disabled: pres.slides.length <= 1 },
        { label: 'Pular slide', icon: EyeOff, checked: slide.hidden, onClick: () => toggleHidden() }, '-',
        { label: 'Mover slide', submenu: [
          { label: 'Para cima', onClick: () => moveSlide(cur, cur - 1), disabled: cur === 0 },
          { label: 'Para baixo', onClick: () => moveSlide(cur, cur + 1), disabled: cur === pres.slides.length - 1 },
          { label: 'Para o início', onClick: () => moveSlide(cur, 0), disabled: cur === 0 },
          { label: 'Para o final', onClick: () => moveSlide(cur, pres.slides.length - 1), disabled: cur === pres.slides.length - 1 },
        ] }, '-',
        { label: 'Alterar plano de fundo', onClick: () => setDialog('bg') },
        { label: 'Aplicar layout', submenu: layoutItems },
        { label: 'Transição', icon: Clapperboard, onClick: () => setPanel('transition') },
        { label: 'Alterar tema', icon: Palette, onClick: () => setPanel('theme') },
      ],
    },
    {
      label: 'Organizar', items: [
        { label: 'Ordem', submenu: orderItems },
        { label: 'Alinhar', submenu: alignItems },
        { label: 'Distribuir', submenu: [
          { label: 'Horizontalmente', onClick: () => distribute('h'), disabled: selected.length < 3 },
          { label: 'Verticalmente', onClick: () => distribute('v'), disabled: selected.length < 3 },
        ] },
        { label: 'Centralizar na página', submenu: [
          { label: 'Horizontalmente', onClick: () => centerOnPage('h'), disabled: !selected.length },
          { label: 'Verticalmente', onClick: () => centerOnPage('v'), disabled: !selected.length },
        ] },
        { label: 'Girar', submenu: rotateItems },
      ],
    },
    {
      label: 'Ferramentas', items: [
        { label: 'Verificação ortográfica', checked: spell, onClick: () => setSpell(!spell) },
        { label: 'Exportar roteiro com notas (.txt)', onClick: () => download('txt') },
      ],
    },
    { label: 'Ajuda', items: [{ label: 'Atalhos do teclado', icon: Keyboard, onClick: () => setDialog('shortcuts') }] },
  ];

  // ---------------- menu de contexto
  const canvasMenu = (e) => {
    const items = selected.length ? [
      { label: 'Recortar', icon: Scissors, shortcut: 'Ctrl+X', onClick: cutSel },
      { label: 'Copiar', icon: Copy, shortcut: 'Ctrl+C', onClick: copySel },
      { label: 'Colar', icon: ClipboardPaste, shortcut: 'Ctrl+V', onClick: () => paste(), disabled: !clipboard.current },
      { label: 'Duplicar', icon: CopyPlus, shortcut: 'Ctrl+D', onClick: duplicate },
      { label: 'Excluir', icon: Trash2, onClick: deleteSelected }, '-',
      { label: 'Ordem', submenu: orderItems },
      { label: 'Alinhar', submenu: alignItems },
      { label: 'Girar', submenu: rotateItems }, '-',
      { label: 'Opções de formatação', icon: SlidersHorizontal, onClick: () => setPanel('format') },
    ] : [
      { label: 'Colar', icon: ClipboardPaste, shortcut: 'Ctrl+V', onClick: () => paste(), disabled: !clipboard.current }, '-',
      { label: 'Alterar plano de fundo', onClick: () => setDialog('bg') },
      { label: 'Aplicar layout', submenu: layoutItems },
      { label: 'Alterar tema', icon: Palette, onClick: () => setPanel('theme') },
      { label: 'Transição', icon: Clapperboard, onClick: () => setPanel('transition') },
    ];
    setCtx({ x: e.clientX, y: e.clientY, items });
  };
  const slideMenu = (e, i) => {
    e.preventDefault();
    goSlide(i);
    setFocusArea('film');
    setCtx({
      x: e.clientX, y: e.clientY, items: [
        { label: 'Novo slide', icon: Plus, shortcut: 'Ctrl+M', onClick: () => addSlide() },
        { label: 'Duplicar slide', icon: CopyPlus, onClick: () => dupSlide(i) },
        { label: 'Excluir', icon: Trash2, onClick: () => delSlide(i), disabled: pres.slides.length <= 1 },
        { label: pres.slides[i].hidden ? 'Não pular slide' : 'Pular slide', icon: EyeOff, onClick: () => toggleHidden(i) }, '-',
        { label: 'Mover para o início', onClick: () => moveSlide(i, 0), disabled: i === 0 },
        { label: 'Mover para o final', onClick: () => moveSlide(i, pres.slides.length - 1), disabled: i === pres.slides.length - 1 }, '-',
        { label: 'Alterar plano de fundo', onClick: () => setDialog('bg') },
        { label: 'Aplicar layout', submenu: LAYOUTS.map((l) => ({ label: l.name, onClick: () => setLayout(l.id) })) },
        { label: 'Transição', icon: Clapperboard, onClick: () => setPanel('transition') },
      ],
    });
  };

  const thumbScale = 168 / pres.size.w;
  const theme = pres.theme;
  return (
    <div className="gdocs gslides">
      <header className="gd-header">
        <div className="gd-doc-icon gs-doc-icon"><Presentation size={26} /></div>
        <div className="gd-header-main">
          <div className="gd-title-row">
            <input
              ref={titleRef} className="gd-title" value={pres.title} spellCheck={false}
              style={{ width: `${Math.max(8, pres.title.length + 1)}ch` }}
              onChange={(e) => live((p) => ({ ...p, title: e.target.value }))}
              onBlur={() => { if (!pres.title.trim()) live((p) => ({ ...p, title: 'Apresentação sem título' })); }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur(); }}
            />
            <button className={`gd-icon-btn${starred ? ' starred' : ''}`} title={starred ? 'Remover estrela' : 'Marcar com estrela'} onClick={() => setStarred(!starred)}>
              <Star size={18} fill={starred ? 'currentColor' : 'none'} />
            </button>
            <span className="gd-save-state">{saveState}</span>
          </div>
          <MenuBar menus={menus} />
        </div>
        <div className="gs-present-btn">
          <button className="gs-present-main" title="Apresentar (Ctrl+Enter)" onClick={() => startPresent(cur)}><Play size={16} /> Apresentar</button>
          <button
            className="gs-present-more" title="Mais opções de apresentação"
            onClick={(e) => setCtx({ x: e.clientX - 220, y: e.clientY + 16, items: [
              { label: 'Apresentar a partir do início', onClick: () => startPresent(0) },
              { label: 'Apresentar a partir deste slide', onClick: () => startPresent(cur) },
              { label: 'Visualização do apresentador', icon: StickyNote, onClick: () => startPresent(cur, true) },
            ] })}
          ><ChevronDown size={16} /></button>
        </div>
        <input ref={openRef} type="file" hidden accept=".pptx,.odp,.mslide" onChange={(e) => openFile(e.target.files?.[0])} />
        <input ref={imageRef} type="file" hidden accept="image/*" onChange={(e) => { insertImageFile(e.target.files?.[0]); e.target.value = ''; }} />
        <input ref={replaceRef} type="file" hidden accept="image/*" onChange={(e) => { replaceImage(e.target.files?.[0]); e.target.value = ''; }} />
      </header>

      <SlidesToolbar
        tool={tool} setTool={(t) => { stopEditing(); setTool(t); }} undo={undo} redo={redo}
        canUndo={!!undoStack.current.length} canRedo={!!redoStack.current.length}
        print={print} zoom={zoom} setZoom={setZoom} addSlide={addSlide}
        onImage={() => imageRef.current?.click()} onImageUrl={() => setDialog('imageUrl')}
        sel={selKind} text={textCtx}
        shape={shapeSel.length && !editingId ? { ...shapeSel[0], set: (p) => patchSelected((e) => (e.type === 'shape' ? p : {})) } : null}
        image={imageSel.length && !shapeSel.length ? { ...imageSel[0], set: (p) => patchSelected((e) => (e.type === 'image' ? p : {})), replace: () => replaceRef.current?.click() } : null}
        line={lineSel.length && !shapeSel.length && !imageSel.length ? { ...lineSel[0], set: (p) => patchSelected((e) => (e.type === 'line' ? p : {})) } : null}
        openPanel={(p) => setPanel(panel === p ? null : p)} panel={panel} openBg={() => setDialog('bg')}
        applyLayout={setLayout} onLink={() => setDialog('link')}
      />

      <div className="gs-body">
        {!grid && (
          <div className="gs-film" tabIndex={0} onMouseDown={() => setFocusArea('film')}>
            {pres.slides.map((s, i) => (
              <div
                key={s.id}
                className={`gs-thumb${i === cur ? ' active' : ''}${s.hidden ? ' hidden' : ''}${dragSlide?.over === i ? ` drop-${dragSlide.from < i ? 'after' : 'before'}` : ''}`}
                draggable
                onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; setDragSlide({ from: i, over: i }); }}
                onDragOver={(e) => { e.preventDefault(); if (dragSlide && dragSlide.over !== i) setDragSlide({ ...dragSlide, over: i }); }}
                onDrop={(e) => { e.preventDefault(); if (dragSlide) moveSlide(dragSlide.from, i); setDragSlide(null); }}
                onDragEnd={() => setDragSlide(null)}
                onClick={() => goSlide(i)}
                onDoubleClick={() => startPresent(i)}
                onContextMenu={(e) => slideMenu(e, i)}
              >
                <span className="gs-thumb-num">{i + 1}</span>
                <div className="gs-thumb-frame">
                  <SlideView slide={s} pres={pres} scale={thumbScale} />
                  {s.hidden && <span className="gs-thumb-hidden" title="Slide pulado"><EyeOff size={14} /></span>}
                </div>
              </div>
            ))}
            <button className="gs-film-add" onClick={() => addSlide()} title="Novo slide (Ctrl+M)"><Plus size={16} /> Novo slide</button>
          </div>
        )}

        <div className="gs-main">
          {grid ? (
            <div className="gs-grid">
              {pres.slides.map((s, i) => (
                <div key={s.id} className={`gs-grid-item${i === cur ? ' active' : ''}${s.hidden ? ' hidden' : ''}`} onClick={() => setCur(i)} onDoubleClick={() => { setCur(i); setGrid(false); }} onContextMenu={(e) => slideMenu(e, i)}>
                  <SlideView slide={s} pres={pres} scale={220 / pres.size.w} />
                  <span>{i + 1}</span>
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="gs-area" ref={areaRef} onMouseDown={() => setFocusArea('canvas')}>
                <div className="gs-area-inner" style={{ minWidth: pres.size.w * scale + 48, minHeight: pres.size.h * scale + 48 }}>
                  <Canvas
                    pres={pres} slide={slide} zoom={scale} selection={selection} setSelection={setSelection}
                    editingId={editingId} startEditing={startEditing} stopEditing={stopEditing} textEditor={textEditor}
                    tool={tool} setTool={setTool} updateSlide={updateSlide} history={history} snapOn={snapOn}
                    onContextMenu={canvasMenu}
                  />
                </div>
              </div>
              {showNotes && (
                <div className="gs-notes" style={{ height: notesH }}>
                  <div
                    className="gs-notes-grip" title="Arraste para redimensionar"
                    onPointerDown={(e) => {
                      const y0 = e.clientY; const h0 = notesH;
                      const move = (ev) => setNotesH(Math.max(44, Math.min(window.innerHeight * 0.5, h0 - (ev.clientY - y0))));
                      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
                      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
                    }}
                  />
                  <textarea
                    placeholder="Clique para adicionar notas do apresentador" value={slide.notes || ''} spellCheck={spell}
                    onFocus={() => { stopEditing(); history.begin(); }} onBlur={() => history.end()}
                    onChange={(e) => updateSlide((s) => ({ ...s, notes: e.target.value }), false)}
                  />
                </div>
              )}
            </>
          )}
        </div>

        {panel && (
          <SidePanel
            panel={panel} onClose={() => setPanel(null)} pres={pres} slide={slide}
            setTheme={(id) => commit((p) => ({ ...p, theme: id, slides: p.slides.map((s) => ({ ...s, bg: null })) }))}
            selected={selected} single={single} patchSelected={patchSelected}
            setTransition={(t) => updateSlide((s) => ({ ...s, transition: t }))}
            applyTransitionAll={(t) => commit((p) => ({ ...p, slides: p.slides.map((s) => ({ ...s, transition: t })) }))}
            play={() => startPresent(cur)}
          />
        )}
      </div>

      {ctx && <ContextMenu menu={ctx} onClose={() => setCtx(null)} />}
      {dialog === 'imageUrl' && <ImageUrlDialog onClose={() => setDialog(null)} onInsert={insertImageUrl} />}
      {dialog === 'link' && editingId && <LinkDialog editor={textEditor} onClose={() => setDialog(null)} />}
      {dialog === 'bg' && (
        <BackgroundDialog
          slide={slide} theme={themeOf(theme)} onClose={() => setDialog(null)}
          apply={(patch, all) => commit((p) => ({ ...p, slides: p.slides.map((s, i) => (all || i === cur ? { ...s, ...patch } : s)) }))}
        />
      )}
      {dialog === 'page' && <PageSetupDialog pres={pres} onClose={() => setDialog(null)} apply={setSize} />}
      {dialog === 'shortcuts' && (
        <Modal title="Atalhos do teclado" onClose={() => setDialog(null)} width={560}>
          <table className="gd-stats"><tbody>{SHORTCUTS.map(([a, b]) => <tr key={a}><td>{a}</td><td><kbd>{b}</kbd></td></tr>)}</tbody></table>
        </Modal>
      )}
      {present && <Present pres={pres} start={present.from} presenter={present.presenter} onClose={() => setPresent(null)} />}
      {printing && createPortal(
        <div className="gs-print">
          {pres.slides.map((s) => <div key={s.id} className="gs-print-page"><SlideView slide={s} pres={pres} /></div>)}
        </div>,
        document.body,
      )}
    </div>
  );
}

