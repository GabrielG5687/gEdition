// Imagem do gEdition Docs: alças para redimensionar e girar, posição na página e
// ligação com comentários. O desenho no editor é um NodeView em DOM puro (não recria a
// tela a cada movimento); o documento só muda ao soltar o mouse.
import ImageExt from "@tiptap/extension-image";
import { mergeAttributes } from "@tiptap/core";
import { NodeSelection, Plugin } from "@tiptap/pm/state";
import {
  borderCss,
  handleCursor,
  imageStyle,
  isFloating,
  isMovable,
  layoutMode,
  moveImage,
  normLayout,
  normRotation,
  resizeImage,
  rotatedBounds,
  snapRotation,
  wrapAt,
} from "./docsImage.logic.js";

const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

/** Imagem selecionada: { node, pos } ou null. */
export function selectedImage(state) {
  const { selection } = state;
  return selection instanceof NodeSelection &&
    selection.node.type.name === "image"
    ? { node: selection.node, pos: selection.from }
    : null;
}

/** Muda atributos da imagem selecionada sem perder a seleção. */
export function setImageAttrs(editor, attrs, pos = null) {
  const at = pos ?? selectedImage(editor.state)?.pos;
  if (at == null || editor.state.doc.nodeAt(at)?.type.name !== "image")
    return false;
  const { tr } = editor.state;
  Object.entries(attrs).forEach(([key, value]) =>
    tr.setNodeAttribute(at, key, value)
  );
  editor.view.dispatch(tr);
  return true;
}

// Há letra embaixo do ponto? (o espaço vazio do parágrafo não conta)
function textAtPoint(x, y) {
  const caret = document.caretPositionFromPoint?.(x, y);
  const range = caret ? null : document.caretRangeFromPoint?.(x, y);
  const node = caret?.offsetNode || range?.startContainer;
  if (node?.nodeType !== 3) return false;
  const offset = caret ? caret.offset : range.startOffset;
  const near = document.createRange();
  near.setStart(node, Math.max(0, offset - 1));
  near.setEnd(node, Math.min(node.length, offset + 1));
  return Array.from(near.getClientRects()).some(
    (r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  );
}

/** Imagem (elemento) no ponto clicado, inclusive a que está atrás do texto. */
export function imageElementAt(view, event) {
  const direct = event.target.closest?.(".gd-img");
  if (direct) return view.dom.contains(direct) ? direct : null;
  const { clientX: x, clientY: y } = event;
  const behind = Array.from(
    view.dom.querySelectorAll('.gd-img[data-layout="behind"]')
  ).filter((el) => {
    const r = el.firstElementChild.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  });
  return behind.length && !textAtPoint(x, y) ? behind[behind.length - 1] : null;
}

/** Posição no documento da imagem desenhada em um elemento, ou null. */
export function imagePosOf(view, el) {
  let pos = null;
  view.state.doc.descendants((node, at) => {
    if (pos != null) return false;
    if (node.type.name === "image" && view.nodeDOM(at) === el) pos = at;
    return pos == null;
  });
  return pos;
}

// Tamanho ocupado (já com o giro) e posição da caixa na área do texto, sem o zoom.
function boxInRoot(view, dom) {
  const root = view.dom.getBoundingClientRect();
  const zoom = root.width / view.dom.offsetWidth || 1;
  const r = dom.firstElementChild.getBoundingClientRect();
  const area = dom.parentElement.getBoundingClientRect();
  return {
    x: (r.left - area.left) / zoom,
    top: (r.top - root.top) / zoom,
    width: r.width / zoom,
    height: r.height / zoom,
    full: area.width / zoom,
    rootHeight: root.height / zoom,
    zoom,
  };
}

/**
 * Leva a imagem com texto ao redor para um ponto da página (x e top na área do texto).
 * Ela é ancorada no parágrafo que está nessa altura, para acompanhar o texto dele.
 */
export function moveWrapped(editor, start, { x, top }) {
  const { view } = editor;
  let pos = start;
  // Mudar de parágrafo reorganiza as linhas: confere o resultado e acerta a diferença
  for (let round = 0; round < 3; round += 1) {
    const { doc } = view.state;
    const node = doc.nodeAt(pos);
    const dom = view.nodeDOM(pos);
    if (node?.type.name !== "image" || !dom?.firstElementChild) return;
    const now = boxInRoot(view, dom);
    if (round && Math.abs(now.top - top) <= 2) return;
    let anchor = pos;
    let anchorTop = now.top - (Number(node.attrs.y) || 0);
    if (doc.resolve(pos).depth === 0) {
      const rootTop = view.dom.getBoundingClientRect().top;
      let first = null;
      let best = null;
      doc.forEach((block, offset) => {
        const el = offset === pos ? null : view.nodeDOM(offset);
        if (!(el instanceof HTMLElement) || block.type.name === "image") return;
        const at = {
          pos: offset,
          top: (el.getBoundingClientRect().top - rootTop) / now.zoom,
        };
        first = first || at;
        if (at.top <= top + 1) best = at;
      });
      best = best || first;
      if (best) {
        anchor = best.pos;
        if (anchor !== pos + node.nodeSize) anchorTop = best.top;
      }
    }
    const attrs = {
      ...node.attrs,
      ...wrapAt(x, now.width, now.full),
      y: Math.max(0, Math.round(top - anchorTop)) || null,
    };
    const { tr } = view.state;
    const keys = ["layout", "x", "y"];
    if (anchor === pos || anchor === pos + node.nodeSize) {
      if (keys.every((k) => attrs[k] === node.attrs[k])) return;
      keys.forEach((k) => tr.setNodeAttribute(pos, k, attrs[k]));
    } else {
      tr.delete(pos, pos + node.nodeSize);
      pos = tr.mapping.map(anchor);
      tr.insert(pos, node.type.create(attrs));
      tr.setSelection(NodeSelection.create(tr.doc, pos));
    }
    view.dispatch(tr);
  }
}

function createImageView({ node: initial, editor, getPos }) {
  let node = initial;
  let dragging = false;

  const dom = document.createElement("div");
  dom.className = "gd-img";
  dom.dataset.nodeViewWrapper = "true"; // a barra flutuante se posiciona pela caixa abaixo
  const box = document.createElement("div");
  box.className = "gd-img-box";
  const img = document.createElement("img");
  img.draggable = false;
  const size = document.createElement("span");
  size.className = "gd-img-size";
  size.hidden = true;
  box.append(img);
  dom.append(box);

  // A rotação por CSS não reserva espaço: a margem faz o texto respeitar a imagem girada.
  const fitBox = () => {
    const angle = normRotation(box.dataset.angle);
    if (!angle) {
      box.style.margin = "";
      return;
    }
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    const b = rotatedBounds(w, h, angle);
    box.style.margin = `${(b.height - h) / 2}px ${(b.width - w) / 2}px`;
  };

  const paint = ({ width, height, rotation }) => {
    const w = parseFloat(width);
    const h = parseFloat(height);
    box.style.width = width || "";
    img.style.width = width ? "100%" : "";
    img.style.aspectRatio =
      w && h && !String(width).endsWith("%") ? `${w} / ${h}` : "";
    const angle = normRotation(rotation);
    box.dataset.angle = angle;
    box.style.transform = angle ? `rotate(${angle}deg)` : "";
    box.querySelectorAll("[data-handle]").forEach((el) => {
      if (el.dataset.handle !== "rotate")
        el.style.cursor = handleCursor(el.dataset.handle, angle);
    });
    fitBox();
  };

  // Posição própria: só nos ajustes em que a imagem anda livre.
  const place = ({ layout, x, y }) => {
    const side = /^wrap-/.test(layout || ""); // encostada: contorno feito pelo CSS
    const free = isMovable(layout) && !side;
    const down = Math.max(0, Number(y) || 0);
    box.style.left = free ? `${Number(x) || 0}px` : "";
    box.style.top = free && layout !== "break" ? `${Number(y) || 0}px` : "";
    // Acima da imagem o texto usa a linha inteira
    dom.style.paddingTop = side && down ? `${down}px` : "";
    dom.style.shapeOutside = side && down ? `inset(${down}px 0 0 0)` : "";
    box.style.translate = "";
  };

  const apply = () => {
    const { src, alt, title, layout } = node.attrs;
    if (img.getAttribute("src") !== src) img.src = src || "";
    img.alt = alt || "";
    if (title) img.title = title;
    else img.removeAttribute("title");
    dom.dataset.layout = normLayout(layout) || "left";
    const border = borderCss(node.attrs);
    img.style.outline = border.outline;
    img.style.outlineOffset = border.offset;
    place(node.attrs);
    paint(node.attrs);
  };

  const commit = (attrs) => {
    const pos = getPos();
    if (typeof pos === "number") setImageAttrs(editor, attrs, pos);
  };

  // Arrasta com o mouse ou o dedo; Esc cancela. O zoom da página entra na conta.
  const drag = (event, onMove, onEnd) => {
    if (event.button || !editor.isEditable) return;
    event.preventDefault();
    event.stopPropagation();
    const handle = event.currentTarget;
    const start = { x: event.clientX, y: event.clientY };
    handle.setPointerCapture?.(event.pointerId);
    dragging = true;
    dom.classList.add("gd-img--dragging");
    let last = null;
    const move = (e) => {
      size.hidden = false;
      last = onMove(e, e.clientX - start.x, e.clientY - start.y);
    };
    const finish = (keep) => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      dragging = false;
      dom.classList.remove("gd-img--dragging");
      size.hidden = true;
      if (keep && last) onEnd(last);
      else apply();
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    const key = (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      finish(false);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
  };

  const startResize = (event) => {
    const handle = event.currentTarget.dataset.handle;
    const zoom = dom.getBoundingClientRect().width / dom.offsetWidth || 1;
    const width = img.offsetWidth;
    const height = img.offsetHeight;
    const maxWidth = dom.parentElement?.clientWidth || Infinity;
    if (!width || !height) return;
    drag(
      event,
      (_e, dx, dy) => {
        const next = resizeImage({
          handle,
          width,
          height,
          dx: dx / zoom,
          dy: dy / zoom,
          angle: node.attrs.rotation,
          maxWidth,
        });
        size.textContent = `${next.width} × ${next.height}`;
        const attrs = {
          width: `${next.width}px`,
          // Cantos: sem altura própria, a imagem segue a proporção do arquivo
          height:
            handle.length === 2 && !node.attrs.height
              ? null
              : `${next.height}px`,
        };
        const { layout, rotation, x, y } = node.attrs;
        const wraps = layoutMode(layout) === "wrap";
        if (
          isMovable(layout) &&
          !/^wrap-/.test(layout) &&
          !normRotation(rotation)
        ) {
          // O lado oposto à alça fica parado
          const moved = moveImage(
            { x, y },
            handle.includes("w") ? width - next.width : 0,
            handle.includes("n") && isFloating(layout)
              ? height - next.height
              : 0,
            { maxX: maxWidth - next.width, minY: -Infinity, maxY: Infinity }
          );
          attrs.x = moved.x;
          attrs.y = isFloating(layout) ? moved.y : wraps ? y : null;
        }
        place({ ...node.attrs, ...attrs });
        paint({ ...node.attrs, ...attrs });
        return attrs;
      },
      commit
    );
  };

  // Quebrar texto anda para os lados; ajustar texto, atrás e na frente do texto, para qualquer lugar.
  const startMove = (event) => {
    const { layout, x, y } = node.attrs;
    if (event.button || !editor.isEditable || !isMovable(layout)) return;
    const pos = getPos();
    if (typeof pos === "number")
      editor
        .chain()
        .focus(null, { scrollIntoView: false })
        .setNodeSelection(pos)
        .run();
    if (layoutMode(layout) === "wrap") {
      const from = boxInRoot(editor.view, dom);
      const clamp = (v, max) => Math.min(Math.max(0, max), Math.max(0, v));
      drag(
        event,
        (_e, dx, dy) => {
          if (Math.hypot(dx, dy) < 3) {
            size.hidden = true;
            box.style.translate = "";
            return null;
          }
          const next = {
            x: clamp(from.x + dx / from.zoom, from.full - from.width),
            top: clamp(
              from.top + dy / from.zoom,
              from.rootHeight - from.height
            ),
          };
          size.textContent = `${Math.round(next.x)}, ${Math.round(next.top)}`;
          // O texto se reorganiza ao soltar
          box.style.translate = `${next.x - from.x}px ${next.top - from.top}px`;
          return next;
        },
        (next) => {
          box.style.translate = "";
          const at = getPos();
          if (typeof at === "number") moveWrapped(editor, at, next);
        }
      );
      return;
    }
    const root = editor.view.dom;
    const zoom = dom.getBoundingClientRect().width / dom.offsetWidth || 1;
    const top =
      (dom.getBoundingClientRect().top - root.getBoundingClientRect().top) /
      zoom;
    const bounds = {
      maxX: dom.offsetWidth - box.offsetWidth,
      minY: -top,
      maxY: root.offsetHeight - top - box.offsetHeight,
    };
    drag(
      event,
      (_e, dx, dy) => {
        if (Math.hypot(dx, dy) < 3) {
          size.hidden = true;
          place(node.attrs);
          return null;
        }
        const next = moveImage({ x, y }, dx / zoom, dy / zoom, bounds);
        const attrs = isFloating(layout) ? next : { x: next.x };
        size.textContent = isFloating(layout)
          ? `${next.x || 0}, ${next.y || 0}`
          : `${next.x || 0}`;
        place({ ...node.attrs, ...attrs });
        return attrs;
      },
      commit
    );
  };
  img.addEventListener("pointerdown", startMove);
  // O arraste nativo do navegador levaria a imagem para outro parágrafo
  dom.addEventListener("dragstart", (event) => {
    if (isMovable(node.attrs.layout)) event.preventDefault();
  });

  const startRotate = (event) => {
    const r = box.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    drag(
      event,
      (e) => {
        const deg =
          (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI + 90;
        const angle = snapRotation(deg, e.shiftKey ? 15 : 0);
        size.textContent = `${angle}°`;
        // Só gira durante o movimento; o espaço no texto é refeito ao soltar
        box.style.transform = `rotate(${angle}deg)`;
        return { rotation: angle || null };
      },
      commit
    );
  };

  HANDLES.forEach((h) => {
    const el = document.createElement("span");
    el.className = `gd-img-handle gd-img-handle--${h}`;
    el.dataset.handle = h;
    el.addEventListener("pointerdown", startResize);
    box.append(el);
  });
  const rotate = document.createElement("span");
  rotate.className = "gd-img-handle gd-img-handle--rotate";
  rotate.dataset.handle = "rotate";
  rotate.title = "Girar (Shift: de 15 em 15 graus)";
  rotate.addEventListener("pointerdown", startRotate);
  box.append(rotate, size);

  const observer =
    typeof ResizeObserver === "function" ? new ResizeObserver(fitBox) : null;
  observer?.observe(box);
  apply();

  return {
    dom,
    update(next) {
      if (next.type !== node.type) return false;
      node = next;
      if (!dragging) apply();
      return true;
    },
    stopEvent: (event) => Boolean(event.target?.closest?.("[data-handle]")),
    ignoreMutation: (mutation) => mutation.type !== "selection",
    destroy: () => observer?.disconnect(),
  };
}

const numberAttr = (name, key) => ({
  default: null,
  parseHTML: (el) => Math.round(Number(el.getAttribute(name))) || null,
  renderHTML: (a) => (a[key] ? { [name]: a[key] } : {}),
});

const dataAttr = (name, key) => ({
  default: null,
  parseHTML: (el) => el.getAttribute(name) || null,
  renderHTML: (a) => (a[key] ? { [name]: a[key] } : {}),
});

export const DocsImage = ImageExt.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: (el) => {
          const value = el.style.width || el.getAttribute("width");
          return /^\d+(\.\d+)?$/.test(value || "") ? `${value}px` : value;
        },
        renderHTML: () => ({}), // vai no style (renderHTML do nó)
      },
      height: dataAttr("data-height", "height"),
      rotation: {
        default: null,
        parseHTML: (el) =>
          normRotation(el.getAttribute("data-rotation")) || null,
        renderHTML: (a) => (a.rotation ? { "data-rotation": a.rotation } : {}),
      },
      layout: {
        default: null,
        parseHTML: (el) => normLayout(el.getAttribute("data-layout")),
        renderHTML: (a) => (a.layout ? { "data-layout": a.layout } : {}),
      },
      x: numberAttr("data-x", "x"),
      y: numberAttr("data-y", "y"),
      borderWidth: {
        default: null,
        parseHTML: (el) => Number(el.getAttribute("data-border-width")) || null,
        renderHTML: (a) =>
          a.borderWidth ? { "data-border-width": a.borderWidth } : {},
      },
      borderColor: dataAttr("data-border-color", "borderColor"),
      borderStyle: dataAttr("data-border-style", "borderStyle"),
      commentIds: dataAttr("data-comment-ids", "commentIds"),
    };
  },
  renderHTML({ node, HTMLAttributes }) {
    const style = imageStyle(node.attrs);
    return [
      "img",
      mergeAttributes(
        this.options.HTMLAttributes,
        HTMLAttributes,
        style ? { style } : {}
      ),
    ];
  },
  addNodeView() {
    return createImageView;
  },
  // Setas movem a imagem solta (Shift: passo de 1 px)
  addKeyboardShortcuts() {
    const nudge = (dx, dy) => () => {
      const image = selectedImage(this.editor.state);
      if (!image || !isMovable(image.node.attrs.layout)) return false;
      const el = this.editor.view.nodeDOM(image.pos);
      if (layoutMode(image.node.attrs.layout) === "wrap") {
        const now = boxInRoot(this.editor.view, el);
        moveWrapped(this.editor, image.pos, {
          x: Math.min(now.full - now.width, Math.max(0, now.x + dx)),
          top: Math.max(0, now.top + dy),
        });
        return true;
      }
      const floating = isFloating(image.node.attrs.layout);
      if (!floating && dy) return false;
      const next = moveImage(image.node.attrs, dx, dy, {
        maxX: el.offsetWidth - el.firstElementChild.offsetWidth,
        minY: -Infinity,
        maxY: Infinity,
      });
      return setImageAttrs(this.editor, floating ? next : { x: next.x });
    };
    const keys = {};
    [
      ["ArrowLeft", -1, 0],
      ["ArrowRight", 1, 0],
      ["ArrowUp", 0, -1],
      ["ArrowDown", 0, 1],
    ].forEach(([key, dx, dy]) => {
      keys[key] = nudge(dx * 10, dy * 10);
      keys[`Shift-${key}`] = nudge(dx, dy);
    });
    return keys;
  },
  addProseMirrorPlugins() {
    return [
      ...(this.parent?.() || []),
      new Plugin({
        props: {
          handleDOMEvents: {
            // Clique na imagem atrás do texto, onde não há letra por cima
            mousedown: (view, event) => {
              if (event.button || event.shiftKey || !view.editable)
                return false;
              if (event.target.closest?.(".gd-img")) return false;
              const el = imageElementAt(view, event);
              const pos = el && imagePosOf(view, el);
              if (pos == null) return false;
              event.preventDefault();
              view.focus();
              view.dispatch(
                view.state.tr.setSelection(
                  NodeSelection.create(view.state.doc, pos)
                )
              );
              return true;
            },
          },
        },
      }),
    ];
  },
});
