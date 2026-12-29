/**
 * Texto dos dois lados de uma imagem. O CSS só contorna por um lado, então as linhas ao lado
 * da imagem são montadas aqui: um vão no lugar da imagem e uma quebra no fim de cada linha.
 */
export const MIN_SEGMENT = 60; // px: menos que isso ao lado da imagem fica em branco
const TOLERANCE = 2; // diferença de arredondamento entre a medida e o navegador

/** Partes livres da linha (0 a width) fora das imagens; as estreitas são descartadas. */
export function freeSegments(width, holes) {
  let free = [[0, width]];
  holes.forEach(({ left, right }) => {
    free = free.flatMap(([a, b]) =>
      right <= a || left >= b
        ? [[a, b]]
        : [
            [a, Math.min(b, left)],
            [Math.max(a, right), b],
          ]
    );
  });
  return free.filter(([a, b]) => b - a >= MIN_SEGMENT);
}

/**
 * Monta as linhas de um bloco de texto.
 * tokens: palavras { pos, width, height, br } (width inclui o espaço; br = quebra manual no fim).
 * holes: imagens { left, right, top, bottom } a partir do canto do bloco.
 * Devolve [{ pos, type: "gap", width } | { pos, type: "br" }] ou [] se nenhuma linha é afetada.
 */
export function wrapLines({ tokens, width, indent = 0, holes }) {
  const bottom = Math.max(...holes.map((h) => h.bottom));
  const out = [];
  let touched = false;
  let y = 0;
  let i = 0;
  let guard = tokens.length * 2 + 500;
  while (i < tokens.length && y < bottom && guard > 0) {
    guard -= 1;
    const lineTop = y;
    const height = tokens[i].height || 1;
    const beside = holes.filter(
      (h) => h.top < lineTop + height && h.bottom > lineTop
    );
    const segments = beside.length ? freeSegments(width, beside) : [[0, width]];
    const first = i;
    let x = i === 0 ? indent : 0;
    let tallest = height;
    let ended = false;
    if (beside.length) touched = true;
    for (
      let s = 0;
      s < segments.length && !ended && i < tokens.length;
      s += 1
    ) {
      const [a, b] = segments[s];
      const start = Math.max(a, x);
      const lastChance = s === segments.length - 1 && i === first;
      const segmentFirst = i;
      let used = start;
      while (i < tokens.length) {
        const token = tokens[i];
        const fits = used + token.width <= b - TOLERANCE;
        // Palavra maior que qualquer espaço livre: entra assim mesmo para não travar
        if (!fits && !(lastChance && i === first)) break;
        used += token.width;
        tallest = Math.max(tallest, token.height || 1);
        i += 1;
        if (token.br) {
          ended = true;
          break;
        }
      }
      if (i > segmentFirst) {
        if (start > x + 0.5)
          out.push({
            pos: tokens[segmentFirst].pos,
            type: "gap",
            width: Math.round((start - x) * 10) / 10,
          });
        x = used;
      }
    }
    // Sem espaço em nenhum lado, a linha fica vazia e o texto desce
    if (i < tokens.length && !ended)
      out.push({ pos: tokens[i].pos, type: "br" });
    y += tallest;
  }
  return touched ? out : [];
}

/**
 * Junta pedaços de texto em palavras com o espaço do fim.
 * runs: { pos, text, height, measure(texto) } ou { pos, br: true, height }.
 */
export function toTokens(runs) {
  const tokens = [];
  let open = null;
  const close = () => {
    if (open) tokens.push(open);
    open = null;
  };
  runs.forEach((run) => {
    if (run.br) {
      if (!open) open = { pos: run.pos, width: 0, height: run.height || 1 };
      open.br = true;
      close();
      return;
    }
    let offset = 0;
    // Só há quebra de linha depois de um espaço; troca de formato no meio da palavra não conta
    (run.text.match(/\S+\s*|\s+/g) || []).forEach((piece) => {
      if (!open) open = { pos: run.pos + offset, width: 0, height: 1 };
      open.width += run.measure(piece);
      open.height = Math.max(open.height, run.height);
      offset += piece.length;
      if (/\s$/.test(piece)) close();
    });
  });
  close();
  return tokens;
}
