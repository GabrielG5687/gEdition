/**
 * Regras puras do gEdition Draw (cena do Excalidraw).
 */

/** Assinatura barata da cena: muda quando um elemento ou imagem muda. */
export function sceneSignature(elements = [], files = {}) {
  let versions = 0;
  let count = 0;
  for (const element of Array.isArray(elements) ? elements : []) {
    if (!element) continue;
    count += 1;
    versions += Number(element.version) || 0;
  }
  const fileCount =
    files && typeof files === "object" ? Object.keys(files).length : 0;
  return `${count}:${versions}:${fileCount}`;
}

/** Só as imagens usadas por elementos vivos entram no arquivo salvo. */
export function usedFiles(elements = [], files = {}) {
  const ids = new Set(
    (Array.isArray(elements) ? elements : [])
      .filter((element) => element && !element.isDeleted && element.fileId)
      .map((element) => element.fileId)
  );
  const out = {};
  for (const [id, file] of Object.entries(files || {})) {
    if (ids.has(id)) out[id] = file;
  }
  return out;
}

/** Arquivo .excalidraw gravado no computador. */
export function buildDrawPayload({
  elements = [],
  appState = {},
  files = {},
} = {}) {
  const alive = (Array.isArray(elements) ? elements : []).filter(
    (element) => element && !element.isDeleted
  );
  return {
    type: "excalidraw",
    version: 2,
    source: "gedition",
    elements: alive,
    appState: {
      viewBackgroundColor: appState?.viewBackgroundColor || "#ffffff",
      gridSize: appState?.gridSize ?? null,
    },
    files: usedFiles(alive, files),
  };
}

/** Lê o conteúdo salvo, tolerando arquivo vazio ou antigo. */
export function readDrawContent(content) {
  const data = content && typeof content === "object" ? content : {};
  return {
    elements: Array.isArray(data.elements) ? data.elements : [],
    appState: {
      viewBackgroundColor: data.appState?.viewBackgroundColor || "#ffffff",
      gridSize: data.appState?.gridSize ?? null,
    },
    files: data.files && typeof data.files === "object" ? data.files : {},
  };
}
