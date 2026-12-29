import React, { useCallback, useEffect, useRef, useState } from "react";
import { Backdrop, ElementView, useSlidePaint } from "./SlideView.jsx";
import { bbox, moveEl } from "./model.js";
import { boundsOf } from "./slidesOperations.logic.js";
import {
  drawnElement,
  elementsInside,
  resizeBox,
  rotationAt,
  snapBox,
  straightEnd,
} from "./slidesCanvas.logic.js";

const HANDLES = [
  ["nw", -1, -1],
  ["n", 0, -1],
  ["ne", 1, -1],
  ["e", 1, 0],
  ["se", 1, 1],
  ["s", 0, 1],
  ["sw", -1, 1],
  ["w", -1, 0],
];
const boxStyle = (el) => {
  const b = bbox(el);
  return {
    left: b.x,
    top: b.y,
    width: b.w,
    height: b.h,
    transform: el.rot ? `rotate(${el.rot}deg)` : undefined,
  };
};

/**
 * Área de edição do slide aberto. Toda medida está em pixels do slide; o zoom é um scale().
 * Enquanto a pessoa arrasta, só esta tela muda: a alteração vai para a apresentação uma vez,
 * ao soltar, e é um passo só no desfazer.
 */
export default function Canvas({
  deck,
  slide,
  zoom,
  selection,
  onSelect,
  editingId,
  editorNode,
  onEdit,
  onStopEditing,
  tool,
  onTool,
  apply,
  snap,
  readOnly,
  onMenu,
  onFiles,
}) {
  const slideRef = useRef(null);
  const [moving, setMoving] = useState(null); // id → objeto como está sendo arrastado
  const [guides, setGuides] = useState([]);
  const [marquee, setMarquee] = useState(null);
  const [draft, setDraft] = useState(null);
  const pressedRef = useRef(false);
  const dragRef = useRef(null); // cancela o arraste em andamento
  const paint = useSlidePaint(slide, deck);

  const elements = moving
    ? slide.elements.map((el) => moving.get(el.id) || el)
    : slide.elements;
  const selected = elements.filter((el) => selection.includes(el.id));
  const one = selected.length === 1 ? selected[0] : null;

  useEffect(() => () => dragRef.current?.(), []);
  // Perdeu a permissão ou a sala no meio do arraste: nada fica pela metade
  useEffect(() => {
    if (readOnly) dragRef.current?.();
  }, [readOnly]);

  const toSlide = (e) => {
    const r = slideRef.current.getBoundingClientRect();
    return [(e.clientX - r.left) / zoom, (e.clientY - r.top) / zoom];
  };

  /** onMove(dx, dy, evento, x, y); onEnd(mexeu, evento). Esc cancela. */
  const drag = (e, onMove, onEnd) => {
    dragRef.current?.();
    const [sx, sy] = toSlide(e);
    let moved = false;
    const clear = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", clear);
      window.removeEventListener("keydown", key, true);
      dragRef.current = null;
      pressedRef.current = false;
      setMoving(null);
      setGuides([]);
      setMarquee(null);
      setDraft(null);
    };
    const move = (ev) => {
      const [x, y] = toSlide(ev);
      if (!moved && Math.hypot(x - sx, y - sy) * zoom < 3) return;
      moved = true;
      onMove(x - sx, y - sy, ev, x, y);
    };
    const up = (ev) => {
      clear();
      onEnd?.(moved, ev);
    };
    const key = (ev) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      clear();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", clear);
    window.addEventListener("keydown", key, true);
    dragRef.current = clear;
  };

  const show = (list) => setMoving(new Map(list.map((el) => [el.id, el])));

  const startMove = (e, ids) => {
    const chosen = slide.elements.filter((el) => ids.includes(el.id));
    if (!chosen.length) return;
    const bounds = boundsOf(chosen);
    const others = slide.elements
      .filter((el) => !ids.includes(el.id))
      .map(bbox);
    let delta = null;
    const wasAlone = selection.length === 1 && selection[0] === chosen[0].id;
    drag(
      e,
      (dx, dy, ev) => {
        let [mx, my] = [dx, dy];
        if (ev.shiftKey) {
          if (Math.abs(dx) > Math.abs(dy)) my = 0;
          else mx = 0;
        }
        if (snap && !ev.altKey) {
          const near = snapBox(
            { ...bounds, x: bounds.x + mx, y: bounds.y + my },
            others,
            deck.size,
            6 / zoom
          );
          // Com Shift a direção é da pessoa: a guia não puxa para o lado
          if (!ev.shiftKey || mx) mx += near.dx;
          if (!ev.shiftKey || my) my += near.dy;
          setGuides(near.lines);
        } else setGuides([]);
        delta = { dx: mx, dy: my };
        show(chosen.map((el) => moveEl(el, mx, my)));
      },
      (moved, ev) => {
        if (moved && delta)
          apply({ type: "move", slideId: slide.id, ids, ...delta });
        // Clique numa caixa que já estava escolhida: entra no texto
        else if (
          !moved &&
          wasAlone &&
          chosen[0].type === "shape" &&
          chosen[0].text
        )
          onEdit(chosen[0].id, { x: ev.clientX, y: ev.clientY });
      }
    );
  };

  const startDrawing = (e) => {
    const [x0, y0] = toSlide(e);
    const isLine = tool === "line" || tool === "arrow";
    let area = null;
    drag(
      e,
      (dx, dy, ev, x, y) => {
        if (isLine) {
          const [x2, y2] = ev.shiftKey ? straightEnd(x0, y0, x, y) : [x, y];
          area = { x1: x0, y1: y0, x2, y2 };
        } else {
          let [w, h] = [Math.abs(dx), Math.abs(dy)];
          if (ev.shiftKey) w = h = Math.max(w, h);
          area = { x: dx < 0 ? x0 - w : x0, y: dy < 0 ? y0 - h : y0, w, h };
        }
        setDraft(area);
      },
      (moved) => {
        const el = drawnElement(
          tool,
          (moved && area) || { x: x0, y: y0 },
          deck.theme
        );
        const out = apply({
          type: "addElements",
          slideId: slide.id,
          elements: [el],
        });
        onTool("select");
        if (!out) return;
        onSelect(out.selection);
        if (tool === "text") onEdit(out.selection[0], "end");
      }
    );
  };

  const startMarquee = (e) => {
    const [x0, y0] = toSlide(e);
    const before = e.shiftKey ? selection : [];
    onSelect(before);
    drag(e, (dx, dy) => {
      const area = {
        x: Math.min(x0, x0 + dx),
        y: Math.min(y0, y0 + dy),
        w: Math.abs(dx),
        h: Math.abs(dy),
      };
      setMarquee(area);
      onSelect([
        ...new Set([...before, ...elementsInside(slide.elements, area)]),
      ]);
    });
  };

  const onPointerDown = (e) => {
    const node = e.target.closest?.(".gs-el[data-id]");
    const id = node && slideRef.current.contains(node) ? node.dataset.id : null;
    if (id && id === editingId) return; // clique dentro do texto em edição
    // O teclado passa a valer para o slide, e não para o botão ou campo usado antes
    e.currentTarget.focus({ preventScroll: true });
    pressedRef.current = true;
    const release = () => {
      pressedRef.current = false;
    };
    window.addEventListener("pointerup", release, { once: true });
    if (e.button === 2) {
      if (id && !selection.includes(id)) onSelect([id]);
      return;
    }
    if (e.button !== 0) return;
    if (editingId) onStopEditing();
    if (tool !== "select" && !readOnly) {
      e.preventDefault();
      startDrawing(e);
      return;
    }
    if (!id) {
      startMarquee(e);
      return;
    }
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      onSelect(
        selection.includes(id)
          ? selection.filter((i) => i !== id)
          : [...selection, id]
      );
      return;
    }
    const ids = selection.includes(id) ? selection : [id];
    if (ids !== selection) onSelect(ids);
    if (!readOnly) startMove(e, ids);
  };

  const startResize = (el, hx, hy) => (e) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    let patch = null;
    drag(
      e,
      (dx, dy, ev) => {
        const ratio =
          (el.type === "image" && hx !== 0 && hy !== 0) !== ev.shiftKey;
        patch = resizeBox(el, hx, hy, dx, dy, ratio);
        if (el.autoHeight && hy) patch.autoHeight = false;
        show([{ ...el, ...patch }]);
      },
      () =>
        patch &&
        apply({ type: "patch", slideId: slide.id, ids: [el.id], patch })
    );
  };
  const startRotate = (el) => (e) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    let rot = null;
    drag(
      e,
      (dx, dy, ev, x, y) => {
        rot = rotationAt(el, x, y, ev.shiftKey);
        show([{ ...el, rot }]);
      },
      () =>
        rot != null &&
        apply({
          type: "patch",
          slideId: slide.id,
          ids: [el.id],
          patch: { rot },
        })
    );
  };
  const startEnd = (el, first) => (e) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const [ox, oy, fx, fy] = first
      ? [el.x1, el.y1, el.x2, el.y2]
      : [el.x2, el.y2, el.x1, el.y1];
    let patch = null;
    drag(
      e,
      (dx, dy, ev) => {
        const [x, y] = ev.shiftKey
          ? straightEnd(fx, fy, ox + dx, oy + dy)
          : [ox + dx, oy + dy];
        patch = first ? { x1: x, y1: y } : { x2: x, y2: y };
        show([{ ...el, ...patch }]);
      },
      () =>
        patch &&
        apply({ type: "patch", slideId: slide.id, ids: [el.id], patch })
    );
  };

  // Tab passa pelos objetos: o que recebe o foco fica escolhido
  const onFocus = (e) => {
    if (pressedRef.current || !e.target.matches?.(".gs-el[data-id]")) return;
    const { id } = e.target.dataset;
    if (!(selection.length === 1 && selection[0] === id)) onSelect([id]);
  };

  const onDrop = (e) => {
    const files = [...(e.dataTransfer?.files || [])].filter((f) =>
      f.type.startsWith("image/")
    );
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault();
    if (files.length && !readOnly) {
      const [x, y] = toSlide(e);
      onFiles(files, { x, y });
    }
  };

  const editorFor = useCallback(
    (el) => (editingId === el.id ? editorNode : null),
    [editingId, editorNode]
  );

  return (
    <div
      className={`gs-stage tool-${tool.split(":")[0]}${
        readOnly ? " gs-stage--read" : ""
      }`}
      style={{ width: deck.size.w * zoom, height: deck.size.h * zoom }}
      tabIndex={-1}
      onPointerDown={onPointerDown}
      onDoubleClick={(e) => {
        const node = e.target.closest?.(".gs-el[data-id]");
        const el = node && slide.elements.find((x) => x.id === node.dataset.id);
        if (el?.type === "shape" && el.id !== editingId)
          onEdit(el.id, { x: e.clientX, y: e.clientY });
      }}
      onFocus={onFocus}
      onContextMenu={(e) => {
        // No texto em edição vale o menu do navegador (corretor ortográfico)
        if (editingId && e.target.closest?.(".ProseMirror")) return;
        e.preventDefault();
        onMenu(e);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
    >
      <div
        className="gs-slide gs-slide-edit"
        ref={slideRef}
        style={{ ...paint.style, transform: `scale(${zoom})`, "--z": zoom }}
      >
        <Backdrop paint={paint} theme={deck.theme} />
        {elements.map((el) => (
          <ElementView
            key={el.id}
            el={el}
            theme={deck.theme}
            src={paint.urlOf(el)}
            live
            editor={editorFor(el)}
          />
        ))}
        <div className="gs-overlay">
          {selected
            .filter((el) => el.type !== "line" || selected.length > 1)
            .map((el) => (
              <div
                key={el.id}
                className={`gs-sel${editingId === el.id ? " editing" : ""}`}
                style={boxStyle(el)}
              >
                {one && !readOnly && editingId !== el.id && (
                  <>
                    {HANDLES.map(([name, hx, hy]) => (
                      <span
                        key={name}
                        className={`gs-handle h-${name}`}
                        onPointerDown={startResize(el, hx, hy)}
                      />
                    ))}
                    <span className="gs-rot-stem" />
                    <span
                      className="gs-rot"
                      title="Girar (Shift: de 15 em 15°)"
                      onPointerDown={startRotate(el)}
                    />
                  </>
                )}
              </div>
            ))}
          {one?.type === "line" &&
            [true, false].map((first) => (
              <span
                key={String(first)}
                className="gs-handle gs-end"
                style={
                  first
                    ? { left: one.x1, top: one.y1 }
                    : { left: one.x2, top: one.y2 }
                }
                onPointerDown={readOnly ? undefined : startEnd(one, first)}
              />
            ))}
          {guides.map((g) => (
            <div
              key={g.axis}
              className={`gs-guide ${g.axis}`}
              style={g.axis === "v" ? { left: g.at } : { top: g.at }}
            />
          ))}
          {marquee && (
            <div
              className="gs-marquee"
              style={{
                left: marquee.x,
                top: marquee.y,
                width: marquee.w,
                height: marquee.h,
              }}
            />
          )}
          {draft && draft.x1 == null && (
            <div
              className="gs-marquee draw"
              style={{
                left: draft.x,
                top: draft.y,
                width: draft.w,
                height: draft.h,
              }}
            />
          )}
          {draft?.x1 != null && (
            <svg
              className="gs-draft-line"
              width={deck.size.w}
              height={deck.size.h}
            >
              <line x1={draft.x1} y1={draft.y1} x2={draft.x2} y2={draft.y2} />
            </svg>
          )}
        </div>
      </div>
    </div>
  );
}
