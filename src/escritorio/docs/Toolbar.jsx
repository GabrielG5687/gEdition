import React, { useEffect, useRef, useState } from "react";
import {
  Undo2,
  Redo2,
  Printer,
  SpellCheck,
  PaintRoller,
  Bold,
  Italic,
  Underline,
  Baseline,
  Highlighter,
  Link,
  ImagePlus,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  ListChecks,
  List,
  ListOrdered,
  IndentDecrease,
  IndentIncrease,
  RemoveFormatting,
  Minus,
  Plus,
  ChevronDown,
  Search,
  Pilcrow,
  MessageSquarePlus,
} from "lucide-react";

import ImageToolbar from "./ImageToolbar.jsx";
import useOutsidePress from "./useOutsidePress.js";

export const FONTS = [
  "Arial",
  "Calibri",
  "Cambria",
  "Comic Sans MS",
  "Courier New",
  "Georgia",
  "Garamond",
  "Tahoma",
  "Times New Roman",
  "Trebuchet MS",
  "Verdana",
];
export const STYLES = [
  { label: "Texto normal", level: 0 },
  { label: "Título 1", level: 1 },
  { label: "Título 2", level: 2 },
  { label: "Título 3", level: 3 },
  { label: "Título 4", level: 4 },
];
// Tamanho padrão (pt) de cada estilo — precisa bater com docs.css.
const DEFAULT_SIZE = { 0: 11, 1: 20, 2: 16, 3: 14, 4: 12 };
const ZOOMS = [50, 75, 90, 100, 125, 150, 200];
export const LINE_HEIGHTS = [
  { label: "Simples", value: "1" },
  { label: "1,15", value: "1.15" },
  { label: "1,5", value: "1.5" },
  { label: "Duplo", value: "2" },
];

export const PALETTE = [
  [
    "#000000",
    "#434343",
    "#666666",
    "#999999",
    "#b7b7b7",
    "#cccccc",
    "#d9d9d9",
    "#efefef",
    "#f3f3f3",
    "#ffffff",
  ],
  [
    "#980000",
    "#ff0000",
    "#ff9900",
    "#ffff00",
    "#00ff00",
    "#00ffff",
    "#4a86e8",
    "#0000ff",
    "#9900ff",
    "#ff00ff",
  ],
  [
    "#e6b8af",
    "#f4cccc",
    "#fce5cd",
    "#fff2cc",
    "#d9ead3",
    "#d0e0e3",
    "#c9daf8",
    "#cfe2f3",
    "#d9d2e9",
    "#ead1dc",
  ],
  [
    "#dd7e6b",
    "#ea9999",
    "#f9cb9c",
    "#ffe599",
    "#b6d7a8",
    "#a2c4c9",
    "#a4c2f4",
    "#9fc5e8",
    "#b4a7d6",
    "#d5a6bd",
  ],
  [
    "#cc4125",
    "#e06666",
    "#f6b26b",
    "#ffd966",
    "#93c47d",
    "#76a5af",
    "#6d9eeb",
    "#6fa8dc",
    "#8e7cc3",
    "#c27ba0",
  ],
  [
    "#a61c00",
    "#cc0000",
    "#e69138",
    "#f1c232",
    "#6aa84f",
    "#45818e",
    "#3c78d8",
    "#3d85c6",
    "#674ea7",
    "#a64d79",
  ],
  [
    "#85200c",
    "#990000",
    "#b45f06",
    "#bf9000",
    "#38761d",
    "#134f5c",
    "#1155cc",
    "#0b5394",
    "#351c75",
    "#741b47",
  ],
];

export function Popover({ button, children, className = "" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useOutsidePress(ref, open, () => setOpen(false));
  return (
    <div className={`gd-pop ${className}`} ref={ref}>
      {button(() => setOpen((o) => !o), open)}
      {open && (
        <div className="gd-pop-panel">{children(() => setOpen(false))}</div>
      )}
    </div>
  );
}

export function ColorButton({
  icon: Icon,
  title,
  current,
  onPick,
  onReset,
  resetLabel,
}) {
  return (
    <Popover
      button={(toggle, open) => (
        <button
          className={`gd-tb-btn gd-color-btn${open ? " active" : ""}`}
          title={title}
          onClick={toggle}
        >
          <Icon size={18} />
          <span
            className="gd-color-bar"
            style={{ background: current || "transparent" }}
          />
        </button>
      )}
    >
      {(close) => (
        <div className="gd-palette">
          <button
            className="gd-palette-reset"
            onClick={() => {
              onReset();
              close();
            }}
          >
            {resetLabel}
          </button>
          {PALETTE.map((row, i) => (
            <div key={i} className="gd-palette-row">
              {row.map((c) => (
                <button
                  key={c}
                  title={c}
                  className="gd-swatch"
                  style={{ background: c }}
                  onClick={() => {
                    onPick(c);
                    close();
                  }}
                />
              ))}
            </div>
          ))}
          <label className="gd-palette-custom">
            Personalizada{" "}
            <input type="color" onChange={(e) => onPick(e.target.value)} />
          </label>
        </div>
      )}
    </Popover>
  );
}

export function Select({ value, title, width, options, onChange }) {
  return (
    <Popover
      button={(toggle, open) => (
        <button
          className={`gd-tb-select${open ? " active" : ""}`}
          style={{ width }}
          title={title}
          onClick={toggle}
        >
          <span>{value}</span>
          <ChevronDown size={14} />
        </button>
      )}
    >
      {(close) => (
        <div className="gd-menu gd-select-menu">
          {options.map((o) => (
            <div
              key={o.key ?? o.label}
              className={`gd-menu-item${o.label === value ? " selected" : ""}`}
              style={o.style}
              onClick={() => {
                onChange(o);
                close();
              }}
            >
              <span className="gd-menu-label">{o.label}</span>
            </div>
          ))}
        </div>
      )}
    </Popover>
  );
}

export function B({ icon: Icon, title, active, onClick, disabled }) {
  return (
    <button
      className={`gd-tb-btn${active ? " active" : ""}`}
      title={title}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon size={18} />
    </button>
  );
}

export default function Toolbar({
  editor,
  zoom,
  setZoom,
  spellcheck,
  setSpellcheck,
  painter,
  setPainter,
  onLink,
  onImage,
  onPrint,
  onFind,
  onComment,
  image = null, // imagem selecionada: troca as opções de texto pelas da imagem
}) {
  const chain = () => editor.chain().focus();
  const style =
    STYLES.find((s) =>
      s.level
        ? editor.isActive("heading", { level: s.level })
        : editor.isActive("paragraph")
    ) || STYLES[0];
  const ts = editor.getAttributes("textStyle");
  const font = (ts.fontFamily || "Arial").split(",")[0].replace(/["']/g, "");
  const size = Number(ts.fontSize) || DEFAULT_SIZE[style.level];
  const [sizeText, setSizeText] = useState(String(size));
  useEffect(() => setSizeText(String(size)), [size]);
  const applySize = (n) => {
    const v = Math.max(1, Math.min(400, Math.round(n)));
    chain().setFontSize(v).run();
    setSizeText(String(v));
  };
  const lineHeight =
    editor.getAttributes(editor.isActive("heading") ? "heading" : "paragraph")
      .lineHeight || "1.15";
  const inList = editor.isActive("listItem") || editor.isActive("taskItem");
  const listType = editor.isActive("taskItem") ? "taskItem" : "listItem";

  return (
    <div
      className="gd-toolbar"
      onMouseDown={(e) => {
        if (!["INPUT", "SELECT"].includes(e.target.tagName)) e.preventDefault();
      }}
    >
      <B
        icon={Search}
        title="Localizar e substituir (Ctrl+H)"
        onClick={onFind}
      />
      <B
        icon={Undo2}
        title="Desfazer (Ctrl+Z)"
        onClick={() => chain().undo().run()}
        disabled={!editor.can().undo()}
      />
      <B
        icon={Redo2}
        title="Refazer (Ctrl+Y)"
        onClick={() => chain().redo().run()}
        disabled={!editor.can().redo()}
      />
      <B icon={Printer} title="Imprimir (Ctrl+P)" onClick={onPrint} />
      <B
        icon={SpellCheck}
        title="Verificação ortográfica"
        active={spellcheck}
        onClick={() => setSpellcheck(!spellcheck)}
      />
      <B
        icon={PaintRoller}
        title={
          image
            ? "Copiar formato da imagem e aplicar na próxima imagem clicada"
            : "Pintar formatação: copia a formatação do cursor e aplica na próxima seleção"
        }
        active={image ? image.copying : !!painter}
        onClick={() =>
          image
            ? image.onCopyFormat()
            : setPainter(painter ? null : editor.state.selection.$from.marks())
        }
      />
      <Select
        value={`${zoom}%`}
        title="Zoom"
        width={80}
        options={ZOOMS.map((z) => ({ label: `${z}%`, z }))}
        onChange={(o) => setZoom(o.z)}
      />
      <span className="gd-tb-sep" />
      {image ? (
        <ImageToolbar {...image} onComment={onComment} />
      ) : (
        <>
          <Select
            value={style.label}
            title="Estilos"
            width={132}
            options={STYLES.map((s) => ({
              ...s,
              style: {
                fontSize: s.level ? 22 - s.level * 2 : 14,
                fontWeight: s.level ? 600 : 400,
              },
            }))}
            onChange={(s) =>
              s.level
                ? chain().setHeading({ level: s.level }).run()
                : chain().setParagraph().run()
            }
          />
          <span className="gd-tb-sep" />
          <Select
            value={font}
            title="Fonte"
            width={118}
            options={FONTS.map((f) => ({ label: f, style: { fontFamily: f } }))}
            onChange={(o) => chain().setFontFamily(o.label).run()}
          />
          <span className="gd-tb-sep" />
          <span className="gd-tb-group">
            <B
              icon={Minus}
              title="Diminuir tamanho da fonte"
              onClick={() => applySize(size - 1)}
            />
            <input
              className="gd-tb-size"
              value={sizeText}
              title="Tamanho da fonte"
              onChange={(e) => setSizeText(e.target.value.replace(/\D/g, ""))}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  applySize(Number(sizeText) || size);
                }
              }}
              onBlur={() => setSizeText(String(size))}
            />
            <B
              icon={Plus}
              title="Aumentar tamanho da fonte"
              onClick={() => applySize(size + 1)}
            />
          </span>
          <span className="gd-tb-sep" />
          <B
            icon={Bold}
            title="Negrito (Ctrl+B)"
            active={editor.isActive("bold")}
            onClick={() => chain().toggleBold().run()}
          />
          <B
            icon={Italic}
            title="Itálico (Ctrl+I)"
            active={editor.isActive("italic")}
            onClick={() => chain().toggleItalic().run()}
          />
          <B
            icon={Underline}
            title="Sublinhado (Ctrl+U)"
            active={editor.isActive("underline")}
            onClick={() => chain().toggleUnderline().run()}
          />
          <ColorButton
            icon={Baseline}
            title="Cor do texto"
            current={ts.color || "#000000"}
            resetLabel="Padrão"
            onPick={(c) => chain().setColor(c).run()}
            onReset={() => chain().unsetColor().run()}
          />
          <ColorButton
            icon={Highlighter}
            title="Cor de destaque"
            current={editor.getAttributes("highlight").color}
            resetLabel="Nenhuma"
            onPick={(c) => chain().setHighlight({ color: c }).run()}
            onReset={() => chain().unsetHighlight().run()}
          />
          <span className="gd-tb-sep" />
          <B
            icon={Link}
            title="Inserir link (Ctrl+K)"
            active={editor.isActive("link")}
            onClick={onLink}
          />
          <B icon={ImagePlus} title="Inserir imagem" onClick={onImage} />
          <B
            icon={MessageSquarePlus}
            title="Adicionar comentário (Ctrl+Alt+M)"
            onClick={onComment}
            disabled={editor.state.selection.empty || !editor.isEditable}
          />
          <span className="gd-tb-sep" />
          <B
            icon={AlignLeft}
            title="Alinhar à esquerda (Ctrl+Shift+L)"
            active={editor.isActive({ textAlign: "left" })}
            onClick={() => chain().setTextAlign("left").run()}
          />
          <B
            icon={AlignCenter}
            title="Centralizar (Ctrl+Shift+E)"
            active={editor.isActive({ textAlign: "center" })}
            onClick={() => chain().setTextAlign("center").run()}
          />
          <B
            icon={AlignRight}
            title="Alinhar à direita (Ctrl+Shift+R)"
            active={editor.isActive({ textAlign: "right" })}
            onClick={() => chain().setTextAlign("right").run()}
          />
          <B
            icon={AlignJustify}
            title="Justificar (Ctrl+Shift+J)"
            active={editor.isActive({ textAlign: "justify" })}
            onClick={() => chain().setTextAlign("justify").run()}
          />
          <Popover
            button={(toggle, open) => (
              <button
                className={`gd-tb-btn${open ? " active" : ""}`}
                title="Espaçamento entre linhas"
                onClick={toggle}
              >
                <Pilcrow size={18} />
              </button>
            )}
          >
            {(close) => (
              <div className="gd-menu gd-select-menu">
                {LINE_HEIGHTS.map((l) => (
                  <div
                    key={l.value}
                    className={`gd-menu-item${
                      lineHeight === l.value ? " selected" : ""
                    }`}
                    onClick={() => {
                      chain().setLineHeight(l.value).run();
                      close();
                    }}
                  >
                    <span className="gd-menu-label">{l.label}</span>
                  </div>
                ))}
              </div>
            )}
          </Popover>
          <span className="gd-tb-sep" />
          <B
            icon={ListChecks}
            title="Lista de verificação (Ctrl+Shift+9)"
            active={editor.isActive("taskList")}
            onClick={() => chain().toggleTaskList().run()}
          />
          <B
            icon={List}
            title="Lista com marcadores (Ctrl+Shift+8)"
            active={editor.isActive("bulletList")}
            onClick={() => chain().toggleBulletList().run()}
          />
          <B
            icon={ListOrdered}
            title="Lista numerada (Ctrl+Shift+7)"
            active={editor.isActive("orderedList")}
            onClick={() => chain().toggleOrderedList().run()}
          />
          <B
            icon={IndentDecrease}
            title="Diminuir recuo (Shift+Tab)"
            onClick={() =>
              inList
                ? chain().liftListItem(listType).run()
                : chain().outdent().run()
            }
          />
          <B
            icon={IndentIncrease}
            title="Aumentar recuo (Tab)"
            onClick={() =>
              inList
                ? chain().sinkListItem(listType).run()
                : chain().indent().run()
            }
          />
          <B
            icon={RemoveFormatting}
            title="Limpar formatação (Ctrl+\)"
            onClick={() => chain().clearFormatting().setLineHeight(null).run()}
          />
        </>
      )}
    </div>
  );
}
