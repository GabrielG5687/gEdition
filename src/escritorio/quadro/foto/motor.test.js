/** O motor de verdade (public/foto/motor.wasm), sem navegador. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { abrirImagem, ligarMotor, voltarPasso } from "./ligacao.js";

const lido = (caminho) => fs.readFileSync(new URL(`../../../../${caminho}`, import.meta.url));
const catalogo = JSON.parse(fs.readFileSync(new URL("./catalogo.json", import.meta.url)));
const imagem = lido("build/icon.png");
const motor = await ligarMotor(lido("public/foto/motor.wasm"));
const estado = (ids = []) => motor.json("estado", JSON.stringify(ids));
const abrir = () => motor.json("abrir", "a.png", imagem);

test("abre a imagem, edita, desfaz e refaz", () => {
  abrir();
  motor.executar("layer.new.layer");
  assert.equal(estado().layers.length, 2);
  motor.executar("edit.undo");
  assert.equal(estado().layers.length, 1);
  assert.equal(estado().canRedo, true);
  motor.executar("edit.redo");
  assert.equal(estado().layers.length, 2);
});

test("PNG transparente e JPEG abrem com a camada solta", () => {
  for (const formato of ["png", "jpg"]) {
    abrir();
    abrirImagem(motor, `a.${formato}`, motor.bytes("gravar", formato, 90));
    const [camada, ...outras] = estado().layers;
    assert.deepEqual([camada.name, outras.length], ["Imagem", 0], formato);
    motor.executar("layer.translate", { layer: camada.id, dx: 5, dy: 5 });
  }
});

test("cortar muda o tamanho da imagem", () => {
  abrir();
  motor.executar("image.crop", { x: 10, y: 10, width: 60, height: 40, deleteCroppedPixels: true });
  assert.deepEqual([estado().width, estado().height], [60, 40]);
});

test("um comando com erro não derruba o motor", () => {
  abrir();
  assert.throws(() => motor.executar("comando.que.nao.existe"), /unknown command/i);
  motor.executar("filter.blur.gaussianBlur", { radius: 2 });
  assert.equal(estado().canUndo, true);
});

test("todo item dos menus existe no motor", () => {
  const ids = [];
  const juntar = (itens) => itens.forEach((m) => m && (m.sub ? juntar(m.sub) : ids.push(m.id)));
  juntar(catalogo.menus);
  assert.ok(ids.length > 200);
  abrir();
  motor.executar("image.imageSize", { width: 48, height: 48 });
  const faltam = ids.filter((id) => {
    try { motor.executar(id, {}); } catch (err) { return /unknown command/i.test(err.message); }
    return false;
  });
  assert.deepEqual(faltam, []);
});

test("desfazer e refazer mantêm a camada escolhida e o refazer", () => {
  abrir();
  const base = estado().activeLayer;
  motor.executar("layer.duplicate");
  const copia = estado().activeLayer;
  motor.executar("layer.select", { layer: base });
  motor.executar("layer.translate", { dx: 9, dy: 0 });
  assert.equal(voltarPasso(motor, "edit.undo"), true);
  assert.deepEqual([estado().activeLayer, estado().canRedo], [base, true]);
  voltarPasso(motor, "edit.redo");
  assert.equal(estado().activeLayer, base);
  // Com duas escolhidas, as duas continuam
  motor.executar("layer.select", { layer: copia });
  motor.executar("layer.select", { layer: base, mode: "toggle" });
  voltarPasso(motor, "edit.undo");
  assert.deepEqual([estado().activeLayer, estado().layers.every((c) => c.selected)], [base, true]);
  // A camada apagada volta escolhida
  motor.executar("layer.select", { layer: copia });
  motor.executar("layer.delete");
  voltarPasso(motor, "edit.undo");
  assert.equal(estado().activeLayer, copia);
});

test("a imagem colocada cabe inteira e centralizada, num passo só", () => {
  abrir();
  const foto = motor.bytes("gravar", "jpg", 90); // 256 × 256, sem transparência
  for (const [width, height, area] of [[1000, 600, [200, 0, 600, 600]], [60, 100, [0, 20, 60, 60]], [256, 256, [0, 0, 256, 256]]]) {
    abrir();
    motor.executar("image.imageSize", { width, height });
    const passos = estado().history.length;
    motor.json("colocar", "b.jpg", foto);
    const { layers, activeLayer, history } = estado();
    assert.deepEqual(layers.find((c) => c.id === activeLayer).bounds, area);
    assert.equal(history.length, passos + 1);
  }
});
