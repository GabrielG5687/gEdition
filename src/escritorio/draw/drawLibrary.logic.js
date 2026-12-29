import { LIBRARY_SECTIONS } from "./drawLibraryShapes.js";

/**
 * Biblioteca fixa do gEdition Draw: formas iguais para todos. Cada item é um esboço
 * que o Excalidraw transforma em elementos (convertToExcalidrawElements).
 */
export const DRAW_LIBRARY = Object.freeze(
  LIBRARY_SECTIONS.flatMap(([section, items]) =>
    items.map(([name, shapes], index) => ({
      name,
      shapes,
      section,
      startsSection: index === 0,
    }))
  ).map((item, index) => ({ ...item, id: `gedition-basico-${index + 1}` }))
);

/** Itens no formato da biblioteca do Excalidraw. */
export function buildDrawLibrary(convert) {
  return DRAW_LIBRARY.map(({ id, name, shapes }) => ({
    id,
    name,
    status: "published",
    created: 1,
    // Um grupo só, com os textos junto: a forma é movida inteira
    elements: convert(shapes).map((element) => ({ ...element, groupIds: [id] })),
  }));
}

/** A biblioteca continua exatamente com os itens fixos? */
export function isFixedLibrary(items) {
  return (
    items.length === DRAW_LIBRARY.length &&
    DRAW_LIBRARY.every((fixed) => items.some((item) => item.id === fixed.id))
  );
}

/**
 * O painel do Excalidraw não mostra nomes nem assuntos. Este CSS os escreve pela
 * posição de cada miniatura, que é a ordem da lista acima.
 */
export function drawLibraryCss() {
  const quote = (value) => JSON.stringify(value);
  return DRAW_LIBRARY.map(({ name, section, startsSection }, index) => {
    const unit = `.office-draw .library-menu-items-container__grid:not(:has(.library-unit__adder)) > .library-unit:nth-child(${
      index + 1
    })`;
    const caption = `${unit}::after{content:${quote(name)}}`;
    if (!startsSection) return caption;
    return `${unit}{grid-column-start:1;margin-top:${
      index ? 44 : 32
    }px}${unit}::before{content:${quote(section)}}${caption}`;
  }).join("\n");
}
