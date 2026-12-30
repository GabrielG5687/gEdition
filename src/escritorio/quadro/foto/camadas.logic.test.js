import test from "node:test";
import assert from "node:assert/strict";
import { sobraCamada, temCamadas } from "./camadas.logic.js";

const camada = (props) => ({ kind: "Pixel", hasMask: false, opacity: 1, blend: "Normal", selected: false, ...props });

test("só guarda camadas quando há mais do que uma imagem simples", () => {
  assert.equal(temCamadas([]), false);
  assert.equal(temCamadas([camada()]), false);
  assert.equal(temCamadas([camada({ kind: "Type" })]), true);
  assert.equal(temCamadas([camada(), camada()]), true);
});

test("a única camada, ou todas as escolhidas, não podem ser excluídas", () => {
  const escolhida = camada({ selected: true });
  assert.equal(sobraCamada([escolhida]), false);
  assert.equal(sobraCamada([escolhida, escolhida]), false);
  assert.equal(sobraCamada([escolhida, camada()]), true);
  assert.equal(sobraCamada([camada({ kind: "Group", children: [escolhida] })]), false);
  assert.equal(sobraCamada([camada({ kind: "Group", children: [escolhida, camada()] })]), true);
});
