// gEdition Docs: editor de texto portado do gEdition (DocsEditor) para o núcleo do Escritório.
// Carregar e salvar ficam com o Drive (useOfficeDocument); aqui só há o editor, a importação
// de arquivos do computador e as exportações (Word, PDF, HTML e texto).
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useEditor, EditorContent, BubbleMenu } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Table from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableHeader from "@tiptap/extension-table-header";
import TableCell from "@tiptap/extension-table-cell";
import Underline from "@tiptap/extension-underline";
import TextStyle from "@tiptap/extension-text-style";
import Color from "@tiptap/extension-color";
import Highlight from "@tiptap/extension-highlight";
import FontFamily from "@tiptap/extension-font-family";
import TextAlign from "@tiptap/extension-text-align";
import LinkExt from "@tiptap/extension-link";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Placeholder from "@tiptap/extension-placeholder";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import CharacterCount from "@tiptap/extension-character-count";
import { generateHTML } from "@tiptap/core";
import { saveAs } from "file-saver";
import {
  Undo2,
  Redo2,
  Scissors,
  Copy,
  Search,
  Printer,
  Download,
  FolderOpen,
  Pencil,
  Eye,
  Image as ImageIcon,
  Table as TableIcon,
  Link as LinkIcon,
  Minus,
  Calendar,
  Omega,
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Superscript as SupIcon,
  Subscript as SubIcon,
  RemoveFormatting,
  X,
  ExternalLink,
  Trash2,
  Keyboard,
  Maximize,
  FileCog,
  SpellCheck,
  Sigma,
  MessageSquarePlus,
  MessageSquareText,
  Upload,
  Camera,
  WandSparkles,
  ClipboardPaste,
  ClipboardType,
  SmilePlus,
  RotateCw,
  Type,
} from "lucide-react";
import { appNotify } from "../desktop/notify.js";
import {
  FontSize,
  ParagraphFormat,
  PageBreak,
  SearchHighlight,
  CommentMark,
  commentIdsAt,
  commentAnchors,
  PageNumber,
  cellBackground,
} from "./extensions.js";
import {
  PAPER_GROUPS,
  PAPER_SIZES,
  paperLabel,
  normPage,
  pageDims,
  cmToPx,
} from "./pageSizes.js";
import { Pagination } from "./pagination.js";
import { WrapText } from "./wrapText.js";
import {
  sideChanges,
  sideEntries,
} from "./sideState.logic.js";
import { HorizontalRuler, VerticalRuler } from "./Ruler.jsx";
import {
  CommentsColumn,
  AddCommentFloat,
  CommentsHistory,
  newCommentId,
} from "./Comments.jsx";
import MenuBar, { ContextMenu, TableGridPicker } from "./MenuBar.jsx";
import Toolbar, { STYLES, LINE_HEIGHTS } from "./Toolbar.jsx";
import FindReplace from "./FindReplace.jsx";
import Modal from "./Modal.jsx";
import {
  DocsImage,
  imageElementAt,
  imagePosOf,
  selectedImage,
  setImageAttrs,
} from "./docsImage.js";
import {
  alignImage,
  changeBorder,
  changeMode,
  imageAlign,
  layoutMode,
} from "./docsImage.logic.js";
import { prepareImage } from "./imageFile.js";
import { useImageDrop } from "./useImageDrop.js";
import {
  CameraDialog,
  ImageBar,
  ImageEditDialog,
  ImageUrlDialog,
  REACTIONS,
} from "./ImageTools.jsx";
import { pasteFromClipboard } from "./docsClipboard.js";
import {
  buildDocsPayload,
  docsBaseName,
  readDocsContent,
} from "./docsDocument.logic.js";
import "./docs.css";

const HF_DISTANCE_PX = 48; // distância do cabeçalho/rodapé até a borda (0,5 pol, padrão do Word)
const PAGE_GAP = 16; // intervalo cinza entre as folhas na tela
const IMPORT_ACCEPT = ".docx,.mdoc,.html,.htm,.txt,.md";
const MARGIN_PRESETS = [
  ["Normal", { top: 2.54, right: 2.54, bottom: 2.54, left: 2.54 }],
  ["ABNT", { top: 3, right: 2, bottom: 2, left: 3 }],
  ["Estreita", { top: 1.27, right: 1.27, bottom: 1.27, left: 1.27 }],
  ["Larga", { top: 2.54, right: 5.08, bottom: 2.54, left: 5.08 }],
];
const SPECIAL_CHARS =
  "©®™§¶†‡•…–—«»“”‘’€£¥¢°±×÷≠≈≤≥∞√∑∏πΩαβγδεθλµσφ←→↑↓↔⇒✓✗★☆♥♦♣♠☐☑½¼¾¹²³".split(
    ""
  );

// Células de tabela com cor de fundo (sombreamento vindo do Word).
const CellWithBg = TableCell.extend({
  addAttributes() {
    return { ...this.parent?.(), ...cellBackground };
  },
});
const HeaderWithBg = TableHeader.extend({
  addAttributes() {
    return { ...this.parent?.(), ...cellBackground };
  },
});

const textExtensions = () => [
  Underline,
  TextStyle,
  Color,
  FontFamily,
  FontSize,
  Subscript,
  Superscript,
  Highlight.configure({ multicolor: true }),
  TextAlign.configure({ types: ["heading", "paragraph"] }),
  ParagraphFormat,
  LinkExt.configure({
    openOnClick: false,
    autolink: true,
    defaultProtocol: "https",
  }),
  DocsImage.configure({ allowBase64: true }),
  PageNumber,
];

// Cabeçalho/rodapé: um editor pequeno próprio. Fica esmaecido até receber o foco.
const hfExtensions = () => [
  StarterKit,
  ...textExtensions(),
  TaskList,
  TaskItem,
];
const hfCache = new WeakMap();
function hfToHtml(doc) {
  if (!hfCache.has(doc)) {
    try {
      hfCache.set(
        doc,
        `<div class="ProseMirror">${generateHTML(doc, hfExtensions())}</div>`
      );
    } catch {
      hfCache.set(doc, "");
    }
  }
  return hfCache.get(doc);
}

function HeaderFooterEditor({
  kind,
  content,
  onChange,
  onFocusEditor,
  onRemove,
  minHeight,
  autoFocus,
  readOnly,
}) {
  const ed = useEditor({
    extensions: [
      StarterKit,
      ...textExtensions(),
      TaskList,
      TaskItem.configure({ nested: true }),
    ],
    content,
    editable: !readOnly,
    onUpdate: ({ editor }) => onChange(editor.getJSON()),
    onFocus: ({ editor }) => onFocusEditor(editor),
  });
  useEffect(() => {
    if (
      ed &&
      content &&
      JSON.stringify(content) !== JSON.stringify(ed.getJSON())
    )
      ed.commands.setContent(content, false);
  }, [ed, content]);
  useEffect(() => {
    if (ed && autoFocus) ed.commands.focus("end");
  }, [ed, autoFocus]);
  useEffect(() => {
    if (ed && autoFocus)
      ed.view.dom
        .closest(".gd-hf-slot")
        ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [ed, autoFocus]);
  if (!ed) return null;
  return (
    <div className={`gd-hf gd-hf-${kind}`} style={{ minHeight }}>
      <EditorContent editor={ed} />
      {!readOnly && (
        <div className="gd-hf-bar" onMouseDown={(e) => e.preventDefault()}>
          <span>{kind === "header" ? "Cabeçalho" : "Rodapé"}</span>
          <button
            type="button"
            onClick={() => ed.chain().focus().insertPageNumber().run()}
          >
            Inserir nº da página
          </button>
          <button type="button" onClick={onRemove}>
            Remover {kind === "header" ? "cabeçalho" : "rodapé"}
          </button>
        </div>
      )}
    </div>
  );
}

// Confirmação no lugar do window.confirm.
function ConfirmDialog({
  title,
  message,
  confirmLabel = "Confirmar",
  danger,
  onConfirm,
  onClose,
}) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="gd-btn" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className={`gd-btn primary${danger ? " danger" : ""}`}
            autoFocus
            onClick={() => {
              onClose();
              onConfirm();
            }}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="gd-confirm-text">{message}</p>
    </Modal>
  );
}

function LinkDialog({ editor, onClose }) {
  const { from, to, empty } = editor.state.selection;
  const [text, setText] = useState(
    empty ? "" : editor.state.doc.textBetween(from, to, " ")
  );
  const [href, setHref] = useState(editor.getAttributes("link").href || "");
  const apply = () => {
    let url = href.trim();
    if (!url) return;
    if (!/^(https?:|mailto:|tel:|#)/i.test(url)) url = `https://${url}`;
    const chain = editor.chain().focus().extendMarkRange("link");
    if (empty || text !== editor.state.doc.textBetween(from, to, " ")) {
      chain
        .insertContent({
          type: "text",
          text: text || url,
          marks: [{ type: "link", attrs: { href: url } }],
        })
        .run();
    } else {
      chain.setLink({ href: url }).run();
    }
    onClose();
  };
  return (
    <Modal
      title="Inserir link"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="gd-btn" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="gd-btn primary"
            onClick={apply}
            disabled={!href.trim()}
          >
            Aplicar
          </button>
        </>
      }
    >
      <label className="gd-field">
        <span>Texto</span>
        <input value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <label className="gd-field">
        <span>Link</span>
        <input
          autoFocus
          value={href}
          placeholder="https://exemplo.com"
          onChange={(e) => setHref(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && apply()}
        />
      </label>
    </Modal>
  );
}

function ImageDialog({ editor, onClose }) {
  const [url, setUrl] = useState("");
  const fileRef = useRef(null);
  const insert = (src) => {
    editor.chain().focus().setImage({ src }).run();
    onClose();
  };
  const upload = async (file) => {
    if (!file) return;
    try {
      insert(await prepareImage(file));
    } catch (err) {
      appNotify.error("Imagem não inserida", err.message);
    }
  };
  return (
    <Modal title="Inserir imagem" onClose={onClose}>
      <button
        type="button"
        className="gd-btn primary gd-block"
        onClick={() => fileRef.current?.click()}
      >
        Fazer upload do computador
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => upload(e.target.files?.[0])}
      />
      <label className="gd-field">
        <span>Ou cole o URL da imagem</span>
        <input
          value={url}
          placeholder="https://…/imagem.png"
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && url && insert(url)}
        />
      </label>
      <div className="gd-dialog-actions">
        <button
          type="button"
          className="gd-btn"
          onClick={() => url && insert(url)}
          disabled={!url}
        >
          Inserir por URL
        </button>
      </div>
    </Modal>
  );
}

function wordStats(text) {
  const words = (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
  return {
    words,
    chars: text.length,
    charsNoSpace: text.replace(/\s/g, "").length,
  };
}

function WordCount({ editor, onClose, live, setLive }) {
  const { from, to, empty } = editor.state.selection;
  const all = wordStats(
    editor.state.doc.textBetween(0, editor.state.doc.content.size, "\n", " ")
  );
  const sel = empty
    ? null
    : wordStats(editor.state.doc.textBetween(from, to, "\n", " "));
  const pages = Math.max(1, Math.ceil(all.words / 500));
  const row = (label, a, b) => (
    <tr>
      <td>{label}</td>
      {sel && <td>{b}</td>}
      <td>{a}</td>
    </tr>
  );
  return (
    <Modal
      title="Contagem de palavras"
      onClose={onClose}
      actions={
        <button type="button" className="gd-btn primary" onClick={onClose}>
          OK
        </button>
      }
    >
      <table className="gd-stats">
        {sel && (
          <thead>
            <tr>
              <th />
              <th>Seleção</th>
              <th>Documento</th>
            </tr>
          </thead>
        )}
        <tbody>
          {row("Páginas (aprox.)", pages, "—")}
          {row("Palavras", all.words, sel?.words)}
          {row("Caracteres", all.chars, sel?.chars)}
          {row("Caracteres sem espaços", all.charsNoSpace, sel?.charsNoSpace)}
        </tbody>
      </table>
      <label className="gd-check">
        <input
          type="checkbox"
          checked={live}
          onChange={(e) => setLive(e.target.checked)}
        />{" "}
        Mostrar contagem de palavras durante a digitação
      </label>
    </Modal>
  );
}

function PageSetup({ page, setPage, onClose }) {
  const [p, setP] = useState(normPage(page));
  const dims = pageDims(p);
  const pick = (size) =>
    setP(
      size === "custom"
        ? {
            ...p,
            size,
            custom: {
              w: Math.round(Math.min(dims.wMm, dims.hMm)),
              h: Math.round(Math.max(dims.wMm, dims.hMm)),
            },
          }
        : { ...p, size, custom: undefined }
    );
  const hint = PAPER_SIZES[p.size]?.hint;
  return (
    <Modal
      title="Configuração da página"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="gd-btn" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="gd-btn primary"
            onClick={() => {
              setPage(p);
              onClose();
            }}
          >
            OK
          </button>
        </>
      }
    >
      <div className="gd-field">
        <span>Orientação</span>
        <div className="gd-orient">
          {[
            ["portrait", "Retrato"],
            ["landscape", "Paisagem"],
          ].map(([k, l]) => (
            <label key={k}>
              <input
                type="radio"
                name="orient"
                checked={p.orientation === k}
                onChange={() => setP({ ...p, orientation: k })}
              />
              <i className={`gd-orient-ico ${k}`} />
              {l}
            </label>
          ))}
        </div>
      </div>
      <label className="gd-field">
        <span>Tamanho do papel</span>
        <select value={p.size} onChange={(e) => pick(e.target.value)}>
          {PAPER_GROUPS.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.sizes.map((sz) => (
                <option key={sz.id} value={sz.id}>
                  {paperLabel(sz)}
                </option>
              ))}
            </optgroup>
          ))}
          <option value="custom">Personalizado…</option>
        </select>
        {hint && <small className="gd-hint">Uso comum: {hint}.</small>}
      </label>
      {p.size === "custom" && (
        <div className="gd-margins">
          {[
            ["w", "Largura (mm)"],
            ["h", "Altura (mm)"],
          ].map(([k, l]) => (
            <label key={k} className="gd-field">
              <span>{l}</span>
              <input
                type="number"
                min={20}
                max={2000}
                step={1}
                value={p.custom[k]}
                onChange={(e) =>
                  setP({
                    ...p,
                    custom: { ...p.custom, [k]: Number(e.target.value) },
                  })
                }
              />
            </label>
          ))}
        </div>
      )}
      <div className="gd-field">
        <span>Margens (cm)</span>
        <div className="gd-chips">
          {MARGIN_PRESETS.map(([l, m]) => (
            <button
              type="button"
              key={l}
              className={`gd-chip${
                JSON.stringify(m) === JSON.stringify(p.margins) ? " on" : ""
              }`}
              onClick={() => setP({ ...p, margins: m })}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="gd-margins">
        {[
          ["top", "Superior"],
          ["bottom", "Inferior"],
          ["left", "Esquerda"],
          ["right", "Direita"],
        ].map(([k, l]) => (
          <label key={k} className="gd-field">
            <span>{l}</span>
            <input
              type="number"
              min={0}
              max={20}
              step={0.1}
              value={Math.round(p.margins[k] * 100) / 100}
              onChange={(e) =>
                setP({
                  ...p,
                  margins: { ...p.margins, [k]: Number(e.target.value) },
                })
              }
            />
          </label>
        ))}
      </div>
    </Modal>
  );
}

const SHORTCUTS = [
  ["Salvar", "Ctrl+S"],
  ["Negrito / Itálico / Sublinhado", "Ctrl+B / Ctrl+I / Ctrl+U"],
  ["Tachado", "Alt+Shift+5"],
  ["Inserir link", "Ctrl+K"],
  ["Adicionar comentário", "Ctrl+Alt+M"],
  ["Enviar comentário / resposta", "Ctrl+Enter"],
  ["Localizar e substituir", "Ctrl+F / Ctrl+H"],
  ["Texto normal / Título 1–4", "Ctrl+Alt+0 / Ctrl+Alt+1…4"],
  [
    "Alinhar esquerda / centro / direita / justificar",
    "Ctrl+Shift+L / E / R / J",
  ],
  ["Lista numerada / marcadores / verificação", "Ctrl+Shift+7 / 8 / 9"],
  ["Aumentar / diminuir recuo", "Tab / Shift+Tab"],
  ["Limpar formatação", "Ctrl+\\"],
  ["Quebra de página", "Ctrl+Enter"],
  ["Contagem de palavras", "Ctrl+Shift+C"],
  ["Imprimir / PDF", "Ctrl+P"],
  ["Abrir arquivo", "Ctrl+O"],
  ["Desfazer / Refazer", "Ctrl+Z / Ctrl+Y"],
];

function Outline({ editor, onClose }) {
  const items = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "heading" && node.textContent.trim())
      items.push({ level: node.attrs.level, text: node.textContent, pos });
    return node.type.name !== "heading";
  });
  // Título da seção onde está o cursor
  const cursor = editor.state.selection.from;
  let activePos = null;
  for (const it of items) if (it.pos <= cursor) activePos = it.pos;
  const jump = (pos) => {
    editor
      .chain()
      .focus()
      .setTextSelection(pos + 1)
      .run();
    const dom = editor.view.nodeDOM(pos);
    dom?.scrollIntoView?.({ block: "start", behavior: "smooth" });
  };
  return (
    <aside className="gd-outline" aria-label="Contorno do documento">
      <div className="gd-outline-head">
        <button
          type="button"
          className="gd-icon-btn"
          title="Fechar o contorno"
          aria-label="Fechar o contorno"
          onClick={onClose}
        >
          <X size={16} />
        </button>
        <strong>Contorno do documento</strong>
      </div>
      <div className="gd-outline-title">Títulos</div>
      {items.length === 0 && (
        <p className="gd-outline-empty">
          Os títulos que você adicionar ao documento aparecerão aqui.
        </p>
      )}
      {items.map((it) => (
        <button
          type="button"
          key={it.pos}
          className={`gd-outline-item l${it.level}${
            it.pos === activePos ? " active" : ""
          }`}
          aria-current={it.pos === activePos ? "location" : undefined}
          onClick={() => jump(it.pos)}
          title={it.text}
        >
          {it.text}
        </button>
      ))}
    </aside>
  );
}

/** Estado salvo fora do texto (página, cabeçalho, rodapé e comentários), para detectar mudança. */

export default function DocsEditor({
  content: rawContent,
  readOnly,
  theme,
  fileName,
  author = "Usuário",
  authorId = null,
  registerSnapshot,
  notifyChange,
  registerCommands,
}) {
  // O conteúdo só vale na montagem; recarregar o arquivo remonta o editor.
  const initial = useMemo(() => readDocsContent(rawContent), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [page, setPageRaw] = useState(() => normPage(initial.page));
  const setPage = (p) => setPageRaw(normPage(p));
  const [header, setHeader] = useState(initial.header);
  const [footer, setFooter] = useState(initial.footer);
  const [hfEditor, setHfEditor] = useState(null); // editor do cabeçalho/rodapé com foco
  const [hfFocus, setHfFocus] = useState(null);
  const [, setHfTick] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [pageCount, setPageCount] = useState(1);
  const [printing, setPrinting] = useState(false);
  const layoutRef = useRef(null); // lido pelo plugin de paginação
  const [spellcheck, setSpellcheck] = useState(true);
  const [painter, setPainter] = useState(null);
  const [ctxMenu, setCtxMenu] = useState(null); // clique direito: { x, y, kind: "image" | "text" }
  const [imageFormat, setImageFormat] = useState(null); // tamanho e posição copiados
  const imageFileRef = useRef(null);
  const [showOutline, setShowOutline] = useState(
    () => window.innerWidth >= 1280
  );
  const [findOpen, setFindOpen] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [liveCount, setLiveCount] = useState(false);
  const [viewMode, setViewMode] = useState(false);
  const [comments, setComments] = useState(initial.comments);
  const [activeComment, setActiveComment] = useState(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showResolved, setShowResolved] = useState(false);
  const [, setResizeTick] = useState(0);
  const openRef = useRef(null);
  const wrapRef = useRef(null);
  const pageWrapRef = useRef(null);
  const me = useMemo(
    () => ({ name: author, id: authorId }),
    [author, authorId]
  );
  const baseName = docsBaseName(fileName);
  const canEdit = !readOnly;
  const notifyRef = useRef(notifyChange);
  notifyRef.current = notifyChange;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        // Marca de onde entra o que está sendo arrastado
        dropcursor: { color: "#0b57d0", width: 2 },
      }),
      ...textExtensions(),
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: true }),
      TableRow,
      HeaderWithBg,
      CellWithBg,
      Placeholder.configure({
        placeholder:
          "Comece a escrever aqui",
      }),
      CharacterCount,
      PageBreak,
      SearchHighlight,
      CommentMark,
      WrapText,
      Pagination.configure({
        getLayout: () => layoutRef.current,
        onPages: setPageCount,
      }),
    ],
    content: initial.content,
    editable: canEdit,
    editorProps: { attributes: { "aria-label": "Conteúdo do documento" } },
    onFocus: () => setHfEditor(null),
    onUpdate: () => notifyRef.current?.(),
  });
  useImageDrop(editor);

  // Página, cabeçalho, rodapé e comentários também contam como alteração.
  const sideState = { page, header, footer, comments };
  const sideRef = useRef(sideState);
  sideRef.current = sideState;
  const sideSeenRef = useRef(null); // o que já foi avisado ou compartilhado
  if (sideSeenRef.current == null) sideSeenRef.current = sideEntries(sideState);
  useEffect(() => {
    const now = sideEntries({ page, header, footer, comments });
    if (!sideChanges(sideSeenRef.current, now).length) return;
    sideSeenRef.current = now;
    notifyRef.current?.();
  }, [page, header, footer, comments]);

  // Conteúdo atual para gravar; sem editor pronto não há o que salvar.
  useEffect(() => {
    registerSnapshot(() => {
      if (!editor || editor.isDestroyed) return null;
      return buildDocsPayload({
        content: editor.getJSON(),
        ...sideRef.current,
      });
    });
    return () => registerSnapshot(null);
  }, [editor, registerSnapshot]);

  // A barra de ferramentas também atua no cabeçalho/rodapé quando um deles tem o foco.
  useEffect(() => {
    if (!hfEditor) return undefined;
    const bump = () => setHfTick((t) => t + 1);
    hfEditor.on("transaction", bump);
    return () => hfEditor.off("transaction", bump);
  }, [hfEditor]);

  // ---------- comentários ----------
  const addComment = () => {
    if (!editor || !editor.isEditable) return;
    const { from, to, empty } = editor.state.selection;
    const image = selectedImage(editor.state);
    const quote = image
      ? "Imagem"
      : editor.state.doc.textBetween(from, to, " ").trim();
    if (empty || !quote) return;
    const id = newCommentId();
    const oldDraft = comments.find((c) => c.draft);
    // Sem focus(): o foco do editor é aplicado com atraso e roubaria o foco da caixa do comentário.
    let chain = editor.chain();
    if (oldDraft) chain = chain.unsetComment(oldDraft.id);
    if (image) chain.setComment(id).run();
    else
      chain
        .setTextSelection({ from, to })
        .setComment(id)
        .setTextSelection(to)
        .run();
    setComments((cs) => [
      ...cs.filter((c) => !c.draft),
      {
        id,
        draft: true,
        author,
        authorId,
        createdAt: Date.now(),
        text: "",
        quote: quote.slice(0, 200),
        resolved: false,
        replies: [],
      },
    ]);
    setActiveComment(id);
  };

  // ---------- imagem selecionada ----------
  const applyToImage = (attrs) => {
    if (editor && setImageAttrs(editor, attrs)) return true;
    appNotify.warning(
      "Selecione a imagem de novo",
      "A imagem saiu do lugar ou foi removida enquanto a janela estava aberta."
    );
    return false;
  };
  // Troca o arquivo mantendo largura, giro e posição; a altura segue a imagem nova.
  const replaceImage = (src, { embedded = true } = {}) => {
    setDialog(null);
    if (!applyToImage({ src, height: null, alt: null })) return;
    if (!embedded)
      appNotify.warning(
        "Imagem ligada ao site de origem",
        "O site não permite baixar a imagem. Ela aparece aqui, mas não vai para o arquivo do Word."
      );
  };
  const uploadImage = async (file) => {
    if (!file) return;
    try {
      replaceImage(await prepareImage(file));
    } catch (err) {
      appNotify.error("Imagem não trocada", err.message);
    }
  };
  const removeImage = () => editor.chain().focus().deleteSelection().run();
  // Espaço que a imagem ocupa e a largura disponível para ela (sem zoom).
  const measureImage = () => {
    const el = editor.view.nodeDOM(selectedImage(editor.state)?.pos ?? -1);
    return {
      width: el?.firstElementChild?.offsetWidth || 0,
      full: el?.parentElement?.clientWidth || editor.view.dom.clientWidth,
    };
  };
  const setImageMode = (mode) => {
    const image = selectedImage(editor.state);
    if (!image) return;
    const { attrs } = image.node;
    if (layoutMode(attrs.layout) === mode) return;
    const { width: shown, full } = measureImage();
    const fixed = String(attrs.width || "").endsWith("px");
    // Com texto ao lado, a imagem não pode ocupar a linha toda
    const shrink = mode === "wrap" && shown > full * 0.75;
    const width = shrink ? Math.round(full / 2) : shown;
    const ownHeight = parseFloat(attrs.height);
    setImageAttrs(editor, {
      ...changeMode(attrs, mode, width, full),
      ...(shown && (shrink || !fixed)
        ? {
            width: `${width}px`,
            height:
              fixed && ownHeight
                ? `${Math.round(
                    (ownHeight * width) / parseFloat(attrs.width)
                  )}px`
                : null,
          }
        : {}),
    });
  };
  const alignSelectedImage = (align) => {
    const image = selectedImage(editor.state);
    if (!image) return;
    const { width, full } = measureImage();
    setImageAttrs(editor, alignImage(image.node.attrs, align, width, full));
  };
  const changeImageBorder = (change) => {
    const image = selectedImage(editor.state);
    if (image) setImageAttrs(editor, changeBorder(image.node.attrs, change));
  };
  const copyImageFormat = () => {
    if (imageFormat) {
      setImageFormat(null);
      return;
    }
    const image = selectedImage(editor.state);
    if (!image) return;
    // Só o formato: arquivo, altura, descrição e comentários são de cada imagem
    const {
      src: _src,
      alt: _alt,
      title: _title,
      height: _height,
      commentIds: _ids,
      ...format
    } = image.node.attrs;
    setImageFormat({ pos: image.pos, attrs: format });
    appNotify.info(
      "Formato copiado",
      "Clique em outra imagem para aplicar o tamanho e a posição. Esc cancela."
    );
  };
  // Reação: um comentário só com o emoji. Repetir a mesma reação a remove.
  const reactToSelection = (emoji) => {
    const { from, to } = editor.state.selection;
    const quote = selectedImage(editor.state)
      ? "Imagem"
      : editor.state.doc.textBetween(from, to, " ").trim().slice(0, 200);
    if (!quote) return;
    const linked = commentIdsAt(editor.state);
    const mine = comments.find(
      (c) =>
        linked.includes(c.id) &&
        !c.resolved &&
        c.text === emoji &&
        c.quote === quote &&
        !c.replies.length &&
        (c.authorId != null && authorId != null
          ? String(c.authorId) === String(authorId)
          : c.author === author)
    );
    if (mine) {
      editor.commands.unsetComment(mine.id);
      setComments((cs) => cs.filter((c) => c.id !== mine.id));
      return;
    }
    const id = newCommentId();
    editor.commands.setComment(id);
    setComments((cs) => [
      ...cs,
      {
        id,
        author,
        authorId,
        createdAt: Date.now(),
        text: emoji,
        quote,
        resolved: false,
        replies: [],
      },
    ]);
  };
  // Clique direito: menu da imagem ou do texto. Com Shift vale o do navegador, que traz as
  // sugestões de ortografia.
  const openContextMenu = (event) => {
    if (!editor?.isEditable || event.shiftKey) return;
    if (!editor.view.dom.contains(event.target)) return;
    const at = { x: event.clientX, y: event.clientY };
    const el = imageElementAt(editor.view, event);
    const pos = el && imagePosOf(editor.view, el);
    event.preventDefault();
    if (pos != null) {
      editor.chain().focus().setNodeSelection(pos).run();
      setCtxMenu({ ...at, kind: "image" });
      return;
    }
    // Fora do trecho selecionado, o cursor vai para o ponto clicado
    const { from, to, empty } = editor.state.selection;
    const hit = editor.view.posAtCoords({ left: at.x, top: at.y })?.pos;
    if (hit != null && (empty || hit < from || hit > to))
      editor
        .chain()
        .focus(null, { scrollIntoView: false })
        .setTextSelection(hit)
        .run();
    setCtxMenu({ ...at, kind: "text" });
  };
  const closeContextMenu = useCallback(() => setCtxMenu(null), []);
  const paste = async (plain) => {
    const result = await pasteFromClipboard(editor, { plain });
    if (result === "ok") return;
    editor.view.focus();
    if (result === "empty")
      appNotify.info("Nada para colar", "A área de transferência está vazia.");
    else
      appNotify.info(
        `Use ${plain ? "Ctrl+Shift+V" : "Ctrl+V"} para colar`,
        "O sistema não liberou a área de transferência para o menu."
      );
  };
  const replaceItems = [
    {
      label: "Fazer upload do computador",
      icon: Upload,
      onClick: () => imageFileRef.current?.click(),
    },
    {
      label: "Câmera",
      icon: Camera,
      onClick: () => setDialog("image-camera"),
    },
    {
      label: "Por URL",
      icon: LinkIcon,
      onClick: () => setDialog("image-url"),
    },
  ];
  const imageMenuItems = [
    {
      render: () => <div className="gd-menu-title">Substituir imagem</div>,
    },
    ...replaceItems,
    "-",
    {
      label: "Editar imagem",
      icon: WandSparkles,
      onClick: () => setDialog("image-edit"),
    },
    {
      label: "Comentar",
      icon: MessageSquarePlus,
      shortcut: "Ctrl+Alt+M",
      onClick: addComment,
    },
    {
      label: "Remover imagem",
      icon: Trash2,
      shortcut: "Delete",
      onClick: removeImage,
    },
  ];
  // Opções da barra superior quando a seleção é uma imagem do corpo do documento.
  const imageTools = () => {
    const image =
      toolbarEditor === editor && editor.isEditable
        ? selectedImage(editor.state)
        : null;
    if (!image) return null;
    const { attrs } = image.node;
    const { width, full } = measureImage();
    return {
      attrs,
      align: imageAlign(attrs, width, full),
      copying: Boolean(imageFormat),
      onAlign: alignSelectedImage,
      onBorder: changeImageBorder,
      onCopyFormat: copyImageFormat,
      onCrop: () => setDialog("image-crop"),
      onOptions: () => setDialog("image-edit"),
      replaceItems,
    };
  };
  // Pincel da imagem: aplica na próxima imagem clicada.
  useEffect(() => {
    if (!editor || !imageFormat) return undefined;
    const onSelect = () => {
      const image = selectedImage(editor.state);
      if (!image || image.pos === imageFormat.pos) return;
      setImageFormat(null);
      // Depois da seleção atual terminar de ser aplicada
      setTimeout(() => {
        if (!editor.isDestroyed)
          setImageAttrs(
            editor,
            { ...imageFormat.attrs, height: null },
            image.pos
          );
      }, 0);
    };
    const onKey = (e) => {
      if (e.key === "Escape") setImageFormat(null);
    };
    editor.on("selectionUpdate", onSelect);
    window.addEventListener("keydown", onKey);
    return () => {
      editor.off("selectionUpdate", onSelect);
      window.removeEventListener("keydown", onKey);
    };
  }, [editor, imageFormat]);

  const updateComment = (id, fn) =>
    setComments((cs) => cs.map((c) => (c.id === id ? fn(c) : c)));
  const commentActions = {
    submitDraft: (id, text) =>
      updateComment(id, (c) => ({
        ...c,
        draft: false,
        text,
        createdAt: Date.now(),
      })),
    cancelDraft: (id) => {
      editor.commands.unsetComment(id);
      setComments((cs) => cs.filter((c) => c.id !== id));
      setActiveComment(null);
    },
    edit: (id, text) =>
      updateComment(id, (c) => ({ ...c, text, editedAt: Date.now() })),
    remove: (id) =>
      setConfirm({
        title: "Excluir comentário",
        message: "O comentário e as respostas serão excluídos.",
        confirmLabel: "Excluir",
        danger: true,
        onConfirm: () => {
          editor.commands.unsetComment(id);
          setComments((cs) => cs.filter((c) => c.id !== id));
          setActiveComment(null);
        },
      }),
    resolve: (id, resolved) => {
      updateComment(id, (c) => ({ ...c, resolved }));
      if (resolved) setActiveComment(null);
    },
    reply: (id, text) =>
      updateComment(id, (c) => ({
        ...c,
        replies: [
          ...c.replies,
          { id: newCommentId(), author, authorId, createdAt: Date.now(), text },
        ],
      })),
    editReply: (id, rid, text) =>
      updateComment(id, (c) => ({
        ...c,
        replies: c.replies.map((r) =>
          r.id === rid ? { ...r, text, editedAt: Date.now() } : r
        ),
      })),
    removeReply: (id, rid) =>
      updateComment(id, (c) => ({
        ...c,
        replies: c.replies.filter((r) => r.id !== rid),
      })),
  };

  const openCommentFromHistory = (id) => {
    const c = comments.find((x) => x.id === id);
    if (c?.resolved) setShowResolved(true);
    setActiveComment(id);
    const a = commentAnchors(editor.state.doc)[id];
    if (a) {
      const onImage = editor.state.doc.nodeAt(a.from)?.type.name === "image";
      const chain = editor.chain().focus();
      (onImage
        ? chain.setNodeSelection(a.from)
        : chain.setTextSelection(a.from)
      ).run();
      const dom = onImage
        ? editor.view.nodeDOM(a.from)
        : editor.view.domAtPos(a.from).node;
      (dom.nodeType === 3 ? dom.parentElement : dom)?.scrollIntoView({
        block: "center",
        behavior: "smooth",
      });
    }
  };

  // O comentário ativo acompanha o cursor.
  useEffect(() => {
    if (!editor) return undefined;
    const onSel = () => {
      const visibleIds = new Set(
        comments.filter((c) => !c.resolved || showResolved).map((c) => c.id)
      );
      const ids = commentIdsAt(editor.state).filter((id) => visibleIds.has(id));
      const draft = comments.find((c) => c.draft);
      setActiveComment(
        ids.length ? ids[ids.length - 1] : draft ? draft.id : null
      );
    };
    editor.on("selectionUpdate", onSel);
    return () => editor.off("selectionUpdate", onSel);
  }, [editor, comments, showResolved]);

  useEffect(() => {
    const onResize = () => setResizeTick((t) => t + 1);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    // emitUpdate = false: trocar o modo não é alteração do documento
    const next = canEdit && !viewMode;
    if (editor && editor.isEditable !== next) editor.setEditable(next, false);
  }, [editor, canEdit, viewMode]);
  useEffect(() => {
    editor?.view.dom.setAttribute("spellcheck", String(spellcheck));
  }, [editor, spellcheck]);

  // Pintar formatação: aplica as marcas copiadas quando o usuário termina de selecionar.
  useEffect(() => {
    if (!editor || !painter) return undefined;
    const dom = editor.view.dom;
    const onUp = () =>
      setTimeout(() => {
        if (editor.state.selection.empty) return;
        let chain = editor.chain().focus().clearFormatting();
        painter
          .filter((m) => m.type.name !== "comment")
          .forEach((m) => {
            chain = chain.setMark(m.type.name, m.attrs);
          });
        chain.run();
        setPainter(null);
      });
    dom.classList.add("painting");
    dom.addEventListener("mouseup", onUp);
    return () => {
      dom.classList.remove("painting");
      dom.removeEventListener("mouseup", onUp);
    };
  }, [editor, painter]);

  // ---------- exportar ----------
  const download = useCallback(
    async (kind) => {
      if (!editor || editor.isDestroyed) return;
      const s = sideRef.current;
      try {
        if (kind === "docx") {
          // Biblioteca do Word carregada só na hora de exportar
          const { tiptapToDocx } = await import("./docxExport.js");
          const blob = await tiptapToDocx(
            editor.getJSON(),
            s.page,
            s.comments.filter((c) => !c.draft),
            { header: s.header, footer: s.footer }
          );
          saveAs(blob, `${baseName}.docx`);
        } else if (kind === "html") {
          const title = baseName.replace(/[<>&"]/g, "");
          const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${title}</title></head><body>${editor.getHTML()}</body></html>`;
          saveAs(
            new Blob([html], { type: "text/html;charset=utf-8" }),
            `${baseName}.html`
          );
        } else if (kind === "txt") {
          saveAs(
            new Blob([editor.getText({ blockSeparator: "\n\n" })], {
              type: "text/plain;charset=utf-8",
            }),
            `${baseName}.txt`
          );
        }
      } catch {
        appNotify.error(
          "Não foi possível exportar",
          "Tente de novo em instantes."
        );
      }
    },
    [editor, baseName]
  );

  // Imprime as folhas exatamente como na tela: sem intervalo entre elas, cada folha vira uma página.
  const print = useCallback(async () => {
    const old = document.title;
    document.title = baseName; // vira o nome sugerido do PDF
    const d = pageDims(sideRef.current.page);
    const style = document.createElement("style");
    style.textContent = `@page { size: ${d.wMm}mm ${d.hMm}mm; margin: 0; }`;
    document.head.appendChild(style);
    setPrinting(true);
    await new Promise((r) => setTimeout(r, 350)); // tempo para repaginar sem o intervalo
    window.print();
    setPrinting(false);
    style.remove();
    document.title = old;
  }, [baseName]);

  useEffect(() => {
    registerCommands?.({
      exports: [
        {
          id: "docx",
          label: "Microsoft Word (.docx)",
          run: () => download("docx"),
        },
        { id: "pdf", label: "PDF (pela impressão)", run: print },
        {
          id: "html",
          label: "Página da Web (.html)",
          run: () => download("html"),
        },
        {
          id: "txt",
          label: "Texto simples (.txt)",
          run: () => download("txt"),
        },
      ],
    });
    return () => registerCommands?.(null);
  }, [download, print, registerCommands]);

  // ---------- importar do computador (substitui o conteúdo) ----------
  const importFile = async (file) => {
    if (!file || !editor) return;
    const ext = file.name.split(".").pop().toLowerCase();
    try {
      if (ext === "docx") {
        const { importDocx } = await import("./docxImport.js");
        const result = await importDocx(await file.arrayBuffer());
        editor.commands.setContent(result.content, true);
        setPage(result.page);
        setHeader(result.header);
        setFooter(result.footer);
        setComments(
          result.comments.filter(
            (c) =>
              result.content &&
              JSON.stringify(result.content).includes(`"commentId":"${c.id}"`)
          )
        );
      } else if (ext === "mdoc") {
        const data = readDocsContent(JSON.parse(await file.text()));
        editor.commands.setContent(data.content, true);
        setPage(data.page);
        setHeader(data.header);
        setFooter(data.footer);
        setComments(data.comments);
      } else if (ext === "html" || ext === "htm") {
        const doc = new DOMParser().parseFromString(
          await file.text(),
          "text/html"
        );
        doc
          .querySelectorAll("script,style,iframe,object,embed")
          .forEach((n) => n.remove());
        editor.commands.setContent(doc.body.innerHTML, true);
        setComments([]);
      } else {
        const text = await file.text();
        editor.commands.setContent(
          {
            type: "doc",
            content: text.split(/\r?\n/).map((l) => ({
              type: "paragraph",
              content: l ? [{ type: "text", text: l }] : [],
            })),
          },
          true
        );
        setComments([]);
      }
      setActiveComment(null);
      appNotify.success(
        "Arquivo importado",
        `O conteúdo de “${file.name}” foi carregado. Salve para gravar no arquivo.`
      );
    } catch {
      appNotify.error(
        "Não foi possível importar",
        `O arquivo “${file.name}” não pôde ser lido.`
      );
    } finally {
      if (openRef.current) openRef.current.value = "";
    }
  };

  const askImport = () => {
    if (!canEdit) return;
    setConfirm({
      title: "Importar arquivo",
      message:
        "O conteúdo deste documento será substituído pelo arquivo escolhido (Word, HTML ou texto). O arquivo no computador só muda quando você salvar.",
      confirmLabel: "Escolher arquivo",
      onConfirm: () => openRef.current?.click(),
    });
  };

  // ---------- atalhos ----------
  useEffect(() => {
    if (!editor) return undefined;
    const onKey = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      const run = (fn) => {
        e.preventDefault();
        e.stopPropagation();
        fn();
      };
      if (!e.shiftKey && !e.altKey && (k === "f" || k === "h"))
        run(() => setFindOpen(true));
      else if (!e.shiftKey && k === "p") run(print);
      else if (!editor.isEditable) return;
      else if (!e.shiftKey && k === "k") run(() => setDialog("link"));
      else if (e.shiftKey && k === "c") run(() => setDialog("words"));
      else if (k === "\\")
        run(() => editor.chain().focus().clearFormatting().run());
      else if (e.altKey && !e.shiftKey && e.code === "KeyM") run(addComment);
      else if (e.altKey && /^[0-4]$/.test(e.key)) {
        run(() =>
          e.key === "0"
            ? editor.chain().focus().setParagraph().run()
            : editor
                .chain()
                .focus()
                .setHeading({ level: Number(e.key) })
                .run()
        );
      } else if (e.shiftKey && e.code === "Digit9")
        run(() => editor.chain().focus().toggleTaskList().run());
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [editor, print, comments, author]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!editor) return <div className="gd-loading">Carregando editor…</div>;

  const chain = () => editor.chain().focus();
  const inTable = editor.isActive("table");
  const size = pageDims(page);
  const mpx = {
    top: cmToPx(page.margins.top),
    right: cmToPx(page.margins.right),
    bottom: cmToPx(page.margins.bottom),
    left: cmToPx(page.margins.left),
  };
  const toolbarEditor = hfEditor && !hfEditor.isDestroyed ? hfEditor : editor;
  const emptyDoc = { type: "doc", content: [{ type: "paragraph" }] };
  const addHeader = () => {
    setHeader((h) => h || emptyDoc);
    setHfFocus("header");
  };
  const addFooter = () => {
    setFooter((f) => f || emptyDoc);
    setHfFocus("footer");
  };
  const hfHtml = {
    header: header && pageCount > 1 ? hfToHtml(header) : "",
    footer: footer && pageCount > 1 ? hfToHtml(footer) : "",
  };
  const gap = printing ? 0 : PAGE_GAP;
  const pitch = size.h + gap;
  const contentH = Math.max(40, size.h - mpx.top - mpx.bottom);
  layoutRef.current = { contentH, pitch };
  const setMargin = (side, cm) => {
    if (canEdit) setPage({ ...page, margins: { ...page.margins, [side]: cm } });
  };
  // Recuo do parágrafo atual (no editor com foco) para o marcador da régua.
  const paraAttrs = toolbarEditor.isActive("heading")
    ? toolbarEditor.getAttributes("heading")
    : toolbarEditor.getAttributes("paragraph");
  const indentPx = (Number(paraAttrs.indent) || 0) * 48;
  const setIndentPx = (px) => {
    if (!canEdit) return;
    const indent = Math.round((px / 48) * 100) / 100;
    toolbarEditor
      .chain()
      .focus()
      .updateAttributes("paragraph", { indent })
      .updateAttributes("heading", { indent })
      .run();
  };
  const hfSlot = (kind, k) =>
    kind === "header"
      ? {
          top: k * pitch + HF_DISTANCE_PX,
          height: Math.max(0, mpx.top - HF_DISTANCE_PX),
        }
      : {
          top: k * pitch + size.h - mpx.bottom,
          height: Math.max(0, mpx.bottom - HF_DISTANCE_PX),
        };

  const downloadMenu = {
    label: "Fazer download",
    icon: Download,
    submenu: [
      { label: "Microsoft Word (.docx)", onClick: () => download("docx") },
      { label: "Documento PDF (.pdf) — via impressão", onClick: print },
      { label: "Página da Web (.html)", onClick: () => download("html") },
      { label: "Texto simples (.txt)", onClick: () => download("txt") },
    ],
  };

  const editMenus = [
    {
      label: "Arquivo",
      items: [
        {
          label: "Importar do computador…",
          icon: FolderOpen,
          onClick: askImport,
        },
        "-",
        downloadMenu,
        "-",
        {
          label: "Configuração da página",
          icon: FileCog,
          onClick: () => setDialog("page"),
        },
        {
          label: "Imprimir",
          icon: Printer,
          shortcut: "Ctrl+P",
          onClick: print,
        },
      ],
    },
    {
      label: "Editar",
      items: [
        {
          label: "Desfazer",
          icon: Undo2,
          shortcut: "Ctrl+Z",
          disabled: !editor.can().undo(),
          onClick: () => chain().undo().run(),
        },
        {
          label: "Refazer",
          icon: Redo2,
          shortcut: "Ctrl+Y",
          disabled: !editor.can().redo(),
          onClick: () => chain().redo().run(),
        },
        "-",
        {
          label: "Recortar",
          icon: Scissors,
          shortcut: "Ctrl+X",
          disabled: editor.state.selection.empty,
          onClick: () => {
            editor.view.focus();
            document.execCommand("cut");
          },
        },
        {
          label: "Copiar",
          icon: Copy,
          shortcut: "Ctrl+C",
          disabled: editor.state.selection.empty,
          onClick: () => {
            editor.view.focus();
            document.execCommand("copy");
          },
        },
        "-",
        {
          label: "Selecionar tudo",
          shortcut: "Ctrl+A",
          onClick: () => chain().selectAll().run(),
        },
        {
          label: "Excluir",
          disabled: editor.state.selection.empty,
          onClick: () => chain().deleteSelection().run(),
        },
        "-",
        {
          label: "Localizar e substituir",
          icon: Search,
          shortcut: "Ctrl+H",
          onClick: () => setFindOpen(true),
        },
      ],
    },
    {
      label: "Ver",
      items: [
        {
          label: "Modo: Edição",
          icon: Pencil,
          checked: !viewMode,
          onClick: () => setViewMode(false),
        },
        {
          label: "Modo: Visualização",
          icon: Eye,
          checked: viewMode,
          onClick: () => setViewMode(true),
        },
        "-",
        {
          label: "Mostrar contorno do documento",
          checked: showOutline,
          onClick: () => setShowOutline(!showOutline),
        },
        {
          label: "Mostrar contagem de palavras",
          checked: liveCount,
          onClick: () => setLiveCount(!liveCount),
        },
        {
          label: "Mostrar comentários resolvidos",
          checked: showResolved,
          onClick: () => setShowResolved(!showResolved),
        },
        {
          label: "Histórico de comentários",
          icon: MessageSquareText,
          onClick: () => setHistoryOpen(true),
        },
        "-",
        {
          label: "Tela cheia",
          icon: Maximize,
          onClick: () => wrapRef.current?.requestFullscreen?.(),
        },
      ],
    },
    {
      label: "Inserir",
      items: [
        { label: "Imagem", icon: ImageIcon, onClick: () => setDialog("image") },
        {
          label: "Tabela",
          icon: TableIcon,
          submenu: [
            {
              render: (close) => (
                <TableGridPicker
                  onPick={(rows, cols) => {
                    close();
                    chain()
                      .insertTable({ rows, cols, withHeaderRow: false })
                      .run();
                  }}
                />
              ),
            },
          ],
        },
        "-",
        {
          label: "Link",
          icon: LinkIcon,
          shortcut: "Ctrl+K",
          onClick: () => setDialog("link"),
        },
        {
          label: "Comentário",
          icon: MessageSquarePlus,
          shortcut: "Ctrl+Alt+M",
          disabled: editor.state.selection.empty,
          onClick: addComment,
        },
        {
          label: "Linha horizontal",
          icon: Minus,
          onClick: () => chain().setHorizontalRule().run(),
        },
        {
          label: "Quebra de página",
          shortcut: "Ctrl+Enter",
          onClick: () => chain().setPageBreak().run(),
        },
        {
          label: "Cabeçalhos e rodapés",
          submenu: [
            { label: "Cabeçalho", checked: !!header, onClick: addHeader },
            { label: "Rodapé", checked: !!footer, onClick: addFooter },
            {
              label: "Número da página no rodapé",
              onClick: () => {
                setFooter((f) => {
                  const base = f || emptyDoc;
                  const content = [...(base.content || [])];
                  const last = content[content.length - 1] || {
                    type: "paragraph",
                  };
                  content[content.length - 1] = {
                    ...last,
                    attrs: { ...(last.attrs || {}), textAlign: "right" },
                    content: [
                      ...(last.content || []),
                      { type: "text", text: "Página " },
                      { type: "pageNumber" },
                    ],
                  };
                  return { type: "doc", content };
                });
              },
            },
          ],
        },
        {
          label: "Data de hoje",
          icon: Calendar,
          onClick: () =>
            chain()
              .insertContent(
                new Date().toLocaleDateString("pt-BR", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })
              )
              .run(),
        },
        {
          label: "Caracteres especiais",
          icon: Omega,
          onClick: () => setDialog("special"),
        },
      ],
    },
    {
      label: "Formatar",
      items: [
        {
          label: "Texto",
          submenu: [
            {
              label: "Negrito",
              icon: Bold,
              shortcut: "Ctrl+B",
              checked: editor.isActive("bold"),
              onClick: () => chain().toggleBold().run(),
            },
            {
              label: "Itálico",
              icon: Italic,
              shortcut: "Ctrl+I",
              checked: editor.isActive("italic"),
              onClick: () => chain().toggleItalic().run(),
            },
            {
              label: "Sublinhado",
              icon: UnderlineIcon,
              shortcut: "Ctrl+U",
              checked: editor.isActive("underline"),
              onClick: () => chain().toggleUnderline().run(),
            },
            {
              label: "Tachado",
              icon: Strikethrough,
              shortcut: "Alt+Shift+5",
              checked: editor.isActive("strike"),
              onClick: () => chain().toggleStrike().run(),
            },
            {
              label: "Sobrescrito",
              icon: SupIcon,
              shortcut: "Ctrl+.",
              checked: editor.isActive("superscript"),
              onClick: () => chain().toggleSuperscript().run(),
            },
            {
              label: "Subscrito",
              icon: SubIcon,
              shortcut: "Ctrl+,",
              checked: editor.isActive("subscript"),
              onClick: () => chain().toggleSubscript().run(),
            },
            "-",
            {
              label: "Código",
              checked: editor.isActive("code"),
              onClick: () => chain().toggleCode().run(),
            },
          ],
        },
        {
          label: "Estilos de parágrafo",
          submenu: STYLES.map((s) => ({
            label: s.label,
            shortcut: `Ctrl+Alt+${s.level}`,
            checked: s.level
              ? editor.isActive("heading", { level: s.level })
              : editor.isActive("paragraph"),
            onClick: () =>
              s.level
                ? chain().setHeading({ level: s.level }).run()
                : chain().setParagraph().run(),
          })),
        },
        {
          label: "Alinhar e recuar",
          submenu: [
            {
              label: "À esquerda",
              shortcut: "Ctrl+Shift+L",
              onClick: () => chain().setTextAlign("left").run(),
            },
            {
              label: "Centralizar",
              shortcut: "Ctrl+Shift+E",
              onClick: () => chain().setTextAlign("center").run(),
            },
            {
              label: "À direita",
              shortcut: "Ctrl+Shift+R",
              onClick: () => chain().setTextAlign("right").run(),
            },
            {
              label: "Justificado",
              shortcut: "Ctrl+Shift+J",
              onClick: () => chain().setTextAlign("justify").run(),
            },
            "-",
            {
              label: "Aumentar recuo",
              shortcut: "Tab",
              onClick: () => chain().indent().run(),
            },
            {
              label: "Diminuir recuo",
              shortcut: "Shift+Tab",
              onClick: () => chain().outdent().run(),
            },
          ],
        },
        {
          label: "Espaçamento entre linhas",
          submenu: LINE_HEIGHTS.map((l) => ({
            label: l.label,
            onClick: () => chain().setLineHeight(l.value).run(),
          })),
        },
        {
          label: "Marcadores e numeração",
          submenu: [
            {
              label: "Lista com marcadores",
              shortcut: "Ctrl+Shift+8",
              checked: editor.isActive("bulletList"),
              onClick: () => chain().toggleBulletList().run(),
            },
            {
              label: "Lista numerada",
              shortcut: "Ctrl+Shift+7",
              checked: editor.isActive("orderedList"),
              onClick: () => chain().toggleOrderedList().run(),
            },
            {
              label: "Lista de verificação",
              shortcut: "Ctrl+Shift+9",
              checked: editor.isActive("taskList"),
              onClick: () => chain().toggleTaskList().run(),
            },
          ],
        },
        {
          label: "Tabela",
          disabled: !inTable,
          submenu: [
            {
              label: "Inserir linha acima",
              onClick: () => chain().addRowBefore().run(),
            },
            {
              label: "Inserir linha abaixo",
              onClick: () => chain().addRowAfter().run(),
            },
            {
              label: "Inserir coluna à esquerda",
              onClick: () => chain().addColumnBefore().run(),
            },
            {
              label: "Inserir coluna à direita",
              onClick: () => chain().addColumnAfter().run(),
            },
            "-",
            {
              label: "Excluir linha",
              onClick: () => chain().deleteRow().run(),
            },
            {
              label: "Excluir coluna",
              onClick: () => chain().deleteColumn().run(),
            },
            {
              label: "Excluir tabela",
              onClick: () => chain().deleteTable().run(),
            },
            "-",
            {
              label: "Mesclar células",
              disabled: !editor.can().mergeCells(),
              onClick: () => chain().mergeCells().run(),
            },
            {
              label: "Cancelar mesclagem",
              disabled: !editor.can().splitCell(),
              onClick: () => chain().splitCell().run(),
            },
            {
              label: "Linha de cabeçalho",
              onClick: () => chain().toggleHeaderRow().run(),
            },
          ],
        },
        "-",
        {
          label: "Limpar formatação",
          icon: RemoveFormatting,
          shortcut: "Ctrl+\\",
          onClick: () => chain().clearFormatting().setLineHeight(null).run(),
        },
      ],
    },
    {
      label: "Ferramentas",
      items: [
        {
          label: "Contagem de palavras",
          icon: Sigma,
          shortcut: "Ctrl+Shift+C",
          onClick: () => setDialog("words"),
        },
        {
          label: "Verificação ortográfica",
          icon: SpellCheck,
          checked: spellcheck,
          onClick: () => setSpellcheck(!spellcheck),
        },
      ],
    },
    {
      label: "Ajuda",
      items: [
        {
          label: "Atalhos do teclado",
          icon: Keyboard,
          onClick: () => setDialog("shortcuts"),
        },
      ],
    },
  ];

  // Somente leitura: só o que não altera o documento.
  const readMenus = [
    {
      label: "Arquivo",
      items: [
        downloadMenu,
        {
          label: "Imprimir",
          icon: Printer,
          shortcut: "Ctrl+P",
          onClick: print,
        },
      ],
    },
    {
      label: "Editar",
      items: [
        {
          label: "Copiar",
          icon: Copy,
          shortcut: "Ctrl+C",
          disabled: editor.state.selection.empty,
          onClick: () => {
            editor.view.focus();
            document.execCommand("copy");
          },
        },
        {
          label: "Selecionar tudo",
          shortcut: "Ctrl+A",
          onClick: () => chain().selectAll().run(),
        },
        "-",
        {
          label: "Localizar",
          icon: Search,
          shortcut: "Ctrl+F",
          onClick: () => setFindOpen(true),
        },
      ],
    },
    {
      label: "Ver",
      items: [
        {
          label: "Mostrar contorno do documento",
          checked: showOutline,
          onClick: () => setShowOutline(!showOutline),
        },
        {
          label: "Mostrar comentários resolvidos",
          checked: showResolved,
          onClick: () => setShowResolved(!showResolved),
        },
        {
          label: "Histórico de comentários",
          icon: MessageSquareText,
          onClick: () => setHistoryOpen(true),
        },
        "-",
        {
          label: "Contagem de palavras",
          icon: Sigma,
          onClick: () => setDialog("words"),
        },
        {
          label: "Tela cheia",
          icon: Maximize,
          onClick: () => wrapRef.current?.requestFullscreen?.(),
        },
      ],
    },
  ];

  const menus = canEdit ? editMenus : readMenus;
  const editable = editor.isEditable;
  const noSelection = editor.state.selection.empty;
  const landscape = page.orientation === "landscape";
  const formatItems = editMenus.find((m) => m.label === "Formatar").items;
  // Menu do botão direito no texto.
  const textMenuItems = [
    {
      label: "Recortar",
      icon: Scissors,
      shortcut: "Ctrl+X",
      disabled: noSelection,
      onClick: () => {
        editor.view.focus();
        document.execCommand("cut");
      },
    },
    {
      label: "Copiar",
      icon: Copy,
      shortcut: "Ctrl+C",
      disabled: noSelection,
      onClick: () => {
        editor.view.focus();
        document.execCommand("copy");
      },
    },
    {
      label: "Colar",
      icon: ClipboardPaste,
      shortcut: "Ctrl+V",
      onClick: () => paste(false),
    },
    {
      label: "Colar sem formatação",
      icon: ClipboardType,
      shortcut: "Ctrl+Shift+V",
      onClick: () => paste(true),
    },
    {
      label: "Excluir",
      icon: Trash2,
      disabled: noSelection,
      onClick: () => chain().deleteSelection().run(),
    },
    "-",
    {
      label: "Comentar",
      icon: MessageSquarePlus,
      shortcut: "Ctrl+Alt+M",
      disabled: noSelection,
      onClick: addComment,
    },
    {
      label: "Inserir reação com emoji",
      icon: SmilePlus,
      disabled: noSelection,
      submenu: [
        {
          render: (close) => (
            <div className="gd-ctx-emojis">
              {REACTIONS.map(([emoji, label]) => (
                <button
                  type="button"
                  key={emoji}
                  title={label}
                  aria-label={label}
                  onClick={() => {
                    close();
                    reactToSelection(emoji);
                  }}
                >
                  {emoji}
                </button>
              ))}
            </div>
          ),
        },
      ],
    },
    {
      label: editor.isActive("link") ? "Editar link" : "Inserir link",
      icon: LinkIcon,
      shortcut: "Ctrl+K",
      onClick: () => setDialog("link"),
    },
    "-",
    {
      label: `Mudar a página para ${landscape ? "retrato" : "paisagem"}`,
      icon: RotateCw,
      onClick: () =>
        setPage({ ...page, orientation: landscape ? "portrait" : "landscape" }),
    },
    {
      label: "Opções de formatação",
      icon: Type,
      submenu: formatItems.slice(
        0,
        formatItems.findIndex((item) => item.label === "Tabela")
      ),
    },
    {
      label: "Limpar formatação",
      icon: RemoveFormatting,
      shortcut: "Ctrl+\\",
      onClick: () => chain().clearFormatting().setLineHeight(null).run(),
    },
  ];
  const openCount = comments.filter((c) => !c.draft && !c.resolved).length;
  // Destaque mais forte no comentário ativo; comentários resolvidos ficam sem destaque (a menos que exibidos).
  const safeId = (id) => String(id).replace(/[^\w-]/g, "");
  const commentCss = [
    ...comments
      .filter((c) => c.resolved && !showResolved)
      .map(
        (c) =>
          `.gd-page .comment-mark[data-comment-id="${safeId(
            c.id
          )}"]{background:none;border-bottom:none}`
      ),
    activeComment
      ? `.gd-page .comment-mark[data-comment-id="${safeId(
          activeComment
        )}"]{background:#fcc934;border-bottom-color:#f29900}`
      : "",
  ].join("\n");
  const live = liveCount
    ? wordStats(
        editor.state.doc.textBetween(
          0,
          editor.state.doc.content.size,
          "\n",
          " "
        )
      )
    : null;

  return (
    <div className="office-docs">
      <div
        className={`gdocs${theme === "dark" ? " gdocs--dark" : ""}`}
        ref={wrapRef}
      >
        <div className="gd-chrome">
          <header className="gd-header">
            <div className="gd-header-main">
              <MenuBar menus={menus} />
            </div>
            <div className="gd-header-aside">
              <button
                type="button"
                className="gd-header-btn"
                title="Comentários"
                aria-label={`Comentários${
                  openCount ? ` (${openCount} abertos)` : ""
                }`}
                onClick={() => setHistoryOpen(!historyOpen)}
              >
                <MessageSquareText size={20} />
                {openCount > 0 && <span className="gd-badge">{openCount}</span>}
              </button>
            </div>
            <input
              ref={openRef}
              type="file"
              hidden
              accept={IMPORT_ACCEPT}
              onChange={(e) => importFile(e.target.files?.[0])}
            />
            {editable && (
              <Toolbar
                editor={toolbarEditor}
                zoom={zoom}
                setZoom={setZoom}
                spellcheck={spellcheck}
                setSpellcheck={setSpellcheck}
                painter={painter}
                setPainter={setPainter}
                onLink={() => setDialog("link")}
                onImage={() => setDialog("image")}
                onPrint={print}
                onFind={() => setFindOpen(true)}
                onComment={addComment}
                image={imageTools()}
              />
            )}
          </header>
        </div>

        <div className="gd-body">
          {showOutline && (
            <Outline editor={editor} onClose={() => setShowOutline(false)} />
          )}
          <div className="gd-canvas">
            <div className="gd-doc-row">
              <div className="gd-page-wrap" ref={pageWrapRef}>
                {!printing && (
                  <div className="gd-ruler-h-wrap" style={{ zoom: zoom / 100 }}>
                    <HorizontalRuler
                      width={size.w}
                      margins={mpx}
                      setMargin={setMargin}
                      indent={indentPx}
                      setIndent={setIndentPx}
                      scale={zoom / 100}
                    />
                  </div>
                )}
                <div
                  className={`gd-page${printing ? " printing" : ""}${
                    imageFormat ? " gd-page--copying" : ""
                  }`}
                  onContextMenu={openContextMenu}
                  style={{
                    zoom: printing ? 1 : zoom / 100,
                    width: size.w,
                    height: pageCount * pitch - gap - (printing ? 1 : 0),
                  }}
                >
                  {!printing && (
                    <VerticalRuler
                      pages={pageCount}
                      pitch={pitch}
                      height={size.h}
                      margins={mpx}
                      setMargin={setMargin}
                      scale={zoom / 100}
                    />
                  )}
                  {Array.from({ length: pageCount }, (_, k) => (
                    <div
                      key={k}
                      className="gd-sheet"
                      style={{ top: k * pitch, height: size.h }}
                    />
                  ))}
                  <div
                    className="gd-flow"
                    style={{
                      padding: `${mpx.top}px ${mpx.right}px 0 ${mpx.left}px`,
                    }}
                  >
                    <div
                      className="gd-page-body"
                      style={{ "--content-h": `${contentH}px` }}
                    >
                      <EditorContent editor={editor} />
                    </div>
                  </div>
                  {/* Cabeçalho e rodapé: editáveis na 1ª página, repetidos (só leitura) nas demais. */}
                  <div className="gd-hf-layer">
                    {["header", "footer"].map((kind) => {
                      const doc = kind === "header" ? header : footer;
                      const set = kind === "header" ? setHeader : setFooter;
                      const add = kind === "header" ? addHeader : addFooter;
                      const style = { left: mpx.left, right: mpx.right };
                      return Array.from({ length: pageCount }, (_, k) => {
                        const slot = {
                          ...style,
                          ...hfSlot(kind, k),
                          "--pn": `"${k + 1}"`,
                        };
                        if (!doc) {
                          if (!editable) return null;
                          return (
                            <div
                              key={kind + k}
                              className={`gd-hf-slot gd-hf-empty ${kind}`}
                              style={slot}
                              title={`Clique duas vezes para adicionar ${
                                kind === "header" ? "um cabeçalho" : "um rodapé"
                              }`}
                              onDoubleClick={add}
                            />
                          );
                        }
                        if (k === 0) {
                          return (
                            <div
                              key={kind + k}
                              className={`gd-hf-slot ${kind}`}
                              style={slot}
                            >
                              <HeaderFooterEditor
                                kind={kind}
                                content={doc}
                                onChange={set}
                                onFocusEditor={setHfEditor}
                                readOnly={!editable}
                                onRemove={() => {
                                  set(null);
                                  setHfEditor(null);
                                }}
                                autoFocus={hfFocus === kind}
                              />
                            </div>
                          );
                        }
                        return (
                          <div
                            key={kind + k}
                            className={`gd-hf-slot gd-hf-clone ${kind}`}
                            style={slot}
                            title={
                              editable
                                ? "Clique duas vezes para editar (vale para todas as páginas)"
                                : undefined
                            }
                            onDoubleClick={
                              editable
                                ? () => {
                                    setHfFocus(null);
                                    setTimeout(() => setHfFocus(kind), 0);
                                  }
                                : undefined
                            }
                            dangerouslySetInnerHTML={{ __html: hfHtml[kind] }}
                          />
                        );
                      });
                    })}
                  </div>
                </div>
                {editable && (
                  <AddCommentFloat
                    editor={editor}
                    wrapRef={pageWrapRef}
                    onAdd={addComment}
                  />
                )}
              </div>
              <CommentsColumn
                editor={editor}
                comments={comments}
                activeId={activeComment}
                setActiveId={setActiveComment}
                me={me}
                readOnly={!canEdit}
                actions={commentActions}
                showResolved={showResolved}
                tick={zoom}
              />
            </div>
          </div>
          {historyOpen && (
            <CommentsHistory
              comments={comments}
              editor={editor}
              actions={commentActions}
              readOnly={!canEdit}
              onClose={() => setHistoryOpen(false)}
              onOpen={openCommentFromHistory}
            />
          )}
        </div>
        <style>{commentCss}</style>

        {live && (
          <button
            type="button"
            className="gd-live-count"
            onClick={() => setDialog("words")}
          >
            {live.words} palavras
          </button>
        )}

        <BubbleMenu
          editor={editor}
          tippyOptions={{ duration: 100, placement: "bottom-start" }}
          shouldShow={({ editor: ed }) =>
            ed.isEditable && ed.isActive("link") && !selectedImage(ed.state)
          }
        >
          <div className="gd-bubble">
            <a
              href={editor.getAttributes("link").href}
              target="_blank"
              rel="noopener noreferrer"
              className="gd-bubble-link"
            >
              <ExternalLink size={14} /> {editor.getAttributes("link").href}
            </a>
            <button
              type="button"
              onClick={() => setDialog("link")}
              title="Editar link"
              aria-label="Editar link"
            >
              <Pencil size={16} />
            </button>
            <button
              type="button"
              onClick={() => chain().extendMarkRange("link").unsetLink().run()}
              title="Remover link"
              aria-label="Remover link"
            >
              <X size={16} />
            </button>
          </div>
        </BubbleMenu>

        <BubbleMenu
          editor={editor}
          pluginKey="imageBar"
          updateDelay={0}
          tippyOptions={{
            duration: 100,
            placement: "bottom",
            offset: [0, 14],
            maxWidth: "none",
          }}
          shouldShow={({ editor: ed, state }) =>
            ed.isEditable && Boolean(selectedImage(state))
          }
        >
          {selectedImage(editor.state) && (
            <ImageBar
              attrs={selectedImage(editor.state).node.attrs}
              copying={Boolean(imageFormat)}
              onEdit={() => setDialog("image-edit")}
              onMode={setImageMode}
              onAlign={alignSelectedImage}
              measure={measureImage}
              onCopyFormat={copyImageFormat}
              onComment={addComment}
              onReact={reactToSelection}
              onRemove={removeImage}
            />
          )}
        </BubbleMenu>
        <input
          ref={imageFileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            uploadImage(e.target.files?.[0]);
            e.target.value = ""; // permite escolher o mesmo arquivo de novo
          }}
        />
        {ctxMenu && (
          <ContextMenu
            menu={{
              ...ctxMenu,
              items: ctxMenu.kind === "image" ? imageMenuItems : textMenuItems,
            }}
            onClose={closeContextMenu}
            container={wrapRef.current}
          />
        )}

        {findOpen && (
          <FindReplace
            editor={editor}
            onClose={() => {
              setFindOpen(false);
              editor.commands.focus();
            }}
          />
        )}
        {dialog === "link" && (
          <LinkDialog editor={editor} onClose={() => setDialog(null)} />
        )}
        {dialog === "image" && (
          <ImageDialog editor={editor} onClose={() => setDialog(null)} />
        )}
        {["image-edit", "image-crop"].includes(dialog) &&
          selectedImage(editor.state) && (
            <ImageEditDialog
              startCropping={dialog === "image-crop"}
              attrs={selectedImage(editor.state).node.attrs}
              currentWidth={
                editor.view
                  .nodeDOM(selectedImage(editor.state).pos)
                  ?.querySelector?.("img")?.offsetWidth
              }
              onApply={applyToImage}
              onClose={() => setDialog(null)}
            />
          )}
        {dialog === "image-url" && (
          <ImageUrlDialog
            onPick={replaceImage}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog === "image-camera" && (
          <CameraDialog onPick={replaceImage} onClose={() => setDialog(null)} />
        )}
        {dialog === "words" && (
          <WordCount
            editor={editor}
            onClose={() => setDialog(null)}
            live={liveCount}
            setLive={setLiveCount}
          />
        )}
        {dialog === "page" && (
          <PageSetup
            page={page}
            setPage={setPage}
            onClose={() => setDialog(null)}
          />
        )}
        {dialog === "special" && (
          <Modal title="Caracteres especiais" onClose={() => setDialog(null)}>
            <div className="gd-special">
              {SPECIAL_CHARS.map((ch) => (
                <button
                  type="button"
                  key={ch}
                  onClick={() => chain().insertContent(ch).run()}
                  title={`Inserir ${ch}`}
                >
                  {ch}
                </button>
              ))}
            </div>
          </Modal>
        )}
        {dialog === "shortcuts" && (
          <Modal
            title="Atalhos do teclado"
            onClose={() => setDialog(null)}
            width={520}
          >
            <table className="gd-stats">
              <tbody>
                {SHORTCUTS.map(([a, b]) => (
                  <tr key={a}>
                    <td>{a}</td>
                    <td>
                      <kbd>{b}</kbd>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Modal>
        )}
        {confirm && (
          <ConfirmDialog {...confirm} onClose={() => setConfirm(null)} />
        )}
      </div>
    </div>
  );
}
