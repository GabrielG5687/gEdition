// Entrada digitada (pt-BR) → valor da célula, e valor + formato de número → texto exibido.
import { SSF } from "xlsx";
import {
  Err,
  fromLocale,
  toLocale,
  formulaHint,
  setTextFormatter,
  dateToSerial,
  serialToDate,
  isErrText,
  errFromText,
} from "./formulas.js";

export const FMT = {
  general: "General",
  text: "@",
  number: "#,##0.00",
  integer: "#,##0",
  percent: "0.00%",
  percentInt: "0%",
  scientific: "0.00E+00",
  financial: "#,##0.00;(#,##0.00)",
  currency: '"R$" #,##0.00',
  currencyInt: '"R$" #,##0',
  date: "dd/mm/yyyy",
  time: "hh:mm:ss",
  datetime: "dd/mm/yyyy hh:mm:ss",
  duration: "[h]:mm:ss",
};

export const isDateFmt = (fmt) => {
  if (!fmt || fmt === "General" || fmt === "@") return false;
  try {
    return SSF.is_date(fmt);
  } catch {
    return false;
  }
};

// Número com vírgula decimal, sem separador de milhar (formato "Automático").
export function generalNumber(v) {
  if (Number.isInteger(v) && Math.abs(v) < 1e15) return String(v);
  const abs = Math.abs(v);
  if (abs !== 0 && (abs >= 1e15 || abs < 1e-9))
    return v
      .toExponential(5)
      .replace(".", ",")
      .replace(/e\+?/, "E+")
      .replace("E+-", "E-");
  return String(Number(v.toPrecision(15))).replace(".", ",");
}

// Troca separadores da saída do SSF (en-US) para pt-BR, sem mexer em textos literais simples.
const swapSeparators = (s) =>
  s.replace(/[.,]/g, (ch) => (ch === "." ? "," : "."));

const MONTHS_EN = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const MONTHS_PT = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];
const DAYS_EN = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const DAYS_PT = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];
function translateDate(s) {
  let out = s;
  MONTHS_EN.forEach((m, i) => {
    out = out
      .replace(new RegExp(`\\b${m}\\b`, "g"), MONTHS_PT[i])
      .replace(
        new RegExp(`\\b${m.slice(0, 3)}\\b`, "g"),
        MONTHS_PT[i].slice(0, 3)
      );
  });
  DAYS_EN.forEach((d, i) => {
    out = out
      .replace(new RegExp(`\\b${d}\\b`, "g"), DAYS_PT[i])
      .replace(
        new RegExp(`\\b${d.slice(0, 3)}\\b`, "g"),
        DAYS_PT[i].slice(0, 3)
      );
  });
  return out;
}

export function formatNumber(v, fmt) {
  if (!fmt || fmt === "General") return generalNumber(v);
  if (fmt === "@") return generalNumber(v);
  try {
    const out = SSF.format(fmt, v);
    if (isDateFmt(fmt)) return translateDate(out);
    return swapSeparators(out);
  } catch {
    return generalNumber(v);
  }
}

/** Formato usado na tela: o da célula ou o que a fórmula sugere. */
export const shownFmt = (fmt, f) => fmt || (f ? formulaHint(f) : null);

// Texto exibido na célula.
export function displayValue(v, fmt, f) {
  if (v == null || v === "") return "";
  if (v instanceof Err) return v.code;
  if (typeof v === "boolean") return v ? "VERDADEIRO" : "FALSO";
  if (typeof v === "number") return formatNumber(v, shownFmt(fmt, f));
  return String(v);
}

/** O número não coube na coluna. */
export const NO_ROOM = "####";
/**
 * Número que não cabe na coluna: sem formato definido perde casas decimais; o resto
 * vira ####. Cortado, "3,667" pareceria "667". fits(texto): cabe na célula?
 */
export function fitNumber(v, text, fmt, fits) {
  if (fits(text)) return text;
  if ((fmt && fmt !== "General" && fmt !== "@") || /E/.test(text))
    return NO_ROOM;
  const decimals = text.split(",")[1]?.length || 0;
  for (let d = Math.min(decimals - 1, 15); d >= 0; d--) {
    const short = Number(v.toFixed(d));
    // 0,0004 não pode virar zero
    if (short === 0) break;
    const out = generalNumber(short);
    if (fits(out)) return out;
  }
  return NO_ROOM;
}
setTextFormatter((v, fmt) =>
  typeof v === "number"
    ? formatNumber(
        v,
        fmt
          .replace(/,/g, "\u0001")
          .replace(/\./g, ",")
          .replace(/\u0001/g, ".")
      )
    : String(v ?? "")
);

export const valueKind = (v) =>
  v instanceof Err
    ? "error"
    : typeof v === "number"
    ? "number"
    : typeof v === "boolean"
    ? "bool"
    : "text";

// ---------------------------------------------------------------- entrada
const NUM_BR = /^[-+]?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$/;
const NUM_DOT = /^[-+]?\d*\.\d+$/;
const NUM_E = /^[-+]?\d+(?:[.,]\d+)?[eE][-+]?\d+$/;
const parseBrNumber = (s) => Number(s.replace(/\./g, "").replace(",", "."));
const decimalsOf = (s) => {
  const m = /,(\d+)/.exec(s);
  return m ? m[1].length : 0;
};

// Texto digitado → { v, f?, fmt? } (fmt só quando a entrada sugere um formato, como "R$ 10" ou "5%").
export function parseInput(text, currentFmt) {
  if (text == null) return { v: null };
  const raw = String(text);
  if (raw.startsWith("=") && raw.length > 1)
    return { v: null, f: fromLocale(raw.slice(1)) };
  if (raw.startsWith("'")) return { v: raw.slice(1) };
  if (currentFmt === "@") return { v: raw === "" ? null : raw };
  const s = raw.trim();
  if (s === "") return { v: null };
  const up = s.toUpperCase();
  if (up === "VERDADEIRO" || up === "TRUE") return { v: true };
  if (up === "FALSO" || up === "FALSE") return { v: false };
  if (isErrText(up)) return { v: errFromText(up) };
  if (NUM_BR.test(s)) return { v: parseBrNumber(s) };
  if (NUM_DOT.test(s)) return { v: Number(s) };
  if (NUM_E.test(s)) return { v: Number(s.replace(",", ".")) };
  const pct = /^([-+]?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?)\s*%$/.exec(s);
  if (pct) {
    const d = decimalsOf(pct[1]);
    return {
      v: Number((parseBrNumber(pct[1]) / 100).toPrecision(15)),
      fmt:
        currentFmt && currentFmt.includes("%")
          ? undefined
          : d
          ? `0.${"0".repeat(d)}%`
          : "0%",
    };
  }
  const cur =
    /^(-?)\s*R\$\s*(-?)\s*((?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?)$/.exec(s);
  if (cur) {
    const v = parseBrNumber(cur[3]) * (cur[1] || cur[2] ? -1 : 1);
    return {
      v,
      fmt: currentFmt && currentFmt.includes("R$") ? undefined : FMT.currency,
    };
  }
  const date =
    /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(
      s
    );
  if (date) {
    const d = +date[1];
    const m = +date[2];
    let y = date[3] ? +date[3] : new Date().getFullYear();
    if (date[3] && date[3].length === 2) y += y < 30 ? 2000 : 1900;
    if (m >= 1 && m <= 12 && d >= 1 && d <= new Date(y, m, 0).getDate()) {
      let v = dateToSerial(y, m, d);
      let fmt = FMT.date;
      if (date[4] != null) {
        v += (+date[4] * 3600 + +date[5] * 60 + +(date[6] || 0)) / 86400;
        fmt = date[6] ? FMT.datetime : "dd/mm/yyyy hh:mm";
      }
      return { v, fmt: currentFmt && isDateFmt(currentFmt) ? undefined : fmt };
    }
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (iso)
    return {
      v: dateToSerial(+iso[1], +iso[2], +iso[3]),
      fmt: currentFmt && isDateFmt(currentFmt) ? undefined : FMT.date,
    };
  const time = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (time && +time[2] < 60) {
    return {
      v: (+time[1] * 3600 + +time[2] * 60 + +(time[3] || 0)) / 86400,
      fmt:
        currentFmt && isDateFmt(currentFmt)
          ? undefined
          : time[3]
          ? FMT.time
          : "hh:mm",
    };
  }
  return { v: raw };
}

// Texto que aparece ao editar a célula / na barra de fórmulas.
export function editText(cell) {
  if (!cell) return "";
  if (cell.f != null) return `=${toLocale(cell.f)}`;
  const v = cell.v;
  if (v == null) return "";
  if (v instanceof Err) return v.code;
  if (typeof v === "boolean") return v ? "VERDADEIRO" : "FALSO";
  const fmt = cell.s?.fmt;
  if (typeof v === "number") {
    if (fmt && isDateFmt(fmt)) {
      const hasTime = v % 1 !== 0 || /h/i.test(fmt);
      const hasDate = v >= 1 || /[dy]/i.test(fmt);
      const d = serialToDate(v);
      const p = (x) => String(x).padStart(2, "0");
      const date = `${p(d.getUTCDate())}/${p(
        d.getUTCMonth() + 1
      )}/${d.getUTCFullYear()}`;
      const tm = `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(
        d.getUTCSeconds()
      )}`;
      return [hasDate ? date : "", hasTime ? tm : ""].filter(Boolean).join(" ");
    }
    if (fmt && fmt.includes("%"))
      return `${generalNumber(Number((v * 100).toPrecision(15)))}%`;
    return generalNumber(v);
  }
  const str = String(v);
  // Texto que pareceria número/fórmula ao ser confirmado mantém o apóstrofo.
  if (
    fmt !== "@" &&
    (str.startsWith("=") ||
      (str.trim() !== "" && typeof parseInput(str).v !== "string"))
  )
    return `'${str}`;
  return str;
}

// Aumentar/diminuir casas decimais (botões .0 e .00 da barra).
export function changeDecimals(fmt, delta, value) {
  let base = fmt && fmt !== "General" ? fmt : null;
  if (!base) {
    const shown = typeof value === "number" ? generalNumber(value) : "0";
    const d = (shown.split(",")[1] || "").length;
    base = d ? `0.${"0".repeat(d)}` : "0";
  }
  if (isDateFmt(base) || base === "@") return fmt;
  // Altera cada seção (positivo;negativo;zero) no primeiro grupo numérico.
  return base
    .split(";")
    .map((sec) =>
      sec.replace(/([#0,]*0)(\.0*)?(?!["\w])/, (m, intPart, dec) => {
        const n0 = Math.max(0, (dec ? dec.length - 1 : 0) + delta);
        return intPart + (n0 ? `.${"0".repeat(n0)}` : "");
      })
    )
    .join(";");
}

// Rótulo do formato atual (menu "123").
export function fmtLabel(fmt) {
  if (!fmt || fmt === "General") return "Automático";
  const found = Object.entries(FMT).find(([, f]) => f === fmt);
  const names = {
    general: "Automático",
    text: "Texto simples",
    number: "Número",
    integer: "Número",
    percent: "Porcentagem",
    percentInt: "Porcentagem",
    scientific: "Científico",
    financial: "Financeiro",
    currency: "Moeda",
    currencyInt: "Moeda arredondada",
    date: "Data",
    time: "Hora",
    datetime: "Data e hora",
    duration: "Duração",
  };
  if (found) return names[found[0]];
  if (fmt.includes("R$")) return "Moeda";
  if (fmt.includes("%")) return "Porcentagem";
  if (isDateFmt(fmt)) return "Data";
  return "Personalizado";
}
