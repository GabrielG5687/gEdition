import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { buildQuadroPayload, createElement, openQuadro } from "../quadroDocument.logic.js";
import { FERRAMENTAS, daTecla, enxugar, modoSelecao, opcoesIniciais, coresDoBotao, usaBotaoDireito } from "./ferramentas.logic.js";
import { PREFIXO, comFotoEditada, temTextoMudado } from "./foto.logic.js";
import { criarNomes, erroEmPortugues } from "./nomes.logic.js";
import { lerParametros, valoresPadrao } from "./parametros.logic.js";
import { alcasDe, cantosDe, contornoDaMascara, corteInicial, eImagemToda, emLista, medidas, puxarAlca, puxarCorte } from "./tela.logic.js";
import { textoEmPassos, textoNovo } from "./texto.logic.js";

const catalogo = JSON.parse(fs.readFileSync(new URL("./catalogo.json", import.meta.url)));
const contador = () => { let n = 0; return () => `id${(n += 1)}`; };

test("parâmetros do motor viram campos com faixa, escolha e valor inicial", () => {
  const campos = lerParametros('{"radius":0.1..1000=1,"method":"spin|zoom","monochromatic":bool,"layer":id}');
  assert.deepEqual(campos.map((c) => [c.chave, c.tipo]), [["radius", "faixa"], ["method", "escolha"], ["monochromatic", "liga"]]);
  assert.deepEqual(valoresPadrao(campos), { radius: 1, method: "spin", monochromatic: false });
  assert.deepEqual(lerParametros("sem parâmetros"), []);
});

test("cada ferramenta tem id único, nome, gesto e opções", () => {
  assert.equal(new Set(FERRAMENTAS.map((f) => f.id)).size, FERRAMENTAS.length);
  for (const f of FERRAMENTAS) assert.ok(f.nome && f.gesto && Array.isArray(f.opcoes), f.id);
  assert.ok(opcoesIniciais(4800).pincel.size > opcoesIniciais(1200).pincel.size);
});

test("a tecla alterna entre as ferramentas iguais e as teclas mudam o modo da seleção", () => {
  const pinceis = FERRAMENTAS.filter((f) => f.tecla === "b").map((f) => f.id);
  assert.equal(daTecla("b", null), pinceis[0]);
  assert.equal(daTecla("b", pinceis.at(-1)), pinceis[0]);
  assert.equal(daTecla("?", null), null);
  assert.equal(modoSelecao({ shiftKey: true, altKey: false }, "replace", false), "add");
  assert.equal(modoSelecao({ shiftKey: false, altKey: true }, "replace", false), "subtract");
  assert.equal(modoSelecao({ shiftKey: true, altKey: true }, "replace", false), "intersect");
});

test("enxugar o traço guarda o começo e o fim", () => {
  assert.deepEqual(enxugar([[0, 0], [0.2, 0], [5, 0], [5.1, 0]], 1), [[0, 0], [5, 0], [5.1, 0]]);
});

test("o corte segue a proporção e só a moldura intocada aceita uma área nova", () => {
  assert.deepEqual(corteInicial(1200, 800, 1), { x: 200, y: 0, w: 800, h: 800 });
  assert.equal(eImagemToda(corteInicial(1200, 800), 1200, 800), true);
  assert.equal(eImagemToda({ x: 10, y: 0, w: 1190, h: 800 }, 1200, 800), false);
  const puxado = puxarCorte({ x: 0, y: 0, w: 400, h: 200 }, [1, 0], 200, 0, 2);
  assert.deepEqual([puxado.w, puxado.h], [600, 300]);
});

test("puxar um canto mantém o canto oposto e a proporção", () => {
  const cantos = puxarAlca(cantosDe([0, 0, 100, 50]), 2, [200, 100]);
  assert.deepEqual(cantos[0].map(Math.abs), [0, 0]);
  const { w, h } = medidas(cantos);
  assert.ok(Math.abs(w - 200) < 1e-6 && Math.abs(h - 100) < 1e-6);
  assert.equal(alcasDe(cantos).length, 8);
});

test("o contorno da seleção só existe em volta de pixels marcados", () => {
  const pixels = new Uint8Array(16);
  for (const i of [5, 6, 9, 10]) pixels[i] = 255;
  const { d, pontos } = contornoDaMascara({ w: 4, h: 4, pixels });
  assert.equal(d.match(/M/g).length, 1);
  assert.equal(pontos, 4);
  assert.equal(contornoDaMascara({ w: 4, h: 4, pixels: new Uint8Array(16) }).d, "");
});

test("a lista de camadas esconde os filhos do grupo fechado", () => {
  const camadas = [{ id: 1, children: [{ id: 2 }] }, { id: 3 }];
  assert.deepEqual(emLista(camadas).map((c) => [c.id, c.nivel]), [[1, 0], [2, 1], [3, 0]]);
  assert.deepEqual(emLista(camadas, new Set([1])).map((c) => c.id), [1, 3]);
});

test("nomes e erros do motor aparecem em português", () => {
  const nomeDe = criarNomes(catalogo.nomes);
  assert.equal(nomeDe("Layer 2"), "Camada 2");
  assert.equal(nomeDe("Radial Blur"), "Desfoque radial");
  assert.equal(erroEmPortugues("layer 7 is a Pixel layer, not a shape layer"), "Escolha uma camada de forma.");
  assert.equal(erroEmPortugues("something new"), "Não foi possível aplicar aqui.");
});

test("a foto editada troca a imagem, guarda as camadas e segue o corte", () => {
  const doc = { media: { m1: "data:a" }, elements: [{ id: "e", x: 0, y: 0, w: 300, h: 200, mediaId: "m1" }, { id: "outro" }] };
  const novo = comFotoEditada(doc, "e", { src: "data:b", camadas: "data:c", w: 600, h: 400, antes: { w: 1200, h: 800 } }, contador());
  const [el, outro] = novo.elements;
  assert.deepEqual([el.w, el.h, el.x, el.y], [150, 100, 75, 50]);
  assert.equal(novo.media[el.mediaId], "data:b");
  assert.ok(el.foto.startsWith(PREFIXO));
  assert.equal(novo.media[el.foto], "data:c");
  assert.equal(outro, doc.elements[1]);
  assert.equal(doc.elements[0].mediaId, "m1");
  const sem = comFotoEditada(doc, "e", { src: "x", camadas: null, w: 1, h: 1, antes: { w: 1, h: 1 } }, contador());
  assert.equal(sem.elements[0].foto, null);
  assert.equal(temTextoMudado({ regions: [{ changed: true }] }), true);
  assert.equal(temTextoMudado(null), false);
});

test("salvar o quadro mantém as camadas da foto e deixa de fora as que ninguém usa", () => {
  const el = { ...createElement("image", { x: 0, y: 0 }), mediaId: "m1", foto: `${PREFIXO}1` };
  const png = "data:image/png;base64,AAAA";
  const media = { m1: png, [`${PREFIXO}1`]: png, [`${PREFIXO}2`]: png };
  const texto = JSON.stringify(buildQuadroPayload({ ...openQuadro(null), elements: [el], media }));
  assert.ok(texto.includes(`${PREFIXO}1`));
  assert.ok(!texto.includes(`${PREFIXO}2`));
});

test("texto novo cria a camada e aplica o estilo; texto existente só muda", () => {
  const v = { ...textoNovo(48, "#ff0000"), texto: "Oi" };
  assert.deepEqual(textoEmPassos(v, { x: 1, y: 2 }, 1).map(([id]) => id), ["type.create", "type.setStyle"]);
  assert.deepEqual(textoEmPassos(v, { camada: 4 }, 1).map(([id]) => id), ["type.edit", "type.setStyle", "type.warpText"]);
});

test("o botão direito pinta com a cor de baixo, só nas ferramentas que usam cor", () => {
  const cores = { frente: "#111111", fundo: "#eeeeee" };
  assert.deepEqual(coresDoBotao(false, cores), cores);
  assert.deepEqual(coresDoBotao(true, cores), { frente: "#eeeeee", fundo: "#111111" });
  const direito = FERRAMENTAS.filter(usaBotaoDireito).map((f) => f.id);
  for (const id of ["pincel", "lapis", "balde", "degrade", "contagotas", "caneta", "texto"]) assert.ok(direito.includes(id), id);
  for (const id of ["mover", "borracha", "carimbo", "laco"]) assert.ok(!direito.includes(id), id);
});
