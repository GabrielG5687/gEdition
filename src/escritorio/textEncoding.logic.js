/**
 * Codificação dos arquivos de texto (.txt, .csv…).
 * O Excel e o Bloco de Notas antigos gravam em Windows-1252: lidos como UTF-8, os
 * acentos viram "�" e se perdem ao salvar. O arquivo volta como veio, para continuar
 * abrindo certo no programa de origem.
 */

/** UTF-8 só vale se todos os bytes forem válidos; senão é Windows-1252. */
export function detectEncoding(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return "utf-16le";
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return "utf-16be";
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return "utf-8";
  } catch {
    return "windows-1252";
  }
}

/** Bytes → { text, format: { encoding, bom } }. `format` serve para salvar igual. */
export function readTextBytes(bytes, encoding = detectEncoding(bytes)) {
  const raw = new TextDecoder(encoding, { ignoreBOM: true }).decode(bytes);
  const bom = raw.startsWith("\uFEFF");
  return { text: bom ? raw.slice(1) : raw, format: { encoding, bom } };
}

let ansiBytes = null;
/** Texto → bytes Windows-1252, ou null se tiver letra que não existe nela. */
function toAnsi(text) {
  if (!ansiBytes) {
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    const chars = new TextDecoder("windows-1252").decode(all);
    ansiBytes = new Map([...chars].map((ch, i) => [ch, i]));
  }
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const byte = ansiBytes.get(text[i]);
    if (byte === undefined) return null;
    out[i] = byte;
  }
  return out;
}

function toUtf16(text, littleEndian) {
  const view = new DataView(new ArrayBuffer(text.length * 2));
  for (let i = 0; i < text.length; i++)
    view.setUint16(i * 2, text.charCodeAt(i), littleEndian);
  return new Uint8Array(view.buffer);
}

function toBase64(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}

/**
 * Texto → corpo de driveApi.saveContent, na codificação em que o arquivo veio.
 * Se algo novo não couber em Windows-1252 (emoji, por exemplo), passa a UTF-8; no CSV
 * com a marca, sem a qual o Excel erraria os acentos.
 * → { content, encoding: "utf8" | "base64", format }
 */
export function encodeText(text, format, name = "") {
  let { encoding, bom } = format;
  if (encoding === "windows-1252" && text !== "") {
    const bytes = toAnsi(text);
    if (bytes) return { content: toBase64(bytes), encoding: "base64", format };
    encoding = "utf-8";
    bom = /\.csv$/i.test(name);
  }
  if (encoding.startsWith("utf-16"))
    return {
      content: toBase64(
        toUtf16(`${bom ? "\uFEFF" : ""}${text}`, encoding === "utf-16le")
      ),
      encoding: "base64",
      format,
    };
  return {
    content: `${bom ? "\uFEFF" : ""}${text}`,
    encoding: "utf8",
    format: { encoding, bom },
  };
}

/** Tipo do arquivo com a codificação certa, quando ele informa uma. */
export const mimeWithEncoding = (mime, encoding) =>
  String(mime).replace(/(charset=)"?[^;"]+"?/i, `$1${encoding}`);
