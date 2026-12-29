import React, { createContext, memo, useContext, useId, useMemo } from "react";
import { Lock } from "lucide-react";
import {
  DEFAULT_PAD,
  fontOf,
  isEmptyText,
  placeholderHint,
  themeOf,
} from "./model.js";
import { dashArray, shapePath } from "./shapes.js";
import { elementName, scalePath } from "./slidesCanvas.logic.js";
import { textHtml } from "./textkit.js";

/** (media, id) → endereço da imagem. Quem monta o editor fornece (mediaUrls.js). */
export const MediaContext = createContext((media, id) => media[id] ?? null);

const flipOf = (el) =>
  `${el.flipH ? "scaleX(-1)" : ""}${el.flipV ? " scaleY(-1)" : ""}`.trim() ||
  undefined;

function Picture({ el, src, alt = "" }) {
  const [top, right, bottom, left] = el.crop || [0, 0, 0, 0];
  const w = 1 - left - right;
  const h = 1 - top - bottom;
  return (
    <>
      <div className="gs-img" style={{ transform: flipOf(el) }}>
        {src && (
          <img
            src={src}
            alt={alt}
            draggable={false}
            decoding="async"
            referrerPolicy="no-referrer"
            style={{
              width: `${100 / w}%`,
              height: `${100 / h}%`,
              left: `${(-left / w) * 100}%`,
              top: `${(-top / h) * 100}%`,
            }}
          />
        )}
      </div>
      {el.stroke && (
        <div
          className="gs-img-border"
          style={{ border: `${el.strokeWidth}px solid ${el.stroke}` }}
        />
      )}
    </>
  );
}

function ShapePaint({ el }) {
  const paths = useMemo(
    () =>
      el.geom
        ? el.geom.map((g) => ({
            ...g,
            d: scalePath(g.d, g.w ? el.w / g.w : 1, g.h ? el.h / g.h : 1),
          }))
        : [{ d: shapePath(el.shape, el.w, el.h), fill: true, stroke: true }],
    [el.geom, el.shape, el.w, el.h]
  );
  return (
    <svg
      className="gs-shape"
      width={el.w}
      height={el.h}
      style={{ transform: flipOf(el) }}
      overflow="visible"
      aria-hidden="true"
    >
      {paths.map((p, i) => (
        <path
          key={i}
          d={p.d}
          fill={(p.fill && el.fill) || "none"}
          fillRule="evenodd"
          stroke={(p.stroke && el.stroke) || "none"}
          strokeWidth={p.stroke && el.stroke ? el.strokeWidth : 0}
          strokeDasharray={dashArray(el.dash, el.strokeWidth)}
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}

function Line({ el, common }) {
  // Cada cópia do slide na tela tem as suas pontas de seta
  const id = useId();
  const width = el.strokeWidth || 1;
  const margin = 12 + width * 3;
  const x = Math.min(el.x1, el.x2) - margin;
  const y = Math.min(el.y1, el.y2) - margin;
  const at = { x1: el.x1 - x, y1: el.y1 - y, x2: el.x2 - x, y2: el.y2 - y };
  const color = el.stroke || "#000000";
  return (
    <svg
      {...common}
      className={`${common.className} gs-line`}
      style={{ left: x, top: y }}
      width={Math.abs(el.x2 - el.x1) + margin * 2}
      height={Math.abs(el.y2 - el.y1) + margin * 2}
      overflow="visible"
    >
      <defs>
        {[
          ["e", 8, "M0 0 L10 5 L0 10 Z"],
          ["s", 2, "M10 0 L0 5 L10 10 Z"],
        ].map(([end, refX, d]) => (
          <marker
            key={end}
            id={`${id}-${end}`}
            markerWidth="4"
            markerHeight="4"
            refX={refX}
            refY="5"
            orient="auto"
            markerUnits="strokeWidth"
            viewBox="0 0 10 10"
          >
            <path d={d} fill={color} />
          </marker>
        ))}
      </defs>
      <line className="gs-line-hit" {...at} />
      <line
        {...at}
        stroke={color}
        strokeWidth={width}
        strokeDasharray={dashArray(el.dash, width)}
        markerEnd={el.arrowEnd ? `url(#${id}-e)` : undefined}
        markerStart={el.arrowStart ? `url(#${id}-s)` : undefined}
      />
    </svg>
  );
}

/**
 * Um objeto no tamanho real do slide.
 * live: está na área de edição (recebe foco, tem nome e mostra "Clique para adicionar…").
 * alts: descreve as fotos para o leitor de tela (apresentação e PDF; nas miniaturas não).
 * editor: caixa em edição, no lugar do texto parado.
 */
export const ElementView = memo(function ElementView({
  el,
  theme,
  src,
  live = false,
  alts = false,
  editor = null,
}) {
  const common = {
    className: `gs-el${editor ? " editing" : ""}`,
    "data-id": el.id,
    ...(live
      ? {
          tabIndex: editor ? -1 : 0,
          role: el.type === "image" || el.type === "line" ? "img" : "group",
          "aria-label": elementName(el),
        }
      : {}),
  };
  if (el.type === "line") return <Line el={el} common={common} />;
  const style = {
    left: el.x,
    top: el.y,
    width: el.w,
    height: el.h,
    transform: el.rot ? `rotate(${el.rot}deg)` : undefined,
  };
  if (el.type === "image")
    return (
      <div {...common} style={style}>
        <Picture el={el} src={src} alt={alts ? el.alt || "" : ""} />
      </div>
    );
  if (el.type === "locked")
    return (
      <div
        {...common}
        className={`${common.className} gs-locked`}
        style={style}
      >
        <Lock size={18} aria-hidden="true" />
        <span>{el.label || "Objeto do PowerPoint"}</span>
      </div>
    );
  const font = fontOf(el, theme);
  // Caixa do layout sem texto: só existe na área de edição, com o convite para escrever
  const blank = !editor && el.ph && isEmptyText(el.text);
  const hint = live && blank ? placeholderHint(el.ph) : null;
  return (
    <div {...common} style={style}>
      {(el.fill || el.stroke) && <ShapePaint el={el} />}
      {(el.text || editor) && (!blank || hint) && (
        <div
          className={`gs-text v-${el.valign}`}
          style={{
            padding: (el.pad || DEFAULT_PAD).map((p) => `${p}px`).join(" "),
            fontFamily: font.family,
            fontSize: `${font.size}pt`,
            color: font.color,
          }}
        >
          {editor ||
            (hint ? (
              <div
                className="gs-hint"
                style={{ textAlign: el.text?.content?.[0]?.attrs?.textAlign }}
              >
                {hint}
              </div>
            ) : (
              <div
                className="gs-rich"
                dangerouslySetInnerHTML={{ __html: textHtml(el.text) }}
              />
            ))}
        </div>
      )}
    </div>
  );
});

/** Cor, foto e desenhos do modelo, atrás dos objetos. */
export function useSlidePaint(slide, deck) {
  const urlOf = useContext(MediaContext);
  const image = slide.bgMedia ? urlOf(deck.media, slide.bgMedia) : null;
  return {
    urlOf: (el) =>
      el.type === "image"
        ? urlOf(deck.media, el.media) || el.external
        : undefined,
    style: {
      width: deck.size.w,
      height: deck.size.h,
      backgroundColor: slide.bg || themeOf(deck.theme).bg,
      backgroundImage: image ? `url("${image}")` : undefined,
    },
    // O que o editor não desenha não pode cobrir o slide com uma moldura
    behind: (deck.backdrops[slide.backdrop] || []).filter(
      (el) => el.type !== "locked"
    ),
  };
}

export function Backdrop({ paint, theme }) {
  if (!paint.behind.length) return null;
  return (
    <div className="gs-backdrop" aria-hidden="true">
      {paint.behind.map((el) => (
        <ElementView key={el.id} el={el} theme={theme} src={paint.urlOf(el)} />
      ))}
    </div>
  );
}

/** Slide inteiro, parado, em escala. Só é refeito quando ele mesmo muda. */
const SlideView = memo(
  function SlideView({ slide, deck, scale = 1, alts = false }) {
    const paint = useSlidePaint(slide, deck);
    return (
      <div
        className="gs-slide-box"
        style={{ width: deck.size.w * scale, height: deck.size.h * scale }}
      >
        <div
          className="gs-slide"
          style={{ ...paint.style, transform: `scale(${scale})` }}
        >
          <Backdrop paint={paint} theme={deck.theme} />
          {slide.elements.map((el) => (
            <ElementView
              key={el.id}
              el={el}
              theme={deck.theme}
              src={paint.urlOf(el)}
              alts={alts}
            />
          ))}
        </div>
      </div>
    );
  },
  (a, b) =>
    a.slide === b.slide &&
    a.scale === b.scale &&
    a.deck.size === b.deck.size &&
    a.deck.theme === b.deck.theme &&
    a.deck.media === b.deck.media &&
    a.deck.backdrops === b.deck.backdrops
);
export default SlideView;
