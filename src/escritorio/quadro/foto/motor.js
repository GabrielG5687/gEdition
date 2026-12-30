/** Lado da tela: um worker por edição. fechar() encerra tudo, mesmo no meio de um filtro. */
export function abrirMotor(comandos) {
  const worker = new Worker(new URL("./motor.worker.js", import.meta.url), { type: "module" });
  const esperando = new Map();
  let conta = 0;
  const falhar = (mensagem) => {
    for (const { reject } of esperando.values()) reject(new Error(mensagem));
    esperando.clear();
  };
  worker.onmessage = ({ data }) => {
    const pedido = esperando.get(data.id);
    if (!pedido) return;
    esperando.delete(data.id);
    if (!data.erro) return void pedido.resolve(data.resultado);
    pedido.reject(Object.assign(new Error(data.erro), { parou: data.parou, resultado: data.resultado }));
  };
  worker.onerror = (e) => falhar(e.message || "O motor de foto parou de funcionar.");
  const pedir = (tipo, dados = {}, transferir = []) =>
    new Promise((resolve, reject) => {
      conta += 1;
      esperando.set(conta, { resolve, reject });
      worker.postMessage({ id: conta, tipo, ...dados }, transferir);
    });
  const url = new URL("./foto/motor.wasm", window.location.href).href;
  const pronto = pedir("ligar", { url, comandos });
  pronto.catch(() => {}); // quem pedir algo depois recebe o erro
  return {
    pedir: async (...args) => {
      await pronto;
      return pedir(...args);
    },
    fechar: () => {
      worker.terminate();
      falhar("Edição encerrada.");
    },
  };
}

/**
 * Fontes instaladas no computador, quando o sistema deixa listar. O motor só conhece as que
 * recebe, então cada família é mandada na primeira vez que alguém a escolhe.
 */
let lista = null;
export function fontesDoComputador() {
  lista ??= (async () => {
    const familias = new Map();
    for (const fonte of (await window.queryLocalFonts?.()) || []) {
      if (!familias.has(fonte.family)) familias.set(fonte.family, []);
      familias.get(fonte.family).push(fonte);
    }
    return familias;
  })();
  lista.catch(() => { lista = null; });
  return lista;
}
