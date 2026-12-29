/**
 * Ordem de slides e objetos na edição em conjunto.
 * Cada item tem uma chave de texto; a ordem é a das chaves. Mover é trocar uma chave,
 * então quem está editando o item movido não percebe nada.
 */
const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const BASE = DIGITS.length;

/** Não pode terminar em 0: não haveria chave possível antes dela. */
export const isOrderKey = (v) => typeof v === "string" && /^[0-9A-Za-z]*[1-9A-Za-z]$/.test(v);

/** Chave entre `a` e `b` (a < b). null = começo ou fim. */
export function keyBetween(a, b) {
  const low = a || "";
  if (b) {
    let n = 0;
    while (n < b.length && (low[n] || "0") === b[n]) n += 1;
    if (n > 0) return b.slice(0, n) + keyBetween(low.slice(n), b.slice(n));
  }
  const from = low ? DIGITS.indexOf(low[0]) : 0;
  const to = b ? DIGITS.indexOf(b[0]) : BASE;
  // No fim da lista anda de um em um: a chave quase não cresce
  if (!b && from + 1 < BASE) return DIGITS[from + 1];
  if (to - from > 1) return DIGITS[Math.round((from + to) / 2)];
  if (b && b.length > 1) return b[0];
  return DIGITS[from] + keyBetween(low.slice(1), null);
}

/** Duas pessoas inserindo no mesmo lugar ganham chaves diferentes. */
function scatter(key, b, random) {
  const pickDigit = (min) => DIGITS[min + Math.floor(random() * (BASE - min))];
  const next = key + pickDigit(0) + pickDigit(1);
  return b && next >= b ? key : next;
}

/** Posições da maior sequência que já está em ordem: esses itens não precisam mudar. */
function inOrder(keys) {
  const tails = [];
  const before = keys.map(() => -1);
  keys.forEach((key, i) => {
    if (!key) return;
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (keys[tails[mid]] < key) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) before[i] = tails[lo - 1];
    tails[lo] = i;
  });
  const out = new Set();
  for (let i = tails.length ? tails[tails.length - 1] : -1; i >= 0; i = before[i]) out.add(i);
  return out;
}

/**
 * Chaves para os itens ficarem na ordem dada. keys[i] = chave atual ou null.
 * Devolve uma lista nova em que só mudou quem precisava.
 */
export function arrange(keys, random = null) {
  const valid = keys.map((k) => (isOrderKey(k) ? k : null));
  const keep = inOrder(valid);
  const out = [];
  let last = null;
  let next = -1;
  valid.forEach((key, i) => {
    if (keep.has(i)) {
      last = key;
      out.push(key);
      return;
    }
    if (next < i) {
      next = i + 1;
      while (next < valid.length && !keep.has(next)) next += 1;
    }
    const end = next < valid.length ? valid[next] : null;
    const fresh = keyBetween(last, end);
    last = random ? scatter(fresh, end, random) : fresh;
    out.push(last);
  });
  return out;
}
