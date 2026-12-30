/**
 * Conversa direta com o motor de foto (engine/foto, WebAssembly). Sem nada de tela: serve ao
 * worker, aos testes e ao gerador do catálogo.
 */
import { emLista } from "./tela.logic.js";

const paraBytes = new TextEncoder();
const paraTexto = new TextDecoder();

/** O motor parou no meio de um comando: precisa de outra instância. */
export class MotorParou extends Error {}

const SOLTAR = "layer.new.layerFromBackground";

/** Abre uma imagem ou um documento com camadas, pronto para mover e apagar. */
export function abrirImagem(motor, nome, dados) {
  const { avisos } = motor.json("abrir", nome, dados);
  const { layers, indisponiveis } = motor.json("estado", JSON.stringify([SOLTAR]));
  if (layers.length === 1 && layers[0].name === "Background" && layers[0].kind === "Pixel") {
    // JPEG e PNG opaco vêm presos e sem transparência; PNG com transparência já vem solto
    if (!indisponiveis.length) motor.executar(SOLTAR);
    motor.executar("layer.setProps", { layer: layers[0].id, name: "Imagem" });
  }
  return avisos;
}

export async function ligarMotor(fonte) {
  const modulo = fonte instanceof WebAssembly.Module ? fonte : await WebAssembly.compile(fonte);
  const { exports: m } = await WebAssembly.instantiate(modulo, {});
  m.iniciar();

  const mandar = (valor) => {
    if (typeof valor === "number") return [valor];
    const bytes = typeof valor === "string" ? paraBytes.encode(valor) : valor;
    if (!bytes.length) return [0, 0];
    const ptr = m.alocar(bytes.length) >>> 0;
    new Uint8Array(m.memory.buffer, ptr, bytes.length).set(bytes);
    return [ptr, bytes.length];
  };
  const ler = (endereco) => {
    const ptr = endereco >>> 0;
    const cabeca = new DataView(m.memory.buffer, ptr, 8);
    const bytes = new Uint8Array(m.memory.buffer, ptr + 8, cabeca.getUint32(4, true)).slice();
    if (!cabeca.getUint32(0, true)) throw new Error(paraTexto.decode(bytes));
    return bytes;
  };
  /** Números vão direto; textos e bytes viram ponteiro e tamanho. */
  const bytes = (funcao, ...args) => {
    const pilha = m.__stack_pointer.value;
    try {
      return ler(m[funcao](...args.flatMap(mandar)));
    } catch (err) {
      if (!(err instanceof WebAssembly.RuntimeError)) throw err;
      m.__stack_pointer.value = pilha;
      throw new MotorParou(paraTexto.decode(ler(m.falha())) || err.message);
    }
  };
  const json = (...args) => JSON.parse(paraTexto.decode(bytes(...args)));
  return {
    modulo,
    bytes,
    json,
    executar: (id, params = {}) => json("executar", id, JSON.stringify(params)),
  };
}

/**
 * Desfaz ou refaz um passo sem trocar a camada escolhida: o motor volta também para a camada
 * que estava ativa naquele passo. Quando uma camada reaparece, vale a escolha do motor.
 */
export function voltarPasso(motor, comando) {
  const ler = () => {
    const { activeLayer, layers } = motor.json("estado", "[]");
    const camadas = emLista(layers);
    return { ativa: activeLayer, ids: camadas.map((c) => c.id), escolhidas: camadas.filter((c) => c.selected).map((c) => c.id) };
  };
  const antes = ler();
  const valor = motor.executar(comando);
  const depois = ler();
  if (!valor || depois.ids.some((id) => !antes.ids.includes(id))) return valor;
  const manter = antes.escolhidas.filter((id) => depois.ids.includes(id));
  if (!manter.length || (antes.ativa === depois.ativa && manter.join() === depois.escolhidas.join())) return valor;
  manter.sort((a, b) => (a === antes.ativa) - (b === antes.ativa)); // a última é a ativa
  manter.forEach((layer, i) => motor.executar("layer.select", { layer, mode: i ? "toggle" : "replace" }));
  return valor;
}
