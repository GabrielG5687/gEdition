import {
  BarChart3,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Download,
  Eye,
  EyeOff,
  Funnel,
  Keyboard,
  Link as LinkIcon,
  ListChecks,
  MessageSquarePlus,
  Pencil,
  Plus,
  Printer,
  Redo2,
  Scissors,
  Search,
  Snowflake,
  Sparkles,
  StickyNote,
  Table2,
  Trash2,
  Undo2,
} from "lucide-react";
import { CHART_TYPES } from "./charts.js";
import { colName } from "./model.js";
import { chipIcon } from "./ChipIcon.jsx";
import { CHIP_TYPES } from "./sheetsChips.logic.js";
import { noteAt, threadsAt } from "./sheetsMarks.logic.js";

const FORMATS = [
  ["Automático", null],
  ["Texto simples", "@"],
  "-",
  ["Número", "#,##0.00"],
  ["Porcentagem", "0.00%"],
  ["Científico", "0.00E+00"],
  "-",
  ["Financeiro", "#,##0.00;(#,##0.00)"],
  ["Moeda", '"R$" #,##0.00'],
  ["Moeda arredondada", '"R$" #,##0'],
  "-",
  ["Data", "dd/mm/yyyy"],
  ["Hora", "hh:mm:ss"],
  ["Data e hora", "dd/mm/yyyy hh:mm:ss"],
  ["Duração", "[h]:mm:ss"],
];
const FUNCTIONS = [
  "SOMA",
  "MÉDIA",
  "CONT.NÚM",
  "MÁXIMO",
  "MÍNIMO",
  "SE",
  "PROCV",
  "SOMASE",
  "CONT.SE",
  "SEERRO",
  "HOJE",
  "CONCATENAR",
];
const ZOOMS = [50, 75, 90, 100, 125, 150, 200];

/** Comentário e nota da célula ativa. */
function markItems({ sheet, sel }, ui) {
  const { r, c } = sel.active;
  return [
    {
      label: threadsAt(sheet, r, c).length ? "Ver comentário" : "Comentário",
      icon: MessageSquarePlus,
      shortcut: "Ctrl+Alt+M",
      edit: true,
      onClick: () => ui.openMark("comment"),
    },
    {
      label: noteAt(sheet, r, c) ? "Editar nota" : "Inserir nota",
      icon: StickyNote,
      shortcut: "Shift+F2",
      edit: true,
      onClick: () => ui.openMark("note"),
    },
  ];
}

/** Itens marcados com `edit` somem em somente leitura; divisórias soltas também. */
export function visibleItems(items, readOnly) {
  if (!readOnly) return items;
  const out = [];
  for (const item of items) {
    if (!item || item.edit) continue;
    if (item === "-" && (!out.length || out[out.length - 1] === "-")) continue;
    out.push(
      item.submenu
        ? { ...item, submenu: visibleItems(item.submenu, readOnly) }
        : item
    );
  }
  if (out[out.length - 1] === "-") out.pop();
  return out;
}

const plural = (n, one, many) => (n > 1 ? `${n} ${many}` : `1 ${one}`);
const wordsOf = ({ r1, r2, c1, c2 }) => ({
  rows: plural(r2 - r1 + 1, "linha", "linhas"),
  cols: plural(c2 - c1 + 1, "coluna", "colunas"),
});
const chartItems = (ui) =>
  CHART_TYPES.map(([type, label]) => ({
    label,
    onClick: () => ui.insertChart(type),
  }));
const clipboardItems = (ui) => [
  {
    label: "Recortar",
    icon: Scissors,
    shortcut: "Ctrl+X",
    edit: true,
    onClick: () => ui.copy(true),
  },
  {
    label: "Copiar",
    icon: Copy,
    shortcut: "Ctrl+C",
    onClick: () => ui.copy(false),
  },
  {
    label: "Colar",
    icon: ClipboardPaste,
    shortcut: "Ctrl+V",
    edit: true,
    onClick: () => ui.pasteFromMenu("all"),
  },
  {
    label: "Colar especial",
    edit: true,
    submenu: [
      {
        label: "Somente valores",
        shortcut: "Ctrl+Shift+V",
        onClick: () => ui.pasteFromMenu("values"),
      },
      {
        label: "Somente formatação",
        onClick: () => ui.pasteFromMenu("format"),
      },
    ],
  },
];

export function buildMenus(ctl, ui) {
  const { sheet, sel } = ctl;
  const { active, range } = sel;
  const style = sheet.cells.get(`${active.r},${active.c}`)?.s || {};
  const words = wordsOf(range);
  const toggle = (label, name, shortcut) => ({
    label,
    shortcut,
    checked: Boolean(style[name]),
    onClick: () => ctl.toggleStyle(name),
  });
  const freezeItems = (dim) => {
    const cur = sheet.frozen[dim === "row" ? "rows" : "cols"] || 0;
    const word = dim === "row" ? "linha" : "coluna";
    const upto = (dim === "row" ? active.r : active.c) + 1;
    const item = (label, n) => ({
      label,
      checked: cur === n,
      onClick: () => ctl.freeze(dim, n),
    });
    return [
      item(`Nenhuma ${word}`, 0),
      item(`1 ${word}`, 1),
      item(`2 ${word}s`, 2),
      ...(upto > 2
        ? [
            item(
              `Até a ${word} ${dim === "row" ? upto : colName(upto - 1)}`,
              upto
            ),
          ]
        : []),
    ];
  };
  const charts = ctl.book.charts.filter((c) => c.sheetId === sheet.id);
  const names = Object.fromEntries(CHART_TYPES);

  const menus = [
    {
      label: "Arquivo",
      items: [
        {
          label: "Baixar cópia (.xlsx)",
          icon: Download,
          onClick: ui.exportXlsx,
        },
        {
          label: "Baixar só esta página",
          icon: Download,
          submenu: [
            { label: "CSV (ponto e vírgula)", onClick: ui.exportCsv },
            { label: "TSV (tabulação)", onClick: ui.exportTsv },
          ],
        },
        {
          label: "Imprimir ou gerar PDF",
          icon: Printer,
          shortcut: "Ctrl+P",
          onClick: ui.print,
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
          edit: true,
          disabled: !ctl.canUndo,
          onClick: ctl.undo,
        },
        {
          label: "Refazer",
          icon: Redo2,
          shortcut: "Ctrl+Y",
          edit: true,
          disabled: !ctl.canRedo,
          onClick: ctl.redo,
        },
        "-",
        ...clipboardItems(ui),
        "-",
        {
          label: "Excluir valores",
          icon: Trash2,
          shortcut: "Delete",
          edit: true,
          onClick: ui.clear,
        },
        {
          label: `Excluir ${words.rows}`,
          edit: true,
          onClick: () => ctl.removeLines("row"),
        },
        {
          label: `Excluir ${words.cols}`,
          edit: true,
          onClick: () => ctl.removeLines("col"),
        },
        "-",
        {
          label: ui.readOnly ? "Localizar" : "Localizar e substituir",
          icon: Search,
          shortcut: "Ctrl+H",
          onClick: () => ui.openDialog("find"),
        },
      ],
    },
    {
      label: "Ver",
      items: [
        {
          label: "Congelar",
          icon: Snowflake,
          edit: true,
          submenu: [...freezeItems("row"), "-", ...freezeItems("col")],
        },
        {
          label: "Linhas de grade",
          edit: true,
          checked: sheet.gridlines !== false,
          onClick: () =>
            ctl.setSheetProps(sheet.id, {
              gridlines: sheet.gridlines === false,
            }),
        },
        {
          label: "Fórmulas",
          icon: Eye,
          shortcut: "Ctrl+`",
          checked: ui.showFormulas,
          onClick: ui.toggleFormulas,
        },
        "-",
        {
          label: "Zoom",
          submenu: ZOOMS.map((z) => ({
            label: `${z}%`,
            checked: ui.zoom === z,
            onClick: () => ui.setZoom(z),
          })),
        },
        { label: "Tela cheia", onClick: ui.fullscreen },
      ],
    },
    {
      label: "Inserir",
      edit: true,
      items: [
        {
          label: `${words.rows} acima`,
          onClick: () => ctl.insertLines("row", "before"),
        },
        {
          label: `${words.rows} abaixo`,
          onClick: () => ctl.insertLines("row", "after"),
        },
        {
          label: `${words.cols} à esquerda`,
          onClick: () => ctl.insertLines("col", "before"),
        },
        {
          label: `${words.cols} à direita`,
          onClick: () => ctl.insertLines("col", "after"),
        },
        {
          label: "Mais linhas no fim…",
          onClick: () => ui.openAddLines("row"),
        },
        {
          label: "Mais colunas no fim…",
          onClick: () => ui.openAddLines("col"),
        },
        "-",
        { label: "Página", icon: Plus, onClick: ctl.addSheet },
        {
          label: "Função",
          submenu: FUNCTIONS.map((name) => ({
            label: name,
            onClick: () => ui.insertFunction(name),
          })),
        },
        {
          label: "Link",
          icon: LinkIcon,
          shortcut: "Ctrl+K",
          onClick: () => ui.openDialog("link"),
        },
        { label: "Gráfico", icon: BarChart3, submenu: chartItems(ui) },
        "-",
        ...markItems(ctl, ui),
        "-",
        {
          label: "Tabelas pré-criadas",
          icon: Table2,
          onClick: ui.openTables,
        },
        {
          label: "Menu suspenso",
          icon: ListChecks,
          onClick: ui.editDropdown,
        },
        {
          label: "Ícones inteligentes",
          icon: Sparkles,
          submenu: CHIP_TYPES.map(([type, label]) => ({
            label,
            icon: chipIcon(type),
            onClick: () => ui.insertChip(type),
          })),
        },
      ],
    },
    {
      label: "Formatar",
      edit: true,
      items: [
        {
          label: "Número",
          submenu: FORMATS.map((f) =>
            f === "-"
              ? f
              : {
                  label: f[0],
                  checked: (style.fmt || null) === f[1],
                  onClick: () => ctl.applyStyle({ fmt: f[1] }),
                }
          ),
        },
        {
          label: "Texto",
          submenu: [
            toggle("Negrito", "b", "Ctrl+B"),
            toggle("Itálico", "i", "Ctrl+I"),
            toggle("Sublinhado", "u", "Ctrl+U"),
            toggle("Tachado", "st"),
          ],
        },
        {
          label: "Alinhamento",
          submenu: [
            ...[
              ["left", "À esquerda"],
              ["center", "Centro"],
              ["right", "À direita"],
            ].map(([ha, label]) => ({
              label,
              checked: style.ha === ha,
              onClick: () => ctl.applyStyle({ ha }),
            })),
            "-",
            ...[
              ["top", "Superior"],
              ["middle", "Meio"],
              ["bottom", "Inferior"],
            ].map(([va, label]) => ({
              label,
              checked: (style.va || "bottom") === va,
              onClick: () =>
                ctl.applyStyle({ va: va === "bottom" ? null : va }),
            })),
          ],
        },
        toggle("Quebra de texto", "wrap"),
        {
          label: "Mesclar células",
          submenu: [
            { label: "Mesclar tudo", onClick: () => ctl.merge("all") },
            { label: "Mesclar horizontalmente", onClick: () => ctl.merge("h") },
            { label: "Mesclar verticalmente", onClick: () => ctl.merge("v") },
            { label: "Desfazer mesclagem", onClick: () => ctl.merge("none") },
          ],
        },
        "-",
        {
          label: "Limpar formatação",
          shortcut: "Ctrl+\\",
          onClick: () => ctl.applyStyle(null),
        },
      ],
    },
    {
      label: "Dados",
      edit: true,
      items: [
        {
          label: "Classificar intervalo (A → Z)",
          onClick: () => ctl.sort(true),
        },
        {
          label: "Classificar intervalo (Z → A)",
          onClick: () => ctl.sort(false),
        },
        "-",
        {
          label: sheet.filter ? "Remover filtro" : "Criar um filtro",
          icon: Funnel,
          shortcut: "Ctrl+Shift+L",
          onClick: ctl.toggleFilter,
        },
        {
          label: "Reaplicar filtro",
          disabled: !Object.keys(sheet.filter?.columns || {}).length,
          onClick: ctl.reapplyFilter,
        },
        "-",
        {
          label: "Validação de dados",
          icon: ListChecks,
          onClick: ui.openRules,
        },
        { label: "Cortar espaços em branco", onClick: ctl.trimSpaces },
      ],
    },
    ...(charts.length
      ? [
          {
            label: "Gráficos",
            items: charts.map((c, i) => ({
              label: c.title || `${names[c.type]} ${i + 1}`,
              icon: BarChart3,
              onClick: () => ui.openChart(c),
            })),
          },
        ]
      : []),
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
  return visibleItems(menus, ui.readOnly).map((m) => ({
    ...m,
    items: visibleItems(m.items, ui.readOnly),
  }));
}

export function gridMenuItems(ctl, ui, area) {
  const { range } = ctl.sel;
  const words = wordsOf(range);
  const rows = area !== "col";
  const cols = area !== "row";
  const lines = (dim, word) => [
    {
      label: `Ocultar ${word}`,
      edit: true,
      onClick: () => ctl.hideLines(dim, true),
    },
    {
      label:
        dim === "row" ? "Mostrar linhas ocultas" : "Mostrar colunas ocultas",
      edit: true,
      onClick: () => ctl.hideLines(dim, false),
    },
  ];
  return visibleItems(
    [
      ...clipboardItems(ui),
      "-",
      ...(rows
        ? [
            {
              label: `Inserir ${words.rows} acima`,
              edit: true,
              onClick: () => ctl.insertLines("row", "before"),
            },
            {
              label: `Inserir ${words.rows} abaixo`,
              edit: true,
              onClick: () => ctl.insertLines("row", "after"),
            },
          ]
        : []),
      ...(cols
        ? [
            {
              label: `Inserir ${words.cols} à esquerda`,
              edit: true,
              onClick: () => ctl.insertLines("col", "before"),
            },
            {
              label: `Inserir ${words.cols} à direita`,
              edit: true,
              onClick: () => ctl.insertLines("col", "after"),
            },
          ]
        : []),
      "-",
      ...(rows
        ? [
            {
              label: `Excluir ${words.rows}`,
              edit: true,
              onClick: () => ctl.removeLines("row"),
            },
          ]
        : []),
      ...(cols
        ? [
            {
              label: `Excluir ${words.cols}`,
              edit: true,
              onClick: () => ctl.removeLines("col"),
            },
          ]
        : []),
      {
        label: "Excluir valores",
        icon: Trash2,
        edit: true,
        onClick: ctl.clearValues,
      },
      "-",
      ...(area === "row" ? lines("row", words.rows) : []),
      ...(area === "col"
        ? [
            ...lines("col", words.cols),
            {
              label: "Ajustar à largura dos dados",
              edit: true,
              onClick: () => ctl.autoFit("col", range.c1, range.c2),
            },
            {
              label: "Classificar A → Z",
              edit: true,
              onClick: () => ctl.sort(true),
            },
            {
              label: "Classificar Z → A",
              edit: true,
              onClick: () => ctl.sort(false),
            },
          ]
        : []),
      ...markItems(ctl, ui),
      {
        label: "Inserir link",
        icon: LinkIcon,
        edit: true,
        onClick: () => ui.openDialog("link"),
      },
      {
        label: "Menu suspenso",
        icon: ListChecks,
        edit: true,
        onClick: ui.editDropdown,
      },
    ],
    ui.readOnly
  );
}

export function chartMenuItems(ctl, ui, chart) {
  return visibleItems(
    [
      {
        label: "Editar gráfico",
        icon: Pencil,
        edit: true,
        onClick: () => ui.openChart(chart),
      },
      {
        label: "Duplicar gráfico",
        icon: CopyPlus,
        edit: true,
        onClick: () => ctl.cloneChart(chart),
      },
      { label: "Copiar gráfico", icon: Copy, onClick: () => ui.copy(false) },
      {
        label: "Baixar em SVG",
        icon: Download,
        onClick: () => ui.exportChart(chart, "svg"),
      },
      {
        label: "Baixar em PNG",
        icon: Download,
        onClick: () => ui.exportChart(chart, "png"),
      },
      "-",
      {
        label: "Excluir gráfico",
        icon: Trash2,
        edit: true,
        onClick: () => ctl.removeChart(chart.id),
      },
    ],
    ui.readOnly
  );
}

export function sheetMenuItems(ctl, ui, page, index, colorItems) {
  const { sheets } = ctl.book;
  const lastVisible = sheets.filter((s) => !s.hidden).length <= 1;
  return visibleItems(
    [
      {
        label: "Renomear",
        icon: Pencil,
        edit: true,
        onClick: () => ui.startRename(page.id),
      },
      {
        label: "Duplicar",
        icon: CopyPlus,
        edit: true,
        onClick: () => ctl.duplicateSheet(page.id),
      },
      { label: "Mudar cor", edit: true, submenu: colorItems },
      {
        label: "Ocultar página",
        icon: EyeOff,
        edit: true,
        disabled: lastVisible,
        onClick: () => ctl.setSheetProps(page.id, { hidden: true }),
      },
      "-",
      {
        label: "Mover para a direita",
        edit: true,
        disabled: index === sheets.length - 1,
        onClick: () => ctl.moveSheet(page.id, 1),
      },
      {
        label: "Mover para a esquerda",
        edit: true,
        disabled: index === 0,
        onClick: () => ctl.moveSheet(page.id, -1),
      },
      "-",
      {
        label: "Excluir",
        icon: Trash2,
        edit: true,
        disabled: lastVisible,
        onClick: () => ui.confirmRemoveSheet(page),
      },
    ],
    ui.readOnly
  );
}
