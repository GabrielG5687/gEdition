import React, { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  FlipHorizontal2,
  FlipVertical2,
  RotateCcw,
  RotateCw,
  X,
} from "lucide-react";
import { DEFAULT_PAD, THEMES, bbox } from "./model.js";
import { DASHES } from "./shapes.js";
import { cropImage, turn } from "./slidesCanvas.logic.js";
import { SLIDE_FONTS } from "./SlidesToolbar.jsx";

const PX_PER_CM = 96 / 2.54;
const cm = (px) => Math.round((px / PX_PER_CM) * 100) / 100;
const px = (value) => value * PX_PER_CM;
const round = (n) => Math.round(n * 100) / 100;

export const TRANSITION_LABELS = {
  none: "Nenhuma",
  fade: "Esmaecer",
  slideLeft: "Deslizar da direita",
  slideRight: "Deslizar da esquerda",
  slideUp: "Deslizar de baixo",
  zoom: "Zoom",
  flip: "Virar",
};

function Section({ title, children }) {
  const [open, setOpen] = useState(true);
  const Icon = open ? ChevronDown : ChevronRight;
  return (
    <section className="gs-sec">
      <h3>
        <button
          type="button"
          className="gs-sec-head"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <Icon size={16} aria-hidden="true" />
          {title}
        </button>
      </h3>
      {open && <div className="gs-sec-body">{children}</div>}
    </section>
  );
}

/** Número que vale enquanto se digita; o campo só acompanha a apresentação quando está sem foco. */
function Num({ label, value, onChange, step = 0.1, suffix = "cm", min, max }) {
  const [draft, setDraft] = useState(null);
  return (
    <label className="gs-num">
      <span>{label}</span>
      <input
        type="number"
        step={step}
        min={min}
        max={max}
        value={draft ?? value}
        onFocus={() => setDraft(String(value))}
        onBlur={() => setDraft(null)}
        onChange={(e) => {
          setDraft(e.target.value);
          const n = Number(e.target.value);
          if (
            e.target.value !== "" &&
            Number.isFinite(n) &&
            (min == null || n >= min) &&
            (max == null || n <= max)
          )
            onChange(n);
        }}
      />
      <em aria-hidden="true">{suffix}</em>
    </label>
  );
}

const HEX = /^#[0-9a-f]{6}$/i;
/** Cor com "nenhuma": o campo do navegador não sabe dizer que não há cor. */
function Color({ label, value, onChange, none }) {
  return (
    <div className="gs-color">
      <label>
        <span>{label}</span>
        <input
          type="color"
          value={HEX.test(value || "") ? value : "#000000"}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
      {none && (
        <button
          type="button"
          className="gd-btn small"
          disabled={value == null}
          onClick={() => onChange(null)}
        >
          {none}
        </button>
      )}
    </div>
  );
}

function ThemePanel({ deck, apply }) {
  return (
    <div className="gs-theme-list">
      {THEMES.map((t) => (
        <button
          key={t.id}
          type="button"
          className={`gs-theme${deck.theme === t.id ? " on" : ""}`}
          aria-pressed={deck.theme === t.id}
          onClick={() => apply({ type: "theme", theme: t.id })}
        >
          <span
            className="gs-theme-prev"
            style={{ background: t.bg }}
            aria-hidden="true"
          >
            <span style={{ fontFamily: t.titleFont, color: t.title }}>
              Título do slide
            </span>
            <small style={{ fontFamily: t.bodyFont, color: t.body }}>
              Texto do slide
            </small>
            <i>
              {t.accent.map((c) => (
                <b key={c} style={{ background: c }} />
              ))}
            </i>
          </span>
          {t.name}
        </button>
      ))}
    </div>
  );
}

function AltText({ el, set }) {
  const [draft, setDraft] = useState(null);
  return (
    <Section title="Texto alternativo">
      <label className="gs-alt">
        <span>Descreva a imagem para quem usa leitor de tela</span>
        <textarea
          rows={3}
          maxLength={2000}
          value={draft ?? el.alt}
          onFocus={() => setDraft(el.alt)}
          onBlur={() => setDraft(null)}
          onChange={(e) => {
            setDraft(e.target.value);
            set({ alt: e.target.value }, "alt");
          }}
        />
      </label>
    </Section>
  );
}

function FormatPanel({ el, count, apply, slideId, text }) {
  const [lock, setLock] = useState(el?.type === "image");
  if (!el)
    return (
      <p className="gs-panel-empty">
        {count > 1
          ? `${count} objetos selecionados. Selecione um só para ver o tamanho, a posição e a borda.`
          : "Selecione um objeto para ver o tamanho, a posição e a borda."}
      </p>
    );
  const target = { slideId, ids: [el.id] };
  // Mexer várias vezes no mesmo campo é um passo só no desfazer
  const set = (patch, group = null) =>
    apply(
      { type: "patch", ...target, patch },
      { group: group && `panel:${el.id}:${group}` }
    );
  const box = (value, group) =>
    apply(
      { type: "box", ...target, box: value },
      { group: `panel:${el.id}:${group}` }
    );
  const b = bbox(el);
  const pad = el.pad || DEFAULT_PAD;
  const crop = el.crop || [0, 0, 0, 0];
  const isBox = el.type !== "line";
  return (
    <>
      <Section title="Tamanho e rotação">
        <div className="gs-grid2">
          <Num
            label="Largura"
            value={cm(b.w)}
            min={0}
            onChange={(v) =>
              box(
                lock && b.w
                  ? { w: px(v), h: (b.h * px(v)) / b.w }
                  : { w: px(v) },
                "w"
              )
            }
          />
          <Num
            label="Altura"
            value={cm(b.h)}
            min={0}
            onChange={(v) =>
              box(
                lock && b.h
                  ? { h: px(v), w: (b.w * px(v)) / b.h }
                  : { h: px(v) },
                "h"
              )
            }
          />
        </div>
        {isBox && (
          <>
            <label className="gs-check">
              <input
                type="checkbox"
                checked={lock}
                onChange={(e) => setLock(e.target.checked)}
              />{" "}
              Manter proporção
            </label>
            <div className="gs-grid2">
              <Num
                label="Rotação"
                value={round(el.rot)}
                step={1}
                suffix="°"
                onChange={(v) => set({ rot: turn(v) }, "rot")}
              />
              <div className="gs-row">
                {[
                  [
                    RotateCcw,
                    "Girar 90° no sentido anti-horário",
                    { rot: turn(el.rot - 90) },
                  ],
                  [
                    RotateCw,
                    "Girar 90° no sentido horário",
                    { rot: turn(el.rot + 90) },
                  ],
                  ...(el.type === "locked"
                    ? []
                    : [
                        [
                          FlipHorizontal2,
                          "Inverter horizontalmente",
                          { flipH: !el.flipH },
                        ],
                        [
                          FlipVertical2,
                          "Inverter verticalmente",
                          { flipV: !el.flipV },
                        ],
                      ]),
                ].map(([Icon, label, patch]) => (
                  <button
                    key={label}
                    type="button"
                    className="gd-icon-btn"
                    title={label}
                    aria-label={label}
                    onClick={() => set(patch)}
                  >
                    <Icon size={16} />
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </Section>
      <Section title="Posição">
        <div className="gs-grid2">
          <Num
            label="Horizontal"
            value={cm(b.x)}
            onChange={(v) => box({ x: px(v) }, "x")}
          />
          <Num
            label="Vertical"
            value={cm(b.y)}
            onChange={(v) => box({ y: px(v) }, "y")}
          />
        </div>
      </Section>
      {el.type === "image" && (
        <Section title="Recorte">
          <div className="gs-grid2">
            {["Em cima", "À direita", "Embaixo", "À esquerda"].map(
              (label, i) => (
                <Num
                  key={label}
                  label={label}
                  value={round(crop[i] * 100)}
                  step={1}
                  suffix="%"
                  min={0}
                  max={95}
                  onChange={(v) =>
                    set(
                      (now) =>
                        cropImage(
                          now,
                          (now.crop || [0, 0, 0, 0]).map((n, k) =>
                            k === i ? v / 100 : n
                          )
                        ),
                      "crop"
                    )
                  }
                />
              )
            )}
          </div>
          <button
            type="button"
            className="gd-btn small"
            disabled={!el.crop}
            onClick={() => set((now) => cropImage(now, [0, 0, 0, 0]))}
          >
            Desfazer recorte
          </button>
        </Section>
      )}
      {el.type !== "locked" && (
        <Section
          title={
            el.type === "shape"
              ? "Preenchimento e borda"
              : el.type === "line"
              ? "Linha"
              : "Borda"
          }
        >
          {el.type === "shape" && (
            <Color
              label="Preenchimento"
              value={el.fill}
              none="Sem cor"
              onChange={(fill) => set({ fill }, "fill")}
            />
          )}
          <Color
            label={el.type === "line" ? "Cor" : "Borda"}
            value={el.stroke}
            none={el.type === "line" ? null : "Sem borda"}
            onChange={(stroke) => set({ stroke }, "stroke")}
          />
          <div className="gs-grid2">
            <Num
              label="Espessura"
              value={round(el.strokeWidth)}
              step={1}
              min={0}
              max={200}
              suffix="px"
              onChange={(strokeWidth) => set({ strokeWidth }, "strokeWidth")}
            />
            {el.dash && (
              <label className="gs-num">
                <span>Tracejado</span>
                <select
                  value={el.dash}
                  onChange={(e) => set({ dash: e.target.value })}
                >
                  {DASHES.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </Section>
      )}
      {el.type === "image" && <AltText key={el.id} el={el} set={set} />}
      {el.type === "shape" && (
        <Section title="Texto">
          {text && (
            <>
              <label className="gs-num">
                <span>Fonte</span>
                <select
                  value={text.state.fontFamily || text.font.family}
                  onChange={(e) => text.setFont("family", e.target.value)}
                >
                  {[
                    ...new Set([
                      text.state.fontFamily || text.font.family,
                      ...SLIDE_FONTS,
                    ]),
                  ].map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
              <div className="gs-grid2">
                <Num
                  label="Tamanho"
                  value={text.state.fontSize || text.font.size}
                  step={1}
                  min={1}
                  max={400}
                  suffix="pt"
                  onChange={(v) => text.setFont("size", v)}
                />
                <Color
                  label="Cor"
                  value={text.state.color || text.font.color}
                  onChange={(c) => text.setFont("color", c)}
                />
              </div>
            </>
          )}
          <fieldset className="gs-fieldset">
            <legend>Alinhamento vertical</legend>
            <div className="gs-seg">
              {[
                ["top", "Topo"],
                ["middle", "Meio"],
                ["bottom", "Base"],
              ].map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  className={el.valign === v ? "on" : ""}
                  aria-pressed={el.valign === v}
                  onClick={() => set({ valign: v })}
                >
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="gs-fieldset">
            <legend>Margem interna</legend>
            <div className="gs-grid2">
              {["Em cima", "À direita", "Embaixo", "À esquerda"].map(
                (label, i) => (
                  <Num
                    key={label}
                    label={label}
                    value={cm(pad[i])}
                    min={0}
                    max={100}
                    onChange={(v) =>
                      set(
                        (now) => ({
                          pad: now.pad.map((n, k) => (k === i ? px(v) : n)),
                        }),
                        `pad${i}`
                      )
                    }
                  />
                )
              )}
            </div>
          </fieldset>
          <label className="gs-check">
            <input
              type="checkbox"
              checked={el.autoHeight}
              onChange={(e) => set({ autoHeight: e.target.checked })}
            />{" "}
            Aumentar a forma para caber o texto
          </label>
        </Section>
      )}
    </>
  );
}

function TransitionPanel({ slide, apply, onPlay }) {
  const t = slide.transition;
  const set = (transition, slideIds, group) =>
    apply({ type: "slideProps", slideIds, props: { transition } }, { group });
  return (
    <div>
      <label className="gd-field">
        <span>Transição do slide</span>
        <select
          value={t.type}
          onChange={(e) => set({ ...t, type: e.target.value }, [slide.id])}
        >
          {Object.entries(TRANSITION_LABELS).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="gd-field">
        <span>Duração: {String(t.duration).replace(".", ",")} s</span>
        <input
          type="range"
          min="0.1"
          max="3"
          step="0.1"
          value={t.duration}
          disabled={t.type === "none"}
          onChange={(e) =>
            set(
              { ...t, duration: Number(e.target.value) },
              [slide.id],
              `transition:${slide.id}`
            )
          }
        />
      </label>
      <button
        type="button"
        className="gd-btn gd-block"
        onClick={() => set(t, "all")}
      >
        Aplicar a todos os slides
      </button>
      <button type="button" className="gd-btn gd-block" onClick={onPlay}>
        Ver em tela cheia
      </button>
    </div>
  );
}

const TITLES = {
  theme: "Temas",
  format: "Opções de formatação",
  transition: "Transição",
};

export default function SidePanel({
  kind,
  onClose,
  deck,
  slide,
  selected,
  apply,
  text,
  onPlay,
}) {
  const closeRef = useRef(null);
  // Aberto pelo teclado (menu): o foco vem para cá
  useEffect(() => {
    if (document.activeElement === document.body) closeRef.current?.focus();
  }, [kind]);
  const one = selected.length === 1 ? selected[0] : null;
  return (
    <aside className="gs-panel" aria-label={TITLES[kind]}>
      <div className="gs-panel-head">
        <h2>{TITLES[kind]}</h2>
        <button
          ref={closeRef}
          type="button"
          className="gd-icon-btn"
          onClick={onClose}
          title="Fechar"
          aria-label="Fechar"
        >
          <X size={18} />
        </button>
      </div>
      <div className="gs-panel-body">
        {kind === "theme" && <ThemePanel deck={deck} apply={apply} />}
        {kind === "format" && (
          <FormatPanel
            key={one?.id}
            el={one}
            count={selected.length}
            apply={apply}
            slideId={slide.id}
            text={text}
          />
        )}
        {kind === "transition" && (
          <TransitionPanel slide={slide} apply={apply} onPlay={onPlay} />
        )}
      </div>
    </aside>
  );
}
