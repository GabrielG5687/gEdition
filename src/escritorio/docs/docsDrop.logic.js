// Imagens do computador soltas no gEdition Docs: o que entra e em que ponto do texto.
import { Fragment, Slice } from "@tiptap/pm/model";
import { insertPoint } from "@tiptap/pm/transform";

const IMAGE_NAME = /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i;

/** O arrasto traz arquivos do computador (e não um trecho do próprio texto)? */
export const hasFiles = (dataTransfer) =>
  [...(dataTransfer?.types || [])].includes("Files");

/** Separa as imagens; o Windows às vezes entrega o arquivo sem o tipo. */
export function splitImageFiles(files) {
  const images = [];
  const others = [];
  [...(files || [])].forEach((file) => {
    const isImage = file.type
      ? file.type.startsWith("image/")
      : IMAGE_NAME.test(file.name || "");
    (isImage ? images : others).push(file);
  });
  return { images, others };
}

/**
 * Transação que põe as imagens, em ordem, no ponto do texto. No meio de um parágrafo
 * ele se divide; no começo, no fim ou num parágrafo vazio, as imagens entram ao lado.
 */
export function insertImagesAt(state, pos, sources) {
  const { doc, schema, tr } = state;
  const type = schema.nodes.image;
  if (!type || !sources.length) return null;
  const images = Fragment.from(sources.map((src) => type.create({ src })));
  const $pos = doc.resolve(Math.max(0, Math.min(pos, doc.content.size)));

  const inText = $pos.parent.isTextblock && $pos.parent.content.size > 0;
  const middle =
    inText && $pos.parentOffset > 0 && $pos.parentOffset < $pos.parent.content.size;
  let at = insertPoint(doc, $pos.pos, type);
  if (middle && $pos.depth > 0) {
    const index = $pos.index($pos.depth - 1);
    if ($pos.node($pos.depth - 1).canReplaceWith(index + 1, index + 1, type)) {
      tr.split($pos.pos);
      at = $pos.pos + 1;
    }
  }
  // Parágrafo vazio fica depois da imagem, para continuar escrevendo
  if ($pos.parent.isTextblock && !$pos.parent.content.size && $pos.depth > 0) {
    at = insertPoint(doc, $pos.before(), type);
  }
  // Onde a imagem não cabe (título de tópico, por exemplo), vai para depois do bloco
  if (at == null) at = $pos.depth ? $pos.after(1) : doc.content.size;
  return tr.replace(at, at, new Slice(images, 0, 0)).scrollIntoView();
}
