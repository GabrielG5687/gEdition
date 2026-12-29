// Parte da barra superior que aparece com uma imagem selecionada.
import React from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Check,
  ChevronDown,
  Crop,
  MessageSquarePlus,
  PencilLine,
} from "lucide-react";
import { B, ColorButton, Popover } from "./Toolbar.jsx";
import { BORDER_STYLES, BORDER_WIDTHS, borderOf } from "./docsImage.logic.js";

const ALIGNS = [
  ["left", "Alinhar à esquerda", AlignLeft],
  ["center", "Centralizar", AlignCenter],
  ["right", "Alinhar à direita", AlignRight],
];
const STYLE_LABELS = {
  solid: "Contínua",
  dotted: "Pontilhada",
  dashed: "Tracejada",
};

const WeightIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 5h18" stroke="currentColor" strokeWidth="1.5" />
    <path d="M3 11h18" stroke="currentColor" strokeWidth="3" />
    <path d="M3 18h18" stroke="currentColor" strokeWidth="5" />
  </svg>
);
const DashIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    stroke="currentColor"
    strokeWidth="2.4"
    aria-hidden="true"
  >
    <path d="M3 5h18" />
    <path d="M3 12h18" strokeDasharray="5 1.5" />
    <path d="M3 19h18" strokeDasharray="2.4 2.8" />
  </svg>
);

/** Botão com lista suspensa. options: { key, label, icon, sample, checked, onClick }. */
function MenuButton({ title, label, icon, options }) {
  return (
    <Popover
      button={(toggle, open) => (
        <button
          type="button"
          className={`${
            label ? "gd-tb-btn gd-tb-text" : "gd-tb-btn gd-tb-drop"
          }${open ? " active" : ""}`}
          title={title}
          aria-label={title}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={toggle}
        >
          {icon}
          {label}
          <ChevronDown size={12} />
        </button>
      )}
    >
      {(close) => (
        <div className="gd-menu gd-select-menu" role="menu">
          {options.map((o) => (
            <button
              type="button"
              key={o.key ?? o.label}
              role={o.checked === undefined ? "menuitem" : "menuitemradio"}
              aria-checked={o.checked}
              className={`gd-menu-item gd-menu-btn${
                o.checked ? " selected" : ""
              }`}
              onClick={() => {
                close();
                o.onClick();
              }}
            >
              {o.icon && <o.icon size={16} aria-hidden="true" />}
              <span className="gd-menu-label">{o.label}</span>
              {o.sample && (
                <span
                  className="gd-border-sample"
                  style={{ borderTop: o.sample }}
                />
              )}
              {o.checked && <Check size={16} aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </Popover>
  );
}

export default function ImageToolbar({
  attrs,
  align,
  onAlign,
  onBorder,
  onComment,
  onCrop,
  onOptions,
  replaceItems,
}) {
  const border = borderOf(attrs);
  return (
    <>
      <B
        icon={MessageSquarePlus}
        title="Comentar na imagem (Ctrl+Alt+M)"
        onClick={onComment}
      />
      <span className="gd-tb-sep" />
      {ALIGNS.map(([value, title, icon]) => (
        <B
          key={value}
          icon={icon}
          title={title}
          active={align === value}
          onClick={() => onAlign(value)}
        />
      ))}
      <span className="gd-tb-sep" />
      <ColorButton
        icon={PencilLine}
        title="Cor da borda"
        current={border?.color}
        resetLabel="Sem borda"
        onPick={(color) => onBorder({ color })}
        onReset={() => onBorder(null)}
      />
      <MenuButton
        title="Espessura da borda"
        icon={<WeightIcon />}
        options={BORDER_WIDTHS.map((width) => ({
          key: width,
          label: width ? `${width} pt` : "Sem borda",
          checked: (border?.width || 0) === width,
          sample: width ? `${Math.min(width, 12)}pt solid currentColor` : null,
          onClick: () => onBorder(width ? { width } : null),
        }))}
      />
      <MenuButton
        title="Estilo da borda"
        icon={<DashIcon />}
        options={BORDER_STYLES.map((style) => ({
          key: style,
          label: STYLE_LABELS[style],
          checked: border?.style === style,
          sample: `2px ${style} currentColor`,
          onClick: () => onBorder({ style }),
        }))}
      />
      <span className="gd-tb-sep" />
      <B icon={Crop} title="Cortar imagem" onClick={onCrop} />
      <span className="gd-tb-sep" />
      <button
        type="button"
        className="gd-tb-btn gd-tb-text"
        onClick={onOptions}
      >
        Opções de imagem
      </button>
      <span className="gd-tb-sep" />
      <MenuButton
        title="Substituir imagem"
        label="Substituir imagem"
        options={replaceItems}
      />
    </>
  );
}
