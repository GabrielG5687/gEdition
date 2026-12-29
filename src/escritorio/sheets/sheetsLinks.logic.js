/**
 * Links das células: só http, https e mailto.
 * Vale para o que é digitado, colado ou lido de um arquivo.
 */
const ALLOWED = new Set(["http:", "https:", "mailto:"]);
const MAX_LINK_LENGTH = 2048;

/** Endereço pronto para gravar, ou null se não for permitido. */
export function normalizeLink(value) {
  if (typeof value !== "string") return null;
  // Controles e espaços no meio serviriam para disfarçar o protocolo ("java\nscript:")
  // eslint-disable-next-line no-control-regex
  let text = value.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (!text || text.length > MAX_LINK_LENGTH) return null;

  const hostWithPort =
    /^(?:localhost|[^\s/:@]+\.[^\s/:@]+):\d{1,5}(?:[/?#]|$)/i.test(text);
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text) || hostWithPort) {
    if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(text)) text = `mailto:${text}`;
    else if (/^[/\\#?.]/.test(text)) return null;
    else text = `https://${text}`;
  }

  let url;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (!ALLOWED.has(url.protocol)) return null;
  if (url.protocol === "mailto:") return url.pathname ? text : null;
  return url.hostname ? text : null;
}
