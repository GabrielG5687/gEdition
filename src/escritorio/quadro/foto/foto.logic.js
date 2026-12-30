/** A foto editada dentro do quadro: element.foto aponta, na mídia, o documento com camadas. */

/**
 * Começo dos ids desses documentos. É o mesmo dos remendos de texto, que a lista de imagens do
 * quadro já deixa de fora.
 */
export const PREFIXO = "patch-foto-";

/** Quadro com a foto nova no elemento. A área segue o corte, sem mudar a escala nem o centro. */
export function comFotoEditada(doc, id, { src, camadas, w, h, antes }, novoId) {
  const mediaId = novoId();
  const foto = camadas ? PREFIXO + novoId() : null;
  return {
    ...doc,
    media: { ...doc.media, [mediaId]: src, ...(foto ? { [foto]: camadas } : {}) },
    elements: doc.elements.map((el) => {
      if (el.id !== id) return el;
      const largura = Math.max(1, (el.w * w) / antes.w);
      const altura = Math.max(1, (el.h * h) / antes.h);
      return { ...el, mediaId, foto, edit: null, w: largura, h: altura, x: el.x + (el.w - largura) / 2, y: el.y + (el.h - altura) / 2 };
    }),
  };
}

/** Textos mudados depois da última edição de foto não estão nas camadas guardadas. */
export const temTextoMudado = (edit) => Boolean(edit?.regions?.some((r) => r.changed || r.deleted));
