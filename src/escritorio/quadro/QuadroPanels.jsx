import React, { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  Frame, ImagePlus, ScanText, LayoutTemplate, Minus, MoveRight, Pause, Play, RotateCcw, Shapes,
  Spline, StickyNote, Table, Timer, Type, X, CornerDownRight, Image as ImageIcon, ArrowLeftRight,
} from "lucide-react";
import { SHAPES } from "../slides/shapes.js";
import { appNotify } from "../desktop/notify.js";
import { BoardSvg } from "./ElementView.jsx";
import { NOTE_COLORS, emptyQuadro } from "./quadroDocument.logic.js";
import { paintedBounds } from "./quadroGeometry.logic.js";
import { TEMPLATES } from "./quadroTemplates.js";

export const ITEM_MIME = "application/x-gquadro-item";
const TABS = [
  { id: "templates", label: "Modelos", icon: LayoutTemplate },
  { id: "elements", label: "Elementos", icon: Shapes },
  { id: "text", label: "Texto", icon: Type },
  { id: "images", label: "Imagens", icon: ImageIcon },
];
export const LINES = [
  { label: "Linha", icon: Minus, props: { route: "straight", endArrow: false } },
  { label: "Seta", icon: MoveRight, props: { route: "straight", endArrow: true } },
  { label: "Seta dupla", icon: ArrowLeftRight, props: { route: "straight", startArrow: true, endArrow: true } },
  { label: "Conector em cotovelo", icon: CornerDownRight, props: { route: "elbow", endArrow: true } },
  { label: "Conector curvo", icon: Spline, props: { route: "curve", endArrow: true } },
];
const TEXTS = [
  { label: "Adicionar título", size: 56, bold: true, w: 480 },
  { label: "Adicionar subtítulo", size: 32, bold: true, w: 380 },
  { label: "Adicionar um pouco de texto", size: 18, bold: false, w: 300 },
];
const STICKERS = [..."👍👎👏🙌💪🤝❤🔥⭐💡✅❌⚠❓❗🎯🚀🏆🎉📌📎📅⏰💬🔒🔑🛠📈📉💰😀😂😍🤔😮😢"];

export function ShapeIcon({ id, size = 26 }) {
  const shape = SHAPES.find((s) => s.id === id);
  return (
    <svg width={size} height={size} viewBox="-2 -2 32 32" aria-hidden="true">
      <path d={shape.path(28, id === "callout" ? 24 : 28)} fill="currentColor" fillOpacity={0.18} stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" />
    </svg>
  );
}

/** Botão que adiciona com um clique ou arrastando para o quadro. */
function Item({ type, props, label, onAdd, className = "", children }) {
  return (
    <button
      type="button"
      className={`gq-item ${className}`}
      title={label}
      aria-label={label}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(ITEM_MIME, JSON.stringify({ type, props }));
        e.dataTransfer.effectAllowed = "copy";
      }}
      onClick={() => onAdd(type, props)}
    >
      {children}
    </button>
  );
}

export const Templates = memo(function Templates({ onTemplate }) {
  const list = useMemo(
    () =>
      TEMPLATES.map(({ build, ...rest }) => {
        const doc = { ...emptyQuadro(), elements: build() };
        return { ...rest, build, doc, box: paintedBounds(doc.elements) };
      }),
    []
  );
  return (
    <div className="gq-templates">
      {list.map(({ id, label, build, doc, box }) => (
        <button key={id} type="button" className="gq-template" onClick={() => onTemplate(build())}>
          <BoardSvg doc={doc} box={box} background={false} aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
});

export default function SidePanel({ tab, onTab, media, onAdd, onTemplate, onPickImages, onAddMedia, onImageTexts }) {
  const textsRef = useRef(null);
  return (
    <aside className="gq-side" aria-label="Painel lateral">
      <div className="gq-rail">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={tab === id ? "active" : ""}
            aria-pressed={tab === id}
            onClick={() => onTab(tab === id ? null : id)}
          >
            <Icon size={20} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>
      {tab && (
        <div className="gq-panel">
          <header>
            <h2>{TABS.find((t) => t.id === tab).label}</h2>
            <button type="button" className="gq-icon" onClick={() => onTab(null)} aria-label="Fechar painel" title="Fechar painel">
              <X size={16} aria-hidden="true" />
            </button>
          </header>
          {tab === "templates" && <Templates onTemplate={onTemplate} />}
          {tab === "elements" && (
            <>
              <h3>Formas</h3>
              <div className="gq-grid">
                {SHAPES.map((s) => (
                  <Item key={s.id} type="shape" props={{ shape: s.id }} label={s.label} onAdd={onAdd}>
                    <ShapeIcon id={s.id} />
                  </Item>
                ))}
              </div>
              <h3>Linhas</h3>
              <div className="gq-grid">
                {LINES.map(({ label, icon: Icon, props }) => (
                  <Item key={label} type="line" props={props} label={label} onAdd={onAdd}>
                    <Icon size={22} aria-hidden="true" />
                  </Item>
                ))}
              </div>
              <h3>Notas</h3>
              <div className="gq-grid">
                {NOTE_COLORS.map((fill, i) => (
                  <Item key={fill} type="note" props={{ fill }} label={`Nota, cor ${i + 1}`} onAdd={onAdd}>
                    <StickyNote size={26} fill={fill} color="#475569" strokeWidth={1.2} aria-hidden="true" />
                  </Item>
                ))}
              </div>
              <h3>Organizar</h3>
              <div className="gq-list">
                <Item type="section" props={{}} label="Seção" onAdd={onAdd}><Frame size={18} aria-hidden="true" /> Seção</Item>
                <Item type="table" props={{}} label="Tabela" onAdd={onAdd}><Table size={18} aria-hidden="true" /> Tabela</Item>
              </div>
              <h3>Figurinhas</h3>
              <div className="gq-grid">
                {STICKERS.map((text) => (
                  <Item key={text} type="text" props={{ text, size: 88, w: 130, align: "center" }} label={`Figurinha ${text}`} onAdd={onAdd} className="gq-item--emoji">
                    {text}
                  </Item>
                ))}
              </div>
            </>
          )}
          {tab === "text" && (
            <div className="gq-list">
              {TEXTS.map(({ label, ...props }) => (
                <Item key={label} type="text" props={{ ...props, text: label.replace("Adicionar ", "").replace(/^./, (c) => c.toUpperCase()) }} label={label} onAdd={onAdd}>
                  <span style={{ fontSize: Math.min(24, props.size * 0.45 + 6), fontWeight: props.bold ? 700 : 400 }}>{label}</span>
                </Item>
              ))}
            </div>
          )}
          {tab === "images" && (
            <>
              <button type="button" className="gq-main-btn" onClick={onPickImages}>
                <ImagePlus size={18} aria-hidden="true" /> Escolher imagens
              </button>
              <button type="button" className="gq-main-btn gq-main-btn--second" onClick={() => textsRef.current.click()}>
                <ScanText size={18} aria-hidden="true" /> Editar textos de uma imagem
              </button>
              <input
                ref={textsRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                hidden
                onChange={(e) => {
                  const [file] = e.target.files;
                  e.target.value = "";
                  if (file) onImageTexts(file);
                }}
              />
              <p className="gq-hint">Também dá para soltar imagens no quadro ou colar com Ctrl+V.</p>
              <div className="gq-media">
                {Object.entries(media).map(([id, src], i) => (
                  <button key={id} type="button" onClick={() => onAddMedia(id)} aria-label={`Adicionar de novo a imagem ${i + 1}`}>
                    <img src={src} alt="" />
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </aside>
  );
}

const clock = (seconds) =>
  `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

export function BoardTimer() {
  const [open, setOpen] = useState(false);
  const [left, setLeft] = useState(300);
  const [endsAt, setEndsAt] = useState(null);
  const lengthRef = useRef(300);
  useEffect(() => {
    if (!endsAt) return undefined;
    const timer = setInterval(() => {
      const seconds = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setLeft(seconds);
      if (!seconds) {
        setEndsAt(null);
        appNotify.success("O tempo acabou");
      }
    }, 250);
    return () => clearInterval(timer);
  }, [endsAt]);
  const choose = (seconds) => {
    lengthRef.current = seconds;
    setLeft(seconds);
    setEndsAt(null);
  };
  const running = Boolean(endsAt);
  return (
    <div className="gq-timer">
      <button type="button" className="gq-text-btn" aria-expanded={open} onClick={() => setOpen(!open)} title="Temporizador">
        <Timer size={16} aria-hidden="true" /> {running || open ? clock(left) : "Temporizador"}
      </button>
      {open && (
        <div className="gq-timer__box" role="group" aria-label="Temporizador">
          <strong>{clock(left)}</strong>
          <div>
            {[1, 3, 5, 10, 15].map((m) => (
              <button key={m} type="button" className="gq-text-btn" onClick={() => choose(m * 60)}>{m} min</button>
            ))}
          </div>
          <div>
            <button
              type="button"
              className="gq-main-btn"
              onClick={() => setEndsAt(running ? null : Date.now() + (left || lengthRef.current) * 1000)}
            >
              {running ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
              {running ? "Pausar" : "Iniciar"}
            </button>
            <button type="button" className="gq-icon" onClick={() => choose(lengthRef.current)} aria-label="Recomeçar" title="Recomeçar">
              <RotateCcw size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
