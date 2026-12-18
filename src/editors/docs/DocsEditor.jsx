import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useEditor, EditorContent, BubbleMenu } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableHeader from '@tiptap/extension-table-header';
import TableCell from '@tiptap/extension-table-cell';
import Underline from '@tiptap/extension-underline';
import TextStyle from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import Highlight from '@tiptap/extension-highlight';
import FontFamily from '@tiptap/extension-font-family';
import TextAlign from '@tiptap/extension-text-align';
import LinkExt from '@tiptap/extension-link';
import ImageExt from '@tiptap/extension-image';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Placeholder from '@tiptap/extension-placeholder';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import CharacterCount from '@tiptap/extension-character-count';
import { generateHTML } from '@tiptap/core';
import { saveAs } from 'file-saver';
import {
  FileText, Star, Undo2, Redo2, Scissors, Copy, Search, Printer, Download, FolderOpen, FilePlus,
  Pencil, Eye, Image as ImageIcon, Table as TableIcon, Link as LinkIcon, Minus, Calendar, Omega,
  Bold, Italic, Underline as UnderlineIcon, Strikethrough, Superscript as SupIcon, Subscript as SubIcon,
  RemoveFormatting, X, ExternalLink, Trash2, Keyboard, Maximize, FileCog, SpellCheck, Sigma,
  MessageSquarePlus, MessageSquareText, UserRound, Save, Home,
} from 'lucide-react';
import {
  FontSize, ParagraphFormat, PageBreak, SearchHighlight, CommentMark, commentIdsAt, commentAnchors, PageNumber, cellBackground,
} from './extensions.js';
import { importDocx } from './docxImport.js';
import { PAPER_GROUPS, PAPER_SIZES, paperLabel, normPage, pageDims, cmToPx } from './pageSizes.js';
import { Pagination } from './pagination.js';
import { HorizontalRuler, VerticalRuler } from './Ruler.jsx';
import { CommentsColumn, AddCommentFloat, CommentsHistory, newCommentId } from './Comments.jsx';
import { tiptapToDocx } from './docxExport.js';
import MenuBar, { TableGridPicker } from './MenuBar.jsx';
import Toolbar, { STYLES, LINE_HEIGHTS } from './Toolbar.jsx';
import FindReplace from './FindReplace.jsx';
import './docs.css';

const STORAGE_KEY = 'gedition-docs:current';
const AUTHOR_KEY = 'gedition-docs:author';
const HF_DISTANCE_PX = 48; // distância do cabeçalho/rodapé até a borda (0,5 pol, padrão do Word)
const PAGE_GAP = 16; // intervalo cinza entre as folhas na tela
const MARGIN_PRESETS = [
  ['Normal', { top: 2.54, right: 2.54, bottom: 2.54, left: 2.54 }],
  ['ABNT', { top: 3, right: 2, bottom: 2, left: 3 }],
  ['Estreita', { top: 1.27, right: 1.27, bottom: 1.27, left: 1.27 }],
  ['Larga', { top: 2.54, right: 5.08, bottom: 2.54, left: 5.08 }],
];
const SPECIAL_CHARS = '©®™§¶†‡•…–—«»“”‘’€£¥¢°±×÷≠≈≤≥∞√∑∏πΩαβγδεθλµσφ←→↑↓↔⇒✓✗★☆♥♦♣♠☐☑½¼¾¹²³'.split('');

// Imagem com largura ajustável (ex.: "50%"), usada pelo menu flutuante da imagem.
const ResizableImage = ImageExt.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: (el) => el.style.width || el.getAttribute('width'),
        renderHTML: (a) => (a.width ? { style: `width: ${a.width}` } : {}),
      },
    };
  },
});

// Células de tabela com cor de fundo (sombreamento vindo do Word).
const CellWithBg = TableCell.extend({ addAttributes() { return { ...this.parent?.(), ...cellBackground }; } });
const HeaderWithBg = TableHeader.extend({ addAttributes() { return { ...this.parent?.(), ...cellBackground }; } });

const textExtensions = () => [
  Underline, TextStyle, Color, FontFamily, FontSize, Subscript, Superscript,
  Highlight.configure({ multicolor: true }),
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
  ParagraphFormat,
  LinkExt.configure({ openOnClick: false, autolink: true, defaultProtocol: 'https' }),
  ResizableImage.configure({ allowBase64: true }),
  PageNumber,
];

// Cabeçalho/rodapé: um editor pequeno próprio. Fica esmaecido até receber o foco, como no editor online.
const hfExtensions = () => [StarterKit, ...textExtensions(), TaskList, TaskItem];
const hfCache = new WeakMap();
function hfToHtml(doc) {
  if (!hfCache.has(doc)) {
    try { hfCache.set(doc, `<div class="ProseMirror">${generateHTML(doc, hfExtensions())}</div>`); } catch { hfCache.set(doc, ''); }
  }
  return hfCache.get(doc);
}

function HeaderFooterEditor({ kind, content, onChange, onFocusEditor, onRemove, minHeight, autoFocus }) {
  const ed = useEditor({
    extensions: [StarterKit, ...textExtensions(), TaskList, TaskItem.configure({ nested: true })],
    content,
    onUpdate: ({ editor }) => onChange(editor.getJSON()),
    onFocus: ({ editor }) => onFocusEditor(editor),
  });
  useEffect(() => {
    if (ed && content && JSON.stringify(content) !== JSON.stringify(ed.getJSON())) ed.commands.setContent(content, false);
  }, [ed, content]);
  useEffect(() => { if (ed && autoFocus) ed.commands.focus('end'); }, [ed, autoFocus]);
  useEffect(() => { if (ed && autoFocus) ed.view.dom.closest('.gd-hf-slot')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [ed, autoFocus]);
  if (!ed) return null;
  return (
    <div className={`gd-hf gd-hf-${kind}`} style={{ minHeight }}>
      <EditorContent editor={ed} />
      <div className="gd-hf-bar" onMouseDown={(e) => e.preventDefault()}>
        <span>{kind === 'header' ? 'Cabeçalho' : 'Rodapé'}</span>
        <button onClick={() => ed.chain().focus().insertPageNumber().run()}>Inserir nº da página</button>
        <button onClick={onRemove}>Remover {kind === 'header' ? 'cabeçalho' : 'rodapé'}</button>
      </div>
    </div>
  );
}

const DEFAULT_CONTENT = `
<h1>Documento sem título</h1>
<p>Comece a digitar aqui. Use a barra de ferramentas para formatar o texto, os menus para inserir
tabelas, imagens e links, e <strong>Ctrl+H</strong> para localizar e substituir.</p>`;

function loadSaved() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || null;
  } catch {
    return null;
  }
}

const safeName = (t) => (t || 'Documento sem título').replace(/[\\/:*?"<>|]+/g, '_').trim();

export function Modal({ title, onClose, children, actions, width = 420 }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="gd-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="gd-dialog gd-modal" style={{ width }} role="dialog" aria-label={title}>
        <div className="gd-dialog-head">
          <strong>{title}</strong>
          <button className="gd-icon-btn" onClick={onClose} title="Fechar"><X size={18} /></button>
        </div>
        {children}
        {actions && <div className="gd-dialog-actions">{actions}</div>}
      </div>
    </div>
  );
}

function LinkDialog({ editor, onClose }) {
  const { from, to, empty } = editor.state.selection;
  const [text, setText] = useState(empty ? '' : editor.state.doc.textBetween(from, to, ' '));
  const [href, setHref] = useState(editor.getAttributes('link').href || '');
  const apply = () => {
    let url = href.trim();
    if (!url) return;
    if (!/^(https?:|mailto:|tel:|#)/i.test(url)) url = `https://${url}`;
    const chain = editor.chain().focus().extendMarkRange('link');
    if (empty || text !== editor.state.doc.textBetween(from, to, ' ')) {
      chain.insertContent({ type: 'text', text: text || url, marks: [{ type: 'link', attrs: { href: url } }] }).run();
    } else {
      chain.setLink({ href: url }).run();
    }
    onClose();
  };
  return (
    <Modal
      title="Inserir link" onClose={onClose}
      actions={<><button className="gd-btn" onClick={onClose}>Cancelar</button><button className="gd-btn primary" onClick={apply} disabled={!href.trim()}>Aplicar</button></>}
    >
      <label className="gd-field"><span>Texto</span><input value={text} onChange={(e) => setText(e.target.value)} /></label>
      <label className="gd-field">
        <span>Link</span>
        <input autoFocus value={href} placeholder="https://exemplo.com" onChange={(e) => setHref(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && apply()} />
      </label>
    </Modal>
  );
}

function ImageDialog({ editor, onClose }) {
  const [url, setUrl] = useState('');
  const fileRef = useRef(null);
  const insert = (src) => { editor.chain().focus().setImage({ src }).run(); onClose(); };
  const upload = (file) => {
    if (!file) return;
    const r = new FileReader();
    r.onload = () => insert(r.result);
    r.readAsDataURL(file);
  };
  return (
    <Modal title="Inserir imagem" onClose={onClose}>
      <button className="gd-btn primary gd-block" onClick={() => fileRef.current?.click()}>Fazer upload do computador</button>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
      <label className="gd-field">
        <span>Ou cole o URL da imagem</span>
        <input value={url} placeholder="https://…/imagem.png" onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && url && insert(url)} />
      </label>
      <div className="gd-dialog-actions"><button className="gd-btn" onClick={() => url && insert(url)} disabled={!url}>Inserir por URL</button></div>
    </Modal>
  );
}

function wordStats(text) {
  const words = (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
  return { words, chars: text.length, charsNoSpace: text.replace(/\s/g, '').length };
}

function WordCount({ editor, onClose, live, setLive }) {
  const { from, to, empty } = editor.state.selection;
  const all = wordStats(editor.state.doc.textBetween(0, editor.state.doc.content.size, '\n', ' '));
  const sel = empty ? null : wordStats(editor.state.doc.textBetween(from, to, '\n', ' '));
  const pages = Math.max(1, Math.ceil(all.words / 500));
  const row = (label, a, b) => <tr><td>{label}</td>{sel && <td>{b}</td>}<td>{a}</td></tr>;
  return (
    <Modal title="Contagem de palavras" onClose={onClose} actions={<button className="gd-btn primary" onClick={onClose}>OK</button>}>
      <table className="gd-stats">
        {sel && <thead><tr><th /><th>Seleção</th><th>Documento</th></tr></thead>}
        <tbody>
          {row('Páginas (aprox.)', pages, '—')}
          {row('Palavras', all.words, sel?.words)}
          {row('Caracteres', all.chars, sel?.chars)}
          {row('Caracteres sem espaços', all.charsNoSpace, sel?.charsNoSpace)}
        </tbody>
      </table>
      <label className="gd-check"><input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} /> Mostrar contagem de palavras durante a digitação</label>
    </Modal>
  );
}

function PageSetup({ page, setPage, onClose }) {
  const [p, setP] = useState(normPage(page));
  const dims = pageDims(p);
  const pick = (size) => setP(size === 'custom'
    ? { ...p, size, custom: { w: Math.round(Math.min(dims.wMm, dims.hMm)), h: Math.round(Math.max(dims.wMm, dims.hMm)) } }
    : { ...p, size, custom: undefined });
  const hint = PAPER_SIZES[p.size]?.hint;
  return (
    <Modal
      title="Configuração da página" onClose={onClose}
      actions={<><button className="gd-btn" onClick={onClose}>Cancelar</button><button className="gd-btn primary" onClick={() => { setPage(p); onClose(); }}>OK</button></>}
    >
      <div className="gd-field">
        <span>Orientação</span>
        <div className="gd-orient">
          {[['portrait', 'Retrato'], ['landscape', 'Paisagem']].map(([k, l]) => (
            <label key={k}>
              <input type="radio" name="orient" checked={p.orientation === k} onChange={() => setP({ ...p, orientation: k })} />
              <i className={`gd-orient-ico ${k}`} />{l}
            </label>
          ))}
        </div>
      </div>
      <label className="gd-field">
        <span>Tamanho do papel</span>
        <select value={p.size} onChange={(e) => pick(e.target.value)}>
          {PAPER_GROUPS.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.sizes.map((sz) => <option key={sz.id} value={sz.id}>{paperLabel(sz)}</option>)}
            </optgroup>
          ))}
          <option value="custom">Personalizado…</option>
        </select>
        {hint && <small className="gd-hint">Uso comum: {hint}.</small>}
      </label>
      {p.size === 'custom' && (
        <div className="gd-margins">
          {[['w', 'Largura (mm)'], ['h', 'Altura (mm)']].map(([k, l]) => (
            <label key={k} className="gd-field">
              <span>{l}</span>
              <input type="number" min={20} max={2000} step={1} value={p.custom[k]} onChange={(e) => setP({ ...p, custom: { ...p.custom, [k]: Number(e.target.value) } })} />
            </label>
          ))}
        </div>
      )}
      <div className="gd-field">
        <span>Margens (cm)</span>
        <div className="gd-chips">
          {MARGIN_PRESETS.map(([l, m]) => (
            <button key={l} className={`gd-chip${JSON.stringify(m) === JSON.stringify(p.margins) ? ' on' : ''}`} onClick={() => setP({ ...p, margins: m })}>{l}</button>
          ))}
        </div>
      </div>
      <div className="gd-margins">
        {[['top', 'Superior'], ['bottom', 'Inferior'], ['left', 'Esquerda'], ['right', 'Direita']].map(([k, l]) => (
          <label key={k} className="gd-field">
            <span>{l}</span>
            <input
              type="number" min={0} max={20} step={0.1} value={Math.round(p.margins[k] * 100) / 100}
              onChange={(e) => setP({ ...p, margins: { ...p.margins, [k]: Number(e.target.value) } })}
            />
          </label>
        ))}
      </div>
    </Modal>
  );
}

const SHORTCUTS = [
  ['Negrito / Itálico / Sublinhado', 'Ctrl+B / Ctrl+I / Ctrl+U'],
  ['Tachado', 'Alt+Shift+5'],
  ['Inserir link', 'Ctrl+K'],
  ['Adicionar comentário', 'Ctrl+Alt+M'],
  ['Enviar comentário / resposta', 'Ctrl+Enter'],
  ['Localizar e substituir', 'Ctrl+F / Ctrl+H'],
  ['Texto normal / Título 1–4', 'Ctrl+Alt+0 / Ctrl+Alt+1…4'],
  ['Alinhar esquerda / centro / direita / justificar', 'Ctrl+Shift+L / E / R / J'],
  ['Lista numerada / marcadores / verificação', 'Ctrl+Shift+7 / 8 / 9'],
  ['Aumentar / diminuir recuo', 'Tab / Shift+Tab'],
  ['Limpar formatação', 'Ctrl+\\'],
  ['Quebra de página', 'Ctrl+Enter'],
  ['Contagem de palavras', 'Ctrl+Shift+C'],
  ['Imprimir', 'Ctrl+P'],
  ['Abrir arquivo', 'Ctrl+O'],
  ['Desfazer / Refazer', 'Ctrl+Z / Ctrl+Y'],
];

function Outline({ editor, onClose }) {
  const items = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === 'heading' && node.textContent.trim()) items.push({ level: node.attrs.level, text: node.textContent, pos });
    return node.type.name !== 'heading';
  });
  const jump = (pos) => {
    editor.chain().focus().setTextSelection(pos + 1).run();
    const dom = editor.view.nodeDOM(pos);
    dom?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  };
  return (
    <aside className="gd-outline">
      <div className="gd-outline-head">
        <button className="gd-icon-btn" title="Fechar o contorno" onClick={onClose}><X size={16} /></button>
        <strong>Contorno do documento</strong>
      </div>
      <div className="gd-outline-title">Títulos</div>
      {items.length === 0 && <p className="gd-outline-empty">Os títulos que você adicionar ao documento aparecerão aqui.</p>}
      {items.map((it) => (
        <button key={it.pos} className={`gd-outline-item l${it.level}`} onClick={() => jump(it.pos)} title={it.text}>{it.text}</button>
      ))}
    </aside>
  );
}

export default function DocsEditor({ onStatus, registerDownload, registerSave, initialFile, theme, onHome }) {
  const saved = useRef(loadSaved()).current;
  const [title, setTitle] = useState(saved?.title || 'Documento sem título');
  const [filePath, setFilePath] = useState(initialFile || null);
  const [starred, setStarred] = useState(!!saved?.starred);
  const [page, setPageRaw] = useState(normPage(saved?.page));
  const setPage = (p) => setPageRaw(normPage(p));
  const [header, setHeader] = useState(saved?.header || null);
  const [footer, setFooter] = useState(saved?.footer || null);
  const [hfEditor, setHfEditor] = useState(null); // editor do cabeçalho/rodapé com foco
  const [hfFocus, setHfFocus] = useState(null);
  const [, setHfTick] = useState(0);
  const [saveState, setSaveState] = useState('Todas as alterações foram salvas');
  const [zoom, setZoom] = useState(100);
  const [pageCount, setPageCount] = useState(1);
  const [printing, setPrinting] = useState(false);
  const layoutRef = useRef(null); // lido pelo plugin de paginação
  const [spellcheck, setSpellcheck] = useState(true);
  const [painter, setPainter] = useState(null);
  const [showOutline, setShowOutline] = useState(() => window.innerWidth >= 1280);
  const [findOpen, setFindOpen] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [liveCount, setLiveCount] = useState(false);
  const [editable, setEditable] = useState(true);
  const [comments, setComments] = useState(saved?.comments || []);
  const [activeComment, setActiveComment] = useState(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showResolved, setShowResolved] = useState(false);
  const [author, setAuthor] = useState(() => localStorage.getItem(AUTHOR_KEY) || 'Você');
  const [, setResizeTick] = useState(0);
  const openRef = useRef(null);
  const titleRef = useRef(null);
  const wrapRef = useRef(null);
  const pageWrapRef = useRef(null);
  const saveTimer = useRef(null);
  const status = (s) => onStatus && onStatus(s);

  const editor = useEditor({
    extensions: [
      StarterKit,
      ...textExtensions(),
      TaskList, TaskItem.configure({ nested: true }),
      Table.configure({ resizable: true }), TableRow, HeaderWithBg, CellWithBg,
      Placeholder.configure({ placeholder: 'Digite aqui…' }),
      CharacterCount, PageBreak, SearchHighlight, CommentMark,
      Pagination.configure({ getLayout: () => layoutRef.current, onPages: setPageCount }),
    ],
    content: saved?.content || DEFAULT_CONTENT,
    onFocus: () => setHfEditor(null),
    onUpdate: () => {
      setSaveState('Salvando…');
      status('Salvando…');
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => persistRef.current(), 700);
    },
  });
  const persistRef = useRef(() => {});

  // Salvamento automático no navegador (como o "Todas as alterações foram salvas" do editor online).
  const persist = useCallback(() => {
    if (!editor) return;
    try {
      const toSave = comments.filter((c) => !c.draft);
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ title, starred, page, header, footer, comments: toSave, content: editor.getJSON() }));
      setSaveState('Todas as alterações foram salvas no navegador');
      status('Salvo');
    } catch {
      setSaveState('Não foi possível salvar no navegador (documento grande demais)');
      status('Erro ao salvar');
    }
  }, [editor, title, starred, page, comments, header, footer]);

  persistRef.current = persist;

  // A barra de ferramentas também atua no cabeçalho/rodapé quando um deles tem o foco.
  useEffect(() => {
    if (!hfEditor) return undefined;
    const bump = () => setHfTick((t) => t + 1);
    hfEditor.on('transaction', bump);
    return () => hfEditor.off('transaction', bump);
  }, [hfEditor]);
  useEffect(() => { persist(); }, [editor, title, starred, page, comments, header, footer]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- comentários ----------
  const addComment = () => {
    if (!editor || !editor.isEditable) return;
    const { from, to, empty } = editor.state.selection;
    const quote = editor.state.doc.textBetween(from, to, ' ').trim();
    if (empty || !quote) return;
    const id = newCommentId();
    const oldDraft = comments.find((c) => c.draft);
    // Sem focus(): o foco do editor é aplicado com atraso e roubaria o foco da caixa do comentário.
    let chain = editor.chain();
    if (oldDraft) chain = chain.unsetComment(oldDraft.id);
    chain.setTextSelection({ from, to }).setComment(id).setTextSelection(to).run();
    setComments((cs) => [
      ...cs.filter((c) => !c.draft),
      { id, draft: true, author, createdAt: Date.now(), text: '', quote: quote.slice(0, 200), resolved: false, replies: [] },
    ]);
    setActiveComment(id);
  };

  const updateComment = (id, fn) => setComments((cs) => cs.map((c) => (c.id === id ? fn(c) : c)));
  const commentActions = {
    submitDraft: (id, text) => updateComment(id, (c) => ({ ...c, draft: false, text, createdAt: Date.now() })),
    cancelDraft: (id) => {
      editor.commands.unsetComment(id);
      setComments((cs) => cs.filter((c) => c.id !== id));
      setActiveComment(null);
    },
    edit: (id, text) => updateComment(id, (c) => ({ ...c, text, editedAt: Date.now() })),
    remove: (id) => {
      if (!window.confirm('Excluir este comentário e as respostas?')) return;
      editor.commands.unsetComment(id);
      setComments((cs) => cs.filter((c) => c.id !== id));
      setActiveComment(null);
    },
    resolve: (id, resolved) => {
      updateComment(id, (c) => ({ ...c, resolved }));
      if (resolved) setActiveComment(null);
    },
    reply: (id, text) => updateComment(id, (c) => ({
      ...c, replies: [...c.replies, { id: newCommentId(), author, createdAt: Date.now(), text }],
    })),
    editReply: (id, rid, text) => updateComment(id, (c) => ({
      ...c, replies: c.replies.map((r) => (r.id === rid ? { ...r, text, editedAt: Date.now() } : r)),
    })),
    removeReply: (id, rid) => updateComment(id, (c) => ({ ...c, replies: c.replies.filter((r) => r.id !== rid) })),
  };

  const openCommentFromHistory = (id) => {
    const c = comments.find((x) => x.id === id);
    if (c?.resolved) setShowResolved(true);
    setActiveComment(id);
    const a = commentAnchors(editor.state.doc)[id];
    if (a) {
      editor.chain().focus().setTextSelection(a.from).run();
      const dom = editor.view.domAtPos(a.from).node;
      (dom.nodeType === 3 ? dom.parentElement : dom)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  };

  // O comentário ativo acompanha o cursor, como no editor online.
  useEffect(() => {
    if (!editor) return undefined;
    const onSel = () => {
      const visibleIds = new Set(comments.filter((c) => !c.resolved || showResolved).map((c) => c.id));
      const ids = commentIdsAt(editor.state).filter((id) => visibleIds.has(id));
      const draft = comments.find((c) => c.draft);
      setActiveComment(ids.length ? ids[ids.length - 1] : draft ? draft.id : null);
    };
    editor.on('selectionUpdate', onSel);
    return () => editor.off('selectionUpdate', onSel);
  }, [editor, comments, showResolved]);

  useEffect(() => {
    const onResize = () => setResizeTick((t) => t + 1);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const changeAuthor = () => {
    const name = window.prompt('Seu nome nos comentários:', author);
    if (name && name.trim()) {
      const n = name.trim().slice(0, 60);
      localStorage.setItem(AUTHOR_KEY, n);
      // Comentários e respostas já escritos com o nome antigo passam para o novo.
      setComments((cs) => cs.map((c) => ({
        ...c,
        author: c.author === author ? n : c.author,
        replies: c.replies.map((r) => (r.author === author ? { ...r, author: n } : r)),
      })));
      setAuthor(n);
    }
  };

  useEffect(() => { editor?.setEditable(editable); }, [editor, editable]);
  useEffect(() => { editor?.view.dom.setAttribute('spellcheck', String(spellcheck)); }, [editor, spellcheck]);

  // Pintar formatação: aplica as marcas copiadas quando o usuário termina de selecionar.
  useEffect(() => {
    if (!editor || !painter) return undefined;
    const dom = editor.view.dom;
    const onUp = () => setTimeout(() => {
      if (editor.state.selection.empty) return;
      let chain = editor.chain().focus().clearFormatting();
      painter.filter((m) => m.type.name !== 'comment').forEach((m) => { chain = chain.setMark(m.type.name, m.attrs); });
      chain.run();
      setPainter(null);
    });
    dom.classList.add('painting');
    dom.addEventListener('mouseup', onUp);
    return () => { dom.classList.remove('painting'); dom.removeEventListener('mouseup', onUp); };
  }, [editor, painter]);

  // ---------- arquivos ----------
  const download = async (kind) => {
    if (!editor) return;
    const name = safeName(title);
    if (kind === 'docx') {
      saveAs(await tiptapToDocx(editor.getJSON(), page, comments.filter((c) => !c.draft), { header, footer }), `${name}.docx`);
    } else if (kind === 'mdoc') {
      const payload = { type: 'mdoc', schemaVersion: 4, title, page, header, footer, comments: comments.filter((c) => !c.draft), content: editor.getJSON() };
      saveAs(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), `${name}.mdoc`);
    } else if (kind === 'html') {
      const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${name}</title></head><body>${editor.getHTML()}</body></html>`;
      saveAs(new Blob([html], { type: 'text/html;charset=utf-8' }), `${name}.html`);
    } else if (kind === 'txt') {
      saveAs(new Blob([editor.getText({ blockSeparator: '\n\n' })], { type: 'text/plain;charset=utf-8' }), `${name}.txt`);
    }
    status(`Exportado .${kind}`);
  };

  // Imprime as folhas exatamente como na tela: sem intervalo entre elas, cada folha vira uma página.
  const print = async () => {
    const old = document.title;
    document.title = safeName(title); // vira o nome sugerido do PDF
    const d = pageDims(page);
    const style = document.createElement('style');
    style.textContent = `@page { size: ${d.wMm}mm ${d.hMm}mm; margin: 0; }`;
    document.head.appendChild(style);
    setPrinting(true);
    await new Promise((r) => setTimeout(r, 350)); // tempo para repaginar sem o intervalo
    window.print();
    setPrinting(false);
    style.remove();
    document.title = old;
  };

  const openFile = async (file) => {
    if (!file || !editor) return;
    setFilePath(null);
    const ext = file.name.split('.').pop().toLowerCase();
    try {
      setComments([]);
      setActiveComment(null);
      setHeader(null);
      setFooter(null);
      if (ext === 'docx') {
        const result = await importDocx(await file.arrayBuffer());
        editor.commands.setContent(result.content, true);
        setPage(result.page);
        setHeader(result.header);
        setFooter(result.footer);
        setComments(result.comments.filter((c) => result.content && JSON.stringify(result.content).includes(`"commentId":"${c.id}"`)));
      } else if (ext === 'mdoc') {
        const data = JSON.parse(await file.text());
        editor.commands.setContent(data.content, true);
        if (data.page) setPage(data.page);
        setComments(data.comments || []);
        setHeader(data.header || null);
        setFooter(data.footer || null);
      } else if (ext === 'html' || ext === 'htm') {
        const doc = new DOMParser().parseFromString(await file.text(), 'text/html');
        doc.querySelectorAll('script,style,iframe,object,embed').forEach((n) => n.remove());
        editor.commands.setContent(doc.body.innerHTML, true);
      } else {
        const text = await file.text();
        editor.commands.setContent({
          type: 'doc',
          content: text.split(/\r?\n/).map((l) => ({ type: 'paragraph', content: l ? [{ type: 'text', text: l }] : [] })),
        }, true);
      }
      setTitle(file.name.replace(/\.[^.]+$/, ''));
      status(`Aberto ${file.name}`);
    } catch (e) {
      console.error(e);
      status(`Erro ao abrir ${file.name}`);
    } finally {
      if (openRef.current) openRef.current.value = '';
    }
  };

  const openedInitialRef = useRef(false);
  useEffect(() => {
    if (!editor || !initialFile || openedInitialRef.current) return;
    openedInitialRef.current = true;
    (async () => {
      try {
        const buf = await window.gedition.readFile(initialFile);
        const name = String(initialFile).split(/[\\\\/]/).pop() || 'documento';
        const file = new File([buf], name);
        await openFile(file);
        setFilePath(initialFile);
      } catch (e) {
        console.error(e);
        onStatus && onStatus(`Erro ao abrir ${initialFile}`);
      }
    })();
  }, [editor, initialFile]);

  const saveToDisk = async () => {
    if (!editor) return;
    if (!window.gedition || !window.gedition.writeFile) {
      persist();
      await download('docx');
      return;
    }
    const name = safeName(title);
    let target = filePath;
    if (!target) {
      target = await window.gedition.showSaveDialog({
        defaultPath: `${name}.docx`,
        filters: [
          { name: 'Word', extensions: ['docx'] },
          { name: 'gEdition Docs', extensions: ['mdoc'] },
          { name: 'HTML', extensions: ['html'] },
          { name: 'Texto', extensions: ['txt'] },
        ],
      });
      if (!target) return;
    }
    const ext = String(target).split('.').pop().toLowerCase();
    try {
      if (ext === 'docx') {
        const blob = await tiptapToDocx(editor.getJSON(), page, comments.filter((c) => !c.draft), { header, footer });
        await window.gedition.writeFile(target, await blob.arrayBuffer());
      } else if (ext === 'mdoc') {
        const payload = { type: 'mdoc', schemaVersion: 4, title, page, header, footer, comments: comments.filter((c) => !c.draft), content: editor.getJSON() };
        await window.gedition.writeFile(target, JSON.stringify(payload, null, 2));
      } else if (ext === 'html' || ext === 'htm') {
        const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${name}</title></head><body>${editor.getHTML()}</body></html>`;
        await window.gedition.writeFile(target, html);
      } else {
        await window.gedition.writeFile(target, editor.getText({ blockSeparator: '\n\n' }));
      }
      setFilePath(target);
      status('Salvo');
      setSaveState('Salvo no arquivo');
    } catch (e) {
      console.error(e);
      status('Erro ao salvar');
    }
  };

  useEffect(() => { if (registerSave) registerSave(saveToDisk); });

  const newDoc = () => {
    if (!editor) return;
    if (!window.confirm('Criar um documento em branco? O documento atual será substituído (baixe-o antes se quiser guardá-lo).')) return;
    editor.commands.setContent('', true);
    setComments([]);
    setHeader(null);
    setFooter(null);
    setActiveComment(null);
    setTitle('Documento sem título');
    titleRef.current?.select();
  };

  useEffect(() => {
    if (registerDownload) registerDownload(() => download('docx'));
  }); // registra a versão mais recente a cada render

  // ---------- atalhos ----------
  useEffect(() => {
    if (!editor) return undefined;
    const onKey = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      const run = (fn) => { e.preventDefault(); e.stopPropagation(); fn(); };
      if (!e.shiftKey && !e.altKey && (k === 'f' || k === 'h')) run(() => setFindOpen(true));
      else if (!e.shiftKey && k === 'p') run(print);
      else if (!e.shiftKey && k === 'k') run(() => setDialog('link'));
      else if (!e.shiftKey && k === 's') run(persist);
      else if (!e.shiftKey && k === 'o') run(() => openRef.current?.click());
      else if (e.shiftKey && k === 'c') run(() => setDialog('words'));
      else if (k === '\\') run(() => editor.chain().focus().clearFormatting().run());
      else if (e.altKey && !e.shiftKey && e.code === 'KeyM') run(addComment);
      else if (e.altKey && /^[0-4]$/.test(e.key)) {
        run(() => (e.key === '0' ? editor.chain().focus().setParagraph().run() : editor.chain().focus().setHeading({ level: Number(e.key) }).run()));
      } else if (e.shiftKey && (e.code === 'Digit9')) run(() => editor.chain().focus().toggleTaskList().run());
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [editor, persist, title, comments, author]);

  if (!editor) return <div className="gd-loading">Carregando editor…</div>;

  const chain = () => editor.chain().focus();
  const inTable = editor.isActive('table');
  const size = pageDims(page);
  const mpx = {
    top: cmToPx(page.margins.top), right: cmToPx(page.margins.right),
    bottom: cmToPx(page.margins.bottom), left: cmToPx(page.margins.left),
  };
  const toolbarEditor = hfEditor && !hfEditor.isDestroyed ? hfEditor : editor;
  const emptyDoc = { type: 'doc', content: [{ type: 'paragraph' }] };
  const addHeader = () => { setHeader((h) => h || emptyDoc); setHfFocus('header'); };
  const addFooter = () => { setFooter((f) => f || emptyDoc); setHfFocus('footer'); };
  const hfHtml = {
    header: header && pageCount > 1 ? hfToHtml(header) : '',
    footer: footer && pageCount > 1 ? hfToHtml(footer) : '',
  };
  const gap = printing ? 0 : PAGE_GAP;
  const pitch = size.h + gap;
  const contentH = Math.max(40, size.h - mpx.top - mpx.bottom);
  layoutRef.current = { contentH, pitch };
  const setMargin = (side, cm) => setPage({ ...page, margins: { ...page.margins, [side]: cm } });
  // Recuo do parágrafo atual (no editor com foco) para o marcador da régua.
  const paraAttrs = toolbarEditor.isActive('heading') ? toolbarEditor.getAttributes('heading') : toolbarEditor.getAttributes('paragraph');
  const indentPx = (Number(paraAttrs.indent) || 0) * 48;
  const setIndentPx = (px) => {
    const indent = Math.round((px / 48) * 100) / 100;
    toolbarEditor.chain().focus().updateAttributes('paragraph', { indent }).updateAttributes('heading', { indent }).run();
  };
  const hfSlot = (kind, k) => (kind === 'header'
    ? { top: k * pitch + HF_DISTANCE_PX, height: Math.max(0, mpx.top - HF_DISTANCE_PX) }
    : { top: k * pitch + size.h - mpx.bottom, height: Math.max(0, mpx.bottom - HF_DISTANCE_PX) });

  const menus = [
    {
      label: 'Arquivo',
      items: [
        { label: 'Início', icon: Home, onClick: () => onHome && onHome() },
        '-',
        { label: 'Novo documento', icon: FilePlus, onClick: newDoc },
        { label: 'Abrir', icon: FolderOpen, shortcut: 'Ctrl+O', onClick: () => openRef.current?.click() },
        { label: 'Salvar', icon: Save, shortcut: 'Ctrl+S', onClick: saveToDisk },
        '-',
        {
          label: 'Fazer download', icon: Download, submenu: [
            { label: 'Microsoft Word (.docx)', onClick: () => download('docx') },
            { label: 'Documento PDF (.pdf) — via impressão', onClick: print },
            { label: 'Página da Web (.html)', onClick: () => download('html') },
            { label: 'Texto simples (.txt)', onClick: () => download('txt') },
            { label: 'gEdition Docs (.mdoc)', onClick: () => download('mdoc') },
          ],
        },
        { label: 'Renomear', icon: Pencil, onClick: () => { titleRef.current?.focus(); titleRef.current?.select(); } },
        '-',
        { label: 'Configuração da página', icon: FileCog, onClick: () => setDialog('page') },
        { label: 'Imprimir', icon: Printer, shortcut: 'Ctrl+P', onClick: print },
      ],
    },
    {
      label: 'Editar',
      items: [
        { label: 'Desfazer', icon: Undo2, shortcut: 'Ctrl+Z', disabled: !editor.can().undo(), onClick: () => chain().undo().run() },
        { label: 'Refazer', icon: Redo2, shortcut: 'Ctrl+Y', disabled: !editor.can().redo(), onClick: () => chain().redo().run() },
        '-',
        { label: 'Recortar', icon: Scissors, shortcut: 'Ctrl+X', disabled: editor.state.selection.empty, onClick: () => { editor.view.focus(); document.execCommand('cut'); } },
        { label: 'Copiar', icon: Copy, shortcut: 'Ctrl+C', disabled: editor.state.selection.empty, onClick: () => { editor.view.focus(); document.execCommand('copy'); } },
        '-',
        { label: 'Selecionar tudo', shortcut: 'Ctrl+A', onClick: () => chain().selectAll().run() },
        { label: 'Excluir', disabled: editor.state.selection.empty, onClick: () => chain().deleteSelection().run() },
        '-',
        { label: 'Localizar e substituir', icon: Search, shortcut: 'Ctrl+H', onClick: () => setFindOpen(true) },
      ],
    },
    {
      label: 'Ver',
      items: [
        { label: 'Modo: Edição', icon: Pencil, checked: editable, onClick: () => setEditable(true) },
        { label: 'Modo: Visualização', icon: Eye, checked: !editable, onClick: () => setEditable(false) },
        '-',
        { label: 'Mostrar contorno do documento', checked: showOutline, onClick: () => setShowOutline(!showOutline) },
        { label: 'Mostrar contagem de palavras', checked: liveCount, onClick: () => setLiveCount(!liveCount) },
        { label: 'Mostrar comentários resolvidos', checked: showResolved, onClick: () => setShowResolved(!showResolved) },
        { label: 'Histórico de comentários', icon: MessageSquareText, onClick: () => setHistoryOpen(true) },
        '-',
        { label: 'Tela cheia', icon: Maximize, onClick: () => wrapRef.current?.requestFullscreen?.() },
      ],
    },
    {
      label: 'Inserir',
      items: [
        { label: 'Imagem', icon: ImageIcon, onClick: () => setDialog('image') },
        {
          label: 'Tabela', icon: TableIcon, submenu: [{
            render: (close) => (
              <TableGridPicker onPick={(rows, cols) => { close(); chain().insertTable({ rows, cols, withHeaderRow: false }).run(); }} />
            ),
          }],
        },
        '-',
        { label: 'Link', icon: LinkIcon, shortcut: 'Ctrl+K', onClick: () => setDialog('link') },
        { label: 'Comentário', icon: MessageSquarePlus, shortcut: 'Ctrl+Alt+M', disabled: editor.state.selection.empty, onClick: addComment },
        { label: 'Linha horizontal', icon: Minus, onClick: () => chain().setHorizontalRule().run() },
        { label: 'Quebra de página', shortcut: 'Ctrl+Enter', onClick: () => chain().setPageBreak().run() },
        {
          label: 'Cabeçalhos e rodapés', submenu: [
            { label: 'Cabeçalho', checked: !!header, onClick: addHeader },
            { label: 'Rodapé', checked: !!footer, onClick: addFooter },
            { label: 'Número da página no rodapé', onClick: () => {
              setFooter((f) => {
                const base = f || emptyDoc;
                const content = [...(base.content || [])];
                const last = content[content.length - 1] || { type: 'paragraph' };
                content[content.length - 1] = {
                  ...last, attrs: { ...(last.attrs || {}), textAlign: 'right' },
                  content: [...(last.content || []), { type: 'text', text: 'Página ' }, { type: 'pageNumber' }],
                };
                return { type: 'doc', content };
              });
            } },
          ],
        },
        { label: 'Data de hoje', icon: Calendar, onClick: () => chain().insertContent(new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })).run() },
        { label: 'Caracteres especiais', icon: Omega, onClick: () => setDialog('special') },
      ],
    },
    {
      label: 'Formatar',
      items: [
        {
          label: 'Texto', submenu: [
            { label: 'Negrito', icon: Bold, shortcut: 'Ctrl+B', checked: editor.isActive('bold'), onClick: () => chain().toggleBold().run() },
            { label: 'Itálico', icon: Italic, shortcut: 'Ctrl+I', checked: editor.isActive('italic'), onClick: () => chain().toggleItalic().run() },
            { label: 'Sublinhado', icon: UnderlineIcon, shortcut: 'Ctrl+U', checked: editor.isActive('underline'), onClick: () => chain().toggleUnderline().run() },
            { label: 'Tachado', icon: Strikethrough, shortcut: 'Alt+Shift+5', checked: editor.isActive('strike'), onClick: () => chain().toggleStrike().run() },
            { label: 'Sobrescrito', icon: SupIcon, shortcut: 'Ctrl+.', checked: editor.isActive('superscript'), onClick: () => chain().toggleSuperscript().run() },
            { label: 'Subscrito', icon: SubIcon, shortcut: 'Ctrl+,', checked: editor.isActive('subscript'), onClick: () => chain().toggleSubscript().run() },
            '-',
            { label: 'Código', checked: editor.isActive('code'), onClick: () => chain().toggleCode().run() },
          ],
        },
        {
          label: 'Estilos de parágrafo', submenu: STYLES.map((s) => ({
            label: s.label,
            shortcut: `Ctrl+Alt+${s.level}`,
            checked: s.level ? editor.isActive('heading', { level: s.level }) : editor.isActive('paragraph'),
            onClick: () => (s.level ? chain().setHeading({ level: s.level }).run() : chain().setParagraph().run()),
          })),
        },
        {
          label: 'Alinhar e recuar', submenu: [
            { label: 'À esquerda', shortcut: 'Ctrl+Shift+L', onClick: () => chain().setTextAlign('left').run() },
            { label: 'Centralizar', shortcut: 'Ctrl+Shift+E', onClick: () => chain().setTextAlign('center').run() },
            { label: 'À direita', shortcut: 'Ctrl+Shift+R', onClick: () => chain().setTextAlign('right').run() },
            { label: 'Justificado', shortcut: 'Ctrl+Shift+J', onClick: () => chain().setTextAlign('justify').run() },
            '-',
            { label: 'Aumentar recuo', shortcut: 'Tab', onClick: () => chain().indent().run() },
            { label: 'Diminuir recuo', shortcut: 'Shift+Tab', onClick: () => chain().outdent().run() },
          ],
        },
        {
          label: 'Espaçamento entre linhas', submenu: LINE_HEIGHTS.map((l) => ({
            label: l.label, onClick: () => chain().setLineHeight(l.value).run(),
          })),
        },
        {
          label: 'Marcadores e numeração', submenu: [
            { label: 'Lista com marcadores', shortcut: 'Ctrl+Shift+8', checked: editor.isActive('bulletList'), onClick: () => chain().toggleBulletList().run() },
            { label: 'Lista numerada', shortcut: 'Ctrl+Shift+7', checked: editor.isActive('orderedList'), onClick: () => chain().toggleOrderedList().run() },
            { label: 'Lista de verificação', shortcut: 'Ctrl+Shift+9', checked: editor.isActive('taskList'), onClick: () => chain().toggleTaskList().run() },
          ],
        },
        {
          label: 'Tabela', disabled: !inTable, submenu: [
            { label: 'Inserir linha acima', onClick: () => chain().addRowBefore().run() },
            { label: 'Inserir linha abaixo', onClick: () => chain().addRowAfter().run() },
            { label: 'Inserir coluna à esquerda', onClick: () => chain().addColumnBefore().run() },
            { label: 'Inserir coluna à direita', onClick: () => chain().addColumnAfter().run() },
            '-',
            { label: 'Excluir linha', onClick: () => chain().deleteRow().run() },
            { label: 'Excluir coluna', onClick: () => chain().deleteColumn().run() },
            { label: 'Excluir tabela', onClick: () => chain().deleteTable().run() },
            '-',
            { label: 'Mesclar células', disabled: !editor.can().mergeCells(), onClick: () => chain().mergeCells().run() },
            { label: 'Cancelar mesclagem', disabled: !editor.can().splitCell(), onClick: () => chain().splitCell().run() },
            { label: 'Linha de cabeçalho', onClick: () => chain().toggleHeaderRow().run() },
          ],
        },
        '-',
        { label: 'Limpar formatação', icon: RemoveFormatting, shortcut: 'Ctrl+\\', onClick: () => chain().clearFormatting().setLineHeight(null).run() },
      ],
    },
    {
      label: 'Ferramentas',
      items: [
        { label: 'Contagem de palavras', icon: Sigma, shortcut: 'Ctrl+Shift+C', onClick: () => setDialog('words') },
        { label: 'Verificação ortográfica', icon: SpellCheck, checked: spellcheck, onClick: () => setSpellcheck(!spellcheck) },
        { label: `Seu nome nos comentários: ${author}`, icon: UserRound, onClick: changeAuthor },
      ],
    },
    {
      label: 'Ajuda',
      items: [{ label: 'Atalhos do teclado', icon: Keyboard, onClick: () => setDialog('shortcuts') }],
    },
  ];

  const openCount = comments.filter((c) => !c.draft && !c.resolved).length;
  // Destaque mais forte no comentário ativo; comentários resolvidos ficam sem destaque (a menos que exibidos).
  const commentCss = [
    ...comments.filter((c) => c.resolved && !showResolved).map((c) => `.gd-page .comment-mark[data-comment-id="${c.id}"]{background:none;border-bottom:none}`),
    activeComment ? `.gd-page .comment-mark[data-comment-id="${activeComment}"]{background:#fcc934;border-bottom-color:#f29900}` : '',
  ].join('\n');
  const live = liveCount ? wordStats(editor.state.doc.textBetween(0, editor.state.doc.content.size, '\n', ' ')) : null;

  return (
    <div className="gdocs" ref={wrapRef}>
      <header className="gd-header">
        <div className="gd-doc-icon"><FileText size={26} /></div>
        <div className="gd-header-main">
          <div className="gd-title-row">
            <input
              ref={titleRef} className="gd-title" value={title} spellCheck={false}
              style={{ width: `${Math.max(8, title.length + 1)}ch` }}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => { if (!title.trim()) setTitle('Documento sem título'); }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.currentTarget.blur(); editor.commands.focus(); } }}
            />
            <button className={`gd-icon-btn${starred ? ' starred' : ''}`} title={starred ? 'Remover estrela' : 'Marcar com estrela'} onClick={() => setStarred(!starred)}>
              <Star size={18} fill={starred ? 'currentColor' : 'none'} />
            </button>
            <span className="gd-save-state">{saveState}</span>
          </div>
          <MenuBar menus={menus} />
        </div>
        <button className="gd-header-btn" title="Histórico de comentários" onClick={() => setHistoryOpen(!historyOpen)}>
          <MessageSquareText size={20} />
          {openCount > 0 && <span className="gd-badge">{openCount}</span>}
        </button>
        <input ref={openRef} type="file" hidden accept=".docx,.mdoc,.html,.htm,.txt,.md" onChange={(e) => openFile(e.target.files?.[0])} />
      </header>

      <Toolbar
        editor={toolbarEditor} zoom={zoom} setZoom={setZoom}
        spellcheck={spellcheck} setSpellcheck={setSpellcheck}
        painter={painter} setPainter={setPainter}
        onLink={() => setDialog('link')} onImage={() => setDialog('image')}
        onPrint={print} onFind={() => setFindOpen(true)}
        onComment={addComment}
      />

      <div className="gd-body">
        {showOutline && <Outline editor={editor} onClose={() => setShowOutline(false)} />}
        <div className="gd-canvas">
          <div className="gd-doc-row">
          <div className="gd-page-wrap" ref={pageWrapRef}>
          {!printing && (
            <div className="gd-ruler-h-wrap" style={{ zoom: zoom / 100 }}>
              <HorizontalRuler
                width={size.w} margins={mpx} setMargin={setMargin}
                indent={indentPx} setIndent={setIndentPx} scale={zoom / 100}
              />
            </div>
          )}
          <div
            className={`gd-page${printing ? ' printing' : ''}`}
            style={{ zoom: printing ? 1 : zoom / 100, width: size.w, height: pageCount * pitch - gap - (printing ? 1 : 0) }}
          >
            {!printing && (
              <VerticalRuler pages={pageCount} pitch={pitch} height={size.h} margins={mpx} setMargin={setMargin} scale={zoom / 100} />
            )}
            {Array.from({ length: pageCount }, (_, k) => (
              <div key={k} className="gd-sheet" style={{ top: k * pitch, height: size.h }} />
            ))}
            <div className="gd-flow" style={{ padding: `${mpx.top}px ${mpx.right}px 0 ${mpx.left}px` }}>
              <div className="gd-page-body" style={{ '--content-h': `${contentH}px` }}><EditorContent editor={editor} /></div>
            </div>
            {/* Cabeçalho e rodapé: editáveis na 1ª página, repetidos (só leitura) nas demais. */}
            <div className="gd-hf-layer">
              {['header', 'footer'].map((kind) => {
                const doc = kind === 'header' ? header : footer;
                const set = kind === 'header' ? setHeader : setFooter;
                const add = kind === 'header' ? addHeader : addFooter;
                const style = { left: mpx.left, right: mpx.right };
                return Array.from({ length: pageCount }, (_, k) => {
                  const slot = { ...style, ...hfSlot(kind, k), '--pn': `"${k + 1}"` };
                  if (!doc) {
                    return <div key={kind + k} className={`gd-hf-slot gd-hf-empty ${kind}`} style={slot} title={`Clique duas vezes para adicionar ${kind === 'header' ? 'um cabeçalho' : 'um rodapé'}`} onDoubleClick={add} />;
                  }
                  if (k === 0) {
                    return (
                      <div key={kind + k} className={`gd-hf-slot ${kind}`} style={slot}>
                        <HeaderFooterEditor
                          kind={kind} content={doc} onChange={set} onFocusEditor={setHfEditor}
                          onRemove={() => { set(null); setHfEditor(null); }} autoFocus={hfFocus === kind}
                        />
                      </div>
                    );
                  }
                  return (
                    <div
                      key={kind + k} className={`gd-hf-slot gd-hf-clone ${kind}`} style={slot}
                      title="Clique duas vezes para editar (vale para todas as páginas)"
                      onDoubleClick={() => { setHfFocus(null); setTimeout(() => setHfFocus(kind), 0); }}
                      dangerouslySetInnerHTML={{ __html: hfHtml[kind] }}
                    />
                  );
                });
              })}
            </div>
          </div>
                    <AddCommentFloat editor={editor} wrapRef={pageWrapRef} onAdd={addComment} />
          </div>
          <CommentsColumn
            editor={editor} comments={comments} activeId={activeComment} setActiveId={setActiveComment}
            author={author} actions={commentActions} showResolved={showResolved} tick={zoom}
          />
          </div>
        </div>
        {historyOpen && (
          <CommentsHistory
            comments={comments} editor={editor} actions={commentActions}
            onClose={() => setHistoryOpen(false)} onOpen={openCommentFromHistory}
          />
        )}
      </div>
      <style>{commentCss}</style>

      {live && (
        <div className="gd-live-count" onClick={() => setDialog('words')}>{live.words} palavras</div>
      )}

      <BubbleMenu
        editor={editor}
        tippyOptions={{ duration: 100, placement: 'bottom-start' }}
        shouldShow={({ editor: ed }) => ed.isEditable && (ed.isActive('link') || ed.isActive('image'))}
      >
        {editor.isActive('image') ? (
          <div className="gd-bubble">
            {['25%', '50%', '75%', '100%'].map((w) => (
              <button key={w} className={editor.getAttributes('image').width === w ? 'active' : ''} onClick={() => chain().updateAttributes('image', { width: w }).run()}>{w}</button>
            ))}
            <button onClick={() => chain().updateAttributes('image', { width: null }).run()}>Original</button>
            <button onClick={() => chain().deleteSelection().run()} title="Remover imagem"><Trash2 size={16} /></button>
          </div>
        ) : (
          <div className="gd-bubble">
            <a href={editor.getAttributes('link').href} target="_blank" rel="noopener noreferrer" className="gd-bubble-link">
              <ExternalLink size={14} /> {editor.getAttributes('link').href}
            </a>
            <button onClick={() => setDialog('link')} title="Editar link"><Pencil size={16} /></button>
            <button onClick={() => chain().extendMarkRange('link').unsetLink().run()} title="Remover link"><X size={16} /></button>
          </div>
        )}
      </BubbleMenu>

      {findOpen && <FindReplace editor={editor} onClose={() => { setFindOpen(false); editor.commands.focus(); }} />}
      {dialog === 'link' && <LinkDialog editor={editor} onClose={() => setDialog(null)} />}
      {dialog === 'image' && <ImageDialog editor={editor} onClose={() => setDialog(null)} />}
      {dialog === 'words' && <WordCount editor={editor} onClose={() => setDialog(null)} live={liveCount} setLive={setLiveCount} />}
      {dialog === 'page' && <PageSetup page={page} setPage={setPage} onClose={() => setDialog(null)} />}
      {dialog === 'special' && (
        <Modal title="Caracteres especiais" onClose={() => setDialog(null)}>
          <div className="gd-special">
            {SPECIAL_CHARS.map((ch) => (
              <button key={ch} onClick={() => chain().insertContent(ch).run()} title={`Inserir ${ch}`}>{ch}</button>
            ))}
          </div>
        </Modal>
      )}
      {dialog === 'shortcuts' && (
        <Modal title="Atalhos do teclado" onClose={() => setDialog(null)} width={520}>
          <table className="gd-stats">
            <tbody>{SHORTCUTS.map(([a, b]) => <tr key={a}><td>{a}</td><td><kbd>{b}</kbd></td></tr>)}</tbody>
          </table>
        </Modal>
      )}
    </div>
  );
}
