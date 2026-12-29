import React, { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  GripVertical,
  Plus,
  TableProperties,
  Trash2,
  X,
} from "lucide-react";
import { Popover } from "../docs/Toolbar.jsx";
import { rangeAddr } from "./model.js";
import { CHIP_COLORS, CHIP_GRAY, chipText } from "./sheetsRules.logic.js";

const STYLES = [
  ["chip", "Etiqueta colorida"],
  ["arrow", "Seta"],
  ["plain", "Texto simples"],
];
let nextKey = 0;
const withKey = (item) => {
  nextKey += 1;
  return { ...item, key: nextKey };
};

function ColorPicker({ color, label, onChange }) {
  return (
    <Popover
      className="gsh-rule-color"
      button={(toggle, open) => (
        <button
          type="button"
          title="Cor da opção"
          aria-label={`Cor de ${label}`}
          aria-expanded={open}
          onClick={toggle}
        >
          <span style={{ background: color || CHIP_GRAY }} />
          <ChevronDown size={14} aria-hidden="true" />
        </button>
      )}
    >
      {(close) => (
        <div className="gd-palette">
          {CHIP_COLORS.map((row) => (
            <div key={row[0][0]} className="gd-palette-row">
              {row.map(([value, name]) => (
                <button
                  key={value}
                  type="button"
                  className="gd-swatch"
                  title={name}
                  aria-label={name}
                  aria-pressed={(color || CHIP_GRAY) === value}
                  style={{ background: value }}
                  onClick={() => {
                    onChange(value === CHIP_GRAY ? null : value);
                    close();
                  }}
                />
              ))}
            </div>
          ))}
          <label className="gd-palette-custom">
            Personalizada
            <input
              type="color"
              value={color || CHIP_GRAY}
              onChange={(e) => onChange(e.target.value)}
            />
          </label>
        </div>
      )}
    </Popover>
  );
}

/** Uma regra: onde vale, de onde vêm as opções e o que fazer com o resto. */
function RuleForm({ draft, isNew, selectionName, parse, onSave, onRemove }) {
  const [where, setWhere] = useState(draft.where);
  const [kind, setKind] = useState(draft.from ? "range" : "list");
  const [from, setFrom] = useState(draft.from);
  const [items, setItems] = useState(() => draft.items.map(withKey));
  const [rule, setRule] = useState(draft.rule);
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(null);
  const listRef = useRef(null);
  const focusLast = useRef(false);
  useEffect(() => {
    if (!focusLast.current) return;
    focusLast.current = false;
    const fields = listRef.current.querySelectorAll("input[type=text]");
    fields[fields.length - 1]?.focus();
  }, [items.length]);

  const change = (key, patch) => {
    setItems(items.map((i) => (i.key === key ? { ...i, ...patch } : i)));
    setError("");
  };
  const add = () => {
    focusLast.current = true;
    setItems([...items, withKey({ text: "", color: null })]);
  };
  const move = (key, to) => {
    const at = items.findIndex((i) => i.key === key);
    if (at < 0 || to < 0 || to >= items.length || at === to) return;
    const next = [...items];
    next.splice(to, 0, ...next.splice(at, 1));
    setItems(next);
  };
  const save = () => {
    const ranges = parse.ranges(where);
    if (!ranges) {
      setError(
        `Confira o intervalo: use endereços da página “${parse.page}”, como B2:B20.`
      );
      return;
    }
    const next = { ...rule, items: [], source: null };
    if (kind === "range") {
      next.source = parse.source(from);
      if (!next.source) {
        setError(
          "Confira o intervalo das opções. Ex.: A2:A10 ou Página2!A2:A10."
        );
        return;
      }
      // As cores são por opção digitada; vindas de um intervalo, não há
      if (next.style === "chip") next.style = "arrow";
    } else {
      next.items = items
        .map(({ text, color }) => ({ text: text.trim(), color }))
        .filter(({ text }) => text);
      const texts = next.items.map(({ text }) => text);
      const twice = texts.find((t, i) => texts.indexOf(t) !== i);
      if (!texts.length) setError("Escreva ao menos uma opção.");
      else if (twice) setError(`A opção “${twice}” está repetida.`);
      else if (rule.multiple && texts.some((t) => t.includes(",")))
        setError("Para permitir vários itens, tire as vírgulas das opções.");
      if (
        !texts.length ||
        twice ||
        (rule.multiple && texts.some((t) => t.includes(",")))
      )
        return;
    }
    onSave(next, ranges);
  };
  const styles = STYLES.filter(([id]) => id !== "chip" || kind === "list");
  const shownStyle =
    kind === "range" && rule.style === "chip" ? "arrow" : rule.style;

  return (
    <form
      className="gsh-panel-form"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="gsh-panel-body">
        <div className="gd-field">
          <label htmlFor="gsh-rule-where">Aplicar ao intervalo</label>
          <span className="gsh-range-field">
            <input
              id="gsh-rule-where"
              type="text"
              spellCheck={false}
              value={where}
              onChange={(e) => {
                setWhere(e.target.value);
                setError("");
              }}
            />
            <button
              type="button"
              title="Usar a seleção atual"
              aria-label="Usar a seleção atual no intervalo"
              onClick={() => setWhere(selectionName)}
            >
              <TableProperties size={16} />
            </button>
          </span>
        </div>
        <label className="gd-field">
          <span>Critérios</span>
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="list">Menu suspenso</option>
            <option value="range">Menu suspenso (de um intervalo)</option>
          </select>
        </label>
        {kind === "range" ? (
          <div className="gd-field">
            <label htmlFor="gsh-rule-from">Intervalo das opções</label>
            <span className="gsh-range-field">
              <input
                id="gsh-rule-from"
                type="text"
                spellCheck={false}
                placeholder="Ex.: Página2!A2:A10"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setError("");
                }}
              />
              <button
                type="button"
                title="Usar a seleção atual"
                aria-label="Usar a seleção atual como opções"
                onClick={() => setFrom(selectionName)}
              >
                <TableProperties size={16} />
              </button>
            </span>
          </div>
        ) : (
          <>
            <ul className="gsh-rule-items" ref={listRef}>
              {items.map((item, i) => {
                const label = item.text.trim() || `opção ${i + 1}`;
                return (
                  <li
                    key={item.key}
                    className={dragging === item.key ? "dragging" : ""}
                    onDragOver={(e) => {
                      if (dragging == null) return;
                      e.preventDefault();
                      move(dragging, i);
                    }}
                    onDrop={(e) => e.preventDefault()}
                  >
                    <button
                      type="button"
                      className="gsh-rule-grip"
                      draggable
                      title="Arraste, ou use ↑ e ↓, para mudar a ordem"
                      aria-label={`Mudar a ordem de ${label}`}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", "");
                        setDragging(item.key);
                      }}
                      onDragEnd={() => setDragging(null)}
                      onKeyDown={(e) => {
                        const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
                        if (!step) return;
                        e.preventDefault();
                        move(item.key, i + step);
                      }}
                    >
                      <GripVertical size={16} />
                    </button>
                    <ColorPicker
                      color={item.color}
                      label={label}
                      onChange={(color) => change(item.key, { color })}
                    />
                    <input
                      type="text"
                      aria-label={`Texto da opção ${i + 1}`}
                      maxLength={500}
                      value={item.text}
                      onChange={(e) =>
                        change(item.key, { text: e.target.value })
                      }
                      onKeyDown={(e) => {
                        if (e.key !== "Enter") return;
                        e.preventDefault();
                        if (i === items.length - 1) add();
                        else
                          listRef.current
                            .querySelectorAll("input[type=text]")
                            [i + 1]?.focus();
                      }}
                    />
                    <button
                      type="button"
                      className="gd-icon-btn"
                      title="Remover opção"
                      aria-label={`Remover ${label}`}
                      onClick={() =>
                        setItems(items.filter((o) => o.key !== item.key))
                      }
                    >
                      <Trash2 size={16} />
                    </button>
                  </li>
                );
              })}
            </ul>
            <button
              type="button"
              className="gd-btn small"
              disabled={items.length >= 500}
              onClick={add}
            >
              Adicionar outro item
            </button>
          </>
        )}
        <label className="gsh-check">
          <input
            type="checkbox"
            checked={rule.multiple}
            onChange={(e) => setRule({ ...rule, multiple: e.target.checked })}
          />
          Permitir a seleção de vários itens
        </label>
        <button
          type="button"
          className="gsh-panel-more"
          aria-expanded={more}
          onClick={() => setMore(!more)}
        >
          Opções avançadas
          <ChevronDown size={16} aria-hidden="true" />
        </button>
        {more && (
          <div className="gsh-panel-advanced">
            <label className="gd-field">
              <span>Texto de ajuda</span>
              <input
                type="text"
                maxLength={200}
                placeholder="Aparece ao abrir o menu"
                value={rule.help}
                onChange={(e) => setRule({ ...rule, help: e.target.value })}
              />
            </label>
            <fieldset>
              <legend>Se o valor não estiver na lista</legend>
              {[
                [true, "Rejeitar a entrada"],
                [false, "Aceitar e marcar a célula"],
              ].map(([strict, label]) => (
                <label key={label} className="gsh-check">
                  <input
                    type="radio"
                    name="gsh-rule-strict"
                    checked={rule.strict === strict}
                    onChange={() => setRule({ ...rule, strict })}
                  />
                  {label}
                </label>
              ))}
            </fieldset>
            <fieldset>
              <legend>Estilo de exibição</legend>
              {styles.map(([style, label]) => (
                <label key={style} className="gsh-check">
                  <input
                    type="radio"
                    name="gsh-rule-style"
                    checked={shownStyle === style}
                    onChange={() => setRule({ ...rule, style })}
                  />
                  {label}
                </label>
              ))}
            </fieldset>
          </div>
        )}
        {error && (
          <p className="gsh-note gsh-note--error" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="gsh-panel-foot">
        <button type="button" className="gd-btn" onClick={onRemove}>
          {isNew ? "Cancelar" : "Remover regra"}
        </button>
        <button type="submit" className="gd-btn primary">
          Concluído
        </button>
      </div>
    </form>
  );
}

/**
 * Painel "Regras de validação de dados".
 * draft: regra aberta, ou null para mostrar a lista da página.
 */
export default function RulesPanel({
  draft,
  rules,
  sourceName,
  onOpen,
  onNew,
  onClose,
  ...form
}) {
  const ref = useRef(null);
  useEffect(() => {
    // Regra nova: já na primeira opção
    (
      ref.current.querySelector(".gsh-rule-items input[type=text]") ||
      ref.current.querySelector("input, .gsh-panel-body button")
    )?.focus();
  }, [draft]);
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <aside
      ref={ref}
      className="gsh-panel"
      aria-label="Regras de validação de dados"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <header>
        <h2>Regras de validação de dados</h2>
        <button
          type="button"
          className="gd-icon-btn"
          title="Fechar"
          aria-label="Fechar painel"
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </header>
      {draft ? (
        <RuleForm key={draft.rule.id} draft={draft} {...form} />
      ) : (
        <div className="gsh-panel-body">
          {!rules.length && (
            <p className="gsh-note">
              Esta página ainda não tem menus suspensos. Selecione as células e
              adicione uma regra.
            </p>
          )}
          {rules.map((rule) => (
            <button
              key={rule.id}
              type="button"
              className="gsh-rule-card"
              onClick={() => onOpen(rule)}
            >
              <strong>{rule.ranges.map(rangeAddr).join(", ")}</strong>
              <span>
                {rule.source || !rule.items.length
                  ? `Opções de ${sourceName(rule)}`
                  : rule.items.slice(0, 4).map(({ text, color }) => (
                      <span
                        key={text}
                        className="gsh-chip"
                        style={{
                          background: color || undefined,
                          color: chipText(color),
                        }}
                      >
                        {text}
                      </span>
                    ))}
                {rule.items.length > 4 && ` e mais ${rule.items.length - 4}`}
              </span>
            </button>
          ))}
          <button type="button" className="gd-btn" onClick={onNew}>
            <Plus size={16} aria-hidden="true" /> Adicionar regra
          </button>
        </div>
      )}
    </aside>
  );
}
