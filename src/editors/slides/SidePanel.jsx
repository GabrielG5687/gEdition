import React, { useState } from 'react';
import { X, ChevronDown, ChevronRight, RotateCw, RotateCcw, FlipHorizontal2, FlipVertical2, Play } from 'lucide-react';
import { THEMES, bbox, DEFAULT_PAD } from './model.js';
import { TRANSITIONS } from './Present.jsx';

const PX_PER_CM = 96 / 2.54;
const cm = (px) => Math.round((px / PX_PER_CM) * 100) / 100;
const px = (c) => Number(c) * PX_PER_CM;

function Section({ title, children, open: initial = true }) {
  const [open, setOpen] = useState(initial);
  return (
    <div className="gs-sec">
      <button className="gs-sec-head" onClick={() => setOpen(!open)}>{open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}{title}</button>
      {open && <div className="gs-sec-body">{children}</div>}
    </div>
  );
}

function Num({ label, value, onChange, step = 0.01, suffix = 'cm', min }) {
  return (
    <label className="gs-num">
      <span>{label}</span>
      <input
        type="number" step={step} min={min} value={value} key={value}
        onChange={(e) => { if (e.target.value !== '' && !Number.isNaN(Number(e.target.value))) onChange(Number(e.target.value)); }}
      />
      <em>{suffix}</em>
    </label>
  );
}

function ThemePanel({ pres, setTheme }) {
  return (
    <div className="gs-theme-list">
      {THEMES.map((t) => (
        <button key={t.id} className={`gs-theme${pres.theme === t.id ? ' on' : ''}`} onClick={() => setTheme(t.id)}>
          <div className="gs-theme-prev" style={{ background: t.bg }}>
            <span style={{ fontFamily: t.titleFont, color: t.title }}>Clique para adicionar um título</span>
            <small style={{ fontFamily: t.bodyFont, color: t.body }}>Clique para adicionar um subtítulo</small>
            <i>{t.accent.map((c) => <b key={c} style={{ background: c }} />)}</i>
          </div>
          <span>{t.name}</span>
        </button>
      ))}
    </div>
  );
}

function FormatPanel({ selected, patchSelected, single }) {
  const el = single;
  const [lock, setLock] = useState(el?.type === 'image');
  if (!el) return <p className="gs-panel-empty">Selecione um único objeto para ver o tamanho, a posição e o ajuste do texto.</p>;
  const b = bbox(el);
  const pad = el.pad || DEFAULT_PAD;
  const setW = (v) => patchSelected((e) => {
    const w = Math.max(1, px(v));
    return lock && e.w ? { w, h: (e.h * w) / e.w } : { w };
  }, true);
  const setH = (v) => patchSelected((e) => {
    const h = Math.max(1, px(v));
    return lock && e.h ? { h, w: (e.w * h) / e.h } : { h };
  }, true);
  return (
    <>
      <Section title="Tamanho e rotação">
        <div className="gs-grid2">
          <Num label="Largura" value={cm(b.w)} onChange={setW} />
          <Num label="Altura" value={cm(b.h)} onChange={setH} />
        </div>
        {el.type !== 'line' && (
          <>
            <label className="gs-check"><input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} /> Bloquear proporção</label>
            <div className="gs-grid2">
              <Num label="Rotação" value={el.rot || 0} step={1} suffix="°" onChange={(v) => patchSelected(() => ({ rot: ((v % 360) + 360) % 360 }))} />
              <div className="gs-row">
                <button className="gd-icon-btn" title="Girar 90° no sentido anti-horário" onClick={() => patchSelected((e) => ({ rot: (((e.rot || 0) - 90) % 360 + 360) % 360 }))}><RotateCcw size={16} /></button>
                <button className="gd-icon-btn" title="Girar 90° no sentido horário" onClick={() => patchSelected((e) => ({ rot: ((e.rot || 0) + 90) % 360 }))}><RotateCw size={16} /></button>
                <button className="gd-icon-btn" title="Inverter horizontalmente" onClick={() => patchSelected((e) => ({ flipH: !e.flipH }))}><FlipHorizontal2 size={16} /></button>
                <button className="gd-icon-btn" title="Inverter verticalmente" onClick={() => patchSelected((e) => ({ flipV: !e.flipV }))}><FlipVertical2 size={16} /></button>
              </div>
            </div>
          </>
        )}
      </Section>
      <Section title="Posição">
        <div className="gs-grid2">
          <Num label="X" value={cm(b.x)} onChange={(v) => patchSelected(() => ({ x: px(v) }), true)} />
          <Num label="Y" value={cm(b.y)} onChange={(v) => patchSelected(() => ({ y: px(v) }), true)} />
        </div>
      </Section>
      {el.type === 'shape' && (
        <Section title="Ajuste do texto">
          <div className="gs-field-label">Preenchimento interno</div>
          <div className="gs-grid2">
            {['Superior', 'Direita', 'Inferior', 'Esquerda'].map((l, i) => (
              <Num key={l} label={l} value={cm(pad[i])} min={0} onChange={(v) => patchSelected((e) => { const p = [...(e.pad || DEFAULT_PAD)]; p[i] = Math.max(0, px(v)); return { pad: p }; })} />
            ))}
          </div>
          <div className="gs-field-label">Alinhamento vertical</div>
          <div className="gs-seg">
            {[['top', 'Topo'], ['middle', 'Meio'], ['bottom', 'Base']].map(([v, l]) => (
              <button key={v} className={(el.valign || 'top') === v ? 'on' : ''} onClick={() => patchSelected(() => ({ valign: v }))}>{l}</button>
            ))}
          </div>
          <label className="gs-check"><input type="checkbox" checked={!!el.autoHeight} onChange={(e) => patchSelected(() => ({ autoHeight: e.target.checked }))} /> Redimensionar a forma para caber no texto</label>
        </Section>
      )}
      {selected.length > 1 && <p className="gs-panel-empty">{selected.length} objetos selecionados.</p>}
    </>
  );
}

function TransitionPanel({ slide, setTransition, applyAll, play }) {
  const t = slide.transition || { type: 'none', duration: 0.5 };
  return (
    <div className="gs-trans">
      <label className="gd-field">
        <span>Transição do slide</span>
        <select value={t.type} onChange={(e) => setTransition({ ...t, type: e.target.value })}>
          {TRANSITIONS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
        </select>
      </label>
      <label className="gd-field">
        <span>Duração: {String(t.duration).replace('.', ',')} s</span>
        <input type="range" min="0.1" max="3" step="0.1" value={t.duration} disabled={t.type === 'none'} onChange={(e) => setTransition({ ...t, duration: Number(e.target.value) })} />
      </label>
      <button className="gd-btn gd-block" onClick={() => applyAll(t)}>Aplicar a todos os slides</button>
      <button className="gd-btn primary gd-block" onClick={play}><Play size={14} /> Reproduzir</button>
    </div>
  );
}

const TITLES = { theme: 'Temas', format: 'Opções de formatação', transition: 'Transição' };

export default function SidePanel({ panel, onClose, ...p }) {
  return (
    <aside className="gs-panel">
      <div className="gs-panel-head">
        <strong>{TITLES[panel]}</strong>
        <button className="gd-icon-btn" onClick={onClose} title="Fechar"><X size={18} /></button>
      </div>
      <div className="gs-panel-body">
        {panel === 'theme' && <ThemePanel pres={p.pres} setTheme={p.setTheme} />}
        {panel === 'format' && <FormatPanel key={p.single?.id} selected={p.selected} single={p.single} patchSelected={p.patchSelected} />}
        {panel === 'transition' && <TransitionPanel slide={p.slide} setTransition={p.setTransition} applyAll={p.applyTransitionAll} play={p.play} />}
      </div>
    </aside>
  );
}
