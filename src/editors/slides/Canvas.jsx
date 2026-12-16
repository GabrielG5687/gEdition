import React, { useLayoutEffect, useRef, useState } from 'react';
import { EditorContent } from '@tiptap/react';
import { ElementView, slideBg } from './SlideView.jsx';
import { bbox, moveEl, shapeEl, uid, themeOf, emptyText, DEFAULT_PAD } from './model.js';

const HANDLES = [
  ['nw', -1, -1], ['n', 0, -1], ['ne', 1, -1], ['e', 1, 0],
  ['se', 1, 1], ['s', 0, 1], ['sw', -1, 1], ['w', -1, 0],
];
const rad = (d) => (d * Math.PI) / 180;
const rotate = (x, y, deg) => {
  const c = Math.cos(rad(deg)); const s = Math.sin(rad(deg));
  return [x * c - y * s, x * s + y * c];
};
const luminance = (hex) => {
  const v = (hex || '#ffffff').replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

// Área de edição do slide atual. Toda a geometria está em px do slide; o zoom é um scale() do CSS.
export default function Canvas({
  pres, slide, zoom, selection, setSelection, editingId, startEditing, stopEditing, textEditor,
  tool, setTool, updateSlide, history, snapOn, onContextMenu,
}) {
  const slideRef = useRef(null);
  const [guides, setGuides] = useState([]);
  const [marquee, setMarquee] = useState(null);
  const [draft, setDraft] = useState(null); // forma/linha sendo desenhada
  const { w: W, h: H } = pres.size;
  const theme = themeOf(pres.theme);
  const els = slide.elements;
  const selected = els.filter((e) => selection.includes(e.id));

  const toSlide = (e) => {
    const r = slideRef.current.getBoundingClientRect();
    return [(e.clientX - r.left) / zoom, (e.clientY - r.top) / zoom];
  };

  // Operação de arraste genérica: onMove(dx, dy, ev) a cada movimento, onUp(moved) no fim.
  const track = (e, onMove, onUp) => {
    const [sx, sy] = toSlide(e);
    let moved = false;
    const move = (ev) => {
      const [x, y] = toSlide(ev);
      if (!moved && Math.hypot(x - sx, y - sy) * zoom < 3) return;
      moved = true;
      onMove(x - sx, y - sy, ev, x, y);
    };
    const up = (ev) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      onUp?.(moved, ev);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  // Guias de alinhamento: bordas e centro do slide e dos outros elementos.
  const snap = (box, skipIds) => {
    if (!snapOn) return { dx: 0, dy: 0, lines: [] };
    const th = 6 / zoom;
    const xs = [0, W / 2, W];
    const ys = [0, H / 2, H];
    els.filter((e) => !skipIds.includes(e.id)).forEach((e) => {
      const b = bbox(e);
      xs.push(b.x, b.x + b.w / 2, b.x + b.w);
      ys.push(b.y, b.y + b.h / 2, b.y + b.h);
    });
    const best = (vals, targets) => {
      let r = null;
      vals.forEach((v) => targets.forEach((t) => {
        const d = t - v;
        if (Math.abs(d) <= th && (!r || Math.abs(d) < Math.abs(r.d))) r = { d, t };
      }));
      return r;
    };
    const bx = best([box.x, box.x + box.w / 2, box.x + box.w], xs);
    const by = best([box.y, box.y + box.h / 2, box.y + box.h], ys);
    const lines = [];
    if (bx) lines.push({ v: true, at: bx.t });
    if (by) lines.push({ v: false, at: by.t });
    return { dx: bx ? bx.d : 0, dy: by ? by.d : 0, lines };
  };

  const startMove = (e, ids) => {
    const orig = els.filter((x) => ids.includes(x.id));
    const boxes = orig.map(bbox);
    const union = {
      x: Math.min(...boxes.map((b) => b.x)), y: Math.min(...boxes.map((b) => b.y)),
    };
    union.w = Math.max(...boxes.map((b) => b.x + b.w)) - union.x;
    union.h = Math.max(...boxes.map((b) => b.y + b.h)) - union.y;
    history.begin();
    track(e, (dx, dy, ev) => {
      if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      const s = ev.altKey ? { dx: 0, dy: 0, lines: [] } : snap({ ...union, x: union.x + dx, y: union.y + dy }, ids);
      setGuides(s.lines);
      const map = Object.fromEntries(orig.map((o) => [o.id, moveEl(o, dx + s.dx, dy + s.dy)]));
      updateSlide((sl) => ({ ...sl, elements: sl.elements.map((x) => map[x.id] || x) }), false);
    }, (moved, ev) => {
      setGuides([]);
      history.end();
      // Clique simples numa caixa de texto já selecionada: entra em edição no ponto clicado.
      if (!moved && ids.length === 1) {
        const el = orig[0];
        if (el.type === 'shape' && el.text && selection.length === 1 && selection[0] === el.id) startEditing(el.id, ev);
      }
    });
  };

  const onElDown = (el) => (e) => {
    if (e.button === 2) {
      if (!selection.includes(el.id)) setSelection([el.id]);
      return;
    }
    if (tool !== 'select' || e.button !== 0) return; // deixa o fundo tratar (desenho por cima de elementos)
    e.stopPropagation();
    if (editingId === el.id) return; // clique dentro do texto em edição
    if (editingId) stopEditing();
    let ids = selection;
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      ids = selection.includes(el.id) ? selection.filter((i) => i !== el.id) : [...selection, el.id];
      setSelection(ids);
      return;
    }
    if (!selection.includes(el.id)) { ids = [el.id]; setSelection(ids); }
    startMove(e, ids);
  };

  const onElDouble = (el) => (e) => {
    e.stopPropagation();
    if (el.type === 'shape') startEditing(el.id, e);
  };

  const onBgDown = (e) => {
    if (e.button !== 0) return;
    if (editingId) stopEditing();
    const [x0, y0] = toSlide(e);
    if (tool === 'select') {
      if (!e.shiftKey) setSelection([]);
      const base = e.shiftKey ? selection : [];
      track(e, (dx, dy) => {
        const r = { x: Math.min(x0, x0 + dx), y: Math.min(y0, y0 + dy), w: Math.abs(dx), h: Math.abs(dy) };
        setMarquee(r);
        const hit = els.filter((el) => {
          const b = bbox(el);
          return b.x >= r.x && b.y >= r.y && b.x + b.w <= r.x + r.w && b.y + b.h <= r.y + r.h;
        }).map((el) => el.id);
        setSelection([...new Set([...base, ...hit])]);
      }, () => setMarquee(null));
      return;
    }
    // Ferramentas de desenho: arraste define a caixa; um clique usa um tamanho padrão.
    const isLine = tool === 'line' || tool === 'arrow';
    track(e, (dx, dy, ev) => {
      if (isLine) {
        let [x2, y2] = [x0 + dx, y0 + dy];
        if (ev.shiftKey) {
          const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
          const len = Math.hypot(dx, dy);
          [x2, y2] = [x0 + Math.cos(a) * len, y0 + Math.sin(a) * len];
        }
        setDraft({ line: true, x1: x0, y1: y0, x2, y2 });
      } else {
        let [w, h] = [Math.abs(dx), Math.abs(dy)];
        if (ev.shiftKey) w = h = Math.max(w, h);
        setDraft({ x: dx < 0 ? x0 - w : x0, y: dy < 0 ? y0 - h : y0, w, h });
      }
    }, (moved) => {
      setDraft(null);
      const d = draftRef.current;
      draftRef.current = null;
      let el;
      if (isLine) {
        const l = moved && d ? d : { x1: x0, y1: y0, x2: x0 + 160, y2: y0 };
        el = { id: uid(), type: 'line', x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2, stroke: theme.title, strokeWidth: 2, dash: 'solid', arrowEnd: tool === 'arrow', arrowStart: false };
      } else if (tool === 'text') {
        const b = moved && d && d.w > 8 ? d : { x: x0, y: y0, w: 320, h: 40 };
        el = shapeEl({ ...b, h: Math.max(b.h, 30), text: emptyText(), autoHeight: true });
      } else {
        const shape = tool.split(':')[1];
        const b = moved && d && d.w > 4 ? d : { x: x0 - 75, y: y0 - 75, w: 150, h: 150 };
        const fill = theme.accent[0];
        el = shapeEl({ ...b, shape, fill, stroke: null, valign: 'middle', text: { type: 'doc', content: [{ type: 'paragraph', attrs: { textAlign: 'center' } }] }, font: { color: luminance(fill) < 0.55 ? '#ffffff' : '#000000' } });
      }
      history.begin();
      updateSlide((sl) => ({ ...sl, elements: [...sl.elements, el] }), false);
      history.end();
      setSelection([el.id]);
      setTool('select');
      if (tool === 'text') setTimeout(() => startEditing(el.id), 0);
    });
  };
  const draftRef = useRef(null);
  draftRef.current = draft || draftRef.current;

  const startResize = (el, hx, hy) => (e) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    history.begin();
    const keep = el.type === 'image' && hx && hy;
    track(e, (dx, dy, ev) => {
      const [lx, ly] = rotate(dx, dy, -(el.rot || 0));
      let w = Math.max(8, el.w + hx * lx);
      let h = Math.max(8, el.h + hy * ly);
      if ((keep !== ev.shiftKey) && hx && hy) {
        const k = Math.max(w / el.w, h / el.h);
        w = el.w * k; h = el.h * k;
      }
      // Mantém fixo o ponto oposto à alça (também com a forma girada).
      const [ax, ay] = rotate(-hx * el.w / 2, -hy * el.h / 2, el.rot || 0);
      const anchor = [el.x + el.w / 2 + ax, el.y + el.h / 2 + ay];
      const [bx, by] = rotate(-hx * w / 2, -hy * h / 2, el.rot || 0);
      const cx = anchor[0] - bx; const cy = anchor[1] - by;
      const patch = { x: cx - w / 2, y: cy - h / 2, w, h };
      if (el.autoHeight && hy) patch.autoHeight = false;
      updateSlide((sl) => ({ ...sl, elements: sl.elements.map((x) => (x.id === el.id ? { ...x, ...patch } : x)) }), false);
    }, () => history.end());
  };

  const startRotate = (el) => (e) => {
    e.stopPropagation();
    history.begin();
    const cx = el.x + el.w / 2; const cy = el.y + el.h / 2;
    track(e, (dx, dy, ev, x, y) => {
      let a = (Math.atan2(y - cy, x - cx) * 180) / Math.PI + 90;
      if (ev.shiftKey) a = Math.round(a / 15) * 15;
      else { const n = Math.round(a / 90) * 90; if (Math.abs(n - a) < 3) a = n; }
      a = ((a % 360) + 360) % 360;
      updateSlide((sl) => ({ ...sl, elements: sl.elements.map((x) => (x.id === el.id ? { ...x, rot: Math.round(a * 10) / 10 } : x)) }), false);
    }, () => history.end());
  };

  const startEndpoint = (el, which) => (e) => {
    e.stopPropagation();
    history.begin();
    const fx = which === 1 ? el.x2 : el.x1; const fy = which === 1 ? el.y2 : el.y1;
    const ox = which === 1 ? el.x1 : el.x2; const oy = which === 1 ? el.y1 : el.y2;
    track(e, (dx, dy, ev) => {
      let [x, y] = [ox + dx, oy + dy];
      if (ev.shiftKey) {
        const a = Math.round(Math.atan2(y - fy, x - fx) / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.hypot(x - fx, y - fy);
        [x, y] = [fx + Math.cos(a) * len, fy + Math.sin(a) * len];
      }
      const patch = which === 1 ? { x1: x, y1: y } : { x2: x, y2: y };
      updateSlide((sl) => ({ ...sl, elements: sl.elements.map((q) => (q.id === el.id ? { ...q, ...patch } : q)) }), false);
    }, () => history.end());
  };

  // Caixa de texto em edição cresce com o conteúdo (como no editor online).
  useLayoutEffect(() => {
    if (!editingId) return;
    const el = els.find((x) => x.id === editingId);
    const node = slideRef.current?.querySelector(`.gs-el[data-id="${editingId}"] .ProseMirror`);
    if (!el || !node) return;
    const pad = el.pad || DEFAULT_PAD;
    const need = node.offsetHeight + pad[0] + pad[2];
    if ((el.autoHeight || (!el.fill && !el.stroke)) && need > el.h + 0.5) {
      updateSlide((sl) => ({ ...sl, elements: sl.elements.map((x) => (x.id === el.id ? { ...x, h: need } : x)) }), false);
    }
  });

  const z = zoom;
  const one = selected.length === 1 ? selected[0] : null;
  const showBoxes = selected.length > 1 || (one && one.type !== 'line');
  return (
    <div
      className={`gs-stage tool-${tool.split(':')[0]}`} style={{ width: W * z, height: H * z }}
      onPointerDown={onBgDown}
      onContextMenu={(e) => { e.preventDefault(); onContextMenu(e); }}
    >
      <div
        className="gs-slide gs-slide-edit" ref={slideRef}
        style={{ width: W, height: H, background: slideBg(slide, pres.theme), transform: `scale(${z})`, '--z': z, ...(slide.bgImage ? { backgroundImage: `url(${slide.bgImage})` } : {}) }}
      >
        {els.map((el) => (
          <ElementView
            key={el.id} el={el} theme={pres.theme} showHints
            className={editingId === el.id ? 'editing' : undefined}
            textNode={editingId === el.id ? <EditorContent editor={textEditor} /> : null}
            onPointerDown={onElDown(el)} onDoubleClick={onElDouble(el)}
          />
        ))}
        <div className="gs-overlay">
          {showBoxes && selected.map((el) => {
            const b = bbox(el);
            return (
              <div key={el.id} className={`gs-sel${editingId === el.id ? ' editing' : ''}`} style={{ left: b.x, top: b.y, width: b.w, height: b.h, transform: el.rot ? `rotate(${el.rot}deg)` : undefined }}>
                {one && editingId !== el.id && el.type !== 'line' && (
                  <>
                    {HANDLES.map(([k, hx, hy]) => (
                      <span key={k} className={`gs-handle h-${k}`} onPointerDown={startResize(el, hx, hy)} />
                    ))}
                    <span className="gs-rot-stem" />
                    <span className="gs-rot" title="Girar (Shift: de 15 em 15°)" onPointerDown={startRotate(el)} />
                  </>
                )}
              </div>
            );
          })}
          {one?.type === 'line' && (
            <>
              <span className="gs-handle gs-end" style={{ left: one.x1, top: one.y1 }} onPointerDown={startEndpoint(one, 1)} />
              <span className="gs-handle gs-end" style={{ left: one.x2, top: one.y2 }} onPointerDown={startEndpoint(one, 2)} />
            </>
          )}
          {guides.map((g, i) => (
            <div key={i} className={`gs-guide ${g.v ? 'v' : 'h'}`} style={g.v ? { left: g.at } : { top: g.at }} />
          ))}
          {marquee && <div className="gs-marquee" style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }} />}
          {draft && !draft.line && <div className="gs-marquee draw" style={{ left: draft.x, top: draft.y, width: draft.w, height: draft.h }} />}
          {draft?.line && (
            <svg className="gs-draft-line" width={W} height={H}><line x1={draft.x1} y1={draft.y1} x2={draft.x2} y2={draft.y2} /></svg>
          )}
        </div>
      </div>
    </div>
  );
}
