// Colar pelo menu do Documentos. O navegador só entrega a área de transferência em páginas
// seguras (https ou localhost) e com a permissão da pessoa; fora disso, só pelo teclado.
import { prepareImage } from "./imageFile.js";

/** Lê e cola no cursor. Devolve "ok", "empty" ou "blocked". */
export async function pasteFromClipboard(editor, { plain = false } = {}) {
  const clip = navigator.clipboard;
  if (!clip?.readText) return "blocked";
  try {
    if (!plain && clip.read) {
      for (const item of await clip.read()) {
        if (item.types.includes("text/html")) {
          const html = await (await item.getType("text/html")).text();
          return editor.view.pasteHTML(html) ? "ok" : "empty";
        }
        const image = item.types.find((type) => type.startsWith("image/"));
        if (image && !item.types.includes("text/plain")) {
          const src = await prepareImage(await item.getType(image));
          editor.chain().focus().setImage({ src }).run();
          return "ok";
        }
      }
    }
    const text = await clip.readText();
    if (!text) return "empty";
    editor.view.pasteText(text);
    return "ok";
  } catch {
    return "blocked";
  }
}
