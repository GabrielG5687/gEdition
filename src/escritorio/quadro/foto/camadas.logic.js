/** Regras sobre a lista de camadas do documento, que pode estar vazia. */

/** Vale a pena guardar as camadas quando há mais do que uma imagem simples. */
export const temCamadas = ([c, ...resto]) =>
  Boolean(c) && (resto.length > 0 || c.kind !== "Pixel" || c.hasMask || Boolean(c.effects?.items.length) || c.opacity < 1 || c.blend !== "Normal");

/** Continua havendo camada depois de excluir as escolhidas? */
export const sobraCamada = (camadas) =>
  camadas.some((c) => !c.selected && (!c.children?.length || sobraCamada(c.children)));
