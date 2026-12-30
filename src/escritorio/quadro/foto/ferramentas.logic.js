/**
 * As ferramentas do editor de foto: que gesto usam, que opções têm e que comandos do motor
 * saem de cada gesto. Sem nada de tela.
 *
 * gesto: traco (pontos do arraste), area (retângulo), linha (de um ponto a outro), clique…
 * passos({ pontos, area, de, ate, op, frente, fundo, alvo, modo, origem }) → [[comando, params], …]
 */
const faixa = (chave, nome, min, max, padrao, unidade = "") => ({ chave, nome, tipo: "faixa", min, max, padrao, passo: 1, unidade });
const liga = (chave, nome, padrao = false) => ({ chave, nome, tipo: "liga", padrao });
const escolha = (chave, nome, opcoes) => ({ chave, nome, tipo: "escolha", opcoes: opcoes.map((o) => o[0]), nomes: Object.fromEntries(opcoes), padrao: opcoes[0][0] });
const mistura = { chave: "mode", nome: "Mistura", tipo: "mistura", padrao: "Normal" };

const tamanho = (padrao = 40) => ({ ...faixa("size", "Tamanho", 1, 2000, padrao, "px"), relativo: true });
const dureza = (padrao = 80) => faixa("hardness", "Dureza", 0, 100, padrao, "%");
const opacidade = faixa("opacity", "Opacidade", 1, 100, 100, "%");
const fluxo = faixa("flow", "Fluxo", 1, 100, 100, "%");
const tolerancia = faixa("tolerance", "Tolerância", 0, 255, 32);
const todas = liga("sampleAllLayers", "Todas as camadas");
const MODOS = escolha("modo", "Seleção", [["replace", "Nova"], ["add", "Somar"], ["subtract", "Tirar"], ["intersect", "Interseção"]]);
const difusao = faixa("feather", "Difusão", 0, 250, 0, "px");

/** O motor quer frações nos pincéis de tinta. */
const tinta = ({ size, hardness, opacity, flow, preset, mode }) => ({
  size,
  opacity: (opacity ?? 100) / 100,
  ...(flow === undefined ? {} : { flow: flow / 100 }),
  ...(preset ? { preset } : hardness === undefined ? {} : { hardness: hardness / 100 }),
  ...(mode ? { mode } : {}),
});
/** Pincéis de retoque: todos recebem os pontos, as opções como estão e o alvo. */
const retoque = (comando) => ({ pontos, op, alvo }) => [[comando, { points: pontos, ...op, ...(alvo ? { target: alvo } : {}) }]];
const comOrigem = (comando) => ({ pontos, op, alvo, origem }) => [
  [comando, { points: pontos, ...op, ...(origem || {}), ...(alvo ? { target: alvo } : {}) }],
];
const contorno = [faixa("linha", "Contorno", 0, 200, 0, "px"), { chave: "corLinha", nome: "Cor do contorno", tipo: "cor", padrao: "#111827" }];
const pintarForma = ({ op, frente }) => ({
  fill: frente,
  ...(op.linha ? { stroke: { width: op.linha, color: op.corLinha } } : {}),
});
const retangulo = ({ x, y, w, h }) => [x, y, w, h];
const forma = (kind, extra = () => ({})) => (ctx) => [
  ["shape.create", { kind, rect: retangulo(ctx.area), ...pintarForma(ctx), ...extra(ctx.op) }],
];
const inteira = ({ x, y, w, h }) => ({ x: Math.round(x), y: Math.round(y), width: Math.round(w), height: Math.round(h) });
const selecionarArea = (ellipse) => ({ area, op, modo }) => [
  ["select.rect", { ...inteira(area), ellipse, mode: modo, feather: op.feather }],
];

export const DISSOLVER = [
  ["forwardWarp", "Empurrar"], ["pucker", "Encolher"], ["bloat", "Inchar"], ["twirlCw", "Girar →"], ["twirlCcw", "Girar ←"], ["pushLeft", "Empurrar para o lado"],
];

export const FERRAMENTAS = [
  { id: "mover", grupo: "mover", nome: "Mover", tecla: "v", gesto: "mover", opcoes: [liga("automatica", "Escolher a camada ao clicar", true)], dica: "Arraste para mover a camada. As setas movem 1 px; com Shift, 10 px." },
  { id: "transformar", grupo: "mover", nome: "Transformação livre", tecla: "Ctrl+T", gesto: "transformar", opcoes: [], dica: "Alças: redimensionar (Shift solta a proporção). Fora da caixa: girar. Ctrl numa ponta: perspectiva. Enter aplica." },

  { id: "retangulo", grupo: "marca", nome: "Seleção retangular", tecla: "m", gesto: "area", selecao: true, opcoes: [MODOS, difusao], passos: selecionarArea(false) },
  { id: "elipse", grupo: "marca", nome: "Seleção elíptica", tecla: "m", gesto: "area", redonda: true, selecao: true, opcoes: [MODOS, difusao], passos: selecionarArea(true) },
  { id: "laco", grupo: "laco", nome: "Laço", tecla: "l", gesto: "traco", fechado: true, selecao: true, opcoes: [MODOS, difusao], passos: ({ pontos, op, modo }) => [["select.lasso", { points: pontos, mode: modo, feather: op.feather }]] },
  { id: "poligonal", grupo: "laco", nome: "Laço poligonal", tecla: "l", gesto: "poligono", selecao: true, opcoes: [MODOS, difusao], dica: "Clique em cada ponta. Dois cliques ou Enter fecham.", passos: ({ pontos, op, modo }) => [["select.lasso", { points: pontos, mode: modo, feather: op.feather }]] },
  { id: "rapida", grupo: "varinha", nome: "Seleção rápida", tecla: "w", gesto: "traco", pincel: true, selecao: true, somar: true, opcoes: [MODOS, tamanho(40), todas, liga("enhanceEdge", "Melhorar a borda")], dica: "Pinte por cima do objeto: a seleção cresce até as bordas.", passos: ({ pontos, op: { modo: _, feather: __, ...op }, modo }) => [["select.quick", { points: pontos, ...op, mode: modo === "intersect" ? "replace" : modo }]] },
  { id: "objeto", grupo: "varinha", nome: "Selecionar objeto", tecla: "w", gesto: "area", selecao: true, opcoes: [MODOS, todas], dica: "Desenhe um retângulo em volta do objeto.", passos: ({ area, op, modo }) => [["select.object", { rect: retangulo(area).map(Math.round), mode: modo, sampleAllLayers: op.sampleAllLayers }]] },
  { id: "varinha", grupo: "varinha", nome: "Varinha mágica", tecla: "w", gesto: "clique", selecao: true, opcoes: [MODOS, tolerancia, liga("contiguous", "Só o que está encostado", true), todas], passos: ({ de, op: { modo: _, ...op }, modo }) => [["select.magicWand", { x: de[0], y: de[1], ...op, mode: modo }]] },

  { id: "cortar", grupo: "cortar", nome: "Cortar", tecla: "c", gesto: "cortar", opcoes: [escolha("proporcao", "Proporção", [["livre", "Livre"], ["original", "Original"], ["1", "1:1"], ["1.3333", "4:3"], ["1.5", "3:2"], ["1.7778", "16:9"], ["0.75", "3:4"], ["0.6667", "2:3"], ["0.5625", "9:16"]]), liga("deleteCroppedPixels", "Descartar o que ficar de fora", true)], dica: "Ajuste as bordas e aperte Enter." },
  { id: "contagotas", grupo: "gotas", nome: "Conta-gotas", tecla: "i", gesto: "gotas", opcoes: [], dica: "Clique para pegar a cor de frente; com o botão direito ou Alt, a cor de fundo." },

  { id: "manchas", grupo: "corrigir", nome: "Corretor de manchas", tecla: "j", gesto: "traco", pincel: true, opcoes: [tamanho(40), dureza(), escolha("type", "Modo", [["contentAware", "Sensível ao conteúdo"], ["createTexture", "Criar textura"], ["proximityMatch", "Parecido com o que está perto"]]), todas], dica: "Pinte por cima do que quer apagar da foto.", passos: retoque("paint.spotHealing") },
  { id: "recuperar", grupo: "corrigir", nome: "Pincel de recuperação", tecla: "j", gesto: "traco", pincel: true, origem: true, opcoes: [tamanho(40), dureza(), liga("aligned", "Alinhado", true)], dica: "Alt+clique marca de onde copiar.", passos: comOrigem("paint.healingBrush") },
  { id: "remendo", grupo: "corrigir", nome: "Remendo", tecla: "j", gesto: "remendo", opcoes: [], dica: "Selecione o defeito e arraste a seleção até um pedaço bom.", passos: ({ de, ate }) => [["paint.patch", { offset: [Math.round(ate[0] - de[0]), Math.round(ate[1] - de[1])] }]] },

  { id: "pincel", grupo: "pincel", nome: "Pincel", tecla: "b", gesto: "traco", pincel: true, cor: true, presets: true, opcoes: [tamanho(30), dureza(), opacidade, fluxo, mistura], passos: ({ pontos, op, frente, alvo }) => [["paint.stroke", { points: pontos, ...tinta(op), color: frente, ...(alvo ? { target: alvo } : {}) }]] },
  { id: "lapis", grupo: "pincel", nome: "Lápis", tecla: "b", gesto: "traco", pincel: true, cor: true, opcoes: [tamanho(4), opacidade, mistura], passos: ({ pontos, op, frente, alvo }) => [["paint.pencil", { points: pontos, ...tinta(op), color: frente, ...(alvo ? { target: alvo } : {}) }]] },
  { id: "trocarCor", grupo: "pincel", nome: "Substituição de cor", tecla: "b", gesto: "traco", pincel: true, cor: true, opcoes: [tamanho(40), faixa("tolerance", "Tolerância", 0, 100, 30, "%"), escolha("mode", "Trocar", [["color", "Cor"], ["hue", "Matiz"], ["saturation", "Saturação"], ["luminosity", "Luminosidade"]])], passos: ({ pontos, op, frente }) => [["paint.colorReplacement", { points: pontos, ...op, color: frente }]] },
  { id: "misturador", grupo: "pincel", nome: "Pincel misturador", tecla: "b", gesto: "traco", pincel: true, cor: true, presets: true, opcoes: [tamanho(40), faixa("wet", "Umidade", 0, 100, 50, "%"), faixa("load", "Carga", 0, 100, 50, "%"), faixa("mix", "Mistura", 0, 100, 50, "%"), todas], passos: ({ pontos, op, frente }) => [["paint.mixerBrush", { points: pontos, ...op, color: frente }]] },

  { id: "carimbo", grupo: "carimbo", nome: "Carimbo", tecla: "s", gesto: "traco", pincel: true, origem: true, opcoes: [tamanho(60), dureza(50), opacidade, liga("aligned", "Alinhado", true), escolha("sampleLayer", "Copiar de", [["current", "Camada atual"], ["currentAndBelow", "Atual e abaixo"], ["all", "Todas"]])], dica: "Alt+clique marca de onde copiar.", passos: comOrigem("paint.cloneStamp") },
  { id: "voltar", grupo: "carimbo", nome: "Pincel do histórico", tecla: "y", gesto: "traco", pincel: true, opcoes: [tamanho(60), dureza(), opacidade], dica: "Pinte para trazer de volta como estava ao abrir.", passos: retoque("paint.historyBrush") },

  { id: "borracha", grupo: "borracha", nome: "Borracha", tecla: "e", gesto: "traco", pincel: true, opcoes: [tamanho(40), dureza(), opacidade, fluxo], passos: ({ pontos, op, alvo }) => [["paint.stroke", { points: pontos, ...tinta(op), erase: true, ...(alvo ? { target: alvo } : {}) }]] },
  { id: "borrachaFundo", grupo: "borracha", nome: "Borracha de fundo", tecla: "e", gesto: "traco", pincel: true, opcoes: [tamanho(80), faixa("tolerance", "Tolerância", 0, 100, 50, "%"), liga("protectForegroundColor", "Proteger a cor de frente")], dica: "Apaga a cor que está no centro do pincel.", passos: ({ pontos, op }) => [["paint.backgroundEraser", { points: pontos, ...op }]] },
  { id: "borrachaMagica", grupo: "borracha", nome: "Borracha mágica", tecla: "e", gesto: "clique", opcoes: [tolerancia, liga("contiguous", "Só o que está encostado", true), todas, opacidade], passos: ({ de, op }) => [["paint.magicEraser", { x: de[0], y: de[1], ...op }]] },

  { id: "balde", grupo: "balde", nome: "Lata de tinta", tecla: "g", gesto: "clique", cor: true, opcoes: [tolerancia, liga("contiguous", "Só o que está encostado", true), opacidade], passos: ({ de, op, frente, alvo }) => [["paint.bucket", { x: de[0], y: de[1], ...op, color: frente, ...(alvo ? { target: alvo } : {}) }]] },
  { id: "degrade", grupo: "balde", nome: "Degradê", tecla: "g", gesto: "linha", cor: true, opcoes: [escolha("style", "Tipo", [["linear", "Linear"], ["radial", "Radial"], ["angle", "Ângulo"], ["reflected", "Refletido"], ["diamond", "Losango"]]), escolha("cores", "Cores", [["fundo", "Frente → fundo"], ["nada", "Frente → transparente"]]), liga("reverse", "Inverter"), opacidade, mistura], dica: "Arraste do começo ao fim do degradê.", passos: ({ de, ate, op: { cores, ...op }, frente, fundo, alvo }) => [["paint.gradient", { from: de, to: ate, ...op, stops: [[0, frente], [1, cores === "nada" ? frente : fundo]], ...(cores === "nada" ? { transparency: [[0, 100], [1, 0]] } : {}), ...(alvo ? { target: alvo } : {}) }]] },

  { id: "desfocar", grupo: "foco", nome: "Desfoque", gesto: "traco", pincel: true, opcoes: [tamanho(60), dureza(50), faixa("strength", "Intensidade", 1, 100, 50, "%"), todas], passos: retoque("paint.blur") },
  { id: "nitidez", grupo: "foco", nome: "Nitidez", gesto: "traco", pincel: true, opcoes: [tamanho(60), dureza(50), faixa("strength", "Intensidade", 1, 100, 50, "%"), todas], passos: retoque("paint.sharpen") },
  { id: "borrar", grupo: "foco", nome: "Borrar com o dedo", gesto: "traco", pincel: true, opcoes: [tamanho(50), dureza(50), faixa("strength", "Intensidade", 1, 100, 50, "%"), todas], passos: retoque("paint.smudge") },
  { id: "dissolver", grupo: "foco", nome: "Dissolver (empurrar e inchar)", gesto: "traco", pincel: true, opcoes: [escolha("tool", "Efeito", DISSOLVER), tamanho(200), faixa("pressure", "Pressão", 1, 100, 60, "%"), faixa("density", "Densidade", 0, 100, 50, "%")], passos: ({ pontos, op }) => [["filter.liquify", { strokes: [{ ...op, points: pontos.length > 1 ? pontos : [pontos[0], pontos[0]] }] }]] },

  { id: "clarear", grupo: "luz", nome: "Clarear", tecla: "o", gesto: "traco", pincel: true, opcoes: [tamanho(80), dureza(20), faixa("exposure", "Exposição", 1, 100, 30, "%"), escolha("range", "Tons", [["midtones", "Médios"], ["shadows", "Sombras"], ["highlights", "Realces"]])], passos: retoque("paint.dodge") },
  { id: "escurecer", grupo: "luz", nome: "Escurecer", tecla: "o", gesto: "traco", pincel: true, opcoes: [tamanho(80), dureza(20), faixa("exposure", "Exposição", 1, 100, 30, "%"), escolha("range", "Tons", [["midtones", "Médios"], ["shadows", "Sombras"], ["highlights", "Realces"]])], passos: retoque("paint.burn") },
  { id: "esponja", grupo: "luz", nome: "Esponja (saturação)", tecla: "o", gesto: "traco", pincel: true, opcoes: [tamanho(80), dureza(20), fluxo, escolha("mode", "Modo", [["saturate", "Saturar"], ["desaturate", "Tirar a cor"]])], passos: retoque("paint.sponge") },

  { id: "caneta", grupo: "caneta", nome: "Caneta", tecla: "p", gesto: "caneta", cor: true, opcoes: [escolha("resultado", "Criar", [["forma", "Forma"], ["selecao", "Seleção"], ["contorno", "Linha"]]), ...contorno], dica: "Clique para retas, arraste para curvas. Clique no primeiro ponto ou aperte Enter para terminar.", passos: passosCaneta },

  { id: "texto", grupo: "texto", nome: "Texto", tecla: "t", gesto: "texto", cor: true, opcoes: [], dica: "Clique na imagem para escrever, ou num texto para mudar." },

  { id: "formaRetangulo", grupo: "forma", nome: "Retângulo", tecla: "u", gesto: "area", cor: true, opcoes: [faixa("raio", "Cantos", 0, 500, 0, "px"), ...contorno], passos: (ctx) => forma(ctx.op.raio ? "roundedRect" : "rect", ({ raio }) => (raio ? { radii: raio } : {}))(ctx) },
  { id: "formaElipse", grupo: "forma", nome: "Elipse", tecla: "u", gesto: "area", redonda: true, cor: true, opcoes: contorno, passos: forma("ellipse") },
  { id: "formaPoligono", grupo: "forma", nome: "Polígono", tecla: "u", gesto: "area", cor: true, opcoes: [faixa("sides", "Lados", 3, 20, 6), ...contorno], passos: forma("polygon", ({ sides }) => ({ sides })) },
  { id: "formaEstrela", grupo: "forma", nome: "Estrela", tecla: "u", gesto: "area", cor: true, opcoes: [faixa("sides", "Pontas", 3, 30, 5), faixa("starRatio", "Profundidade", 5, 95, 50, "%"), ...contorno], passos: forma("star", ({ sides, starRatio }) => ({ sides, starRatio: starRatio / 100 })) },
  { id: "formaLinha", grupo: "forma", nome: "Linha", tecla: "u", gesto: "linha", cor: true, opcoes: [faixa("weight", "Espessura", 1, 300, 6, "px")], passos: ({ de, ate, op, frente }) => [["shape.create", { kind: "line", from: de, to: ate, weight: op.weight, fill: frente }]] },
  { id: "formaPronta", grupo: "forma", nome: "Formas prontas", tecla: "u", gesto: "area", cor: true, opcoes: [{ chave: "preset", nome: "Forma", tipo: "forma", padrao: "Heart" }, ...contorno], passos: (ctx) => [["shape.presets.place", { preset: ctx.op.preset, rect: retangulo(ctx.area), ...pintarForma(ctx) }]] },

  { id: "mao", grupo: "ver", nome: "Mão", tecla: "h", gesto: "mao", opcoes: [], dica: "Arraste para andar pela imagem. Segurar Espaço faz o mesmo com qualquer ferramenta." },
  { id: "zoom", grupo: "ver", nome: "Zoom", tecla: "z", gesto: "zoom", opcoes: [], dica: "Clique para aproximar; com Alt, para afastar. Ctrl+roda do mouse também funciona." },
];

function passosCaneta({ nos, fechado, op, frente }) {
  const path = { subpaths: [{ closed: fechado || op.resultado !== "contorno", knots: nos.map(({ ponto, antes, depois }) => (depois ? { anchor: ponto, in: antes, out: depois, smooth: true } : ponto)) }] };
  if (op.resultado === "selecao") return [["path.set", { name: "work", path }], ["path.toSelection", { name: "work" }]];
  const fill = op.resultado === "contorno" ? null : frente;
  const largura = op.linha || (fill ? 0 : 4);
  const color = fill ? op.corLinha : frente;
  return [["shape.create", { kind: "path", path, fill, ...(largura ? { stroke: { width: largura, color, align: "center" } } : {}) }]];
}

/** Botão esquerdo: a cor de frente pinta. Direito: a de fundo, e a de frente fica no lugar dela. */
export const coresDoBotao = (direito, { frente, fundo }) => (direito ? { frente: fundo, fundo: frente } : { frente, fundo });
/** O botão direito só age nas ferramentas que usam as duas cores. */
export const usaBotaoDireito = (f) => Boolean(f.cor) || f.gesto === "gotas";

export const porId = new Map(FERRAMENTAS.map((f) => [f.id, f]));

/** Opções de fábrica; tamanhos de pincel acompanham o tamanho da imagem. */
export function opcoesIniciais(maiorLado) {
  const k = Math.max(0.25, maiorLado / 1200);
  return Object.fromEntries(
    FERRAMENTAS.map((f) => [f.id, Object.fromEntries(f.opcoes.map((c) => [c.chave, c.relativo ? Math.max(1, Math.round(c.padrao * k)) : c.padrao]))])
  );
}

/** Próxima ferramenta da mesma tecla, ou a primeira dela. */
export function daTecla(tecla, atual) {
  const iguais = FERRAMENTAS.filter((f) => f.tecla === tecla);
  const i = iguais.findIndex((f) => f.id === atual);
  return iguais[(i + 1) % iguais.length]?.id ?? null;
}

/** Shift soma e Alt tira, como no Photoshop. */
export const modoSelecao = ({ shiftKey, altKey }, escolhido, temSelecao, somar = false) => {
  if (shiftKey && altKey) return "intersect";
  if (shiftKey) return "add";
  if (altKey) return "subtract";
  return somar && temSelecao && escolhido === "replace" ? "add" : escolhido;
};

/** Menos pontos no traço, sem mudar o desenho: junta os que estão quase no mesmo lugar. */
export function enxugar(pontos, minimo) {
  const saida = [];
  for (const p of pontos) {
    const u = saida.at(-1);
    if (!u || Math.hypot(p[0] - u[0], p[1] - u[1]) >= minimo) saida.push(p);
  }
  if (pontos.length > 1 && saida.at(-1) !== pontos.at(-1)) saida.push(pontos.at(-1));
  return saida;
}
