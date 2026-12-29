/** A apresentação no modelo simples que o odp.js grava: imagem dentro do objeto, sem fundos à parte. */
export function plainPresentation(pres, title) {
  const image = (el) => ({
    ...el,
    src: el.media ? pres.media[el.media] : el.external || "",
  });
  const plain = (list) =>
    list
      .filter((el) => el.type !== "locked")
      .map((el) => (el.type === "image" ? image(el) : el));
  return {
    title,
    size: pres.size,
    theme: pres.theme,
    slides: pres.slides.map((slide) => ({
      ...slide,
      bgImage: slide.bgMedia ? pres.media[slide.bgMedia] : null,
      elements: [
        ...plain(pres.backdrops?.[slide.backdrop] || []),
        ...plain(slide.elements),
      ],
    })),
  };
}
