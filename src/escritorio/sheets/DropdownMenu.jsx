import React, { useEffect, useRef, useState } from "react";
import { Check, Pencil } from "lucide-react";
import SheetsFloat from "./SheetsFloat.jsx";
import { MULTI_SEP, chipText, pickedTexts } from "./sheetsRules.logic.js";

const SHOWN = 300;

/** Opções do menu suspenso de uma célula. onPick(texto) grava; "" limpa. */
export default function DropdownMenu({
  box,
  container,
  rule,
  options,
  text,
  onPick,
  onEdit,
  onClose,
}) {
  const [query, setQuery] = useState("");
  const picked = pickedTexts(rule, text, options);
  const needle = query.trim().toLowerCase();
  const found = needle
    ? options.filter((o) => o.text.toLowerCase().includes(needle))
    : options;
  const list = found.slice(0, SHOWN);
  const [at, setAt] = useState(() =>
    Math.max(
      0,
      options.findIndex((o) => o.text === picked[0])
    )
  );
  const current = Math.min(at, list.length - 1);
  const listRef = useRef(null);
  const inputRef = useRef(null);
  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    listRef.current?.children[current]?.scrollIntoView({ block: "nearest" });
  }, [current]);

  const pick = (option) => {
    if (!rule.multiple) {
      onPick(option.text === text ? "" : option.text);
      onClose(true);
      return;
    }
    const chosen = new Set(picked);
    if (!chosen.delete(option.text)) chosen.add(option.text);
    // Na ordem da lista; o que não está nela continua no fim
    const order = options.map((o) => o.text).filter((t) => chosen.has(t));
    const rest = picked.filter((t) => chosen.has(t) && !order.includes(t));
    onPick([...order, ...rest].join(MULTI_SEP));
  };

  return (
    <SheetsFloat
      box={box}
      container={container}
      label="Opções do menu suspenso"
      className="gsh-dropdown"
      onClose={onClose}
    >
      <input
        ref={inputRef}
        className={`gsh-float-search${options.length > 7 ? "" : " quiet"}`}
        type="text"
        role="combobox"
        aria-expanded="true"
        aria-controls="gsh-options"
        aria-activedescendant={
          list.length ? `gsh-option-${current}` : undefined
        }
        aria-label="Buscar opção"
        placeholder="Buscar opção"
        autoComplete="off"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setAt(0);
        }}
        onKeyDown={(e) => {
          const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
          if (step && list.length)
            setAt((current + step + list.length) % list.length);
          else if (e.key === "Enter") {
            if (list[current]) pick(list[current]);
          } else return;
          e.preventDefault();
        }}
      />
      {rule.help && <p className="gsh-float-note">{rule.help}</p>}
      <ul
        ref={listRef}
        id="gsh-options"
        role="listbox"
        aria-multiselectable={rule.multiple || undefined}
        className="gsh-options"
      >
        {list.map((option, i) => {
          const on = picked.includes(option.text);
          return (
            // O teclado chega pelo campo de busca (aria-activedescendant)
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events
            <li
              key={option.text}
              id={`gsh-option-${i}`}
              role="option"
              aria-selected={on}
              className={i === current ? "current" : ""}
              onMouseEnter={() => setAt(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(option)}
            >
              <span
                className="gsh-chip"
                style={{
                  background: option.color || undefined,
                  color: chipText(option.color),
                }}
              >
                {option.text}
              </span>
              {on && <Check size={16} aria-hidden="true" />}
            </li>
          );
        })}
      </ul>
      {!list.length && (
        <p className="gsh-float-note" role="status">
          {options.length
            ? "Nenhuma opção encontrada."
            : "Este menu ainda não tem opções."}
        </p>
      )}
      {found.length > SHOWN && (
        <p className="gsh-float-note">
          Mostrando {SHOWN} de {found.length}. Use a busca para achar as outras.
        </p>
      )}
      <div className="gsh-float-foot">
        <button
          type="button"
          className="gd-btn small"
          disabled={!text}
          onClick={() => {
            onPick("");
            onClose(true);
          }}
        >
          Limpar
        </button>
        <button type="button" className="gd-btn small" onClick={onEdit}>
          <Pencil size={14} aria-hidden="true" /> Editar opções
        </button>
      </div>
    </SheetsFloat>
  );
}
