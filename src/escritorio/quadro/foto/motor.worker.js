/** O motor de foto fora da tela: um pedido de cada vez, na ordem em que chegam. */
import { MotorParou, abrirImagem, ligarMotor, voltarPasso } from "./ligacao.js";

const MAX_TELA = 4096; // lado maior do desenho mandado para a tela
const MAX_SELECAO = 1024;

let endereco = null;
let motor = null;
let observar = "[]"; // comandos dos menus, para saber quais valem agora
let tela = null; // último desenho: { docW, docH, w, h }
let selecao = "";
let previa = 0; // quantos passos a prévia ocupa no histórico
let refazer = 0; // passos desfeitos pela pessoa; prévia desfeita não conta
const fontes = [];

async function ligar() {
  if (motor) return;
  const resposta = await fetch(endereco);
  // Arquivo aberto do disco (file://) responde com status 0
  if (!resposta.ok && resposta.status !== 0) throw new Error("O motor de foto não foi encontrado.");
  motor = await ligarMotor(await resposta.arrayBuffer());
}

/** Tudo o que a tela precisa depois de uma mudança. inteiro: não confia na área mexida. */
function novidades({ inteiro = false } = {}) {
  const estado = motor.json("estado", observar);
  estado.canRedo = refazer > 0;
  const { width: docW, height: docH, dano } = estado;
  const k = Math.min(1, MAX_TELA / Math.max(docW, docH));
  const w = Math.max(1, Math.round(docW * k));
  const h = Math.max(1, Math.round(docH * k));
  const mudou = !tela || tela.docW !== docW || tela.docH !== docH;
  tela = { docW, docH, w, h };
  let desenho = null;
  const area = dano && { x0: Math.max(0, dano[0]), y0: Math.max(0, dano[1]), x1: Math.min(docW, dano[2]), y1: Math.min(docH, dano[3]) };
  if (inteiro || mudou || !area || (area.x0 < area.x1 && area.y0 < area.y1)) {
    const parcial = area && !inteiro && !mudou;
    const bytes = motor.bytes("desenhar", w, h, parcial ? 1 : 0, ...(parcial ? [area.x0, area.y0, area.x1, area.y1] : [0, 0, 0, 0]));
    const cabeca = new Int32Array(bytes.buffer, 0, 4);
    desenho = { x: cabeca[0], y: cabeca[1], w: cabeca[2], h: cabeca[3], pixels: new Uint8ClampedArray(bytes.buffer, 16) };
  }
  // Contorno da seleção: só quando ela pode ter mudado
  let mascara;
  const agora = estado.hasSelection ? `${estado.selectionBounds}|${estado.history?.length}|${estado.revision}` : "";
  if (agora !== selecao) {
    const s = Math.min(1, MAX_SELECAO / Math.max(docW, docH));
    const mw = Math.max(1, Math.round(docW * s));
    const mh = Math.max(1, Math.round(docH * s));
    mascara = estado.hasSelection ? { w: mw, h: mh, pixels: motor.bytes("selecao", mw, mh) } : null;
    selecao = agora;
  }
  return { estado, tela, desenho, mascara, previa };
}

const desfazerPrevia = () => {
  for (; previa; previa -= 1) voltarPasso(motor, "edit.undo");
};
const posicao = () => motor.json("estado", "[]").revision;

const acoes = {
  async ligar({ url, comandos }) {
    endereco = url;
    observar = JSON.stringify(comandos);
    await ligar();
  },
  /** base: passos do histórico que já existiam ao abrir, e não se desfazem. */
  abrir({ nome, dados }) {
    previa = 0;
    const avisos = abrirImagem(motor, nome, dados);
    const novo = novidades({ inteiro: true });
    return { avisos, base: novo.estado.history.length, ...novo };
  },
  colocar({ nome, dados }) {
    desfazerPrevia();
    motor.json("colocar", nome, dados);
    return novidades({ inteiro: true });
  },
  /** passos: [[comando, parâmetros], …]. O último valor devolvido vai em valor. */
  executar({ passos }) {
    const inteiro = previa > 0 || passos.length > 1;
    desfazerPrevia();
    let valor = null;
    let feitos = 0;
    try {
      for (const [comando, params] of passos) {
        const passo = comando === "edit.undo" || comando === "edit.redo";
        valor = passo ? voltarPasso(motor, comando) : motor.executar(comando, params);
        if (comando === "edit.undo") refazer += valor ? 1 : 0;
        else if (comando === "edit.redo") refazer = Math.max(0, refazer - 1);
        // Escolher outra camada não perde o que dá para refazer
        else if (!motor.json("estado", "[]").canRedo) refazer = 0;
        feitos += 1;
      }
    } catch (err) {
      if (err instanceof MotorParou || !(feitos || inteiro)) throw err;
      return { erro: err.message, ...novidades({ inteiro: true }) };
    }
    return { valor, ...novidades({ inteiro }) };
  },
  /** Lê algo do motor sem redesenhar. */
  consultar: ({ comando, params }) => motor.executar(comando, params),
  /** Mostra o efeito sem valer ainda: a próxima prévia, ou cancelar, desfaz esta. */
  previa({ passos }) {
    desfazerPrevia();
    let erro = null;
    try {
      for (const [comando, params] of passos) {
        const antes = posicao();
        motor.executar(comando, params);
        if (posicao() === antes) continue;
        previa += 1;
        refazer = 0;
      }
    } catch (err) {
      if (err instanceof MotorParou) throw err;
      erro = err.message;
    }
    return { erro, ...novidades({ inteiro: true }) };
  },
  aceitarPrevia() {
    previa = 0;
    return novidades();
  },
  cancelarPrevia() {
    desfazerPrevia();
    return novidades({ inteiro: true });
  },
  /** Ajuste e estilos de uma camada, para continuar de onde pararam. */
  detalhes: ({ camada }) => motor.json("detalhes", camada),
  miniatura: ({ camada, mascara, lado }) => motor.bytes("miniatura", camada, mascara ? 1 : 0, lado),
  gravar({ formato, qualidade = 92 }) {
    desfazerPrevia();
    return motor.bytes("gravar", formato, qualidade);
  },
  fonte({ dados }) {
    fontes.push(dados);
    return motor.json("registrar_fonte", dados);
  },
};

/** Depois de uma parada, salva a imagem como estava e continua com um motor novo. */
async function recomecar() {
  let guardado = null;
  try {
    guardado = motor.bytes("resgatar");
  } catch { /* nem isso deu: a tela avisa */ }
  motor = null;
  previa = 0;
  refazer = 0;
  tela = null;
  selecao = "";
  await ligar();
  for (const dados of fontes) motor.json("registrar_fonte", dados);
  if (!guardado) return null;
  motor.json("abrir", "imagem.pcraft", guardado);
  return novidades({ inteiro: true });
}

const transferir = (r) => {
  if (r instanceof Uint8Array) return [r.buffer];
  return [r?.desenho?.pixels.buffer, r?.mascara?.pixels.buffer].filter(Boolean);
};

let fila = Promise.resolve();
self.onmessage = ({ data: { id, tipo, ...dados } }) => {
  fila = fila.then(async () => {
    try {
      const resultado = await acoes[tipo](dados);
      self.postMessage({ id, resultado }, transferir(resultado));
    } catch (err) {
      let resultado = null;
      if (err instanceof MotorParou) {
        console.error("Motor de foto:", err.message);
        resultado = await recomecar().catch(() => null);
      }
      self.postMessage({ id, erro: err?.message || String(err), parou: err instanceof MotorParou, resultado }, transferir(resultado));
    }
  });
};
