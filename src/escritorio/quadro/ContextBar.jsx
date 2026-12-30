import React, { useEffect, useRef, useState } from "react";
import {
  AlignCenter, AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical,
  AlignHorizontalDistributeCenter, AlignLeft, AlignRight, AlignStartHorizontal, AlignStartVertical,
  AlignVerticalDistributeCenter, Bold, Columns3, FlipHorizontal2, FlipVertical2, Group, Italic, Layers, Minus,
  Plus, Rows3, ScanText, SlidersHorizontal, Type, Underline, Ungroup,
} from "lucide-react";
import { DASHES, SHAPES } from "../slides/shapes.js";
import { COLORS, FONTS, TEXT_TYPES, emptyCells } from "./quadroDocument.logic.js";
import { ShapeIcon } from "./QuadroPanels.jsx";

/** Botão que abre uma caixinha; fecha ao clicar fora ou com Esc. */
export function Pop({ label, button, className = "", children }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const press = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const key = (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
      ref.current?.querySelector("button")?.focus();
    };
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [open]);
  return (
    <div className="gq-pop" ref={ref}>
      <button type="button" className={`gq-tool ${className}`} aria-label={label} title={label} aria-expanded={open} onClick={() => setOpen(!open)}>
        {button}
      </button>
      {open && <div className="gq-pop__box" role="group" aria-label={label}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

export function ColorPop({ label, value, onChange, none = false, line = false, letter = null }) {
  const hex = /^#[0-9a-f]{6}$/i.test(value || "") ? value : "#000000";
  return (
    <Pop
      label={label}
      button={
        letter ? (
          <span className="gq-letter" style={{ borderColor: value }}>{letter}</span>
        ) : (
          <span className={`gq-swatch ${line ? "gq-swatch--line" : ""} ${value === "transparent" ? "gq-swatch--none" : ""}`} style={{ "--c": value }} />
        )
      }
    >
      {(close) => (
        <>
          <div className="gq-colors">
            {none && (
              <button type="button" className="gq-swatch gq-swatch--none" aria-label="Sem cor" title="Sem cor" onClick={() => { onChange("transparent"); close(); }} />
            )}
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`gq-swatch ${c === value ? "active" : ""}`}
                style={{ "--c": c }}
                aria-label={`Cor ${c}`}
                title={c}
                onClick={() => { onChange(c); close(); }}
              />
            ))}
          </div>
          <label className="gq-custom">
            Outra cor
            <input type="color" value={hex} onChange={(e) => onChange(e.target.value)} />
          </label>
        </>
      )}
    </Pop>
  );
}

const Toggle = ({ label, on, onClick, children }) => (
  <button type="button" className={`gq-tool ${on ? "active" : ""}`} aria-pressed={on} aria-label={label} title={label} onClick={onClick}>
    {children}
  </button>
);

function SizeField({ value, onChange }) {
  const [text, setText] = useState(String(Math.round(value)));
  useEffect(() => setText(String(Math.round(value))), [value]);
  const apply = (n) => Number.isFinite(n) && onChange(Math.min(800, Math.max(4, n)));
  return (
    <div className="gq-size">
      <button type="button" aria-label="Diminuir letra" title="Diminuir letra" onClick={() => apply(Math.round(value) - 2)}><Minus size={13} aria-hidden="true" /></button>
      <input
        aria-label="Tamanho da letra"
        inputMode="numeric"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => { apply(parseFloat(text)); setText(String(Math.round(value))); }}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
      <button type="button" aria-label="Aumentar letra" title="Aumentar letra" onClick={() => apply(Math.round(value) + 2)}><Plus size={13} aria-hidden="true" /></button>
    </div>
  );
}

const Slider = ({ label, value, min, max, onChange, unit = "" }) => (
  <label className="gq-slider">
    <span>{label}</span>
    <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    <output>{Math.round(value)}{unit}</output>
  </label>
);

const ALIGNS = [
  ["left", "Alinhar à esquerda", AlignStartVertical], ["center", "Centralizar na horizontal", AlignCenterVertical], ["right", "Alinhar à direita", AlignEndVertical],
  ["top", "Alinhar ao topo", AlignStartHorizontal], ["middle", "Centralizar na vertical", AlignCenterHorizontal], ["bottom", "Alinhar à base", AlignEndHorizontal],
];
const ORDERS = [
  ["front", "Trazer para a frente", "Ctrl+Shift+]"], ["forward", "Avançar", "Ctrl+]"],
  ["backward", "Recuar", "Ctrl+["], ["back", "Enviar para trás", "Ctrl+Shift+["],
];

/**
 * Barra do que está selecionado. patch(mudanças, tipos, chave) altera os elementos desses tipos;
 * a chave junta várias mudanças seguidas num desfazer só.
 */
export default function ContextBar({ selected, onEditPhoto, onEditImage, onSplitImage, onImagesToText, patch, update, onOrder, onArrange, onGroup, onUngroup }) {
  const of = (...types) => selected.filter((el) => types.includes(el.type));
  const first = (list, key) => list[0]?.[key];
  const fills = of("shape", "note", "section", "table");
  const strokes = of("shape", "line", "draw", "section", "table");
  const texts = of(...TEXT_TYPES);
  const lines = of("line");
  const shapes = of("shape");
  const dashed = of("shape", "line");
  const images = of("image");
  const table = selected.length === 1 && selected[0].type === "table" ? selected[0] : null;
  const types = (list) => [...new Set(list.map((el) => el.type))];
  const flip = (key) => (values) => patch({ [key]: !values }, ["image"]);
  const blocks = new Set(selected.map((el) => el.groupId || el.id)).size;
  const resize = (rows, cols) =>
    update((el) => ({
      ...el, rows, cols, cells: emptyCells(rows, cols, el.cells),
      h: (el.h / el.rows) * rows, w: (el.w / el.cols) * cols,
    }));

  return (
    <div className="gq-context" role="toolbar" aria-label="Opções da seleção">
      {shapes.length > 0 && (
        <Pop label="Trocar a forma" button={<ShapeIcon id={first(shapes, "shape")} size={20} />}>
          {(close) => (
            <div className="gq-grid gq-grid--pop">
              {SHAPES.map((s) => (
                <button key={s.id} type="button" className="gq-item" aria-label={s.label} title={s.label} onClick={() => { patch({ shape: s.id }, ["shape"]); close(); }}>
                  <ShapeIcon id={s.id} size={22} />
                </button>
              ))}
            </div>
          )}
        </Pop>
      )}
      {fills.length > 0 && (
        <ColorPop label="Cor de fundo" none={!of("note").length} value={first(fills, "fill")} onChange={(fill) => patch({ fill }, types(fills), "fill")} />
      )}
      {strokes.length > 0 && (
        <ColorPop label="Cor do traço" line none={!lines.length && !of("draw").length} value={first(strokes, "stroke")} onChange={(stroke) => patch({ stroke }, types(strokes), "stroke")} />
      )}
      {strokes.length > 0 && (
        <Pop label="Espessura e estilo do traço" button={<span className="gq-weight" />}>
          {() => (
            <>
              <Slider label="Espessura" min={lines.length || of("draw").length ? 1 : 0} max={40} value={first(strokes, "strokeWidth")} onChange={(strokeWidth) => patch({ strokeWidth }, types(strokes), "strokeWidth")} />
              {dashed.length > 0 && (
                <div className="gq-row">
                  {DASHES.map((d) => (
                    <button key={d.id} type="button" className={`gq-text-btn ${first(dashed, "dash") === d.id ? "active" : ""}`} onClick={() => patch({ dash: d.id }, types(dashed))}>{d.label}</button>
                  ))}
                </div>
              )}
            </>
          )}
        </Pop>
      )}
      {lines.length > 0 && (
        <>
          <select className="gq-select" aria-label="Tipo de linha" value={first(lines, "route")} onChange={(e) => patch({ route: e.target.value }, ["line"])}>
            <option value="straight">Reta</option>
            <option value="elbow">Cotovelo</option>
            <option value="curve">Curva</option>
          </select>
          <Toggle label="Seta no início" on={first(lines, "startArrow")} onClick={() => patch({ startArrow: !first(lines, "startArrow") }, ["line"])}>←</Toggle>
          <Toggle label="Seta no fim" on={first(lines, "endArrow")} onClick={() => patch({ endArrow: !first(lines, "endArrow") }, ["line"])}>→</Toggle>
        </>
      )}
      {texts.length > 0 && (
        <>
          <span className="gq-sep" />
          <select className="gq-select gq-select--font" aria-label="Fonte" value={first(texts, "font")} onChange={(e) => patch({ font: e.target.value }, TEXT_TYPES)}>
            {[...new Set([...FONTS, first(texts, "font")])].map((f) => <option key={f}>{f}</option>)}
          </select>
          <SizeField value={first(texts, "size")} onChange={(size) => patch({ size }, TEXT_TYPES, "size")} />
          <ColorPop label="Cor da letra" letter="A" value={first(texts, "color")} onChange={(color) => patch({ color }, TEXT_TYPES, "color")} />
          {[["bold", "Negrito (Ctrl+B)", Bold], ["italic", "Itálico (Ctrl+I)", Italic], ["underline", "Sublinhado (Ctrl+U)", Underline]].map(([key, label, Icon]) => (
            <Toggle key={key} label={label} on={first(texts, key)} onClick={() => patch({ [key]: !first(texts, key) }, TEXT_TYPES)}><Icon size={16} aria-hidden="true" /></Toggle>
          ))}
          {[["left", "Texto à esquerda", AlignLeft], ["center", "Texto no centro", AlignCenter], ["right", "Texto à direita", AlignRight]].map(([align, label, Icon]) => (
            <Toggle key={align} label={label} on={first(texts, "align") === align} onClick={() => patch({ align }, TEXT_TYPES)}><Icon size={16} aria-hidden="true" /></Toggle>
          ))}
        </>
      )}
      {table && (
        <Pop label="Linhas e colunas" button={<Rows3 size={16} aria-hidden="true" />}>
          {() => (
            <>
              {[["Linhas", Rows3, table.rows, 100, (n) => resize(n, table.cols)], ["Colunas", Columns3, table.cols, 50, (n) => resize(table.rows, n)]].map(([label, Icon, value, max, set]) => (
                <div className="gq-stepper" key={label}>
                  <Icon size={16} aria-hidden="true" /> {label}
                  <button type="button" className="gq-icon" aria-label={`Menos ${label.toLowerCase()}`} disabled={value <= 1} onClick={() => set(value - 1)}><Minus size={14} aria-hidden="true" /></button>
                  <output>{value}</output>
                  <button type="button" className="gq-icon" aria-label={`Mais ${label.toLowerCase()}`} disabled={value >= max} onClick={() => set(value + 1)}><Plus size={14} aria-hidden="true" /></button>
                </div>
              ))}
              <div className="gq-stepper">Cabeçalho <ColorPop label="Cor do cabeçalho" value={table.header} onChange={(header) => patch({ header }, ["table"], "header")} /></div>
            </>
          )}
        </Pop>
      )}
      {images.length > 0 && (
        <>
          {selected.length === 1 && (
            <button type="button" className="gq-tool gq-tool--text" title="Camadas, seleções, pincéis, ajustes e filtros" onClick={() => onEditPhoto(images[0].id)}><SlidersHorizontal size={16} aria-hidden="true" />&nbsp;Editar foto</button>
          )}
          {selected.length === 1 && (
            <button type="button" className="gq-tool gq-tool--text" onClick={() => onEditImage(images[0].id)}><ScanText size={16} aria-hidden="true" />&nbsp;Editar textos</button>
          )}
          {selected.length === 1 && (
            <button type="button" className="gq-tool gq-tool--text" title="Transformar fundo, formas, figuras e textos em elementos soltos" onClick={() => onSplitImage(images[0].id)}><Layers size={16} aria-hidden="true" />&nbsp;Separar elementos</button>
          )}
          {images.length === selected.length && (
            <button type="button" className="gq-tool gq-tool--text" title="Trocar letras que são imagem por um texto que dá para reescrever" onClick={onImagesToText}><Type size={16} aria-hidden="true" />&nbsp;Virar texto</button>
          )}
          <Toggle label="Inverter na horizontal" on={first(images, "flipX")} onClick={() => flip("flipX")(first(images, "flipX"))}><FlipHorizontal2 size={16} aria-hidden="true" /></Toggle>
          <Toggle label="Inverter na vertical" on={first(images, "flipY")} onClick={() => flip("flipY")(first(images, "flipY"))}><FlipVertical2 size={16} aria-hidden="true" /></Toggle>
          <Pop label="Arredondar cantos" button="Cantos" className="gq-tool--text">
            {() => <Slider label="Cantos" min={0} max={50} value={first(images, "radius")} onChange={(radius) => patch({ radius }, ["image"], "radius")} unit="%" />}
          </Pop>
        </>
      )}
      <span className="gq-sep" />
      <Pop label="Transparência" button={<span className="gq-alpha" />}>
        {() => <Slider label="Opacidade" min={5} max={100} value={selected[0].opacity * 100} onChange={(v) => patch({ opacity: v / 100 }, null, "opacity")} unit="%" />}
      </Pop>
      <Pop label="Posição" button="Posição" className="gq-tool--text">
        {() => (
          <>
            <div className="gq-list">
              {ORDERS.map(([id, label, keys]) => (
                <button key={id} type="button" className="gq-menu-item" onClick={() => onOrder(id)}>{label}<kbd>{keys}</kbd></button>
              ))}
            </div>
            {blocks > 1 && (
              <div className="gq-row">
                {ALIGNS.map(([id, label, Icon]) => (
                  <button key={id} type="button" className="gq-icon" aria-label={label} title={label} onClick={() => onArrange(id)}><Icon size={16} aria-hidden="true" /></button>
                ))}
                {blocks > 2 && (
                  <>
                    <button type="button" className="gq-icon" aria-label="Distribuir na horizontal" title="Distribuir na horizontal" onClick={() => onArrange("h")}><AlignHorizontalDistributeCenter size={16} aria-hidden="true" /></button>
                    <button type="button" className="gq-icon" aria-label="Distribuir na vertical" title="Distribuir na vertical" onClick={() => onArrange("v")}><AlignVerticalDistributeCenter size={16} aria-hidden="true" /></button>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </Pop>
      {blocks > 1 && <Toggle label="Agrupar (Ctrl+G)" on={false} onClick={onGroup}><Group size={16} aria-hidden="true" /></Toggle>}
      {selected.some((el) => el.groupId) && <Toggle label="Desagrupar (Ctrl+Shift+G)" on={false} onClick={onUngroup}><Ungroup size={16} aria-hidden="true" /></Toggle>}
    </div>
  );
}
