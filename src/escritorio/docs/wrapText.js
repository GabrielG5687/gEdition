// Contorna com texto as imagens em "Ajustar texto" que não estão encostadas em um dos lados.
// Mede as palavras e coloca decorações (vão e quebra de linha); o documento não muda.
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { toTokens, wrapLines } from "./wrapText.logic.js";

const wrapKey = new PluginKey("wrapText");
const EMPTY = "[]";
const GAP_X = 16;
const GAP_Y = 6;
const MAX_ROUNDS = 6;

let canvas = null;
const context = () => {
  canvas = canvas || document.createElement("canvas").getContext("2d");
  return canvas;
};

const isWrap = (node) =>
  node.type.name === "image" && node.attrs.layout === "wrap";

function hasWrap(doc) {
  let found = false;
  doc.descendants((node) => {
    if (isWrap(node)) found = true;
    return !found && !node.isTextblock;
  });
  return found;
}

// Palavras de um bloco com a largura de cada uma. Os estilos vêm do texto já desenhado.
// Devolve null se o texto da tela não corresponder ao do documento.
function readTokens(node, pos, el) {
  const texts = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const parent = walker.currentNode.parentElement;
    if (!parent.closest(".ProseMirror-widget"))
      texts.push({ parent, left: walker.currentNode.data.length });
  }
  const styles = new Map();
  const styleOf = (parent) => {
    if (!styles.has(parent)) {
      const cs = getComputedStyle(parent);
      styles.set(parent, {
        font: `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`,
        height: parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2,
        spacing: parseFloat(cs.letterSpacing) || 0,
      });
    }
    return styles.get(parent);
  };
  const runs = [];
  let ok = true;
  node.forEach((child, offset) => {
    const start = pos + 1 + offset;
    if (!child.isText) {
      if (child.type.name === "hardBreak")
        runs.push({ pos: start, br: true, height: styleOf(el).height });
      else ok = false;
      return;
    }
    let done = 0;
    while (done < child.text.length) {
      const current = texts[0];
      if (!current) {
        ok = false;
        return;
      }
      if (!current.left) {
        texts.shift();
        continue;
      }
      const take = Math.min(current.left, child.text.length - done);
      const style = styleOf(current.parent);
      runs.push({
        pos: start + done,
        text: child.text.slice(done, done + take),
        height: style.height,
        measure: (text) => {
          const ctx = context();
          ctx.font = style.font;
          return ctx.measureText(text).width + text.length * style.spacing;
        },
      });
      current.left -= take;
      done += take;
    }
  });
  return ok ? toTokens(runs) : null;
}

function measure(view) {
  const root = view.dom;
  const base = root.getBoundingClientRect();
  const zoom = base.width / root.offsetWidth || 1;
  const rectOf = (el) => {
    const r = el.getBoundingClientRect();
    return {
      left: (r.left - base.left) / zoom,
      right: (r.right - base.left) / zoom,
      top: (r.top - base.top) / zoom,
      bottom: (r.bottom - base.top) / zoom,
    };
  };
  const blocks = new Map(); // bloco de texto → imagens que o alcançam
  const pushes = new Map(); // tabela, linha etc.: vai para baixo da imagem

  const visit = (node, pos, hole) => {
    const el = view.nodeDOM(pos);
    if (!(el instanceof HTMLElement)) return;
    const r = rectOf(el);
    if (node.isTextblock && !node.type.spec.code) {
      if (r.top >= hole.bottom) return;
      const entry = blocks.get(pos) || { node, el, r, holes: [] };
      entry.holes.push(hole);
      blocks.set(pos, entry);
      return;
    }
    if (
      node.type.name.endsWith("List") ||
      ["listItem", "taskItem", "blockquote"].includes(node.type.name)
    ) {
      node.forEach((child, offset) => visit(child, pos + 1 + offset, hole));
      return;
    }
    // Outras imagens com texto ao redor ou soltas não ocupam a linha
    if (
      node.type.name === "image" &&
      /^(wrap|behind|front)/.test(node.attrs.layout || "")
    )
      return;
    // Desconta o empurrão atual para achar onde o bloco estaria sem ele
    const prev = el.previousElementSibling;
    const pushed = prev?.classList.contains("gd-wrap-push")
      ? prev.offsetHeight
      : 0;
    const height = Math.round(hole.bottom - (r.top - pushed));
    if (height > 0) pushes.set(pos, Math.max(height, pushes.get(pos) || 0));
  };

  view.state.doc.descendants((node, pos, parent, index) => {
    if (!isWrap(node)) return !node.isTextblock;
    const box = view.nodeDOM(pos)?.firstElementChild;
    if (!box) return false;
    const r = rectOf(box);
    if (r.bottom - r.top < 2) return false; // imagem ainda carregando
    const hole = {
      left: r.left - GAP_X,
      right: r.right + GAP_X,
      top: r.top - GAP_Y,
      bottom: r.bottom + GAP_Y,
    };
    let at = pos + node.nodeSize;
    for (let i = index + 1; i < parent.childCount; i += 1) {
      visit(parent.child(i), at, hole);
      at += parent.child(i).nodeSize;
    }
    return false;
  });

  const items = [];
  pushes.forEach((height, pos) => items.push({ pos, type: "push", height }));
  blocks.forEach(({ node, el, r, holes }, pos) => {
    const cs = getComputedStyle(el);
    const px = (name) => parseFloat(cs[name]) || 0;
    const left = r.left + px("paddingLeft") + px("borderLeftWidth");
    const top = r.top + px("paddingTop") + px("borderTopWidth");
    const width = r.right - px("paddingRight") - px("borderRightWidth") - left;
    const tokens = readTokens(node, pos, el);
    if (!tokens?.length) return;
    const lines = wrapLines({
      tokens,
      width,
      indent: px("textIndent"),
      holes: holes.map((h) => ({
        left: h.left - left,
        right: h.right - left,
        top: h.top - top,
        bottom: h.bottom - top,
      })),
    });
    if (!lines.length) return;
    items.push({ pos, type: "block", end: pos + node.nodeSize });
    items.push(...lines);
  });
  return items;
}

const TAGS = { br: "br", gap: "span", push: "div" };

function element(item) {
  const el = document.createElement(TAGS[item.type]);
  el.className = `gd-wrap-${item.type}`;
  if (item.type === "br") return el;
  el.contentEditable = "false";
  if (item.type === "gap") el.style.width = `${item.width}px`;
  else el.style.height = `${item.height}px`;
  return el;
}

function decorations(doc, items) {
  return DecorationSet.create(
    doc,
    items.map((item, i) =>
      item.type === "block"
        ? Decoration.node(item.pos, item.end, { class: "gd-wrapped" })
        : Decoration.widget(item.pos, () => element(item), {
            // Na mesma posição, a quebra vem antes do vão da linha seguinte
            side: -100 + i / 1000,
            ignoreSelection: true,
            key: `wrap-${item.type}-${item.pos}-${
              item.width ?? item.height ?? i
            }`,
          })
    )
  );
}

export const WrapText = Extension.create({
  name: "wrapText",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: wrapKey,
        state: {
          init: () => ({ key: EMPTY, deco: DecorationSet.empty }),
          apply(tr, value, _old, state) {
            const items = tr.getMeta(wrapKey);
            if (items)
              return {
                key: JSON.stringify(items),
                deco: decorations(state.doc, items),
              };
            if (!tr.docChanged || value.key === EMPTY) return value;
            // Vale até a nova medição, feita antes de a tela ser desenhada
            return { key: "", deco: value.deco.map(tr.mapping, tr.doc) };
          },
        },
        props: { decorations: (state) => wrapKey.getState(state).deco },
        view(view) {
          let running = false;
          let frame = 0;
          const run = () => {
            // No meio de uma composição (acentos, teclado do celular) mexer no texto a cancelaria
            if (running || view.isDestroyed || view.composing) return;
            if (
              wrapKey.getState(view.state).key === EMPTY &&
              !hasWrap(view.state.doc)
            )
              return;
            running = true;
            try {
              // Um bloco mais alto desce os seguintes: repete até as posições não mudarem
              for (let round = 0; round < MAX_ROUNDS; round += 1) {
                const items = measure(view);
                if (JSON.stringify(items) === wrapKey.getState(view.state).key)
                  break;
                view.dispatch(
                  view.state.tr
                    .setMeta(wrapKey, items)
                    .setMeta("addToHistory", false)
                );
              }
            } finally {
              running = false;
            }
          };
          const schedule = () => {
            if (frame) return;
            frame = requestAnimationFrame(() => {
              frame = 0;
              run();
            });
          };
          const onLoad = (e) => {
            if (e.target.tagName === "IMG") schedule();
          };
          view.dom.addEventListener("load", onLoad, true);
          view.dom.addEventListener("compositionend", schedule);
          const observer = new ResizeObserver(schedule);
          observer.observe(view.dom);
          document.fonts?.ready?.then(schedule);
          schedule();
          return {
            update: (_view, prev) => {
              if (prev.doc !== view.state.doc) run();
            },
            destroy: () => {
              cancelAnimationFrame(frame);
              observer.disconnect();
              view.dom.removeEventListener("load", onLoad, true);
              view.dom.removeEventListener("compositionend", schedule);
            },
          };
        },
      }),
    ];
  },
});
