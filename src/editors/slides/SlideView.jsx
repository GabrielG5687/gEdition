import React from 'react';
import { shapePath, dashArray } from './shapes.js';
import { fontOf, themeOf, placeholderHint, isEmptyText, DEFAULT_PAD } from './model.js';
import { textHtml } from './textkit.js';

export const slideBg = (slide, theme) => slide.bg || themeOf(theme).bg;

// Um elemento desenhado em HTML/SVG no tamanho real do slide.
// `textNode` substitui o texto estático (usado pela caixa em edição); `showHints` mostra
// "Clique para adicionar…" nos espaços reservados vazios (só no editor).
export function ElementView({ el, theme, textNode, showHints, className, ...rest }) {
  const cls = `gs-el${className ? ` ${className}` : ""}`;
  if (el.type === 'line') return <LineView el={el} className={className} {...rest} />;
  const flip = `${el.flipH ? ' scaleX(-1)' : ''}${el.flipV ? ' scaleY(-1)' : ''}`;
  const style = {
    left: el.x, top: el.y, width: el.w, height: el.h,
    transform: el.rot ? `rotate(${el.rot}deg)` : undefined,
  };
  if (el.type === 'image') {
    return (
      <div className={cls} style={style} data-id={el.id} {...rest}>
        <img src={el.src} alt="" draggable={false} style={{ transform: flip || undefined }} />
        {el.stroke && <div className="gs-img-border" style={{ border: `${el.strokeWidth || 1}px solid ${el.stroke}` }} />}
      </div>
    );
  }
  const font = fontOf(el, theme);
  const pad = el.pad || DEFAULT_PAD;
  const empty = isEmptyText(el.text);
  const hint = showHints && el.ph && empty && !textNode ? placeholderHint(el.ph) : null;
  const firstAlign = el.text?.content?.[0]?.attrs?.textAlign;
  const hasGraphic = el.fill || el.stroke;
  return (
    <div className={cls} style={style} data-id={el.id} {...rest}>
      {hasGraphic && (
        <svg className="gs-shape" width={el.w} height={el.h} style={{ transform: flip || undefined }} overflow="visible">
          <path
            d={shapePath(el.shape, el.w, el.h)} fill={el.fill || 'none'}
            stroke={el.stroke || 'none'} strokeWidth={el.stroke ? el.strokeWidth || 1 : 0}
            strokeDasharray={dashArray(el.dash, el.strokeWidth)} strokeLinejoin="round"
          />
        </svg>
      )}
      {(el.text || textNode) && (
        <div
          className={`gs-text v-${el.valign || 'top'}`}
          style={{
            padding: pad.map((p) => `${p}px`).join(' '),
            fontFamily: font.family, fontSize: `${font.size}pt`, color: font.color,
          }}
        >
          {textNode || (hint
            ? <div className="gs-hint" style={{ textAlign: firstAlign || undefined }}>{hint}</div>
            : <div className="gs-rich" dangerouslySetInnerHTML={{ __html: textHtml(el.text) }} />)}
        </div>
      )}
    </div>
  );
}

function LineView({ el, className, ...rest }) {
  const m = 12 + (el.strokeWidth || 1) * 3;
  const x = Math.min(el.x1, el.x2) - m;
  const y = Math.min(el.y1, el.y2) - m;
  const w = Math.abs(el.x2 - el.x1) + m * 2;
  const h = Math.abs(el.y2 - el.y1) + m * 2;
  const id = `ah-${el.id}`;
  const sw = el.strokeWidth || 1;
  return (
    <svg className={`gs-el gs-line${className ? ` ${className}` : ""}`} style={{ left: x, top: y }} width={w} height={h} data-id={el.id} overflow="visible" {...rest}>
      <defs>
        <marker id={`${id}-e`} markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto" markerUnits="strokeWidth" viewBox="0 0 10 10">
          <path d="M0 0 L10 5 L0 10 Z" fill={el.stroke || '#000'} />
        </marker>
        <marker id={`${id}-s`} markerWidth="10" markerHeight="10" refX="2" refY="5" orient="auto" markerUnits="strokeWidth" viewBox="0 0 10 10">
          <path d="M10 0 L0 5 L10 10 Z" fill={el.stroke || '#000'} />
        </marker>
      </defs>
      <line className="gs-line-hit" x1={el.x1 - x} y1={el.y1 - y} x2={el.x2 - x} y2={el.y2 - y} />
      <line
        x1={el.x1 - x} y1={el.y1 - y} x2={el.x2 - x} y2={el.y2 - y}
        stroke={el.stroke || '#000'} strokeWidth={sw} strokeDasharray={dashArray(el.dash, sw)} strokeLinecap="round"
        markerEnd={el.arrowEnd ? `url(#${id}-e)` : undefined} markerStart={el.arrowStart ? `url(#${id}-s)` : undefined}
      />
    </svg>
  );
}

// Slide inteiro, estático, em escala (miniaturas, grade, apresentação, impressão).
export default function SlideView({ slide, pres, scale = 1, className = '' }) {
  const { w, h } = pres.size;
  return (
    <div className={`gs-slide-box ${className}`} style={{ width: w * scale, height: h * scale }}>
      <div className="gs-slide" style={{ width: w, height: h, background: slideBg(slide, pres.theme), transform: `scale(${scale})`, ...(slide.bgImage ? { backgroundImage: `url(${slide.bgImage})` } : {}) }}>
        {slide.elements.map((el) => <ElementView key={el.id} el={el} theme={pres.theme} />)}
      </div>
    </div>
  );
}
