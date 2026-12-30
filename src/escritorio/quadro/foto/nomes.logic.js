/** Textos do motor (em inglês) → o que aparece na tela. nomes vem de catalogo.json. */

/** Na ordem do Photoshop; null separa os grupos. */
export const MISTURAS = [
  "Normal", "Dissolve", null,
  "Darken", "Multiply", "Color Burn", "Linear Burn", "Darker Color", null,
  "Lighten", "Screen", "Color Dodge", "Linear Dodge (Add)", "Lighter Color", null,
  "Overlay", "Soft Light", "Hard Light", "Vivid Light", "Linear Light", "Pin Light", "Hard Mix", null,
  "Difference", "Exclusion", "Subtract", "Divide", null,
  "Hue", "Saturation", "Color", "Luminosity",
];

const FIXOS = { Background: "Plano de fundo", Normal: "Normal", Brush: "Pincel", Fill: "Preencher", Type: "Texto", Shape: "Forma" };
const SUFIXOS = [[/ copy( \d+)?$/, (n) => ` (cópia${n || ""})`], [/ (\d+)$/, (n) => ` ${n}`]];

export function criarNomes(nomes) {
  const exato = (texto) => FIXOS[texto] ?? (Object.hasOwn(nomes, texto) ? nomes[texto] : undefined);
  const nomeDe = (texto) => {
    if (!texto) return "";
    const achado = exato(texto);
    if (achado) return achado;
    if (texto.startsWith("Layer Style: ")) return `Estilo: ${nomeDe(texto.slice(13))}`;
    if (texto.startsWith("Layer ")) return texto.replace("Layer ", "Camada ").replace(" copy", " (cópia)");
    if (texto.startsWith("Group ")) return texto.replace("Group ", "Grupo ").replace(" copy", " (cópia)");
    const nova = texto.match(/^New (.+) Layer$/)?.[1];
    if (nova) return `Nova camada: ${nomeDe(nova)}`;
    if (texto.endsWith(" Tool")) return nomeDe(texto.slice(0, -5));
    for (const [regra, final] of SUFIXOS) {
      const sufixo = texto.match(regra);
      if (sufixo) return nomeDe(texto.slice(0, sufixo.index)) + final(sufixo[1]);
    }
    return texto;
  };
  return nomeDe;
}

const ERROS = [
  [/not a shape layer/i, "Escolha uma camada de forma."],
  [/not a type layer/i, "Escolha uma camada de texto."],
  [/not a (fill|smart) layer|nothing to rasterize/i, "Esta camada não precisa ser rasterizada."],
  [/no vector mask/i, "A camada não tem máscara vetorial."],
  [/can't move further/i, "A camada já está na ponta."],
  [/is a Adjustment layer|is a Group layer|not a pixel layer|has no pixels|needs a pixel layer/i, "Escolha uma camada de imagem na lista de camadas."],
  [/is a (Type|Shape|Smart Object|Fill)\b/i, "Esta camada é editável: use Camada › Rasterizar antes de pintar nela."],
  [/transparency-locked|pixels? (are|is) locked|position-locked|is locked/i, "A camada está bloqueada."],
  [/no active layer|no layer (is )?selected/i, "Escolha uma camada primeiro."],
  [/selection is empty|no pixels (are|were) selected/i, "Nada foi selecionado."],
  [/no selection|needs a selection|there is no selection/i, "Faça uma seleção primeiro."],
  [/clipboard is empty/i, "A área de transferência está vazia."],
  [/layer is hidden|are all hidden/i, "A camada está escondida."],
  [/has no (layer )?mask/i, "A camada não tem máscara."],
  [/at least one layer/i, "A imagem precisa de pelo menos uma camada."],
  [/nothing to transform|have no content|are empty/i, "Não há nada nesta camada para transformar."],
  [/can't be repeated|no transform to repeat/i, "Não há transformação para repetir."],
  [/no layer below/i, "Não há camada abaixo."],
  [/enough matching detail/i, "Não há detalhes em comum suficientes entre as camadas."],
  [/select (at least )?(two|2|three|3)|at least two|two or more/i, "Selecione mais camadas (Ctrl+clique na lista)."],
  [/source/i, "Segure Alt e clique no ponto de origem primeiro."],
  [/not available right now/i, "Este comando não vale para a camada ou a seleção atual."],
  [/rasterized (type|shape)/i, "Rasterize a camada antes (Camada › Rasterizar)."],
  [/memory|too large/i, "A imagem é grande demais para esta operação."],
];
const EM_PORTUGUES = /[ãõçáéíóúâêô]|^(O|A|Nenhuma) /;

/** Mensagem de erro do motor, em português. */
export function erroEmPortugues(texto) {
  if (EM_PORTUGUES.test(texto)) return texto;
  return ERROS.find(([regra]) => regra.test(texto))?.[1] ?? "Não foi possível aplicar aqui.";
}
