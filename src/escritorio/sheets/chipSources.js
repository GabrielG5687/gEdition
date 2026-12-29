/** De onde vêm as opções de cada ícone. */
import { listCurrencies } from "../desktop/bridge.js";
import { formatNumber } from "./format.js";
import { MONEY_FMT, dayText, moneyChip, placeChip } from "./sheetsChips.logic.js";

const plain = (text) =>
  String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const matches = (query, ...texts) =>
  plain(texts.join(" ")).includes(plain(query));

export const moneyText = (value) => formatNumber(value, MONEY_FMT);

/** Cotação atual de uma moeda, já como ícone; null se ela não existe. */
export async function currentMoney(code) {
  const found = (await listCurrencies()).find((c) => c.code === code);
  return found ? moneyChip(found) : null;
}

/** load(texto) → [{ key, title, detail, chip }] */
export const SOURCES = {
  lugar: {
    title: "Inserir lugar",
    placeholder: "Digitar um endereço",
    empty: "Digite um endereço para usar.",
    hint: "O endereço só vai para o Google Maps quando alguém abre o mapa.",
    async load(query) {
      if (!query) return [];
      return [
        {
          key: "digitado",
          title: query,
          detail: "Usar este endereço",
          chip: placeChip(query, query),
        },
      ];
    },
  },
  moeda: {
    title: "Inserir cotação",
    placeholder: "Buscar moeda",
    empty: "Nenhuma moeda encontrada.",
    hint: "Cotação de venda do último fechamento (PTAX) do Banco Central. A célula guarda o número e ele entra nas contas.",
    async load(query) {
      const list = await listCurrencies();
      return list
        .filter((c) => matches(query, c.code, c.name))
        .map((c) => ({
          key: c.code,
          title: `${c.code} · ${c.name}`,
          detail: `${moneyText(c.value)} em ${dayText(c.date)}`,
          chip: moneyChip(c),
        }));
    },
  },
};
