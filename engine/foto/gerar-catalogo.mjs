/**
 * Gera src/escritorio/quadro/foto/catalogo.json: os menus do editor de foto, na ordem do
 * PhotoCraft, com os nomes em português e a descrição dos parâmetros de cada comando.
 *
 * node gerar-catalogo.mjs <pasta do repositório gphotocraft> <motor.wasm>
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FORA, NOMES } from "./traducoes.mjs";
import { ligarMotor } from "../../src/escritorio/quadro/foto/ligacao.js";
import { lerParametros, rotuloIngles } from "../../src/escritorio/quadro/foto/parametros.logic.js";

const [repo, wasm] = process.argv.slice(2);
const aqui = path.dirname(fileURLToPath(import.meta.url));
const ui = path.join(repo, "crates/ui-egui/src");

const motor = await ligarMotor(fs.readFileSync(wasm));
const comandos = new Map(motor.json("comandos").map((c) => [c.id, c]));

const solto = (s) => s.replace(/\\n/g, "\n").replace(/\\t/g, "\t").replace(/\\\\/g, "\\");
const textos = new Map();
const porId = new Map();
for (const linha of fs.readFileSync(path.join(ui, "i18n/pt-br.tsv"), "utf8").split(/\r?\n/)) {
  if (!linha || linha.startsWith("#")) continue;
  const [contexto, fonte, destino] = linha.split("\t");
  if (contexto === "@id") porId.set(fonte, destino);
  else if (!contexto) textos.set(solto(fonte), solto(destino));
}
const faltam = new Set();
const traduzir = (texto) => {
  const limpo = NOMES[texto] ?? textos.get(texto) ?? textos.get(`${texto}…`)?.replace(/…$/, "");
  if (limpo === undefined) faltam.add(texto);
  return limpo ?? texto;
};

const menus = [];
const rotulos = {};
const nomes = { ...NOMES };
const abrir = (lista, nome) => {
  let menu = lista.find((m) => m?.sub && m.nome === nome);
  if (!menu) lista.push((menu = { nome, sub: [] }));
  return menu.sub;
};
const fonte = fs.readFileSync(path.join(ui, "menu_catalog.rs"), "utf8");
for (const [, caminho, nome, atalho, id] of fonte.matchAll(/\(&\[([^\]]*)\], "([^"]*)", (None|Some\("[^"]*"\)), "([^"]*)"\)/g)) {
  const partes = [...caminho.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  if (!["Edit", "Image", "Layer", "Type", "Select", "Filter"].includes(partes[0])) continue;
  const separador = id === "---";
  const comando = comandos.get(id);
  if (!separador && (!comando || FORA.some((r) => r.test(id)))) continue;
  const lista = partes.reduce((l, parte) => abrir(l, NOMES[`menu ${parte}`] ?? traduzir(parte)), menus);
  if (separador) {
    if (lista.length && lista.at(-1) !== null) lista.push(null);
    continue;
  }
  const item = { id, nome: NOMES[id] ?? porId.get(id) ?? traduzir(nome.replace(/…$/, "")) };
  item.nome = item.nome.replace(/…$/, "");
  if (id.startsWith("filter.")) nomes[nome.replace(/…$/, "")] ??= item.nome;
  if (atalho !== "None") item.atalho = atalho.slice(6, -2).replace("Cmd", "Ctrl");
  const campos = lerParametros(comando.params);
  if (campos.length) item.params = comando.params;
  for (const campo of campos) {
    rotulos[campo.chave] = traduzir(rotuloIngles(campo.chave));
    for (const opcao of campo.opcoes || []) rotulos[opcao] = traduzir(rotuloIngles(opcao));
  }
  lista.push(item);
}
const limpar = (lista) => {
  for (const m of lista) if (m?.sub) limpar(m.sub);
  const cheia = lista.filter((m) => !m?.sub || m.sub.length);
  const saida = cheia.filter((m, i) => m || (i && i < cheia.length - 1 && cheia[i - 1]));
  lista.splice(0, lista.length, ...saida);
};
limpar(menus);

/** Galeria de filtros artísticos: os efeitos vêm do próprio motor. */
motor.json("abrir", "a.png", fs.readFileSync(path.join(aqui, "../../build/icon.png")));
const { filters } = motor.executar("filter.filterGallery", { list: true });
const galeria = filters.map((f) => {
  for (const campo of lerParametros(f.params)) {
    rotulos[campo.chave] ??= traduzir(rotuloIngles(campo.chave));
    for (const opcao of campo.opcoes || []) rotulos[opcao] ??= traduzir(rotuloIngles(opcao));
  }
  return { chave: f.key, nome: traduzir(f.name), grupo: traduzir(f.category), params: f.params };
});

/** Nomes que o motor usa no histórico, nas camadas e nos modos de mistura. */
const arquivosRust = (pasta) =>
  fs.readdirSync(pasta, { withFileTypes: true }).flatMap((f) => {
    const cheio = path.join(pasta, f.name);
    if (f.isDirectory()) return arquivosRust(cheio);
    return f.name.endsWith(".rs") ? [cheio] : [];
  });
for (const crate of ["engine", "ops", "color", "doc", "filters", "adjust"]) {
  const pasta = path.join(repo, "crates", crate, "src");
  if (!fs.existsSync(pasta)) continue;
  for (const arquivo of arquivosRust(pasta))
    for (const [, texto] of fs.readFileSync(arquivo, "utf8").matchAll(/"([A-Z][^"\\{}\n]{1,48})"/g)) {
      const pt = textos.get(texto) ?? textos.get(`${texto}…`)?.replace(/…$/, "");
      if (pt && pt !== texto) nomes[texto] ??= pt;
    }
}
for (const c of comandos.values()) {
  const pt = porId.get(c.id)?.replace(/…$/, "");
  if (pt) nomes[c.label.replace(/…$/, "")] ??= pt;
}

const saida = { menus, rotulos, galeria, nomes };
fs.writeFileSync(path.join(aqui, "../../src/escritorio/quadro/foto/catalogo.json"), `${JSON.stringify(saida)}\n`);
console.log("Sem tradução:", JSON.stringify([...faltam]));
