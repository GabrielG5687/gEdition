import React, { memo } from "react";
import { dashArray, shapePath } from "../slides/shapes.js";
import EditedImage from "./imagem/EditedImage.jsx";
import { arrowHead, byIdOf, lineGeometry, strokePath } from "./quadroGeometry.logic.js";
import { LINE_HEIGHT, layoutText } from "./quadroText.logic.js";

const ANCHOR = { left: "start", center: "middle", right: "end" };

function TextLines({ el, cell }) {
  const { size, lines, box, text, baseline } = layoutText(el, cell);
  if (!text) return null;
  const height = lines.length * size * LINE_HEIGHT;
  const top = el.type === "text" ? 0 : box.y + (box.h - height) / 2;
  const x = box.x + (el.align === "center" ? box.w / 2 : el.align === "right" ? box.w : 0);
  return (
    <text
      xmlSpace="preserve"
      fontFamily={`"${el.font}", "Segoe UI", sans-serif`}
      fontSize={size}
      fontWeight={el.bold || (cell && cell.r === 0) ? 700 : 400}
      fontStyle={el.italic ? "italic" : undefined}
      textDecoration={el.underline ? "underline" : undefined}
      textAnchor={ANCHOR[el.align]}
      fill={el.color}
    >
      {lines.map((line, i) => (
        // eslint-disable-next-line react/no-array-index-key
        <tspan key={i} x={x} y={top + i * size * LINE_HEIGHT + baseline}>
          {line || " "}
        </tspan>
      ))}
    </text>
  );
}

function Table({ el, editing }) {
  const w = el.w / el.cols;
  const h = el.h / el.rows;
  return (
    <>
      <rect width={el.w} height={el.h} fill={el.fill} />
      <rect width={el.w} height={h} fill={el.header} />
      <path
        d={[
          ...Array.from({ length: el.rows + 1 }, (_, r) => `M0 ${r * h} H${el.w}`),
          ...Array.from({ length: el.cols + 1 }, (_, c) => `M${c * w} 0 V${el.h}`),
        ].join(" ")}
        stroke={el.stroke}
        strokeWidth={el.strokeWidth}
        strokeLinecap="square"
        fill="none"
      />
      {el.cells.flatMap((row, r) =>
        row.map((_, c) =>
          editing?.cell?.r === r && editing.cell.c === c ? null : (
            // eslint-disable-next-line react/no-array-index-key
            <TextLines key={`${r}:${c}`} el={el} cell={{ r, c }} />
          )
        )
      )}
    </>
  );
}

function Line({ el, a, b }) {
  const geo = lineGeometry(el, a, b);
  return (
    <>
      {/* Faixa invisível: dá para clicar numa linha fina */}
      <path className="gq-hit" d={geo.d} fill="none" stroke="transparent" strokeWidth={Math.max(16, el.strokeWidth)} />
      <path
        d={geo.d}
        fill="none"
        stroke={el.stroke}
        strokeWidth={el.strokeWidth}
        strokeDasharray={dashArray(el.dash, el.strokeWidth)}
        strokeLinejoin="round"
      />
      {el.startArrow && <path d={arrowHead(geo.a, geo.fromA, el.strokeWidth)} fill={el.stroke} />}
      {el.endArrow && <path d={arrowHead(geo.b, geo.fromB, el.strokeWidth)} fill={el.stroke} />}
    </>
  );
}

function Body({ el, src, media, editing }) {
  const text = editing ? null : <TextLines el={el} />;
  switch (el.type) {
    case "shape":
      return (
        <>
          <path
            d={shapePath(el.shape, el.w, el.h)}
            fill={el.fill}
            stroke={el.strokeWidth ? el.stroke : "none"}
            strokeWidth={el.strokeWidth}
            strokeDasharray={dashArray(el.dash, el.strokeWidth)}
            strokeLinejoin="round"
          />
          {text}
        </>
      );
    case "note":
      return (
        <>
          <rect x={2} y={4} width={el.w - 4} height={el.h} rx={6} fill="#0f172a" opacity={0.1} />
          <rect width={el.w} height={el.h} rx={4} fill={el.fill} />
          {text}
        </>
      );
    case "section":
      return (
        <>
          <rect
            width={el.w}
            height={el.h}
            rx={10}
            fill={el.fill}
            stroke={el.stroke}
            strokeWidth={el.strokeWidth}
          />
          <rect className="gq-hit" data-title="" y={-36} width={Math.min(el.w, 320)} height={34} fill="transparent" />
          {text}
        </>
      );
    case "table":
      return <Table el={el} editing={editing} />;
    case "image": {
      const clip = el.radius > 0 ? `clip-${el.id}` : null;
      return src ? (
        <>
          {clip && (
            <clipPath id={clip}>
              <rect width={el.w} height={el.h} rx={(Math.min(el.w, el.h) * Math.min(50, el.radius)) / 100} />
            </clipPath>
          )}
          <g clipPath={clip ? `url(#${clip})` : undefined}>
            <g
              transform={
                el.flipX || el.flipY
                  ? `translate(${el.flipX ? el.w : 0} ${el.flipY ? el.h : 0}) scale(${el.flipX ? -1 : 1} ${el.flipY ? -1 : 1})`
                  : undefined
              }
            >
              {el.edit ? (
                <svg width={el.w} height={el.h} viewBox={`0 0 ${el.edit.w} ${el.edit.h}`} preserveAspectRatio="none">
                  <EditedImage src={src} edit={el.edit} media={media} />
                </svg>
              ) : (
                <image href={src} width={el.w} height={el.h} preserveAspectRatio="none" />
              )}
            </g>
          </g>
        </>
      ) : (
        <rect width={el.w} height={el.h} fill="#e5e7eb" stroke="#9ca3af" />
      );
    }
    case "draw":
      return (
        <path
          d={strokePath(el.points)}
          fill="none"
          stroke={el.stroke}
          strokeWidth={el.strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={el.marker ? 0.45 : 1}
        />
      );
    default:
      return (
        <>
          <rect className="gq-hit" width={el.w} height={el.h} fill="transparent" />
          {text}
        </>
      );
  }
}

/** Um elemento. a e b são os elementos ligados às pontas, quando é uma linha. */
const ElementView = memo(function ElementView({ el, a, b, src, media, editing }) {
  if (el.type === "line")
    return (
      <g data-id={el.id} opacity={el.opacity}>
        <Line el={el} a={a} b={b} />
      </g>
    );
  return (
    <g
      data-id={el.id}
      opacity={el.opacity}
      transform={`translate(${el.x} ${el.y})${el.rotation ? ` rotate(${el.rotation} ${el.w / 2} ${el.h / 2})` : ""}`}
    >
      <Body el={el} src={src} media={media} editing={editing} />
    </g>
  );
});

export function Elements({ doc, editing = null }) {
  const byId = byIdOf(doc.elements);
  return doc.elements.map((el) => (
    <ElementView
      key={el.id}
      el={el}
      a={el.type === "line" ? byId.get(el.a.ref) : undefined}
      b={el.type === "line" ? byId.get(el.b.ref) : undefined}
      src={el.type === "image" ? doc.media[el.mediaId] : undefined}
      media={el.edit ? doc.media : undefined}
      editing={editing?.id === el.id ? editing : undefined}
    />
  ));
}

/** O quadro, ou uma parte dele, numa imagem só. Com página, o que passa dela não aparece. */
export function BoardSvg({ doc, box, background = true, ...rest }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} {...rest}>
      {background && <rect x={box.x} y={box.y} width={box.w} height={box.h} fill={doc.background.color} />}
      {background && doc.page ? (
        <>
          <clipPath id="gq-page"><rect x={box.x} y={box.y} width={box.w} height={box.h} /></clipPath>
          <g clipPath="url(#gq-page)"><Elements doc={doc} /></g>
        </>
      ) : <Elements doc={doc} />}
    </svg>
  );
}
