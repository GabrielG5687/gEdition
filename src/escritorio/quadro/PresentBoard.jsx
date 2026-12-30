import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { BoardSvg } from "./ElementView.jsx";
import { pageBox } from "./pages.logic.js";
import { paintedBounds, sectionsInOrder } from "./quadroGeometry.logic.js";

/** Tela cheia: uma seção por vez, ou o quadro inteiro quando não há seções. */
export default function PresentBoard({ doc, onClose }) {
  const rootRef = useRef(null);
  const [index, setIndex] = useState(0);
  const views = useMemo(() => {
    const pad = (b, by) => ({ x: b.x - by, y: b.y - by, w: b.w + by * 2, h: b.h + by * 2 });
    const all = pad(paintedBounds(doc.elements) || { x: 0, y: 0, w: 800, h: 450 }, 40);
    const sections = sectionsInOrder(doc.elements);
    return sections.length
      ? sections.map((s) => ({ name: s.text, box: pad(paintedBounds([s]), 16) }))
      : [{ name: "Quadro inteiro", box: doc.page ? pageBox(doc.page) : all }];
  }, [doc]);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const root = rootRef.current;
    let entered = false;
    root.focus();
    root.requestFullscreen?.().then(() => { entered = true; }, () => {});
    const onScreen = () => {
      if (entered && !document.fullscreenElement) closeRef.current();
    };
    document.addEventListener("fullscreenchange", onScreen);
    return () => {
      document.removeEventListener("fullscreenchange", onScreen);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);

  const go = (step) => setIndex((i) => Math.min(views.length - 1, Math.max(0, i + step)));
  const onKeyDown = (event) => {
    event.stopPropagation();
    if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(event.key)) {
      if (event.target !== rootRef.current && [" ", "Enter"].includes(event.key)) return;
      event.preventDefault();
      go(1);
    } else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(event.key)) go(-1);
    else if (event.key === "Home") setIndex(0);
    else if (event.key === "End") setIndex(views.length - 1);
    else if (event.key === "Escape") onClose();
  };
  const { name, box } = views[index];

  return (
    <div
      ref={rootRef}
      className="gq-present"
      style={{ background: doc.page ? "#111827" : doc.background.color }}
      role="dialog"
      aria-modal="true"
      aria-label="Apresentação do quadro"
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      <BoardSvg doc={doc} box={box} background={Boolean(doc.page)} aria-label={name} role="img" />
      <div className="gq-present__bar">
        <button type="button" onClick={() => go(-1)} disabled={!index} aria-label="Anterior" title="Anterior">
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <span aria-live="polite">{index + 1} de {views.length}</span>
        <button type="button" onClick={() => go(1)} disabled={index === views.length - 1} aria-label="Próxima" title="Próxima">
          <ChevronRight size={18} aria-hidden="true" />
        </button>
        <button type="button" onClick={onClose} aria-label="Sair da apresentação" title="Sair (Esc)">
          <X size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
