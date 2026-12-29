import React, { useState } from "react";
import { createPortal } from "react-dom";

// Réguas em centímetros. Tudo é medido em px sem zoom (96 px = 2,54 cm); o zoom vem do CSS
// do contêiner, então quem chama converte o movimento do mouse dividindo por `scale`.
const PX_PER_CM = 96 / 2.54;
const fmt = (cm) =>
  `${(Math.round(cm * 100) / 100).toFixed(2).replace(".", ",")} cm`;

// Arraste com captura do ponteiro: chama onMove(deltaPx) e devolve o rótulo flutuante.
function useDrag(scale) {
  const [tip, setTip] = useState(null);
  const start = (e, axis, onMove, label) => {
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    el.setPointerCapture?.(e.pointerId);
    const origin = axis === "x" ? e.clientX : e.clientY;
    const move = (ev) => {
      const d = ((axis === "x" ? ev.clientX : ev.clientY) - origin) / scale;
      const value = onMove(d);
      setTip({ x: ev.clientX, y: ev.clientY, text: label(value) });
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      setTip(null);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  // Fora do contêiner com zoom, para a posição do rótulo seguir o mouse.
  const tipEl =
    tip &&
    createPortal(
      <div
        className="gd-ruler-tip"
        style={{ left: tip.x + 12, top: tip.y + 14 }}
      >
        {tip.text}
      </div>,
      document.body
    );
  return [start, tipEl];
}

const snapCm = (cm, step = 0.05) => Math.round(cm / step) * step;

// Marcas a cada 0,25 cm contadas a partir da margem (para os dois lados), como nos editores de texto.
function ticks(length, origin) {
  const out = [];
  const q = PX_PER_CM / 4;
  const first = -Math.floor(origin / q);
  const last = Math.floor((length - origin) / q);
  for (let i = first; i <= last; i++) {
    const pos = origin + i * q;
    const kind = i % 4 === 0 ? "cm" : i % 2 === 0 ? "half" : "quarter";
    out.push({
      pos,
      kind,
      label: i % 4 === 0 && i !== 0 ? String(Math.abs(i / 4)) : null,
    });
  }
  return out;
}

export function HorizontalRuler({
  width,
  margins,
  setMargin,
  indent,
  setIndent,
  scale,
}) {
  const [drag, tip] = useDrag(scale);
  const left = margins.left;
  const right = width - margins.right;
  const startMargin = (side) => (e) => {
    const base = side === "left" ? margins.left : margins.right;
    const other = side === "left" ? margins.right : margins.left;
    drag(
      e,
      "x",
      (d) => {
        const px = Math.min(
          Math.max(0, base + (side === "left" ? d : -d)),
          width - other - PX_PER_CM * 2
        );
        const cm = snapCm(px / PX_PER_CM);
        setMargin(side, cm);
        return cm;
      },
      (cm) => `Margem ${side === "left" ? "esquerda" : "direita"}: ${fmt(cm)}`
    );
  };
  const startIndent = (e) => {
    const base = indent || 0;
    drag(
      e,
      "x",
      (d) => {
        const px = Math.min(Math.max(0, base + d), right - left - PX_PER_CM);
        const snapped = snapCm(px / PX_PER_CM, 0.25) * PX_PER_CM;
        setIndent(snapped);
        return snapped / PX_PER_CM;
      },
      (cm) => `Recuo à esquerda: ${fmt(cm)}`
    );
  };
  return (
    <div
      className="gd-ruler gd-ruler-h"
      style={{ width }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="gd-ruler-off" style={{ left: 0, width: left }} />
      <div
        className="gd-ruler-off"
        style={{ left: right, width: width - right }}
      />
      {ticks(width, left).map((t) => (
        <React.Fragment key={t.pos}>
          <span className={`gd-tick ${t.kind}`} style={{ left: t.pos }} />
          {t.label && (
            <span className="gd-tick-label" style={{ left: t.pos }}>
              {t.label}
            </span>
          )}
        </React.Fragment>
      ))}
      <div
        className="gd-ruler-margin"
        style={{ left }}
        title="Margem esquerda — arraste"
        onPointerDown={startMargin("left")}
      />
      <div
        className="gd-ruler-margin"
        style={{ left: right }}
        title="Margem direita — arraste"
        onPointerDown={startMargin("right")}
      />
      {indent != null && (
        <div
          className="gd-ruler-indent"
          style={{ left: left + indent }}
          title="Recuo à esquerda — arraste"
          onPointerDown={startIndent}
        />
      )}
      {tip}
    </div>
  );
}

// Uma faixa por página, com as margens superior e inferior arrastáveis.
export function VerticalRuler({
  pages,
  pitch,
  height,
  margins,
  setMargin,
  scale,
}) {
  const [drag, tip] = useDrag(scale);
  const startMargin = (side) => (e) => {
    const base = margins[side];
    const other = side === "top" ? margins.bottom : margins.top;
    drag(
      e,
      "y",
      (d) => {
        const px = Math.min(
          Math.max(0, base + (side === "top" ? d : -d)),
          height - other - PX_PER_CM * 2
        );
        const cm = snapCm(px / PX_PER_CM);
        setMargin(side, cm);
        return cm;
      },
      (cm) => `Margem ${side === "top" ? "superior" : "inferior"}: ${fmt(cm)}`
    );
  };
  const tk = ticks(height, margins.top);
  return (
    <div className="gd-ruler-v-col" onMouseDown={(e) => e.preventDefault()}>
      {Array.from({ length: pages }, (_, k) => (
        <div
          key={k}
          className="gd-ruler gd-ruler-v"
          style={{ top: k * pitch, height }}
        >
          <div
            className="gd-ruler-off"
            style={{ top: 0, height: margins.top }}
          />
          <div
            className="gd-ruler-off"
            style={{ top: height - margins.bottom, height: margins.bottom }}
          />
          {tk.map((t) => (
            <React.Fragment key={t.pos}>
              <span className={`gd-tick ${t.kind}`} style={{ top: t.pos }} />
              {t.label && (
                <span className="gd-tick-label" style={{ top: t.pos }}>
                  {t.label}
                </span>
              )}
            </React.Fragment>
          ))}
          <div
            className="gd-ruler-margin"
            style={{ top: margins.top }}
            title="Margem superior — arraste"
            onPointerDown={startMargin("top")}
          />
          <div
            className="gd-ruler-margin"
            style={{ top: height - margins.bottom }}
            title="Margem inferior — arraste"
            onPointerDown={startMargin("bottom")}
          />
        </div>
      ))}
      {tip}
    </div>
  );
}
