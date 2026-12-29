/**
 * Formato .mdoc do gEdition Docs (schemaVersion 4, o mesmo do gEdition).
 * Regras puras: leitura do arquivo e montagem do arquivo salvo.
 */

export const EMPTY_DOC = Object.freeze({
  type: "doc",
  content: [{ type: "paragraph" }],
});

const isDocNode = (value) =>
  Boolean(value) && typeof value === "object" && value.type === "doc";

const docOrNull = (value) => (isDocNode(value) ? value : null);

/** Lê o conteúdo do arquivo; arquivo vazio ou antigo vira documento em branco. */
export function readDocsContent(raw) {
  const data = raw && typeof raw === "object" ? raw : {};
  return {
    content: isDocNode(data.content)
      ? data.content
      : // Arquivo .html: o editor converte ao abrir
      typeof data.html === "string"
      ? data.html
      : EMPTY_DOC,
    page: data.page && typeof data.page === "object" ? data.page : null,
    header: docOrNull(data.header),
    footer: docOrNull(data.footer),
    comments: Array.isArray(data.comments)
      ? data.comments.filter((c) => c && c.id && !c.draft)
      : [],
  };
}

/** Arquivo .mdoc gravado no computador (rascunhos de comentário ficam de fora). */
export function buildDocsPayload({ content, page, header, footer, comments }) {
  return {
    type: "mdoc",
    schemaVersion: 4,
    page: page || null,
    header: docOrNull(header),
    footer: docOrNull(footer),
    comments: (Array.isArray(comments) ? comments : []).filter(
      (c) => c && !c.draft
    ),
    content: isDocNode(content) ? content : EMPTY_DOC,
  };
}

/** Nome do autor nos comentários: "GABRIEL GUEDES" → "Gabriel Guedes". */
export function formatAuthorName(name) {
  const value = String(name || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!value) return "Usuário";
  const lowerWords = new Set(["da", "de", "do", "das", "dos", "e"]);
  return value
    .toLowerCase()
    .split(" ")
    .map((word, i) =>
      i > 0 && lowerWords.has(word)
        ? word
        : word.charAt(0).toUpperCase() + word.slice(1)
    )
    .join(" ");
}

/** Nome do arquivo sem a extensão .mdoc, usado nos downloads. */
export function docsBaseName(fileName) {
  const base = String(fileName || "")
    .replace(/\.(mdoc|docx)$/i, "")
    .replace(/[\\/:*?"<>|]+/g, "_")
    .trim();
  return base || "Documento";
}
