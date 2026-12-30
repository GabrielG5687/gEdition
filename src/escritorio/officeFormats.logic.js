/**
 * Tipos de arquivo de cada programa e regras puras do documento aberto.
 */
export const OFFICE_KINDS = Object.freeze({
  draw: Object.freeze({
    kind: "draw",
    label: "Desenho",
    product: "gEdition Draw",
    extension: "excalidraw",
    mimeType: "application/vnd.excalidraw+json",
    defaultName: "Desenho sem título",
    enabled: true,
  }),
  docs: Object.freeze({
    kind: "docs",
    label: "Documento",
    product: "gEdition Docs",
    // Documento novo já nasce no formato do Word
    extension: "docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    encoding: "base64",
    formatLabel: "Arquivo do Word",
    defaultName: "Documento sem título",
    enabled: true,
    formats: Object.freeze([
      // Formato antigo: não é mais criado, mas o que já existe continua abrindo
      Object.freeze({
        extension: "mdoc",
        mimeType: "application/vnd.gedition.doc+json",
        encoding: "utf8",
        formatLabel: "Formato antigo",
      }),
    ]),
  }),
  sheets: Object.freeze({
    kind: "sheets",
    label: "Planilha",
    product: "gEdition Sheets",
    // Planilha nova já nasce no formato do Excel
    extension: "xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    encoding: "base64",
    formatLabel: "Arquivo do Excel",
    defaultName: "Planilha sem título",
    enabled: true,
    // Avisa antes de perder algo do arquivo e deixa comparar com o que está nele
    recovery: true,
    formats: Object.freeze([
      // Formato antigo: não é mais criado, mas o que já existe continua abrindo
      Object.freeze({
        extension: "msheet",
        mimeType: "application/vnd.gedition.sheet+json",
        encoding: "utf8",
        formatLabel: "Formato antigo",
      }),
    ]),
  }),
  slides: Object.freeze({
    kind: "slides",
    label: "Apresentação",
    product: "gEdition Slides",
    // Apresentação nova já nasce no formato do PowerPoint
    extension: "pptx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    encoding: "base64",
    formatLabel: "Arquivo do PowerPoint",
    defaultName: "Apresentação sem título",
    enabled: true,
    recovery: true,
    // Fotos deixam o arquivo grande: na cópia local elas ficam separadas do conteúdo
    separateMedia: true,
  }),
  quadro: Object.freeze({
    kind: "quadro",
    label: "Quadro",
    product: "gQuadro",
    extension: "gquadro",
    mimeType: "application/vnd.gedition.board+json",
    defaultName: "Quadro sem título",
    enabled: true,
    separateMedia: true,
  }),
});

/** Tipos que já têm editor (aparecem no menu Novo). */
export const ENABLED_OFFICE_KINDS = Object.freeze(
  Object.values(OFFICE_KINDS).filter((config) => config.enabled)
);

/** Cópia local no navegador depois de tanto tempo sem alteração. */
export const OFFICE_LOCAL_DRAFT_MS = 1_000;

export function extensionOf(name = "") {
  const value = String(name || "");
  const i = value.lastIndexOf(".");
  if (i <= 0 || i === value.length - 1) return "";
  return value.slice(i + 1).toLowerCase();
}

/**
 * Tipo do arquivo pela extensão; só devolve tipos com editor liberado.
 * Formato próprio em texto (.mdoc): encoding "utf8", nativeFormat true.
 * Binário (.docx, .xlsx): a config vem com extensão, MIME e encoding do arquivo,
 * para salvar no mesmo formato dele.
 */
export function officeKindForItem(item) {
  if (!item || item.type !== "file") return null;
  const ext = extensionOf(item.name);
  if (!ext) return null;
  for (const config of ENABLED_OFFICE_KINDS) {
    if (config.extension === ext) {
      const encoding = config.encoding || "utf8";
      return { ...config, encoding, nativeFormat: encoding === "utf8" };
    }
    const format = (config.formats || []).find((f) => f.extension === ext);
    if (format) {
      return {
        ...config,
        extension: format.extension,
        mimeType: format.mimeType,
        encoding: format.encoding,
        formatLabel: format.formatLabel,
        nativeFormat: format.encoding === "utf8",
      };
    }
  }
  return null;
}

/** Nome sem a extensão do tipo, para exibir e renomear. */
export function officeDisplayName(name, config) {
  const value = String(name || "");
  const suffix = config ? `.${config.extension}` : "";
  if (suffix && value.toLowerCase().endsWith(suffix)) {
    return value.slice(0, -suffix.length);
  }
  return value;
}

/** Nome final ao renomear: mantém a extensão do tipo. */
export function officeRenameTarget(displayName, config) {
  const base = String(displayName || "")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  if (!base) return null;
  return `${base}.${config.extension}`;
}

/**
 * Espera antes da próxima cópia local. Planilha grande trava a tela enquanto é
 * convertida: quanto mais demorou a última, mais espaçada fica, até 10 segundos.
 */
export const draftDelay = (lastMs) =>
  Math.min(10_000, Math.max(OFFICE_LOCAL_DRAFT_MS, Math.round(lastMs * 20)));

/** Texto do indicador de salvamento. */
export function officeStatusLabel({ status, savedAt, readOnly }) {
  if (readOnly) return "Somente leitura";
  switch (status) {
    case "loading":
      return "Abrindo…";
    case "saving":
      return "Salvando…";
    case "dirty":
      return "Alterações não salvas";
    case "conflict":
      return "O arquivo mudou no computador";
    case "new":
      return "Ainda não salvo";
    case "error":
      return "Não foi possível salvar";
    case "saved": {
      if (!savedAt) return "Salvo";
      const date = savedAt instanceof Date ? savedAt : new Date(savedAt);
      if (Number.isNaN(date.getTime())) return "Salvo";
      const hh = String(date.getHours()).padStart(2, "0");
      const mm = String(date.getMinutes()).padStart(2, "0");
      return `Salvo às ${hh}:${mm}`;
    }
    default:
      return "";
  }
}

/** Formatos que cada programa lê e abre como documento novo; o original não muda. */
export const CONVERTED_EXTENSIONS = Object.freeze({
  docs: ["txt", "md", "html", "htm"],
  sheets: ["csv", "tsv", "xls", "xlsm", "ods"],
  slides: ["odp", "mslide"],
  draw: [],
  quadro: [],
});

/** Programa que abre o arquivo: "docs", "sheets", "slides", "draw", "quadro" ou null. */
export function moduleForName(name) {
  const native = officeKindForItem({ type: "file", name });
  if (native) return native.kind;
  const ext = extensionOf(name);
  return (
    Object.keys(CONVERTED_EXTENSIONS).find((kind) =>
      CONVERTED_EXTENSIONS[kind].includes(ext)
    ) || null
  );
}
