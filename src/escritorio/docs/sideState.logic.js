/**
 * Página, cabeçalho, rodapé e comentários na edição em conjunto. Ficam num mapa compartilhado
 * ao lado do texto: cada comentário tem a própria chave, para duas pessoas comentarem ao mesmo
 * tempo sem uma apagar a outra. O mapa só guarda o que mudou desde a versão do arquivo.
 */
const COMMENT = "comment:";
const FIELDS = ["page", "header", "footer"];

/** { chave: JSON } do estado atual; comentário ainda não enviado fica de fora. */
export function sideEntries({ page, header, footer, comments }) {
  const out = {
    page: JSON.stringify(page ?? null),
    header: JSON.stringify(header ?? null),
    footer: JSON.stringify(footer ?? null),
  };
  comments
    .filter((c) => !c.draft)
    .forEach((c) => {
      out[COMMENT + c.id] = JSON.stringify(c);
    });
  return out;
}

/** O que mudou entre dois estados: [[chave, valor]]; comentário excluído vira null. */
export function sideChanges(before, after) {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...keys]
    .filter((key) => before[key] !== after[key])
    .map((key) => [
      key,
      after[key] === undefined ? null : JSON.parse(after[key]),
    ]);
}

/** Aplica ao estado o que veio dos outros, mantendo o comentário que estou escrevendo. */
export function applySideChanges(state, changes) {
  const next = { ...state };
  changes.forEach(([key, value]) => {
    if (FIELDS.includes(key)) {
      next[key] = value;
      return;
    }
    if (!key.startsWith(COMMENT)) return;
    const id = key.slice(COMMENT.length);
    const exists = next.comments.some((c) => c.id === id);
    if (!value) next.comments = next.comments.filter((c) => c.id !== id);
    else if (exists)
      next.comments = next.comments.map((c) => (c.id === id ? value : c));
    else next.comments = [...next.comments, value];
  });
  return next;
}
