import React from "react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  Baseline,
  Bold,
  ChevronDown,
  Clapperboard,
  Globe,
  Highlighter,
  Image as ImageIcon,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Italic,
  LayoutTemplate,
  Link,
  List,
  ListOrdered,
  Minus,
  MousePointer2,
  MoveUpRight,
  PaintBucket,
  Palette,
  Pencil,
  Plus,
  Redo2,
  RemoveFormatting,
  Replace,
  Shapes,
  Slash,
  SlidersHorizontal,
  Strikethrough,
  Type,
  Underline,
  Undo2,
  Upload,
} from "lucide-react";
import {
  B,
  ColorButton,
  FONTS,
  LINE_HEIGHTS,
  Popover,
  Select,
} from "../docs/Toolbar.jsx";
import { LAYOUTS } from "./model.js";
import { DASHES, SHAPES, shapePath } from "./shapes.js";

export const ZOOMS = ["fit", 50, 75, 100, 125, 150, 200];
export const zoomLabel = (z) => (z === "fit" ? "Ajustar" : `${z}%`);
const WEIGHTS = [1, 2, 3, 4, 6, 8, 12, 16, 24];
export const SLIDE_FONTS = [
  ...new Set([
    ...FONTS,
    "Montserrat",
    "Poppins",
    "Roboto",
    "Open Sans",
    "Lato",
    "Impact",
    "Segoe UI",
  ]),
].sort();
const ALIGNS = [
  ["left", AlignLeft, "Esquerda"],
  ["center", AlignCenter, "Centro"],
  ["right", AlignRight, "Direita"],
  ["justify", AlignJustify, "Justificado"],
];
const VALIGNS = [
  ["top", AlignVerticalJustifyStart, "Topo"],
  ["middle", AlignVerticalJustifyCenter, "Meio"],
  ["bottom", AlignVerticalJustifyEnd, "Base"],
];
const dashLabel = (id) => DASHES.find((d) => d.id === id)?.label;
const dashOptions = DASHES.map((d) => ({ label: d.label, id: d.id }));
const weightOptions = WEIGHTS.map((w) => ({ label: `${w} px`, w }));

const Sep = () => <span className="gd-tb-sep" />;

function LayoutPicker({ onPick }) {
  return (
    <div className="gs-layout-grid">
      {LAYOUTS.map((layout) => (
        <button key={layout.id} type="button" onClick={() => onPick(layout.id)}>
          <svg
            viewBox="0 0 160 90"
            className="gs-layout-thumb"
            aria-hidden="true"
          >
            <rect width="160" height="90" fill="#ffffff" />
            {layout.items.map((it, i) => (
              <rect
                key={i}
                x={it.fx * 160}
                y={it.fy * 90}
                width={it.fw * 160}
                height={it.fh * 90}
                rx="1"
                fill={it.kind === "title" ? "#c6d4f5" : "#e5e7eb"}
                stroke="#9aa0a6"
                strokeWidth=".5"
                strokeDasharray="2 1.5"
              />
            ))}
          </svg>
          <span>{layout.name}</span>
        </button>
      ))}
    </div>
  );
}

/** Botão com texto que abre um painel; `label` some quando o botão é só o ícone. */
const TextButton = React.forwardRef(function TextButton(
  { icon: Icon, active, children, ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      type="button"
      className={`gd-tb-select gs-text-btn${active ? " active" : ""}`}
      {...rest}
    >
      <Icon size={16} aria-hidden="true" /> {children}
    </button>
  );
});

function Stroke({ of, set, resetLabel, resetTo = null, what }) {
  return (
    <>
      <ColorButton
        icon={Pencil}
        title={`Cor da ${what}`}
        current={of.stroke}
        onPick={(c) => set({ stroke: c })}
        onReset={() => set({ stroke: resetTo })}
        resetLabel={resetLabel}
      />
      <Select
        value={`${of.strokeWidth} px`}
        title={`Espessura da ${what}`}
        width={64}
        options={weightOptions}
        onChange={(o) =>
          set({ strokeWidth: o.w, stroke: of.stroke || "#000000" })
        }
      />
      {of.dash && (
        <span className="gs-wide">
          <Select
            value={dashLabel(of.dash)}
            title={`Tracejado da ${what}`}
            width={104}
            options={dashOptions}
            onChange={(o) => set({ dash: o.id })}
          />
        </span>
      )}
    </>
  );
}

function TextTools({ text }) {
  const { state, font, cmd, setFont } = text;
  const size = state.fontSize || font.size;
  const AlignIcon = (ALIGNS.find(([id]) => id === state.align) || ALIGNS[0])[1];
  return (
    <>
      <Select
        value={state.fontFamily || font.family}
        title="Fonte"
        width={112}
        options={SLIDE_FONTS.map((f) => ({
          label: f,
          style: { fontFamily: f },
        }))}
        onChange={(o) => setFont("family", o.label)}
      />
      <Sep />
      <span className="gd-tb-group">
        <B
          icon={Minus}
          title="Diminuir tamanho da fonte (Ctrl+Shift+,)"
          onClick={() => setFont("size", Math.max(1, size - 1))}
        />
        <input
          className="gd-tb-size"
          title="Tamanho da fonte"
          aria-label="Tamanho da fonte"
          inputMode="decimal"
          key={size}
          defaultValue={size}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            const n = parseFloat(e.currentTarget.value.replace(",", "."));
            if (n > 0) setFont("size", Math.min(400, n));
          }}
        />
        <B
          icon={Plus}
          title="Aumentar tamanho da fonte (Ctrl+Shift+.)"
          onClick={() => setFont("size", Math.min(400, size + 1))}
        />
      </span>
      <Sep />
      <B
        icon={Bold}
        title="Negrito (Ctrl+B)"
        active={state.bold}
        onClick={() => cmd((c) => c.toggleBold())}
      />
      <B
        icon={Italic}
        title="Itálico (Ctrl+I)"
        active={state.italic}
        onClick={() => cmd((c) => c.toggleItalic())}
      />
      <B
        icon={Underline}
        title="Sublinhado (Ctrl+U)"
        active={state.underline}
        onClick={() => cmd((c) => c.toggleUnderline())}
      />
      <span className="gs-wide">
        <B
          icon={Strikethrough}
          title="Tachado"
          active={state.strike}
          onClick={() => cmd((c) => c.toggleStrike())}
        />
      </span>
      <ColorButton
        icon={Baseline}
        title="Cor do texto"
        current={state.color || font.color}
        onPick={(c) => setFont("color", c)}
        onReset={() => setFont("color", null)}
        resetLabel="Padrão do tema"
      />
      <ColorButton
        icon={Highlighter}
        title="Cor de destaque"
        current={state.highlight}
        onPick={(color) => cmd((c) => c.setHighlight({ color }))}
        onReset={() => cmd((c) => c.unsetHighlight())}
        resetLabel="Nenhuma"
      />
      <B
        icon={Link}
        title="Inserir link (Ctrl+K)"
        onClick={text.link}
        disabled={!text.editing}
      />
      <Sep />
      <Popover
        button={(toggle, open) => (
          <button
            type="button"
            className={`gd-tb-btn${open ? " active" : ""}`}
            title="Alinhar"
            aria-expanded={open}
            onClick={toggle}
          >
            <AlignIcon size={18} />
          </button>
        )}
      >
        {(close) => (
          <div className="gs-pop-card gs-row">
            {ALIGNS.map(([id, Icon, label]) => (
              <B
                key={id}
                icon={Icon}
                title={`Alinhar: ${label}`}
                active={state.align === id}
                onClick={() => {
                  cmd((c) => c.setTextAlign(id));
                  close();
                }}
              />
            ))}
            <Sep />
            {VALIGNS.map(([id, Icon, label]) => (
              <B
                key={id}
                icon={Icon}
                title={`Alinhamento vertical: ${label}`}
                active={text.valign === id}
                onClick={() => {
                  text.setValign(id);
                  close();
                }}
              />
            ))}
          </div>
        )}
      </Popover>
      <span className="gs-wide">
        <Select
          value={
            LINE_HEIGHTS.find((l) => l.value === String(state.lineHeight))
              ?.label || "Entrelinha"
          }
          title="Espaçamento entre linhas"
          width={96}
          options={LINE_HEIGHTS}
          onChange={(o) => cmd((c) => c.setLineHeight(o.value))}
        />
      </span>
      <B
        icon={List}
        title="Lista com marcadores (Ctrl+Shift+8)"
        active={state.list === "bulletList"}
        onClick={() => cmd((c) => c.toggleBulletList())}
      />
      <B
        icon={ListOrdered}
        title="Lista numerada (Ctrl+Shift+7)"
        active={state.list === "orderedList"}
        onClick={() => cmd((c) => c.toggleOrderedList())}
      />
      <span className="gs-wide">
        <B
          icon={IndentDecrease}
          title="Diminuir recuo"
          onClick={() => text.indent(-1)}
        />
        <B
          icon={IndentIncrease}
          title="Aumentar recuo"
          onClick={() => text.indent(1)}
        />
        <B
          icon={RemoveFormatting}
          title="Limpar formatação (Ctrl+\)"
          onClick={text.clear}
        />
      </span>
      <Sep />
    </>
  );
}

/** Barra do editor: muda conforme o que está selecionado. Somente leitura: só o zoom. */
export default function SlidesToolbar({
  readOnly,
  zoom,
  setZoom,
  history,
  ui,
  tool,
  text,
  of,
  set,
  selecting,
  panel,
}) {
  const zoomSelect = (
    <Select
      value={zoomLabel(zoom)}
      title="Zoom"
      width={96}
      options={ZOOMS.map((z) => ({ label: zoomLabel(z), z }))}
      onChange={(o) => setZoom(o.z)}
    />
  );
  const keepFocus = (e) => {
    if (!["INPUT", "SELECT"].includes(e.target.tagName)) e.preventDefault();
  };
  if (readOnly)
    return (
      <div
        className="gd-toolbar gs-toolbar"
        role="toolbar"
        aria-label="Exibição"
        onMouseDown={keepFocus}
      >
        {zoomSelect}
      </div>
    );
  const toolButton = (id, icon, title) => (
    <B
      icon={icon}
      title={title}
      active={tool === id}
      onClick={() => ui.setTool(tool === id ? "select" : id)}
    />
  );
  return (
    <div
      className="gd-toolbar gs-toolbar"
      role="toolbar"
      aria-label="Ferramentas"
      onMouseDown={keepFocus}
    >
      <B
        icon={Plus}
        title="Novo slide (Ctrl+M)"
        onClick={() => ui.addSlide()}
      />
      <Popover
        button={(toggle, open) => (
          <button
            type="button"
            className={`gd-tb-btn gs-split-arrow${open ? " active" : ""}`}
            title="Novo slide com layout"
            aria-expanded={open}
            onClick={toggle}
          >
            <ChevronDown size={14} />
          </button>
        )}
      >
        {(close) => (
          <div className="gs-pop-card">
            <LayoutPicker
              onPick={(id) => {
                ui.addSlide(id);
                close();
              }}
            />
          </div>
        )}
      </Popover>
      <B
        icon={Undo2}
        title="Desfazer (Ctrl+Z)"
        onClick={history.undo}
        disabled={!history.canUndo}
      />
      <B
        icon={Redo2}
        title="Refazer (Ctrl+Y)"
        onClick={history.redo}
        disabled={!history.canRedo}
      />
      {zoomSelect}
      <Sep />
      {toolButton("select", MousePointer2, "Selecionar (Esc)")}
      {toolButton("text", Type, "Caixa de texto")}
      <Popover
        button={(toggle, open) => (
          <button
            type="button"
            className={`gd-tb-btn${open ? " active" : ""}`}
            title="Inserir imagem"
            aria-expanded={open}
            onClick={toggle}
          >
            <ImagePlus size={18} />
          </button>
        )}
      >
        {(close) => (
          <div className="gd-menu gs-menu-static">
            {[
              [Upload, "Fazer upload do computador", ui.pickImage],
              [Globe, "Por URL", () => ui.openDialog("imageUrl")],
            ].map(([Icon, label, run]) => (
              <button
                key={label}
                type="button"
                className="gd-menu-item gd-menu-btn"
                onClick={() => {
                  close();
                  run();
                }}
              >
                <span className="gd-menu-check">
                  <Icon size={16} aria-hidden="true" />
                </span>
                <span className="gd-menu-label">{label}</span>
              </button>
            ))}
          </div>
        )}
      </Popover>
      <Popover
        button={(toggle, open) => (
          <button
            type="button"
            className={`gd-tb-btn${
              open || tool.startsWith("shape:") ? " active" : ""
            }`}
            title="Forma"
            aria-expanded={open}
            onClick={toggle}
          >
            <Shapes size={18} />
          </button>
        )}
      >
        {(close) => (
          <div className="gs-pop-card gs-shape-grid">
            {SHAPES.map((s) => (
              <button
                key={s.id}
                type="button"
                title={s.label}
                aria-label={s.label}
                onClick={() => {
                  ui.setTool(`shape:${s.id}`);
                  close();
                }}
              >
                <svg
                  viewBox="-2 -2 28 28"
                  width="24"
                  height="24"
                  aria-hidden="true"
                >
                  <path
                    d={shapePath(s.id, 24, 24)}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                  />
                </svg>
              </button>
            ))}
          </div>
        )}
      </Popover>
      {toolButton("line", Slash, "Linha")}
      {toolButton("arrow", MoveUpRight, "Seta")}
      <Sep />

      {!selecting && (
        <>
          <TextButton
            icon={ImageIcon}
            onClick={() => ui.openDialog("background")}
          >
            Plano de fundo
          </TextButton>
          <Popover
            button={(toggle, open) => (
              <TextButton
                icon={LayoutTemplate}
                active={open}
                aria-expanded={open}
                onClick={toggle}
              >
                Layout <ChevronDown size={14} aria-hidden="true" />
              </TextButton>
            )}
          >
            {(close) => (
              <div className="gs-pop-card">
                <LayoutPicker
                  onPick={(id) => {
                    ui.setLayout(id);
                    close();
                  }}
                />
              </div>
            )}
          </Popover>
          <TextButton
            icon={Palette}
            active={panel === "theme"}
            onClick={() => ui.togglePanel("theme")}
          >
            Tema
          </TextButton>
          <TextButton
            icon={Clapperboard}
            active={panel === "transition"}
            onClick={() => ui.togglePanel("transition")}
          >
            Transição
          </TextButton>
        </>
      )}
      {of?.type === "shape" && !text?.editing && (
        <>
          <ColorButton
            icon={PaintBucket}
            title="Cor de preenchimento"
            current={of.fill}
            onPick={(c) => set({ fill: c })}
            onReset={() => set({ fill: null })}
            resetLabel="Transparente"
          />
          <Stroke of={of} set={set} what="borda" resetLabel="Sem borda" />
          <Sep />
        </>
      )}
      {of?.type === "image" && (
        <>
          <Stroke of={of} set={set} what="borda" resetLabel="Sem borda" />
          <TextButton icon={Replace} onClick={ui.replaceImage}>
            Substituir imagem
          </TextButton>
          <Sep />
        </>
      )}
      {of?.type === "line" && (
        <>
          <Stroke
            of={of}
            set={set}
            what="linha"
            resetLabel="Preto"
            resetTo="#000000"
          />
          {[
            ["arrowStart", "Início"],
            ["arrowEnd", "Fim"],
          ].map(([key, label]) => (
            <Select
              key={key}
              value={`${label}: ${of[key] ? "seta" : "nada"}`}
              title={`${label} da linha`}
              width={104}
              options={[
                { label: `${label}: nada`, v: false },
                { label: `${label}: seta`, v: true },
              ]}
              onChange={(o) => set({ [key]: o.v })}
            />
          ))}
          <Sep />
        </>
      )}
      {text && <TextTools text={text} />}
      {selecting && (
        <B
          icon={SlidersHorizontal}
          title="Opções de formatação"
          active={panel === "format"}
          onClick={() => ui.togglePanel("format")}
        />
      )}
    </div>
  );
}
