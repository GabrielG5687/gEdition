import React, { useEffect, useRef, useState } from "react";
import ChipIcon from "./ChipIcon.jsx";
import SheetsFloat from "./SheetsFloat.jsx";
import { SOURCES } from "./chipSources.js";
import { ADDRESS_MAX } from "./sheetsChips.logic.js";

const WAIT_MS = 250;

/** Escolher o que entra na célula. onPick(ícone) grava. */
export default function ChipPicker({
  box,
  container,
  type,
  me,
  onPick,
  onClose,
}) {
  const source = SOURCES[type];
  const [query, setQuery] = useState("");
  const [found, setFound] = useState({ status: "loading", items: [] });
  const [round, setRound] = useState(0);
  const [at, setAt] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const meRef = useRef(me);
  const { items, status } = found;

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    let alive = true;
    const text = query.trim();
    const run = async () => {
      try {
        const list = await source.load(text, meRef.current);
        if (alive) setFound({ status: "ready", items: list });
      } catch (err) {
        if (alive)
          setFound({
            status: "error",
            items: [],
            message: err?.message,
          });
      }
    };
    const timer = setTimeout(run, source.remote && text ? WAIT_MS : 0);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query, round, source]);
  useEffect(() => {
    listRef.current?.children[at]?.scrollIntoView({ block: "nearest" });
  }, [at]);
  // Enquanto busca, o Enter não escolhe nada da lista anterior
  const search = (text) => {
    setQuery(text);
    setAt(0);
    setFound({ status: "loading", items: [] });
  };

  return (
    <SheetsFloat
      box={box}
      container={container}
      label={source.title}
      className="gsh-dropdown gsh-chip-picker"
      onClose={onClose}
    >
      <label className="gsh-mark-title" htmlFor="gsh-chip-search">
        <ChipIcon type={type} /> {source.title}
      </label>
      <input
        ref={inputRef}
        id="gsh-chip-search"
        className="gsh-float-search"
        type="text"
        role="combobox"
        aria-expanded="true"
        aria-controls="gsh-chip-list"
        aria-activedescendant={items.length ? `gsh-chip-${at}` : undefined}
        placeholder={source.placeholder}
        maxLength={ADDRESS_MAX}
        autoComplete="off"
        value={query}
        onChange={(e) => search(e.target.value)}
        onKeyDown={(e) => {
          const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
          if (step && items.length)
            setAt((at + step + items.length) % items.length);
          else if (e.key === "Enter") {
            if (items[at]) onPick(items[at].chip);
          } else return;
          e.preventDefault();
        }}
      />
      <ul
        ref={listRef}
        id="gsh-chip-list"
        role="listbox"
        aria-label={source.title}
        className="gsh-options gsh-chip-options"
      >
        {items.map((item, i) => {
          return (
            // O teclado chega pelo campo de busca (aria-activedescendant)
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events
            <li
              key={item.key}
              id={`gsh-chip-${i}`}
              role="option"
              aria-selected={i === at}
              className={i === at ? "current" : ""}
              onMouseEnter={() => setAt(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onPick(item.chip)}
            >
              <span className="gsh-chip-face">
                <ChipIcon type={type} size={18} />
              </span>
              <span className="gsh-chip-about">
                <strong>{item.title}</strong>
                {item.detail && <small>{item.detail}</small>}
              </span>
            </li>
          );
        })}
      </ul>
      {status === "loading" && (
        <p className="gsh-float-note" role="status">
          Buscando…
        </p>
      )}
      {status === "ready" && !items.length && (
        <p className="gsh-float-note" role="status">
          {source.empty}
        </p>
      )}
      {status === "error" && (
        <div className="gsh-float-note" role="alert">
          {found.message || "Não foi possível buscar agora."}{" "}
          <button
            type="button"
            className="gd-btn small"
            onClick={() => {
              setFound({ status: "loading", items: [] });
              setRound(round + 1);
              inputRef.current?.focus();
            }}
          >
            Tentar de novo
          </button>
        </div>
      )}
      <p className="gsh-float-note gsh-chip-hint">{source.hint}</p>
    </SheetsFloat>
  );
}
