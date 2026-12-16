import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X, StickyNote, Timer, RotateCcw } from 'lucide-react';
import SlideView from './SlideView.jsx';

export const TRANSITIONS = [
  { id: 'none', label: 'Nenhuma' },
  { id: 'fade', label: 'Dissolver' },
  { id: 'slideLeft', label: 'Deslizar da direita' },
  { id: 'slideRight', label: 'Deslizar da esquerda' },
  { id: 'slideUp', label: 'Deslizar de baixo' },
  { id: 'zoom', label: 'Zoom' },
  { id: 'flip', label: 'Virar' },
];

const fmtTime = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

// Apresentação em tela cheia. presenter=true mostra a visualização do apresentador
// (slide atual, próximo, notas e cronômetro).
export default function Present({ pres, start = 0, presenter: presenterStart = false, onClose }) {
  const order = pres.slides.map((s, i) => i).filter((i) => !pres.slides[i].hidden || i === start);
  const [pos, setPos] = useState(Math.max(0, order.indexOf(start)));
  const [presenter, setPresenter] = useState(presenterStart);
  const [vw, setVw] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [secs, setSecs] = useState(0);
  const [ended, setEnded] = useState(false);
  const [bar, setBar] = useState(true);
  const rootRef = useRef(null);
  const barTimer = useRef(0);

  const go = (d) => {
    if (ended) { if (d < 0) setEnded(false); else onClose(); return; }
    const n = pos + d;
    if (n >= order.length) { setEnded(true); return; }
    setPos(Math.max(0, n));
  };

  useEffect(() => {
    rootRef.current?.requestFullscreen?.().catch(() => {});
    const onFs = () => { if (!document.fullscreenElement) onClose(); };
    const onResize = () => setVw({ w: window.innerWidth, h: window.innerHeight });
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    document.addEventListener('fullscreenchange', onFs);
    window.addEventListener('resize', onResize);
    return () => {
      clearInterval(t);
      document.removeEventListener('fullscreenchange', onFs);
      window.removeEventListener('resize', onResize);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      const k = e.key;
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'n', 'N'].includes(k)) { e.preventDefault(); go(1); }
      else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p', 'P'].includes(k)) { e.preventDefault(); go(-1); }
      else if (k === 'Home') { setEnded(false); setPos(0); }
      else if (k === 'End') { setEnded(false); setPos(order.length - 1); }
      else if (k === 'Escape') onClose();
      else if (k === 's' || k === 'S') setPresenter((p) => !p);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const showBar = () => {
    setBar(true);
    clearTimeout(barTimer.current);
    barTimer.current = setTimeout(() => setBar(false), 2500);
  };
  useEffect(() => { showBar(); return () => clearTimeout(barTimer.current); }, []);

  const idx = order[pos];
  const slide = pres.slides[idx];
  const next = pres.slides[order[pos + 1]];
  const { w, h } = pres.size;
  const tr = slide?.transition || { type: 'none', duration: 0.5 };

  const stage = (areaW, areaH) => {
    const scale = Math.min(areaW / w, areaH / h);
    return ended
      ? <div className="gs-present-end" style={{ width: w * scale, height: h * scale }}>Fim da apresentação. Clique para sair.</div>
      : (
        <div key={idx} className={`gs-anim t-${tr.type}`} style={{ animationDuration: `${tr.duration || 0.5}s` }}>
          <SlideView slide={slide} pres={pres} scale={scale} />
        </div>
      );
  };

  return (
    <div className="gs-present" ref={rootRef} onMouseMove={showBar}>
      {!presenter ? (
        <div className="gs-present-stage" onClick={() => go(1)} onContextMenu={(e) => { e.preventDefault(); go(-1); }}>
          {stage(vw.w, vw.h)}
        </div>
      ) : (
        <div className="gs-presenter">
          <div className="gs-presenter-main" onClick={() => go(1)}>{stage(vw.w * 0.62, vw.h - 120)}</div>
          <aside className="gs-presenter-side">
            <div className="gs-presenter-timer">
              <Timer size={18} /> {fmtTime(secs)}
              <button title="Zerar" onClick={() => setSecs(0)}><RotateCcw size={14} /></button>
            </div>
            <div className="gs-presenter-label">Próximo slide</div>
            {next ? <SlideView slide={next} pres={pres} scale={Math.min(320 / w, 180 / h)} /> : <div className="gs-presenter-empty">Fim da apresentação</div>}
            <div className="gs-presenter-label">Notas do apresentador</div>
            <div className="gs-presenter-notes">{slide?.notes || 'Este slide não tem notas.'}</div>
          </aside>
        </div>
      )}
      <div className={`gs-present-bar${bar ? ' show' : ''}`}>
        <button title="Anterior (←)" onClick={() => go(-1)}><ChevronLeft size={20} /></button>
        <span>{ended ? 'Fim' : `${pos + 1} / ${order.length}`}</span>
        <button title="Próximo (→)" onClick={() => go(1)}><ChevronRight size={20} /></button>
        <button title="Visualização do apresentador (S)" className={presenter ? 'on' : ''} onClick={() => setPresenter((p) => !p)}><StickyNote size={18} /></button>
        <button title="Sair (Esc)" onClick={onClose}><X size={18} /></button>
      </div>
    </div>
  );
}
