/**
 * Ícones inteligentes. Não existe campo novo na célula: o ícone é reconhecido pelo
 * que ela já tem, e por isso vai e volta do .xlsx, copia, classifica e desfaz sozinho.
 *   lugar          texto com um link do Google Maps
 *   moeda          número (entra nas contas) com link do Banco Central
 *   classificacao  número de 0 a 5 com o formato RATING_FMT
 * O link leva "gedition=tipo" na consulta: o Excel separa o que vem depois de "#".
 */
const MARK = "gedition";
export const RATING_MAX = 5;
export const RATING_FMT = '0" ★"';
const RATING = /^0(?:\.0+)?" ★"$/;
export const MONEY_FMT = '"R$" #,##0.0000';

export const CHIP_TYPES = [
  ["lugar", "Lugar"],
  ["moeda", "Finanças"],
  ["classificacao", "Classificação"],
];

/** Com acentos, o endereço ainda cabe no limite de um link do Excel. */
export const ADDRESS_MAX = 300;
const MAPS = "https://www.google.com/maps/search/";
const BANK = "https://www.bcb.gov.br/estabilidadefinanceira/historicocotacoes";

const isDay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || "");

const READ = {
  lugar: (q, url) =>
    url.href.startsWith(MAPS) &&
    q.get("query")?.trim() && { address: q.get("query").trim() },
  moeda: (q, url) =>
    url.href.startsWith(BANK) &&
    /^[A-Z]{3}$/.test(q.get("c") || "") &&
    isDay(q.get("d")) &&
    Number(q.get("v")) > 0 && {
      code: q.get("c"),
      day: q.get("d"),
      value: Number(q.get("v")),
    },
};

function readLink(link) {
  if (!link?.includes(`${MARK}=`)) return null;
  let url;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  const type = url.searchParams.get(MARK);
  if (!Object.hasOwn(READ, type || "")) return null;
  const data = READ[type](url.searchParams, url);
  return data ? { type, ...data } : null;
}

export const isRatingFmt = (fmt) => typeof fmt === "string" && RATING.test(fmt);

/** Ícone da célula, ou null. value: resultado, quando a célula tem fórmula. */
export function chipOf(cell, value = cell?.v) {
  if (!cell) return null;
  if (cell.link && cell.f == null) {
    const chip = readLink(cell.link);
    if (chip?.type === "moeda")
      // Valor trocado por outro caminho já não é a cotação
      return chip.value === cell.v ? chip : null;
    if (chip)
      return typeof cell.v === "string" && cell.v.trim()
        ? { ...chip, text: cell.v }
        : null;
  }
  if (!isRatingFmt(cell.s?.fmt)) return null;
  if (value == null || value === "") return { type: "classificacao", value: 0 };
  return typeof value === "number" && value >= 0 && value <= RATING_MAX
    ? { type: "classificacao", value }
    : null;
}

/** Conteúdo novo por cima: o link do ícone antigo sai; um link comum fica. */
export function withoutChipLink(cell) {
  if (!cell?.link || !readLink(cell.link)) return cell;
  const { link, ...rest } = cell;
  return rest;
}

/** A célula sem o ícone: fica o texto ou o número. */
export function plainCell(cell) {
  const out = withoutChipLink(cell);
  if (!isRatingFmt(out?.s?.fmt)) return out;
  const { fmt, ...s } = out.s;
  return { ...out, s };
}

/** Põe o ícone na célula, mantendo a aparência que ela tinha. */
export function chipCell(cell, chip) {
  const base = plainCell(cell || {});
  return {
    v: chip.v,
    link: chip.link,
    s: chip.fmt ? { ...(base.s || {}), fmt: chip.fmt } : base.s,
  };
}

// ---------------- montar cada tipo
const withQuery = (base, params) => `${base}?${new URLSearchParams(params)}`;
const nameOf = (text) => String(text || "").trim();

export const placeChip = (name, address) => ({
  v: nameOf(name),
  link: withQuery(MAPS, {
    api: 1,
    query: nameOf(address).slice(0, ADDRESS_MAX),
    [MARK]: "lugar",
  }),
});
export const moneyChip = ({ code, value, date }) => ({
  v: value,
  fmt: MONEY_FMT,
  link: withQuery(BANK, { [MARK]: "moeda", c: code, d: date, v: value }),
});

/** "2026-12-28" → "28/12/2026" */
export const dayText = (day) => day.split("-").reverse().join("/");
