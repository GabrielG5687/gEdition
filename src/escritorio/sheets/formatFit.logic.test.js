import test from "node:test";
import assert from "node:assert/strict";
import { NO_ROOM, displayValue, fitNumber } from "./format.js";

const fit = (v, max, fmt) =>
  fitNumber(v, displayValue(v, fmt), fmt, (text) => text.length <= max);

test("número comum perde só casas decimais, arredondando", () => {
  assert.equal(fit(11 / 3, 20), "3,66666666666667");
  assert.equal(fit(11 / 3, 7), "3,66667");
  assert.equal(fit(-11 / 3, 5), "-3,67");
  assert.equal(fit(1234.5678, 5), "1235");
  assert.equal(fit(2.0001, 3), "2");
});

test("o que não dá para encurtar sem enganar vira ####", () => {
  assert.equal(fit(1234567, 5), NO_ROOM);
  assert.equal(fit(1234567.89, 5), NO_ROOM);
  assert.equal(fit(0.0004, 4), NO_ROOM);
  assert.equal(fit(1.5e20, 4), NO_ROOM);
  assert.equal(fit(1250000, 9, '"R$" #,##0.00'), NO_ROOM);
  assert.equal(fit(45000, 6, "dd/mm/yyyy"), NO_ROOM);
  assert.equal(fit(45000, 10, "dd/mm/yyyy"), "15/03/2023");
});
