// Extensões próprias do gEdition Docs (vindas do gEdition) que o TipTap não traz prontas.
import { Extension, Node, Mark, mergeAttributes } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { joinCommentIds, splitCommentIds } from "./docsImage.logic.js";

// Marca que liga um trecho do texto a um comentário (o conteúdo do comentário fica fora do documento).
// excludes: '' permite comentários sobrepostos; inclusive: false evita que o texto digitado
// logo depois do trecho entre no comentário.
export const CommentMark = Mark.create({
  name: "comment",
  inclusive: false,
  excludes: "",
  addAttributes() {
    return {
      commentId: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-comment-id"),
        renderHTML: (a) => ({ "data-comment-id": a.commentId }),
      },
    };
  },
  parseHTML: () => [{ tag: "span[data-comment-id]" }],
  renderHTML({ HTMLAttributes }) {
    return [
      "span",
      mergeAttributes({ class: "comment-mark" }, HTMLAttributes),
      0,
    ];
  },
  addCommands() {
    return {
      // addMark direto (e não setMark) para não sobrescrever outro comentário no mesmo trecho.
      setComment:
        (commentId) =>
        ({ state, tr, dispatch }) => {
          const { from, to, empty, node } = state.selection;
          if (empty) return false;
          // Imagem é um bloco sem texto: o vínculo fica num atributo dela
          if (node?.type.name === "image") {
            tr.setNodeAttribute(
              from,
              "commentIds",
              joinCommentIds([
                ...splitCommentIds(node.attrs.commentIds),
                commentId,
              ])
            );
            if (dispatch) dispatch(tr);
            return true;
          }
          tr.addMark(from, to, this.type.create({ commentId }));
          if (dispatch) dispatch(tr);
          return true;
        },
      unsetComment:
        (commentId) =>
        ({ tr, dispatch }) => {
          tr.doc.descendants((node, pos) => {
            const ids = splitCommentIds(node.attrs.commentIds);
            if (ids.includes(commentId))
              tr.setNodeAttribute(
                pos,
                "commentIds",
                joinCommentIds(ids.filter((id) => id !== commentId))
              );
            node.marks.forEach((m) => {
              if (m.type === this.type && m.attrs.commentId === commentId)
                tr.removeMark(pos, pos + node.nodeSize, m);
            });
          });
          if (dispatch) dispatch(tr);
          return true;
        },
    };
  },
});

// Posição (from/to) de cada comentário no documento.
export function commentAnchors(doc) {
  const out = {};
  const extend = (id, pos, end) => {
    const a = out[id] || (out[id] = { from: pos, to: end });
    a.from = Math.min(a.from, pos);
    a.to = Math.max(a.to, end);
  };
  doc.descendants((node, pos) => {
    if (!node.isText) {
      splitCommentIds(node.attrs.commentIds).forEach((id) =>
        extend(id, pos, pos + node.nodeSize)
      );
      return true;
    }
    node.marks.forEach((m) => {
      if (m.type.name === "comment")
        extend(m.attrs.commentId, pos, pos + node.nodeSize);
    });
    return false;
  });
  return out;
}

// Comentários no ponto do cursor (do mais externo para o mais interno).
export function commentIdsAt(state) {
  const { node } = state.selection;
  if (node?.type.name === "image")
    return splitCommentIds(node.attrs.commentIds);
  const $p = state.doc.resolve(state.selection.from);
  const marks = [...$p.marks(), ...($p.nodeAfter?.marks || [])];
  return [
    ...new Set(
      marks
        .filter((m) => m.type.name === "comment")
        .map((m) => m.attrs.commentId)
    ),
  ];
}

// Quebra de página manual (Inserir > Quebra de página). Na impressão força nova página.
export const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  parseHTML: () => [{ tag: "div[data-page-break]" }],
  renderHTML: () => ["div", { "data-page-break": "", class: "page-break" }],
  addCommands() {
    return {
      setPageBreak:
        () =>
        ({ commands }) =>
          commands.insertContent({ type: this.name }),
    };
  },
  addKeyboardShortcuts() {
    return { "Mod-Enter": () => this.editor.commands.setPageBreak() };
  },
});

// Número da página (usado no cabeçalho/rodapé). No editor mostra "#"; no .docx vira o campo PAGE.
export const PageNumber = Node.create({
  name: "pageNumber",
  group: "inline",
  inline: true,
  atom: true,
  parseHTML: () => [{ tag: "span[data-page-number]" }],
  // O número em si vem do CSS (--pn), para cada página mostrar o seu.
  renderHTML: () => [
    "span",
    { "data-page-number": "", class: "page-number", title: "Número da página" },
  ],
  renderText: () => "#",
  addCommands() {
    return {
      insertPageNumber:
        () =>
        ({ commands }) =>
          commands.insertContent({ type: this.name }),
    };
  },
});

// Cor de fundo da célula (sombreamento do Word), para TableCell e TableHeader.
export const cellBackground = {
  backgroundColor: {
    default: null,
    parseHTML: (el) =>
      el.getAttribute("data-bg") || el.style.backgroundColor || null,
    renderHTML: (a) =>
      a.backgroundColor
        ? {
            "data-bg": a.backgroundColor,
            style: `background-color: ${a.backgroundColor}`,
          }
        : {},
  },
};

// Destaque dos resultados de Localizar e substituir (decorações; não altera o documento).
export const searchKey = new PluginKey("geditionSearch");
export const SearchHighlight = Extension.create({
  name: "searchHighlight",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: searchKey,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, old) {
            const meta = tr.getMeta(searchKey);
            if (meta) {
              return DecorationSet.create(
                tr.doc,
                meta.matches.map((m, i) =>
                  Decoration.inline(m.from, m.to, {
                    class:
                      i === meta.current ? "search-hit current" : "search-hit",
                  })
                )
              );
            }
            return old.map(tr.mapping, tr.doc);
          },
        },
        props: { decorations: (state) => searchKey.getState(state) },
      }),
    ];
  },
});

// Procura texto dentro de cada bloco (atravessa trechos com formatações diferentes).
export function findMatches(doc, query, matchCase) {
  const out = [];
  if (!query) return out;
  const needle = matchCase ? query : query.toLowerCase();
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    let text = "";
    const map = [];
    node.forEach((child, offset) => {
      if (child.isText) {
        for (let i = 0; i < child.text.length; i++)
          map.push(pos + 1 + offset + i);
        text += child.text;
      } else {
        map.push(pos + 1 + offset);
        text += "￼";
      }
    });
    const hay = matchCase ? text : text.toLowerCase();
    for (
      let i = hay.indexOf(needle);
      i !== -1;
      i = hay.indexOf(needle, i + needle.length)
    ) {
      out.push({ from: map[i], to: map[i + needle.length - 1] + 1 });
    }
    return false;
  });
  return out;
}

// Tamanho da fonte em pt, guardado na marca textStyle (como a cor e a família da fonte).
export const FontSize = Extension.create({
  name: "fontSize",
  addOptions: () => ({ types: ["textStyle"] }),
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (el) => {
              const v = el.style.fontSize;
              if (!v) return null;
              const n = parseFloat(v);
              return v.endsWith("px") ? Math.round(n * 0.75) : n;
            },
            renderHTML: (attrs) =>
              attrs.fontSize ? { style: `font-size: ${attrs.fontSize}pt` } : {},
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setFontSize:
        (size) =>
        ({ chain }) =>
          chain().setMark("textStyle", { fontSize: size }).run(),
      unsetFontSize:
        () =>
        ({ chain }) =>
          chain()
            .setMark("textStyle", { fontSize: null })
            .removeEmptyTextStyle()
            .run(),
    };
  },
});

// Entrelinha (1, 1.15, 1.5, 2…) e recuo à esquerda (em níveis de 0,5 pol) para parágrafos e títulos.
export const ParagraphFormat = Extension.create({
  name: "paragraphFormat",
  addOptions: () => ({ types: ["paragraph", "heading"], maxIndent: 8 }),
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (el) => el.style.lineHeight || null,
            renderHTML: (attrs) =>
              attrs.lineHeight
                ? { style: `line-height: ${attrs.lineHeight}` }
                : {},
          },
          // Recuo em níveis de 0,5 pol (48 px); pode ser fracionário quando vem de um .docx.
          indent: {
            default: 0,
            parseHTML: (el) =>
              Math.round(((parseFloat(el.style.marginLeft) || 0) / 48) * 100) /
              100,
            renderHTML: (attrs) =>
              attrs.indent
                ? { style: `margin-left: ${attrs.indent * 48}px` }
                : {},
          },
          // Espaço antes/depois do parágrafo, em pt (null = padrão do editor).
          spaceBefore: {
            default: null,
            parseHTML: (el) =>
              el.style.marginTop ? parseFloat(el.style.marginTop) : null,
            renderHTML: (attrs) =>
              attrs.spaceBefore != null
                ? { style: `margin-top: ${attrs.spaceBefore}pt` }
                : {},
          },
          spaceAfter: {
            default: null,
            parseHTML: (el) =>
              el.style.marginBottom ? parseFloat(el.style.marginBottom) : null,
            renderHTML: (attrs) =>
              attrs.spaceAfter != null
                ? { style: `margin-bottom: ${attrs.spaceAfter}pt` }
                : {},
          },
        },
      },
    ];
  },
  addCommands() {
    const update =
      (fn) =>
      ({ state, tr, dispatch }) => {
        const { from, to } = state.selection;
        let changed = false;
        state.doc.nodesBetween(from, to, (node, pos) => {
          if (!this.options.types.includes(node.type.name)) return;
          const attrs = fn(node.attrs);
          if (attrs) {
            tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs });
            changed = true;
          }
        });
        if (changed && dispatch) dispatch(tr);
        return changed;
      };
    const max = this.options.maxIndent;
    return {
      // Remove a formatação do trecho mas mantém os comentários (unsetAllMarks os apagaria).
      clearFormatting:
        () =>
        ({ state, tr, dispatch }) => {
          const { from, to } = state.selection;
          Object.values(state.schema.marks).forEach((t) => {
            if (t.name !== "comment") tr.removeMark(from, to, t);
          });
          if (dispatch) dispatch(tr);
          return true;
        },
      setLineHeight: (lineHeight) => update(() => ({ lineHeight })),
      indent: () =>
        update((a) => (a.indent < max ? { indent: a.indent + 1 } : null)),
      outdent: () =>
        update((a) => (a.indent > 0 ? { indent: a.indent - 1 } : null)),
    };
  },
  addKeyboardShortcuts() {
    // Tab dentro de lista aninha o item; fora de lista, aumenta o recuo do parágrafo.
    return {
      Tab: () =>
        this.editor.isActive("listItem") || this.editor.isActive("taskItem")
          ? this.editor.commands.sinkListItem(
              this.editor.isActive("taskItem") ? "taskItem" : "listItem"
            )
          : this.editor.commands.indent(),
      "Shift-Tab": () =>
        this.editor.isActive("listItem") || this.editor.isActive("taskItem")
          ? this.editor.commands.liftListItem(
              this.editor.isActive("taskItem") ? "taskItem" : "listItem"
            )
          : this.editor.commands.outdent(),
    };
  },
});
