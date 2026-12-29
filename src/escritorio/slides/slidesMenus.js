import {
  ClipboardPaste,
  Clapperboard,
  Copy,
  CopyPlus,
  Download,
  EyeOff,
  FileCog,
  Image as ImageIcon,
  Keyboard,
  LayoutGrid,
  Maximize,
  FileText,
  Palette,
  Play,
  Plus,
  Printer,
  Redo2,
  Scissors,
  Shapes,
  Slash,
  SlidersHorizontal,
  Trash2,
  Type,
  Undo2,
} from "lucide-react";
import { LINE_HEIGHTS } from "../docs/Toolbar.jsx";
import { ZOOMS, zoomLabel } from "./SlidesToolbar.jsx";
import { LAYOUTS } from "./model.js";
import { SHAPES } from "./shapes.js";
import { turn } from "./slidesCanvas.logic.js";

/** Desliga os itens (e os submenus) quando `off` é verdadeiro. */
const unless = (off, items) =>
  items.map((it) => (it === "-" || !off ? it : { ...it, disabled: true }));

const orderItems = (c) =>
  unless(c.readOnly || !c.selected.length, [
    {
      label: "Trazer para a frente",
      shortcut: "Ctrl+Shift+↑",
      onClick: () => c.order("front"),
    },
    { label: "Avançar", onClick: () => c.order("forward") },
    { label: "Recuar", onClick: () => c.order("backward") },
    {
      label: "Enviar para trás",
      shortcut: "Ctrl+Shift+↓",
      onClick: () => c.order("back"),
    },
  ]);
const alignItems = (c, page = false) =>
  unless(c.readOnly || !c.selected.length, [
    { label: "À esquerda", onClick: () => c.align("left", page) },
    { label: "Ao centro", onClick: () => c.align("center", page) },
    { label: "À direita", onClick: () => c.align("right", page) },
    "-",
    { label: "Na parte de cima", onClick: () => c.align("top", page) },
    { label: "No meio", onClick: () => c.align("middle", page) },
    { label: "Na parte de baixo", onClick: () => c.align("bottom", page) },
  ]);
const rotateItems = (c) => {
  const boxes = c.selected.some((el) => el.type !== "line");
  return unless(c.readOnly || !boxes, [
    {
      label: "Girar 90° no sentido horário",
      onClick: () => c.patch((el) => ({ rot: turn(el.rot + 90) })),
    },
    {
      label: "Girar 90° no sentido anti-horário",
      onClick: () => c.patch((el) => ({ rot: turn(el.rot - 90) })),
    },
    "-",
    {
      label: "Inverter horizontalmente",
      onClick: () => c.patch((el) => ({ flipH: !el.flipH })),
    },
    {
      label: "Inverter verticalmente",
      onClick: () => c.patch((el) => ({ flipV: !el.flipV })),
    },
  ]);
};
const layoutItems = (c) =>
  unless(
    c.readOnly,
    LAYOUTS.map((l) => ({
      label: l.name,
      checked: c.slide.layout === l.id,
      onClick: () => c.ui.setLayout(l.id),
    }))
  );
const paste = (c) => ({
  label: "Colar",
  icon: ClipboardPaste,
  shortcut: "Ctrl+V",
  onClick: c.pasteMenu,
  disabled: c.readOnly,
});

function slideItems(c) {
  const { index, total } = c;
  return [
    ...unless(c.readOnly, [
      {
        label: "Novo slide",
        icon: Plus,
        shortcut: "Ctrl+M",
        onClick: () => c.ui.addSlide(),
      },
      { label: "Duplicar slide", icon: CopyPlus, onClick: c.duplicateSlide },
      {
        label: "Excluir slide",
        icon: Trash2,
        onClick: c.removeSlide,
        disabled: total < 2,
      },
      {
        label: "Pular slide",
        icon: EyeOff,
        checked: c.slide.hidden,
        onClick: c.toggleHidden,
      },
      "-",
      {
        label: "Mover slide",
        disabled: total < 2,
        submenu: [
          {
            label: "Para cima",
            onClick: () => c.moveSlide(index - 1),
            disabled: index === 0,
          },
          {
            label: "Para baixo",
            onClick: () => c.moveSlide(index + 1),
            disabled: index === total - 1,
          },
          {
            label: "Para o início",
            onClick: () => c.moveSlide(0),
            disabled: index === 0,
          },
          {
            label: "Para o final",
            onClick: () => c.moveSlide(total - 1),
            disabled: index === total - 1,
          },
        ],
      },
      "-",
      {
        label: "Plano de fundo",
        icon: ImageIcon,
        onClick: () => c.ui.openDialog("background"),
      },
      { label: "Aplicar layout", submenu: layoutItems(c) },
      {
        label: "Transição",
        icon: Clapperboard,
        onClick: () => c.ui.openPanel("transition"),
      },
      { label: "Tema", icon: Palette, onClick: () => c.ui.openPanel("theme") },
    ]),
  ];
}
export const slideMenuItems = slideItems;

export function canvasMenuItems(c) {
  if (!c.selected.length)
    return [
      paste(c),
      "-",
      ...unless(c.readOnly, [
        {
          label: "Plano de fundo",
          icon: ImageIcon,
          onClick: () => c.ui.openDialog("background"),
        },
        { label: "Aplicar layout", submenu: layoutItems(c) },
        {
          label: "Tema",
          icon: Palette,
          onClick: () => c.ui.openPanel("theme"),
        },
        {
          label: "Transição",
          icon: Clapperboard,
          onClick: () => c.ui.openPanel("transition"),
        },
      ]),
    ];
  return [
    {
      label: "Recortar",
      icon: Scissors,
      shortcut: "Ctrl+X",
      onClick: c.cut,
      disabled: c.readOnly,
    },
    { label: "Copiar", icon: Copy, shortcut: "Ctrl+C", onClick: c.copy },
    paste(c),
    ...unless(c.readOnly, [
      {
        label: "Duplicar",
        icon: CopyPlus,
        shortcut: "Ctrl+D",
        onClick: c.duplicate,
      },
      { label: "Excluir", icon: Trash2, shortcut: "Delete", onClick: c.remove },
      "-",
      { label: "Ordem", submenu: orderItems(c) },
      { label: "Alinhar", submenu: alignItems(c) },
      { label: "Girar", submenu: rotateItems(c) },
      "-",
      {
        label: "Opções de formatação",
        icon: SlidersHorizontal,
        onClick: () => c.ui.openPanel("format"),
      },
    ]),
  ];
}

/** Barra de menus. c: o que o editor tem e sabe fazer (SlidesEditor.jsx). */
export function buildMenus(c) {
  const { readOnly, text: t, ui, history } = c;
  const some = c.selected.length > 0;
  const size = t && (t.state.fontSize || t.font.size);
  return [
    {
      label: "Arquivo",
      items: [
        {
          label: "Baixar em PowerPoint (.pptx)",
          icon: Download,
          onClick: c.downloadPptx,
        },
        {
          label: "Baixar em PDF, pela impressão",
          icon: Printer,
          shortcut: "Ctrl+P",
          onClick: c.print,
        },
        {
          label: "Baixar imagem deste slide (.png)",
          icon: ImageIcon,
          onClick: c.downloadPicture,
        },
        {
          label: "Baixar texto com notas (.txt)",
          icon: FileText,
          onClick: c.downloadText,
        },
        "-",
        {
          label: "Configuração da página",
          icon: FileCog,
          onClick: () => ui.openDialog("page"),
          disabled: readOnly,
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
          onClick: history.undo,
          disabled: readOnly || !history.canUndo,
        },
        {
          label: "Refazer",
          icon: Redo2,
          shortcut: "Ctrl+Y",
          onClick: history.redo,
          disabled: readOnly || !history.canRedo,
        },
        "-",
        {
          label: "Recortar",
          icon: Scissors,
          shortcut: "Ctrl+X",
          onClick: c.cut,
          disabled: readOnly || !some,
        },
        {
          label: "Copiar",
          icon: Copy,
          shortcut: "Ctrl+C",
          onClick: c.copy,
          disabled: !some,
        },
        paste(c),
        {
          label: "Duplicar",
          icon: CopyPlus,
          shortcut: "Ctrl+D",
          onClick: c.duplicate,
          disabled: readOnly || !some,
        },
        {
          label: "Excluir",
          icon: Trash2,
          shortcut: "Delete",
          onClick: c.remove,
          disabled: readOnly || !some,
        },
        "-",
        { label: "Selecionar tudo", shortcut: "Ctrl+A", onClick: c.selectAll },
      ],
    },
    {
      label: "Ver",
      items: [
        ...c.presentItems.map((it, i) => ({
          label: it.label,
          shortcut: it.shortcut,
          icon: i ? undefined : Play,
          onClick: it.run,
        })),
        "-",
        {
          label: "Visualização em grade",
          icon: LayoutGrid,
          checked: c.grid,
          onClick: c.toggleGrid,
        },
        {
          label: "Notas do apresentador",
          checked: c.showNotes,
          onClick: c.toggleNotes,
        },
        {
          label: "Guias de alinhamento",
          checked: c.snap,
          onClick: c.toggleSnap,
          disabled: readOnly,
        },
        "-",
        {
          label: "Zoom",
          submenu: ZOOMS.map((z) => ({
            label: zoomLabel(z),
            checked: c.zoom === z,
            onClick: () => c.setZoom(z),
          })),
        },
        { label: "Tela cheia", icon: Maximize, onClick: c.fullscreen },
      ],
    },
    {
      label: "Inserir",
      items: unless(readOnly, [
        {
          label: "Imagem",
          icon: ImageIcon,
          submenu: [
            { label: "Fazer upload do computador", onClick: ui.pickImage },
            { label: "Por URL", onClick: () => ui.openDialog("imageUrl") },
          ],
        },
        {
          label: "Caixa de texto",
          icon: Type,
          onClick: () => ui.setTool("text"),
        },
        {
          label: "Forma",
          icon: Shapes,
          submenu: SHAPES.map((s) => ({
            label: s.label,
            onClick: () => ui.setTool(`shape:${s.id}`),
          })),
        },
        {
          label: "Linha",
          icon: Slash,
          submenu: [
            { label: "Linha", onClick: () => ui.setTool("line") },
            { label: "Seta", onClick: () => ui.setTool("arrow") },
          ],
        },
        "-",
        {
          label: "Link",
          shortcut: "Ctrl+K",
          onClick: () => ui.openDialog("link"),
          disabled: !t?.editing,
        },
        "-",
        {
          label: "Novo slide",
          icon: Plus,
          shortcut: "Ctrl+M",
          onClick: () => ui.addSlide(),
        },
      ]),
    },
    {
      label: "Formatar",
      items: [
        {
          label: "Texto",
          disabled: !t,
          submenu: t && [
            {
              label: "Negrito",
              shortcut: "Ctrl+B",
              checked: t.state.bold,
              onClick: () => t.cmd((x) => x.toggleBold()),
            },
            {
              label: "Itálico",
              shortcut: "Ctrl+I",
              checked: t.state.italic,
              onClick: () => t.cmd((x) => x.toggleItalic()),
            },
            {
              label: "Sublinhado",
              shortcut: "Ctrl+U",
              checked: t.state.underline,
              onClick: () => t.cmd((x) => x.toggleUnderline()),
            },
            {
              label: "Tachado",
              checked: t.state.strike,
              onClick: () => t.cmd((x) => x.toggleStrike()),
            },
            {
              label: "Sobrescrito",
              onClick: () => t.cmd((x) => x.toggleSuperscript()),
            },
            {
              label: "Subscrito",
              onClick: () => t.cmd((x) => x.toggleSubscript()),
            },
            "-",
            {
              label: "Aumentar a fonte",
              shortcut: "Ctrl+Shift+.",
              onClick: () => t.setFont("size", Math.min(400, size + 1)),
            },
            {
              label: "Diminuir a fonte",
              shortcut: "Ctrl+Shift+,",
              onClick: () => t.setFont("size", Math.max(1, size - 1)),
            },
          ],
        },
        {
          label: "Alinhar o texto",
          disabled: !t,
          submenu: t && [
            ...[
              ["left", "À esquerda"],
              ["center", "Ao centro"],
              ["right", "À direita"],
              ["justify", "Justificado"],
            ].map(([id, label]) => ({
              label,
              checked: t.state.align === id,
              onClick: () => t.cmd((x) => x.setTextAlign(id)),
            })),
            "-",
            ...[
              ["top", "No topo da caixa"],
              ["middle", "No meio da caixa"],
              ["bottom", "Na base da caixa"],
            ].map(([id, label]) => ({
              label,
              checked: t.valign === id,
              onClick: () => t.setValign(id),
            })),
          ],
        },
        {
          label: "Espaçamento entre linhas",
          disabled: !t,
          submenu:
            t &&
            LINE_HEIGHTS.map((l) => ({
              label: l.label,
              checked: String(t.state.lineHeight) === l.value,
              onClick: () => t.cmd((x) => x.setLineHeight(l.value)),
            })),
        },
        {
          label: "Marcadores e numeração",
          disabled: !t,
          submenu: t && [
            {
              label: "Lista com marcadores",
              checked: t.state.list === "bulletList",
              onClick: () => t.cmd((x) => x.toggleBulletList()),
            },
            {
              label: "Lista numerada",
              checked: t.state.list === "orderedList",
              onClick: () => t.cmd((x) => x.toggleOrderedList()),
            },
            "-",
            { label: "Aumentar recuo", onClick: () => t.indent(1) },
            { label: "Diminuir recuo", onClick: () => t.indent(-1) },
          ],
        },
        "-",
        { label: "Limpar formatação", onClick: () => t.clear(), disabled: !t },
        "-",
        {
          label: "Opções de formatação",
          icon: SlidersHorizontal,
          onClick: () => ui.openPanel("format"),
          disabled: readOnly || !some,
        },
      ],
    },
    { label: "Slide", items: slideItems(c) },
    {
      label: "Organizar",
      items: [
        { label: "Ordem", submenu: orderItems(c) },
        { label: "Alinhar", submenu: alignItems(c) },
        { label: "Alinhar ao slide", submenu: alignItems(c, true) },
        {
          label: "Distribuir",
          submenu: unless(readOnly || c.selected.length < 3, [
            { label: "Horizontalmente", onClick: () => c.distribute("h") },
            { label: "Verticalmente", onClick: () => c.distribute("v") },
          ]),
        },
        { label: "Girar", submenu: rotateItems(c) },
      ],
    },
    {
      label: "Ferramentas",
      items: [
        {
          label: "Verificação ortográfica",
          checked: c.spell,
          onClick: c.toggleSpell,
        },
      ],
    },
    {
      label: "Ajuda",
      items: [
        {
          label: "Atalhos do teclado",
          icon: Keyboard,
          onClick: () => ui.openDialog("shortcuts"),
        },
      ],
    },
  ];
}
