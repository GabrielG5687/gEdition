import React, { memo, useEffect, useRef, useState } from "react";
import { EyeOff, Plus } from "lucide-react";
import SlideView from "./SlideView.jsx";
import { slideName } from "./slidesCanvas.logic.js";

const FILM_WIDTH = 168;
const GRID_WIDTH = 220;


/** Miniatura. Fora da tela é só um espaço vazio: em apresentações grandes, desenhar todas trava. */
const Thumb = memo(function Thumb({
  slide,
  deck,
  index,
  total,
  current,
  width,
  drop,
  on,
  readOnly,
}) {
  const ref = useRef(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => setNear(entry.isIntersecting),
      { rootMargin: "400px" }
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (current)
      ref.current.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current]);

  const scale = width / deck.size.w;
  const name = slideName(slide);
  const label = [
    `Slide ${index + 1} de ${total}${name ? `: ${name}` : ""}`,
    slide.hidden ? "pulado na apresentação" : "",
  ]
    .filter(Boolean)
    .join(". ");
  return (
    <div
      ref={ref}
      id={`gs-thumb-${slide.id}`}
      role="option"
      aria-selected={current}
      aria-label={label}
      className={`gs-thumb${current ? " active" : ""}${
        slide.hidden ? " hidden" : ""
      }${drop ? ` drop-${drop}` : ""}`}
      draggable={!readOnly}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", "");
        on.dragStart(index);
      }}
      onDragOver={(e) => on.dragOver(e, index)}
      onDrop={(e) => on.drop(e, index)}
      onDragEnd={on.dragEnd}
      onClick={() => on.open(slide.id)}
      onDoubleClick={() => on.enter(slide.id)}
      onContextMenu={(e) => on.menu(e, slide.id)}
    >
      <span className="gs-thumb-num" aria-hidden="true">
        {index + 1}
      </span>
      <div className="gs-thumb-frame" aria-hidden="true">
        {near ? (
          <SlideView slide={slide} deck={deck} scale={scale} />
        ) : (
          <div
            className="gs-slide-box"
            style={{ width, height: deck.size.h * scale }}
          />
        )}
        {slide.hidden && (
          <span className="gs-thumb-hidden">
            <EyeOff size={14} />
          </span>
        )}
      </div>
    </div>
  );
});

/**
 * Slides da apresentação: coluna de miniaturas ou grade.
 * As setas trocam de slide (o foco fica na lista, não em cada miniatura).
 */
export default function Film({
  deck,
  currentId,
  grid,
  readOnly,
  filmRef,
  onOpen,
  onEnter,
  onMenu,
  onMove,
  onAdd,
}) {
  const [drag, setDrag] = useState(null); // { from, over }
  const handlers = useRef({});
  handlers.current = { onOpen, onEnter, onMenu, onMove, drag };
  // As miniaturas recebem sempre as mesmas funções: só a que mudou é refeita
  const [on] = useState(() => ({
    open: (id) => handlers.current.onOpen(id),
    enter: (id) => handlers.current.onEnter(id),
    menu: (e, id) => handlers.current.onMenu(e, id),
    dragStart: (index) => setDrag({ from: index, over: index }),
    dragOver: (e, index) => {
      if (!handlers.current.drag) return;
      e.preventDefault();
      if (handlers.current.drag.over !== index)
        setDrag((d) => d && { ...d, over: index });
    },
    drop: (e, index) => {
      const now = handlers.current.drag;
      if (!now) return;
      e.preventDefault();
      setDrag(null);
      if (now.from !== index) handlers.current.onMove(now.from, index);
    },
    dragEnd: () => setDrag(null),
  }));

  return (
    <div className={grid ? "gs-grid" : "gs-film"}>
      <div
        ref={filmRef}
        className="gs-film-list"
        role="listbox"
        aria-label="Slides"
        aria-orientation={grid ? "horizontal" : "vertical"}
        aria-activedescendant={`gs-thumb-${currentId}`}
        tabIndex={0}
      >
        {deck.slides.map((slide, i) => (
          <Thumb
            key={slide.id}
            slide={slide}
            deck={deck}
            index={i}
            total={deck.slides.length}
            current={slide.id === currentId}
            width={grid ? GRID_WIDTH : FILM_WIDTH}
            drop={
              drag && drag.over === i && drag.from !== i
                ? drag.from < i
                  ? "after"
                  : "before"
                : null
            }
            on={on}
            readOnly={readOnly}
          />
        ))}
      </div>
      {!readOnly && !grid && (
        <button
          type="button"
          className="gs-film-add"
          onClick={onAdd}
          title="Novo slide (Ctrl+M)"
        >
          <Plus size={16} aria-hidden="true" /> Novo slide
        </button>
      )}
    </div>
  );
}
