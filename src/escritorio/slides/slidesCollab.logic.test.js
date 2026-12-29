import test from "node:test";
import assert from "node:assert/strict";
import * as Y from "yjs";
import { updateYFragment, ySyncPluginKey } from "y-prosemirror";
import { LAYOUTS, THEMES, plainText, shapeEl, textDoc } from "./model.js";
import { slideTextSchema } from "./textkit.js";
import { buildSlidesPayload, readSlidesContent } from "./slidesDocument.logic.js";
import { applyOperation } from "./slidesOperations.logic.js";
import { SlidesTooLargeError, createSharedDeck } from "./slidesCollab.logic.js";
import { arrange, isOrderKey, keyBetween } from "./slidesOrder.logic.js";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const clone = (v) => JSON.parse(JSON.stringify(v));
/** Sorteio repetível: uma falha sempre se repete com a mesma semente. */
const dice = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const FILE = {
  schemaVersion: 4,
  media: { foto: PNG },
  slides: [
    {
      id: "s1",
      notes: "nota",
      elements: [
        shapeEl({ id: "a", text: textDoc("um dois"), font: { size: 20 }, fill: "#111111" }),
        shapeEl({ id: "b", x: 200 }),
        { id: "f", type: "image", media: "foto", w: 10, h: 10 },
      ],
    },
    { id: "s2" },
    { id: "s3" },
  ],
};

/** Uma sala com n pessoas. As alterações só chegam aos outros em sync(). */
function room(n, { file = FILE, random = Math.random } = {}) {
  const docs = Array.from({ length: n }, () => new Y.Doc());
  const sent = [];
  docs.forEach((doc, from) =>
    doc.on("update", (update, origin) => origin !== "rede" && sent.push({ from, update }))
  );
  const people = docs.map((ydoc) => {
    const seen = [];
    const shared = createSharedDeck({
      ydoc,
      base: readSlidesContent(clone(file)).pres,
      schema: slideTextSchema(),
      onDeck: (deck, info) => seen.push(info),
      random,
    });
    const run = (type, op = {}, options) => {
      const out = applyOperation(shared.current(), { type, ...op });
      shared.write(out.pres, { slideId: out.slideId, ...options });
      return out;
    };
    /** Digita como o TipTap faz: direto no texto compartilhado. */
    const type = (slideId, id, text) => {
      const fragment = shared.textOf(slideId, id);
      ydoc.transact(
        () =>
          updateYFragment(ydoc, fragment, slideTextSchema().nodeFromJSON(textDoc(text)), {
            mapping: new Map(),
            isOMark: new Map(),
          }),
        ySyncPluginKey
      );
    };
    const el = (id, slide = 0) => shared.current().slides[slide].elements.find((e) => e.id === id);
    return { ydoc, shared, run, type, el, seen, deck: () => shared.current() };
  });
  const sync = () => {
    while (sent.length) {
      const { from, update } = sent.shift();
      docs.forEach((doc, i) => i !== from && Y.applyUpdate(doc, update, "rede"));
    }
  };
  people[0].shared.seed();
  sync();
  people.forEach((p) => p.shared.open());
  return { people, sync, sent };
}
const ids = (list) => list.map((x) => x.id).join(" ");
const allEqual = (people) => people.forEach((p) => assert.deepEqual(p.deck(), people[0].deck()));
/** O que está na memória é o mesmo que uma leitura feita do zero. */
const freshRead = ({ ydoc }, file = FILE) => {
  const copy = new Y.Doc();
  Y.applyUpdate(copy, Y.encodeStateAsUpdate(ydoc));
  const shared = createSharedDeck({
    ydoc: copy, base: readSlidesContent(clone(file)).pres, schema: slideTextSchema(),
  });
  return shared.open();
};

test("chaves de ordem: sempre cabe mais um, e só muda quem precisa", () => {
  let [low, high] = [null, null];
  for (let i = 0; i < 300; i++) {
    const key = keyBetween(low, high);
    assert.ok(isOrderKey(key) && (!low || low < key) && (!high || key < high), `${low} ${key} ${high}`);
    if (i % 3) high = key;
    else low = key;
  }
  const keys = arrange(Array(1000).fill(null));
  assert.ok(keys.every((k, i) => !i || keys[i - 1] < k) && keys.at(-1).length < 20);
  const moved = [keys[5], ...keys.slice(0, 5), ...keys.slice(6)];
  const next = arrange(moved);
  assert.equal(next.filter((k, i) => k !== moved[i]).length, 1);
  const repeated = arrange(["V", "V", "V", "W"], Math.random);
  assert.ok(repeated.every((k, i) => !i || repeated[i - 1] < k), repeated.join());
});

test("quem entra vê o mesmo conteúdo do arquivo, sem as imagens passarem pela sala", () => {
  const { people } = room(3);
  allEqual(people);
  assert.deepEqual(people[1].deck(), readSlidesContent(clone(FILE)).pres);
  assert.equal(people[0].ydoc.getMap("media").size, 0);
});

test("mover um slide enquanto outra pessoa escreve nele não perde nada", () => {
  const { people: [ana, bia], sync } = room(2);
  ana.run("moveSlides", { slideIds: ["s1"], index: 2 });
  bia.type("s1", "a", "um dois três");
  bia.run("patch", { slideId: "s1", ids: ["a"], patch: { fill: "#222222" } });
  sync();
  allEqual([ana, bia]);
  assert.equal(ids(ana.deck().slides), "s2 s3 s1");
  assert.equal(plainText(ana.el("a", 2).text), "um dois três");
  assert.equal(ana.el("a", 2).fill, "#222222");
});

test("mesma caixa: os dois textos ficam; mesmo objeto: posição e cor não brigam", () => {
  const { people: [ana, bia], sync } = room(2);
  ana.type("s1", "a", "zero um dois");
  bia.type("s1", "a", "um dois três");
  ana.type("s1", "b", "A");
  bia.type("s1", "b", "B");
  ana.run("move", { slideId: "s1", ids: ["a"], dx: 40 });
  bia.run("patch", { slideId: "s1", ids: ["a"], patch: (e) => ({ font: { ...e.font, color: "#ff0000" } }) });
  ana.run("patch", { slideId: "s1", ids: ["a"], patch: (e) => ({ font: { ...e.font, size: 30 } }) });
  sync();
  allEqual([ana, bia]);
  assert.equal(plainText(ana.el("a").text), "zero um dois três");
  assert.match(plainText(ana.el("b").text), /A[\s\S]*B|B[\s\S]*A/);
  assert.deepEqual([ana.el("a").x, ana.el("a").font], [40, { size: 30, color: "#ff0000" }]);
});

test("notas digitadas ao mesmo tempo se juntam", () => {
  const { people: [ana, bia], sync } = room(2);
  ana.run("slideProps", { slideIds: ["s1"], props: { notes: "primeira nota" } });
  bia.run("slideProps", { slideIds: ["s1"], props: { notes: "nota 😀 final" } });
  sync();
  allEqual([ana, bia]);
  assert.equal(ana.deck().slides[0].notes, "primeira nota 😀 final");
});

test("cada pessoa desfaz só o que fez", () => {
  const { people: [ana, bia], sync } = room(2);
  ana.run("patch", { slideId: "s1", ids: ["a"], patch: { fill: "#aaaaaa" } });
  sync();
  bia.run("patch", { slideId: "s1", ids: ["b"], patch: { fill: "#bbbbbb" } });
  bia.type("s1", "a", "um dois da bia");
  sync();
  assert.deepEqual(ana.shared.travel("undo"), { slideId: "s1" });
  sync();
  allEqual([ana, bia]);
  assert.deepEqual([ana.el("a").fill, ana.el("b").fill], ["#111111", "#bbbbbb"]);
  assert.equal(plainText(ana.el("a").text), "um dois da bia");
  assert.equal(ana.shared.travel("undo"), null);
  ana.shared.travel("redo");
  assert.equal(ana.el("a").fill, "#aaaaaa");
});

test("desfazer não passa por cima do que outra pessoa fez depois no mesmo lugar", () => {
  const { people: [ana, bia], sync } = room(2);
  const paint = (who, fill) => who.run("patch", { slideId: "s1", ids: ["a"], patch: { fill } });
  paint(ana, "#aaaaaa");
  sync();
  paint(bia, "#bbbbbb");
  sync();
  ana.shared.travel("undo");
  sync();
  allEqual([ana, bia]);
  assert.equal(ana.el("a").fill, "#bbbbbb");
});

test("desfazer o meu texto não apaga o que o colega escreveu na mesma frase", () => {
  const box = { ...shapeEl({ x: 0, y: 0, w: 200, h: 50, text: textDoc("") }), id: "vazia" };
  const { people, sync } = room(2);
  const [a, b] = people;
  const slideId = a.deck().slides[0].id;
  a.run("addElements", { slideId, elements: [box] });
  sync();
  const id = a.deck().slides[0].elements.at(-1).id;
  a.shared.endGroup();
  a.type(slideId, id, "Bom dia");
  sync();
  b.type(slideId, id, "Bom dia equipe");
  sync();
  a.shared.travel("undo");
  sync();
  assert.equal(plainText(b.el(id).text).trim(), "equipe");
  a.shared.travel("redo");
  sync();
  assert.match(plainText(b.el(id).text), /Bom dia/);
  assert.match(plainText(b.el(id).text), /equipe/);
  allEqual(people);
});

test("excluir e desfazer traz de volta também o que a outra pessoa digitou", () => {
  const { people: [ana, bia], sync } = room(2);
  ana.run("remove", { slideId: "s1", ids: ["a"] });
  bia.type("s1", "a", "um dois e mais");
  sync();
  assert.equal(bia.el("a"), undefined);
  ana.shared.travel("undo");
  ana.run("removeSlides", { slideIds: ["s1"] });
  sync();
  assert.equal(ids(bia.deck().slides), "s2 s3");
  ana.shared.travel("undo");
  sync();
  allEqual([ana, bia]);
  assert.equal(ids(bia.deck().slides), "s1 s2 s3");
  assert.equal(plainText(bia.el("a").text), "um dois e mais");
  assert.equal(ids(bia.deck().slides[0].elements), "a b f");
});

test("desfazer a criação de um slide e refazer devolve o que os outros puseram nele", () => {
  const { people: [ana, bia], sync } = room(2);
  const { slideId } = ana.run("addSlide", { after: "s1", layout: "titleOnly" });
  sync();
  const title = bia.deck().slides[1].elements[0].id;
  bia.type(slideId, title, "Título da bia");
  sync();
  ana.shared.travel("undo");
  assert.equal(ana.deck().slides.length, 3);
  ana.shared.travel("redo");
  sync();
  allEqual([ana, bia]);
  assert.equal(plainText(ana.deck().slides[1].elements[0].text), "Título da bia");
});

test("cada um exclui slides diferentes ao mesmo tempo: sempre sobra um", () => {
  const { people: [ana, bia], sync } = room(2);
  ana.run("removeSlides", { slideIds: ["s1", "s2"] });
  bia.run("removeSlides", { slideIds: ["s3"] });
  sync();
  allEqual([ana, bia]);
  assert.equal(ids(ana.deck().slides), "s1");
  ana.run("slideProps", { slideIds: ["s1"], props: { bg: "#123456" } });
  ana.run("addSlide", { after: "s1" });
  sync();
  allEqual([ana, bia]);
  assert.deepEqual([bia.deck().slides.length, bia.deck().slides[0].bg], [2, "#123456"]);
});

test("passos de desfazer: caixas separadas (C6) e ações seguidas juntas", () => {
  const { people: [ana] } = room(1);
  ana.type("s1", "a", "um dois 3");
  ana.type("s1", "a", "um dois 34");
  ana.shared.endGroup();
  ana.type("s1", "b", "outra caixa");
  ana.shared.travel("undo");
  assert.equal(ana.el("b").text, null);
  assert.equal(plainText(ana.el("a").text), "um dois 34");
  ana.shared.travel("undo");
  assert.equal(plainText(ana.el("a").text), "um dois");
  for (let i = 0; i < 5; i++)
    ana.run("move", { slideId: "s1", ids: ["b"], dx: 1 }, { group: "setas" });
  ana.run("move", { slideId: "s1", ids: ["b"], dx: 100 });
  ana.shared.travel("undo");
  assert.equal(ana.el("b").x, 205);
  ana.shared.travel("undo");
  assert.equal(ana.el("b").x, 200);
  assert.equal(ana.shared.canUndo(), false);
});

test("imagem nova vai num envio próprio, antes do objeto, e desfazer funciona", () => {
  const { people: [ana, bia], sync, sent } = room(2);
  const big = (c) => `data:image/png;base64,${c.repeat(5 * 1024 * 1024)}`;
  const image = (media) => ({ type: "image", media, w: 5, h: 5 });
  ana.run("addElements", { slideId: "s2", elements: [image("x1"), image("x2")], media: { x1: big("A"), x2: big("B") } });
  assert.ok(sent.every(({ update }) => update.byteLength < 8 * 1024 * 1024));
  sync();
  allEqual([ana, bia]);
  assert.equal(bia.deck().media.x1.length, big("A").length);
  ana.shared.travel("undo");
  assert.equal(ana.deck().slides[1].elements.length, 0);
  assert.throws(
    () => ana.run("addElements", { slideId: "s2", elements: [image("y")], media: { y: big("A").repeat(1) + "A".repeat(4 * 1024 * 1024) } }),
    SlidesTooLargeError
  );
});

test("só o que mudou é refeito: miniaturas dos outros slides continuam iguais", () => {
  const { people: [ana, bia], sync } = room(2);
  const before = bia.deck();
  ana.run("move", { slideId: "s1", ids: ["a"], dx: 3 });
  sync();
  const after = bia.deck();
  assert.notEqual(after.slides[0], before.slides[0]);
  assert.equal(after.slides[1], before.slides[1]);
  assert.equal(after.slides[0].elements[1], before.slides[0].elements[1]);
  assert.equal(after.media, before.media);
  assert.deepEqual(bia.seen.map((i) => i.local), [false]);
});

test("conteúdo estranho vindo da sala não derruba o editor", () => {
  const { people: [ana, bia], sync } = room(2);
  ana.ydoc.transact(() => {
    const slides = ana.ydoc.getMap("slides");
    slides.set("ruim", 5);
    slides.set("vazio", new Y.Map());
    slides.set("__proto__", new Y.Map());
    const el = slides.get("s1").get("els").get("a");
    el.set("fill", "url(javascript:1)");
    el.set("pos", { a: 1 });
    el.set("x", NaN);
    slides.get("s1").get("els").set("z", new Y.Map([["type", "video"]]));
    ana.ydoc.getMap("meta").set("theme", { a: 1 });
    ana.ydoc.getMap("media").set("m", "https://a.com");
  }, "outro");
  sync();
  allEqual([ana, bia]);
  assert.deepEqual([bia.el("a").fill, bia.el("a").x, bia.deck().theme], [null, 0, "simples"]);
  bia.run("move", { slideId: "s1", ids: ["a"], dx: 7 });
  assert.equal(bia.el("a").x, 7);
  assert.equal(bia.deck().slides.length, 3);
});

test("rodadas aleatórias com três pessoas terminam iguais", () => {
  for (let seed = 1; seed <= 60; seed++) {
    const random = dice(seed);
    const any = (list) => list[Math.floor(random() * list.length)];
    const { people, sync } = room(3, { random });
    for (let step = 0; step < 60; step++) {
      const who = any(people);
      const deck = who.deck();
      const slide = any(deck.slides);
      const chosen = slide.elements.filter(() => random() < 0.5).map((e) => e.id);
      const at = { slideId: slide.id, ids: chosen };
      const actions = [
        () => who.run("addSlide", { after: slide.id, layout: any(LAYOUTS).id }),
        () => who.run("duplicateSlides", { slideIds: [slide.id] }),
        () => deck.slides.length > 1 && who.run("removeSlides", { slideIds: [slide.id] }),
        () => who.run("moveSlides", { slideIds: [slide.id], index: Math.floor(random() * 6) }),
        () => who.run("layout", { slideId: slide.id, layout: any(LAYOUTS).id }),
        () => who.run("theme", { theme: any(THEMES).id }),
        () => who.run("size", { size: any([{ w: 960, h: 540 }, { w: 960, h: 720 }]) }),
        () => who.run("slideProps", { slideIds: [slide.id], props: { notes: `n${step}`, hidden: random() < 0.5 } }),
        () => who.run("addElements", { slideId: slide.id, elements: [shapeEl({ text: textDoc(`t${step}`) })] }),
        () => who.run("remove", at),
        () => who.run("duplicate", at),
        () => who.run("move", { ...at, dx: step }),
        () => who.run("order", { ...at, to: any(["front", "back", "forward", "backward"]) }),
        () => who.run("patch", { ...at, patch: { fill: any(["#000000", null]), text: textDoc(`p${step}`) } }),
        () => {
          const box = slide.elements.find((e) => e.type === "shape");
          if (box) who.type(slide.id, box.id, `digitado ${step}`);
        },
        () => who.shared.travel("undo"),
        () => who.shared.travel("undo"),
        () => who.shared.travel("redo"),
      ];
      any(actions)();
      if (random() < 0.25) sync();
    }
    sync();
    allEqual(people);
    for (const p of people) assert.deepEqual(p.deck(), freshRead(p), `semente ${seed}`);
    assert.ok(people[0].deck().slides.length >= 1);
    const back = readSlidesContent(clone(buildSlidesPayload(people[0].deck())));
    assert.equal(back.readOnly, false, `semente ${seed}: ${JSON.stringify(back.notices)}`);
  }
});

test("fundo do modelo, recorte e forma livre valem para todos e vão no slide novo", () => {
  const file = clone(FILE);
  file.backdrops = { b1: [{ type: "shape", w: 960, h: 40, fill: "#00aa00" }] };
  Object.assign(file.slides[0], { backdrop: "b1" });
  file.slides[0].elements[2].crop = [0.1, 0, 0, 0.2];
  file.slides[0].elements[1].geom = [{ w: 10, h: 10, d: "M0 0 L10 10 Z", fill: true, stroke: true }];
  const { people, sync } = room(2, { file });
  const [ana, bia] = people;
  ana.shared.seed?.();
  sync();
  const { slideId } = ana.run("addSlide", { after: "s1", layout: "blank" });
  sync();
  allEqual(people);
  const made = bia.deck().slides.find((s) => s.id === slideId);
  assert.equal(made.backdrop, "b1");
  assert.equal(bia.deck().backdrops.b1.length, 1);
  assert.deepEqual(bia.el("f").crop, [0.1, 0, 0, 0.2]);
  assert.equal(bia.el("b").geom[0].d, "M0 0 L10 10 Z");
});
