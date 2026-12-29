'use strict';
// Cotações de fechamento (PTAX) do Banco Central, para o ícone de moeda das planilhas.

/** Moedas que o Banco Central cota todo dia útil. */
const CURRENCIES = [
  ['USD', 'Dólar dos Estados Unidos'],
  ['EUR', 'Euro'],
  ['GBP', 'Libra esterlina'],
  ['JPY', 'Iene'],
  ['CHF', 'Franco suíço'],
  ['CAD', 'Dólar canadense'],
  ['AUD', 'Dólar australiano'],
  ['SEK', 'Coroa sueca'],
  ['NOK', 'Coroa norueguesa'],
  ['DKK', 'Coroa dinamarquesa'],
];
const BASE =
  'https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoMoedaPeriodo(moeda=@moeda,dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)';
/** Cobre feriados prolongados, quando o Banco Central não publica cotação. */
const DAYS_BACK = 15;
const FRESH_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 10000;

const mdy = (date) => {
  const [y, m, d] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(date).split('-');
  return `${m}-${d}-${y}`;
};

function quoteRequest(code, now = new Date()) {
  const from = new Date(now.getTime() - DAYS_BACK * 86400000);
  const params = {
    '@moeda': `'${code}'`,
    '@dataInicial': `'${mdy(from)}'`,
    '@dataFinalCotacao': `'${mdy(now)}'`,
    $format: 'json',
  };
  const query = Object.entries(params).map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('&');
  return `${BASE}?${query}`;
}

/** Último fechamento: a cotação oficial do dia. null se não houver nenhum válido. */
function latestClosing(payload) {
  const list = Array.isArray(payload?.value) ? payload.value : [];
  const closings = list.filter(
    (q) =>
      q?.tipoBoletim === 'Fechamento' &&
      Number.isFinite(q.cotacaoVenda) &&
      q.cotacaoVenda > 0 &&
      /^\d{4}-\d{2}-\d{2}/.test(q.dataHoraCotacao || '')
  );
  if (!closings.length) return null;
  const last = closings.reduce((a, b) => (b.dataHoraCotacao > a.dataHoraCotacao ? b : a));
  return { value: last.cotacaoVenda, date: last.dataHoraCotacao.slice(0, 10) };
}

let cache = null; // { at, items }
let pending = null;

async function fetchAll(fetch) {
  const results = await Promise.allSettled(
    CURRENCIES.map(async ([code, name]) => {
      const response = await fetch(quoteRequest(code), { signal: AbortSignal.timeout(TIMEOUT_MS) });
      const quote = latestClosing(await response.json());
      return quote && { code, name, ...quote };
    })
  );
  const old = new Map((cache?.items || []).map((item) => [item.code, item]));
  const items = results
    // Moeda que falhou agora fica com a última cotação conhecida; a data vai junto
    .map((r, i) => (r.status === 'fulfilled' && r.value) || old.get(CURRENCIES[i][0]))
    .filter(Boolean);
  if (!items.length) return { error: 'O Banco Central não respondeu. Verifique a internet e tente de novo.' };
  if (results.some((r) => r.status === 'fulfilled')) cache = { at: Date.now(), items };
  return { items };
}

/** { items: [{ code, name, value, date }] } em reais, ou { error }. */
function listCurrencies(fetch) {
  if (cache && Date.now() - cache.at < FRESH_MS) return { items: cache.items };
  // Vários pedidos ao mesmo tempo viram uma consulta só
  pending ||= fetchAll(fetch).finally(() => { pending = null; });
  return pending;
}

module.exports = { latestClosing, listCurrencies, quoteRequest };
