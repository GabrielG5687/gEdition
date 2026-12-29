import test from "node:test";
import assert from "node:assert/strict";
import { shapeEl, textDoc } from "./model.js";
import {
  deckText,
  formatClock,
  showKey,
  shownSlides,
  startShow,
  stepShow,
} from "./slidesShow.logic.js";

const slide = (id, extra = {}) => ({
  id,
  notes: "",
  hidden: false,
  elements: [],
  ...extra,
});
const deckOf = (...slides) => ({ slides });
const run = (state, ...steps) => steps.reduce(stepShow, state);

test("slides pulados não aparecem, nem quando a apresentação começa neles", () => {
  const deck = deckOf(
    slide("a", { hidden: true }),
    slide("b"),
    slide("c", { hidden: true }),
    slide("d"),
    slide("e", { hidden: true })
  );
  assert.deepEqual(
    shownSlides(deck).map((s) => s.id),
    ["b", "d"]
  );
  assert.equal(startShow(deck).at, 0);
  assert.equal(startShow(deck, "a").at, 0);
  assert.equal(startShow(deck, "c").at, 1);
  assert.equal(startShow(deck, "d").at, 1);
  assert.equal(startShow(deck, "e").at, 1);
  assert.equal(startShow(deckOf(slide("x", { hidden: true }))).total, 0);
});

test("avança com transição, volta sem, e termina numa tela de fim", () => {
  const start = startShow(deckOf(slide("a"), slide("b"), slide("c")));
  const second = run(start, "next");
  assert.deepEqual([second.at, second.from, second.animate], [1, 0, true]);
  const back = run(second, "prev");
  assert.deepEqual([back.at, back.from, back.animate], [0, null, false]);
  assert.equal(run(start, "prev"), start);
  const end = run(start, "last", "next");
  assert.equal(end.ended, true);
  assert.equal(run(end, "next"), end);
  assert.deepEqual([run(end, "prev").at, run(end, "prev").ended], [2, false]);
  assert.deepEqual([run(end, "first").at, run(end, "first").ended], [0, false]);
});

test("tela preta: a próxima ação só traz o slide de volta", () => {
  const start = startShow(deckOf(slide("a"), slide("b")));
  const dark = run(start, "blank");
  assert.equal(dark.blank, true);
  assert.deepEqual(run(dark, "next"), start);
  assert.deepEqual(run(dark, "blank"), start);
});

test("teclas do teclado e do controle de apresentação", () => {
  assert.equal(showKey("PageDown"), "next");
  assert.equal(showKey("PageUp"), "prev");
  assert.equal(showKey("B"), "blank");
  assert.equal(showKey("Escape"), "close");
  assert.equal(showKey("x"), null);
  assert.equal(showKey("constructor"), null);
});

test("cronômetro", () => {
  assert.equal(formatClock(0), "00:00");
  assert.equal(formatClock(767_900), "12:47");
  assert.equal(formatClock(3_725_000), "1:02:05");
  assert.equal(formatClock(-5), "00:00");
});

test("texto com notas, sem os slides pulados", () => {
  const box = (text, extra) => shapeEl({ text: textDoc(text), ...extra });
  const text = deckText(
    deckOf(
      slide("a", {
        elements: [box("Resultados", { ph: "title" }), box(["um", "dois"])],
        notes: "Agradecer\nàs equipes",
      }),
      slide("b", { hidden: true, elements: [box("Segredo")] }),
      slide("c", { elements: [{ type: "locked", label: "Tabela" }] })
    )
  );
  assert.match(text, /^Slide 1: Resultados\r\n/);
  assert.match(text, /um\r\ndois/);
  assert.match(text, /Notas do apresentador:\r\n\r\nAgradecer\r\nàs equipes/);
  assert.match(text, /Slide 2\r\n\r\n\[Tabela\]/);
  assert.doesNotMatch(text, /Segredo/);
});
