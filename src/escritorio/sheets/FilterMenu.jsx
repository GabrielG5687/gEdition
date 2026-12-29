import React, { useMemo, useState } from "react";
import { ArrowDownAZ, ArrowUpAZ } from "lucide-react";
import SheetsFloat from "./SheetsFloat.jsx";
import { generalNumber, parseInput } from "./format.js";
import { dateToSerial, serialToDate } from "./formulas.js";
import {
  CONDITIONS,
  DATE_CONDITIONS,
  isTextCondition,
} from "./sheetsFilter.logic.js";

const SHOWN = 300;
/** Último segundo do dia, para "entre" incluir o dia inteiro. */
const DAY_END = 86_399 / 86_400;

const toDay = (n) => serialToDate(Math.floor(n)).toISOString().slice(0, 10);
const fromDay = (text) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  return m ? dateToSerial(+m[1], +m[2], +m[3]) : null;
};
/** Regra guardada → campos da tela. */
function fieldsOf(cond, dates) {
  if (!cond) return { type: "", a: "", b: "" };
  if (dates && !isTextCondition(cond.type)) {
    const { type, a, b } = cond;
    if (type === "between") {
      const day = Math.floor(a) === Math.floor(b);
      return { type: day ? "day" : type, a: toDay(a), b: day ? "" : toDay(b) };
    }
    if (DATE_CONDITIONS.some(([t]) => t === type))
      return { type, a: a == null ? "" : toDay(a), b: "" };
  }
  const show = (v) => (typeof v === "number" ? generalNumber(v) : v ?? "");
  return { type: cond.type, a: show(cond.a), b: show(cond.b) };
}
/** Campos da tela → regra, ou null se falta algo. */
function condOf({ type, a, b }, dates, count) {
  if (!count) return { type };
  if (isTextCondition(type)) return a ? { type, a } : null;
  if (dates && DATE_CONDITIONS.some(([t]) => t === type)) {
    const from = fromDay(a);
    if (from == null) return null;
    if (type === "day") return { type: "between", a: from, b: from + DAY_END };
    if (count === 1) return { type, a: from };
    const to = fromDay(b);
    return to == null
      ? null
      : { type, a: Math.min(from, to), b: Math.max(from, to) + DAY_END };
  }
  const nums = [a, b].slice(0, count).map((t) => parseInput(t).v);
  if (nums.some((n) => typeof n !== "number")) return null;
  return { type, a: nums[0], ...(count > 1 ? { b: nums[1] } : {}) };
}

/** Janela do botão de filtro: classificar, condição ou escolha dos valores. */
export default function FilterMenu({
  box,
  container,
  column,
  info,
  onSort,
  onApply,
  onClose,
}) {
  const { values, rule, dates, title } = info;
  const [fields, setFields] = useState(() => fieldsOf(rule?.cond, dates));
  const [query, setQuery] = useState("");
  const [checked, setChecked] = useState(
    () =>
      new Set(
        rule?.only
          ? values.map((v) => v.text).filter((t) => rule.only.includes(t))
          : values.map((v) => v.text)
      )
  );
  const [error, setError] = useState("");
  const conditions = useMemo(() => {
    const list = dates ? DATE_CONDITIONS : CONDITIONS;
    const known = list.some(([t]) => t === fields.type) || !fields.type;
    // Regra feita no Excel que a lista de datas não tem
    return known
      ? list
      : [...list, CONDITIONS.find(([t]) => t === fields.type)];
  }, [dates, fields.type]);
  const count = conditions.find(([t]) => t === fields.type)?.[2] || 0;
  const asDate =
    dates && DATE_CONDITIONS.some(([t]) => t === fields.type) && count > 0;
  const needle = query.trim().toLowerCase();
  const found = needle
    ? values.filter((v) => v.text.toLowerCase().includes(needle))
    : values;

  const toggle = (text) => {
    const next = new Set(checked);
    if (!next.delete(text)) next.add(text);
    setChecked(next);
  };
  const setAll = (on) => {
    const next = new Set(checked);
    for (const { text } of found) {
      if (on) next.add(text);
      else next.delete(text);
    }
    setChecked(next);
  };
  const apply = () => {
    if (fields.type) {
      const cond = condOf(fields, dates, count);
      if (!cond) {
        setError(
          isTextCondition(fields.type)
            ? "Digite o texto da condição."
            : asDate
            ? "Informe a data da condição."
            : "Digite um número, como 10 ou 1.250,50."
        );
        return;
      }
      onApply({ cond });
    } else
      onApply(
        values.every((v) => checked.has(v.text)) ? null : { only: [...checked] }
      );
  };
  const field = (name, label) => (
    <input
      type={asDate ? "date" : "text"}
      aria-label={label}
      placeholder={asDate ? undefined : "Valor"}
      value={fields[name]}
      onChange={(e) => {
        setFields({ ...fields, [name]: e.target.value });
        setError("");
      }}
    />
  );
  const heading = title || `Coluna ${column}`;

  return (
    <SheetsFloat
      box={box}
      container={container}
      label={`Filtro: ${heading}`}
      className="gsh-filter"
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
      >
        <strong className="gsh-filter-title" title={heading}>
          {heading}
        </strong>
        <button
          type="button"
          className="gsh-filter-sort"
          onClick={() => onSort(true)}
        >
          <ArrowDownAZ size={16} aria-hidden="true" /> Classificar de A a Z
        </button>
        <button
          type="button"
          className="gsh-filter-sort"
          onClick={() => onSort(false)}
        >
          <ArrowUpAZ size={16} aria-hidden="true" /> Classificar de Z a A
        </button>
        <label className="gd-field">
          <span>Filtrar por condição</span>
          <select
            autoFocus
            value={fields.type}
            onChange={(e) => {
              setFields({ type: e.target.value, a: "", b: "" });
              setError("");
            }}
          >
            <option value="">Nenhuma</option>
            {conditions.map(([type, label]) => (
              <option key={type} value={type}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {count > 0 && (
          <div className="gsh-filter-values">
            {field("a", count > 1 ? "Valor inicial" : "Valor")}
            {count > 1 && (
              <>
                <span>e</span>
                {field("b", "Valor final")}
              </>
            )}
          </div>
        )}
        {error && (
          <p className="gsh-note gsh-note--error" role="alert">
            {error}
          </p>
        )}
        {!fields.type && (
          <fieldset>
            <legend>Filtrar por valores</legend>
            <div className="gsh-filter-all">
              <button type="button" onClick={() => setAll(true)}>
                Selecionar {needle ? "encontrados" : "tudo"}
              </button>
              <button type="button" onClick={() => setAll(false)}>
                Limpar {needle ? "encontrados" : "tudo"}
              </button>
            </div>
            <input
              type="search"
              className="gsh-float-search"
              aria-label="Buscar valor"
              placeholder="Buscar valor"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="gsh-filter-list">
              {found.slice(0, SHOWN).map(({ text, count: n }) => (
                <label key={text}>
                  <input
                    type="checkbox"
                    checked={checked.has(text)}
                    onChange={() => toggle(text)}
                  />
                  <span title={text}>{text || "(Vazias)"}</span>
                  <small>{n.toLocaleString("pt-BR")}</small>
                </label>
              ))}
              {!found.length && (
                <p className="gsh-float-note">Nenhum valor encontrado.</p>
              )}
            </div>
            {found.length > SHOWN && (
              <p className="gsh-float-note">
                Mostrando {SHOWN} de {found.length.toLocaleString("pt-BR")}. Use
                a busca para achar os outros.
              </p>
            )}
          </fieldset>
        )}
        <div className="gsh-float-foot">
          <button
            type="button"
            className="gd-btn small"
            onClick={() => onClose(true)}
          >
            Cancelar
          </button>
          <button type="submit" className="gd-btn small primary">
            Aplicar
          </button>
        </div>
      </form>
    </SheetsFloat>
  );
}
