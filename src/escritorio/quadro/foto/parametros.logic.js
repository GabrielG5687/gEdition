/**
 * Lê a descrição de parâmetros dos comandos do motor, por exemplo
 * {"radius":0.1..1000=1,"method":"spin|zoom","monochromatic":bool,"seed":u32=0}
 * e devolve os campos que uma janela consegue mostrar.
 */

/** Corta em vírgulas que não estão dentro de aspas, colchetes, chaves ou parênteses. */
function partir(texto) {
  const partes = [];
  let atual = "";
  let aspas = false;
  let fundo = 0;
  for (const letra of texto) {
    if (letra === '"') aspas = !aspas;
    if (!aspas) {
      if ("[{(".includes(letra)) fundo += 1;
      else if ("]})".includes(letra)) {
        if (!fundo) break; // fim do objeto: o resto é explicação
        fundo -= 1;
      }
    }
    if (letra === "," && !aspas && !fundo) {
      partes.push(atual);
      atual = "";
    } else atual += letra;
  }
  return [...partes, atual];
}

const IGNORAR = new Set(["layer", "target", "channel", "document", "interpolation", "file"]);
const LIGADO = /\(default: toggle\)|=toggle/;

function lerCampo(chave, texto) {
  if (LIGADO.test(texto)) return null;
  if (chave === "blend" || (chave === "mode" && texto.includes("|multiply|")))
    return { chave, tipo: "mistura", padrao: texto.match(/="(\w+)"/)?.[1] ?? "normal" };
  if (texto.startsWith('"#rrggbb')) return { chave, tipo: "cor", padrao: null };
  if (chave === "pattern") return { chave, tipo: "padrao", padrao: null };
  if (texto.startsWith('"')) {
    const [, lista, resto = ""] = texto.match(/^"([^"]*)"(.*)$/) || [];
    const opcoes = lista?.split("|") || [];
    // Uma opção só, ou algo como <nome>, não é uma escolha
    if (opcoes.length < 2 || opcoes.some((o) => !/^[\w.-]+$/.test(o))) return null;
    const padrao = resto.match(/^\??="?([\w.-]+)/)?.[1];
    return { chave, tipo: "escolha", opcoes, padrao: opcoes.includes(padrao) ? padrao : opcoes[0] };
  }
  if (texto.startsWith("bool")) return { chave, tipo: "liga", padrao: /^bool\??=true/.test(texto) };
  if (texto.startsWith("text") || texto.startsWith("str")) return { chave, tipo: "texto", padrao: texto.match(/="([^"]*)"/)?.[1] ?? "" };
  if (texto === "color") return { chave, tipo: "cor", padrao: null };
  const grade = texto.match(/^int\[(\d+)\]/);
  if (grade) return { chave, tipo: "grade", padrao: Array.from({ length: +grade[1] }, (_, i) => +(i === (grade[1] - 1) / 2)) };
  const faixa = texto.match(/^(-?[\d.]+?)\.\.=?(-?[\d.]+)[^=]*(?:=(-?[\d.]+))?/);
  if (faixa) {
    const [min, max] = [Number(faixa[1]), Number(faixa[2])];
    const padrao = faixa[3] === undefined ? Math.max(min, Math.min(max, 0)) : Number(faixa[3]);
    const inteiro = !faixa.slice(1).some((n) => n?.includes(".")) && max - min > 2;
    return { chave, tipo: "faixa", min, max, padrao, passo: inteiro ? 1 : max - min > 20 ? 0.1 : 0.01 };
  }
  const numero = texto.match(/^(?:px|u32|i32|deg|%|ppi|mm|n)(?:=(-?[\d.]+))?/);
  if (numero && !texto.startsWith("n|")) return { chave, tipo: "numero", padrao: Number(numero[1] ?? 0), opcional: numero[1] === undefined };
  return null; // listas de pontos, objetos: têm ferramenta própria
}

export function lerParametros(descricao) {
  const inicio = descricao.indexOf("{");
  if (inicio < 0) return [];
  const campos = [];
  for (const parte of partir(descricao.slice(inicio + 1).replace(/^\{/, ""))) {
    const achado = parte.match(/^\s*"([\w]+)"\s*:\s*([\s\S]+)$/);
    if (!achado || IGNORAR.has(achado[1])) continue;
    const campo = lerCampo(achado[1], achado[2].trim());
    if (campo) campos.push(campo);
  }
  return campos;
}

/** "bristleDetail" → "Bristle Detail", como aparece nos textos originais. */
export const rotuloIngles = (chave) =>
  chave.replace(/([A-Z])/g, " $1").replace(/^./, (letra) => letra.toUpperCase()).trim();

export const valoresPadrao = (campos) =>
  Object.fromEntries(campos.filter((c) => c.padrao !== null && !c.opcional).map((c) => [c.chave, c.padrao]));

const PIXELS = new Set(["radius", "distance", "cellSize", "size", "width", "blur", "maxRadius", "horizontal", "vertical", "wavelengthMin", "wavelengthMax", "amplitudeMin", "amplitudeMax"]);
export const unidade = ({ chave, max }) =>
  PIXELS.has(chave) ? "px" : chave === "angle" || chave === "rotation" ? "°" : chave === "amount" && max <= 500 ? "%" : "";
