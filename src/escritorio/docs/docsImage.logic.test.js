import test from "node:test";
import assert from "node:assert/strict";
import {
  borderOf,
  changeBorder,
  alignImage,
  changeMode,
  imageAlign,
  layoutMode,
  moveImage,
  applyAdjust,
  dragCrop,
  handleCursor,
  imageStyle,
  isPickableImage,
  joinCommentIds,
  normLayout,
  normRotation,
  resizeImage,
  rotatedBounds,
  sizeAfterCrop,
  snapRotation,
  splitCommentIds,
} from "./docsImage.logic.js";

test("canto mantém a proporção e respeita os limites", () => {
  const base = { handle: "se", width: 200, height: 100 };
  const r = resizeImage({ ...base, dx: 100, dy: 50 });
  assert.deepEqual(r, { width: 300, height: 150 });
  assert.equal(
    resizeImage({ ...base, dx: 900, dy: 450, maxWidth: 400 }).width,
    400
  );
  const small = resizeImage({ ...base, dx: -900, dy: -900 });
  assert.equal(small.height, 24);
  assert.equal(small.width, 48);
});

test("lado estica só uma direção; alça oposta inverte o movimento", () => {
  assert.deepEqual(
    resizeImage({ handle: "w", width: 200, height: 100, dx: -50, dy: 30 }),
    { width: 250, height: 100 }
  );
  assert.deepEqual(
    resizeImage({ handle: "s", width: 200, height: 100, dx: 10, dy: 30 }),
    { width: 200, height: 130 }
  );
});

test("com a imagem girada 90°, a alça da direita aponta para baixo", () => {
  assert.deepEqual(
    resizeImage({
      handle: "e",
      width: 200,
      height: 100,
      dx: 0,
      dy: 40,
      angle: 90,
    }),
    { width: 240, height: 100 }
  );
  assert.equal(handleCursor("e", 0), "ew-resize");
  assert.equal(handleCursor("e", 90), "ns-resize");
});

test("giro: normaliza, aproxima e calcula o espaço ocupado", () => {
  assert.equal(normRotation(-90), 270);
  assert.equal(normRotation(360), 0);
  assert.equal(snapRotation(88), 90);
  assert.equal(snapRotation(70), 70);
  assert.equal(snapRotation(70, 15), 75);
  assert.equal(snapRotation(358), 0);
  const b = rotatedBounds(200, 100, 90);
  assert.equal(Math.round(b.width), 100);
  assert.equal(Math.round(b.height), 200);
});

test("estilo e layout só guardam o que foge do padrão", () => {
  assert.equal(imageStyle({}), "");
  assert.equal(normLayout("left"), null);
  assert.equal(normLayout("qualquer"), null);
  assert.equal(
    imageStyle({ width: "200px", height: "50px" }),
    "width: 200px; aspect-ratio: 200 / 50"
  );
  assert.match(
    imageStyle({ rotation: 90, layout: "wrap-right" }),
    /rotate\(90deg\); float: right/
  );
});

test("ajustes neutros não mudam os pixels; saturação zero vira cinza", () => {
  const px = () => [200, 100, 50, 128];
  assert.deepEqual(
    applyAdjust(px(), { brightness: 100, contrast: 100, saturation: 100 }).map(
      Math.round
    ),
    px()
  );
  const [r, g, b, a] = applyAdjust(px(), {
    brightness: 100,
    contrast: 100,
    saturation: 0,
  });
  assert.ok(Math.abs(r - g) < 0.01 && Math.abs(g - b) < 0.01);
  assert.equal(a, 128);
});

test("recorte não sai da imagem e o tamanho acompanha", () => {
  const full = { x: 0, y: 0, w: 1, h: 1 };
  assert.deepEqual(dragCrop(full, "nw", 0.25, 0.5), {
    x: 0.25,
    y: 0.5,
    w: 0.75,
    h: 0.5,
  });
  const half = { x: 0.5, y: 0.5, w: 0.5, h: 0.5 };
  assert.deepEqual(dragCrop(half, "move", 9, -9), {
    x: 0.5,
    y: 0,
    w: 0.5,
    h: 0.5,
  });
  assert.deepEqual(sizeAfterCrop({ width: "400px", height: null }, half), {
    width: "200px",
    height: null,
  });
  assert.equal(sizeAfterCrop({ width: "50%" }, half).width, "25%");
});

test("comentários da imagem e filtro de arquivos do Drive", () => {
  assert.deepEqual(splitCommentIds("a  b"), ["a", "b"]);
  assert.equal(joinCommentIds(["a", "a", "b"]), "a b");
  assert.equal(joinCommentIds([]), null);
  assert.equal(isPickableImage({ type: "file", name: "Foto.JPG" }), true);
  assert.equal(isPickableImage({ type: "file", name: "a.pdf" }), false);
  assert.equal(isPickableImage({ type: "folder", name: "a.png" }), false);
});

test("ajuste de texto: trocar de modo mantém a imagem perto de onde estava", () => {
  assert.equal(layoutMode(null), "inline");
  assert.equal(layoutMode("center"), "inline");
  assert.equal(layoutMode("wrap-right"), "wrap");
  const right = { layout: "right" };
  assert.deepEqual(changeMode(right, "break", 200, 600), {
    layout: "break",
    x: 400,
    y: null,
  });
  assert.equal(changeMode(right, "wrap", 200, 600).layout, "wrap-right");
  const front = { layout: "front", x: 200, y: -30 };
  assert.deepEqual(changeMode({ ...front, y: 40 }, "wrap", 200, 600), {
    layout: "wrap",
    x: 200,
    y: 40,
  });
  assert.deepEqual(changeMode(front, "behind", 200, 600), {
    layout: "behind",
    x: 200,
    y: -30,
  });
  assert.deepEqual(changeMode(front, "inline", 200, 600), {
    layout: "center",
    x: null,
    y: null,
  });
  assert.deepEqual(changeMode({ layout: null }, "inline", 600, 600), {
    layout: null,
    x: null,
    y: null,
  });
});

test("alinhar e mover respeitam o ajuste e a área do texto", () => {
  assert.deepEqual(alignImage({ layout: "front" }, "center", 200, 600), {
    x: 200,
  });
  assert.deepEqual(alignImage({ layout: "wrap-left" }, "right", 200, 600), {
    layout: "wrap-right",
    x: null,
  });
  assert.deepEqual(alignImage({ layout: "wrap-left" }, "center", 200, 600), {
    layout: "wrap",
    x: 200,
  });
  assert.equal(imageAlign({ layout: "wrap", x: 200 }, 200, 600), "center");
  assert.deepEqual(alignImage({ layout: "right" }, "left", 200, 600), {
    layout: null,
  });
  assert.equal(imageAlign({ layout: "front", x: 77 }, 200, 600), null);
  assert.equal(imageAlign({ layout: "wrap-right" }, 200, 600), "right");
  const area = { maxX: 400, minY: -50, maxY: 900 };
  assert.deepEqual(moveImage({ x: 10, y: 0 }, 999, -999, area), {
    x: 400,
    y: -50,
  });
  assert.deepEqual(moveImage({ x: 10, y: 5 }, -99, 5, area), {
    x: null,
    y: 10,
  });
});

test("borda: começa em 1 pt, muda por partes e não aceita valor inválido", () => {
  const first = changeBorder({}, { color: "#ff0000" });
  assert.deepEqual(first, {
    borderWidth: 1,
    borderColor: "#ff0000",
    borderStyle: "solid",
  });
  const dashed = changeBorder(first, { style: "dashed" });
  assert.deepEqual(borderOf(dashed), {
    width: 1,
    color: "#ff0000",
    style: "dashed",
  });
  assert.equal(borderOf(changeBorder(dashed, null)), null);
  assert.equal(
    borderOf({ borderWidth: 2, borderColor: "red; x: y" }).color,
    "#000000"
  );
  assert.match(
    imageStyle({ borderWidth: 2, borderStyle: "dotted" }),
    /outline: 2pt dotted #000000; outline-offset: -1pt/
  );
});
