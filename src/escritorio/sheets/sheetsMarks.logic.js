/**
 * Notas e comentários das células.
 *   sheet.notes    { "linha,coluna": texto }
 *   sheet.comments [{ id, r, c, author, authorId, createdAt, editedAt?, text, resolved, replies }]
 *   replies        [{ id, author, authorId, createdAt, editedAt?, text }]
 * A nota é um texto solto; o comentário é uma conversa, com autor, respostas e "resolvido".
 * Como no Excel, a tela deixa uma conversa por célula, e nota ou comentário, não os dois.
 */
import { inRange, key, mergeAt, unkey } from "./model.js";

const HEX = "0123456789ABCDEF";
/** Identificador no formato do Excel: continua o mesmo depois de salvar e abrir. */
export function newMarkId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] % 16) + 64;
  bytes[8] = (bytes[8] % 64) + 128;
  const text = [...bytes].map((b) => HEX[b >> 4] + HEX[b % 16]).join("");
  return text.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

const at = (r, c) => ({ r1: r, c1: c, r2: r, c2: c });
/** A célula ou a mesclagem inteira de que ela faz parte. */
export const spotOf = (sheet, r, c) => mergeAt(sheet, r, c) || at(r, c);

/** Nota da célula: { r, c, text } ou null. */
export function noteAt(sheet, r, c) {
  if (!sheet.notes) return null;
  const spot = spotOf(sheet, r, c);
  const own = sheet.notes[key(spot.r1, spot.c1)];
  if (own != null) return { r: spot.r1, c: spot.c1, text: own };
  if (spot.r1 === spot.r2 && spot.c1 === spot.c2) return null;
  for (const [k, text] of Object.entries(sheet.notes)) {
    const pos = unkey(k);
    if (inRange(spot, pos.r, pos.c)) return { ...pos, text };
  }
  return null;
}

/** Conversas da célula, da mais antiga para a mais nova. */
export function threadsAt(sheet, r, c, { resolved = true } = {}) {
  if (!sheet.comments) return [];
  const spot = spotOf(sheet, r, c);
  return sheet.comments.filter(
    (t) => inRange(spot, t.r, t.c) && (resolved || !t.resolved)
  );
}

/** Células com marca na grade: Map("linha,coluna" → { note, comment }). */
export function markedCells(sheet) {
  const out = new Map();
  const mark = (r, c, kind) => {
    const spot = spotOf(sheet, r, c);
    const k = key(spot.r1, spot.c1);
    out.set(k, { ...out.get(k), [kind]: true });
  };
  for (const k of Object.keys(sheet.notes || {})) {
    const { r, c } = unkey(k);
    mark(r, c, "note");
  }
  for (const t of sheet.comments || [])
    if (!t.resolved) mark(t.r, t.c, "comment");
  return out;
}

// ---------------------------------------------------------------- operações

const marksOp = (sheet, props) => ({
  type: "sheetProps",
  sheetId: sheet.id,
  props,
});

/** Grava ou, com texto vazio, exclui a nota da célula. */
export function noteOp(sheet, r, c, text) {
  const old = noteAt(sheet, r, c);
  const next = String(text ?? "").replace(/\r\n?/g, "\n");
  const empty = !next.trim();
  if (empty ? !old : old?.text === next) return null;
  const notes = { ...sheet.notes };
  const spot = old || { r: spotOf(sheet, r, c).r1, c: spotOf(sheet, r, c).c1 };
  if (empty) delete notes[key(spot.r, spot.c)];
  else notes[key(spot.r, spot.c)] = next;
  return marksOp(sheet, { notes });
}

export const addThreadOp = (sheet, r, c, entry) => {
  const spot = spotOf(sheet, r, c);
  return marksOp(sheet, {
    comments: [
      ...(sheet.comments || []),
      { ...entry, r: spot.r1, c: spot.c1, resolved: false, replies: [] },
    ],
  });
};

/** change(conversa) → conversa nova, ou null para excluir. */
export function threadOp(sheet, id, change) {
  const old = sheet.comments?.find((t) => t.id === id);
  if (!old) return null;
  const next = change(old);
  return marksOp(sheet, {
    comments: sheet.comments.map((t) => (t === old ? next : t)).filter(Boolean),
  });
}

/**
 * Notas e comentários levados junto com as células.
 * move(r, c) → novo lugar, null para tirar, ou undefined para deixar onde está.
 * Devolve só o que mudou, ou null.
 */
export function movedMarks(sheet, move) {
  const props = {};
  if (sheet.notes) {
    const notes = {};
    let changed = false;
    for (const [k, text] of Object.entries(sheet.notes)) {
      const { r, c } = unkey(k);
      const to = move(r, c);
      if (to === undefined) {
        notes[k] = text;
        continue;
      }
      if (to && to.r === r && to.c === c) {
        notes[k] = text;
        continue;
      }
      changed = true;
      if (to) notes[key(to.r, to.c)] = text;
    }
    if (changed) props.notes = notes;
  }
  if (sheet.comments) {
    let changed = false;
    const comments = [];
    for (const t of sheet.comments) {
      const to = move(t.r, t.c);
      if (to === undefined || (to && to.r === t.r && to.c === t.c))
        comments.push(t);
      else {
        changed = true;
        if (to) comments.push({ ...t, ...to });
      }
    }
    if (changed) props.comments = comments;
  }
  return Object.keys(props).length ? props : null;
}

export function moveMarksOp(sheet, move) {
  const props = movedMarks(sheet, move);
  return props && marksOp(sheet, props);
}

/** Página depois de inserir ou excluir linhas ou colunas. shift(i) → posição nova ou null. */
export function shiftMarks(sheet, dim, shift) {
  const props = movedMarks(sheet, (r, c) => {
    const to = shift(dim === "row" ? r : c);
    if (to == null) return null;
    return dim === "row" ? { r: to, c } : { r, c: to };
  });
  if (!props) return sheet;
  const next = { ...sheet, ...props };
  if (next.notes && !Object.keys(next.notes).length) delete next.notes;
  if (next.comments && !next.comments.length) delete next.comments;
  return next;
}

/** Notas de um intervalo, para copiar: [[linha, coluna, texto]]. */
export const notesIn = (sheet, range) =>
  Object.entries(sheet.notes || {})
    .map(([k, text]) => {
      const { r, c } = unkey(k);
      return [r, c, text];
    })
    .filter(([r, c]) => inRange(range, r, c));

/**
 * Colar: as notas do bloco vão para `places` (o canto de cada repetição). No recorte
 * vão também os comentários, e `from` (a página de origem) fica sem nenhum dos dois.
 */
export function pasteMarksOps(sheet, block, places, from) {
  const { r1, c1 } = block.range;
  const notes = { ...sheet.notes };
  let comments = sheet.comments || [];
  const ops = [];
  let list = block.notes || [];
  let threads = [];
  if (from) {
    // O recorte leva o que está lá agora, e não o que estava ao copiar
    list = notesIn(from, block.range);
    threads = (from.comments || []).filter((t) =>
      inRange(block.range, t.r, t.c)
    );
    if (from.id === sheet.id) {
      for (const [r, c] of list) delete notes[key(r, c)];
      comments = comments.filter((t) => !threads.includes(t));
    } else {
      const op = moveMarksOp(from, (r, c) =>
        inRange(block.range, r, c) ? null : undefined
      );
      if (op) ops.push(op);
    }
  }
  if (!list.length && !threads.length) return ops;
  for (const place of places)
    for (const [r, c, text] of list)
      notes[key(r - r1 + place.r, c - c1 + place.c)] = text;
  const [to] = places;
  const moved = threads.map((t) => ({
    ...t,
    r: t.r - r1 + to.r,
    c: t.c - c1 + to.c,
  }));
  ops.push(
    marksOp(sheet, {
      ...(list.length ? { notes } : {}),
      ...(threads.length ? { comments: [...comments, ...moved] } : {}),
    })
  );
  return ops;
}
