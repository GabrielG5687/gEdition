/**
 * Contas da área de edição: guias, redimensionar, girar, recortar e desenhar.
 * Tudo em pixels do slide, sem tela.
 */
import {
  DEFAULT_PAD,
  bbox,
  emptyText,
  plainText,
  shapeEl,
  themeOf,
  uid,
} from "./model.js";
import { SHAPE_BY_ID } from "./shapes.js";

const MIN = 8;
const rad = (deg) => (deg * Math.PI) / 180;
export const rotatePoint = (x, y, deg) => {
  const c = Math.cos(rad(deg));
  const s = Math.sin(rad(deg));
  return [x * c - y * s, x * s + y * c];
};
export const turn = (deg) => ((deg % 360) + 360) % 360;

/** Escreve o contorno (só M, L, C e Z) em outro tamanho. */
export function scalePath(d, kx, ky) {
  let odd = false;
  return d.replace(/-?\d+(?:\.\d+)?/g, (n) => {
    odd = !odd;
    return String(Math.round(n * (odd ? kx : ky) * 100) / 100 + 0);
  });
}

/** Aproxima a caixa das bordas e do centro do slide e dos outros objetos. */
export function snapBox(box, others, size, reach) {
  const xs = [0, size.w / 2, size.w];
  const ys = [0, size.h / 2, size.h];
  for (const b of others) {
    xs.push(b.x, b.x + b.w / 2, b.x + b.w);
    ys.push(b.y, b.y + b.h / 2, b.y + b.h);
  }
  const best = (values, targets) => {
    let found = null;
    for (const v of values)
      for (const at of targets) {
        const d = at - v;
        if (Math.abs(d) <= reach && (!found || Math.abs(d) < Math.abs(found.d)))
          found = { d, at };
      }
    return found;
  };
  const x = best([box.x, box.x + box.w / 2, box.x + box.w], xs);
  const y = best([box.y, box.y + box.h / 2, box.y + box.h], ys);
  return {
    dx: x?.d ?? 0,
    dy: y?.d ?? 0,
    lines: [
      ...(x ? [{ axis: "v", at: x.at }] : []),
      ...(y ? [{ axis: "h", at: y.at }] : []),
    ],
  };
}

/** Nova caixa ao puxar uma alça (hx, hy: -1, 0 ou 1). O lado oposto não sai do lugar, mesmo girado. */
export function resizeBox(el, hx, hy, dx, dy, keepRatio) {
  const rot = el.rot || 0;
  const [lx, ly] = rotatePoint(dx, dy, -rot);
  let w = Math.max(MIN, el.w + hx * lx);
  let h = Math.max(MIN, el.h + hy * ly);
  if (keepRatio && hx && hy && el.w && el.h) {
    const k = Math.max(w / el.w, h / el.h);
    w = el.w * k;
    h = el.h * k;
  }
  const [ax, ay] = rotatePoint((-hx * el.w) / 2, (-hy * el.h) / 2, rot);
  const [bx, by] = rotatePoint((-hx * w) / 2, (-hy * h) / 2, rot);
  const cx = el.x + el.w / 2 + ax - bx;
  const cy = el.y + el.h / 2 + ay - by;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

/** Giro com o ponteiro em (x, y). step: de 15 em 15 graus; senão gruda nos ângulos retos. */
export function rotationAt(el, x, y, step) {
  let a =
    (Math.atan2(y - (el.y + el.h / 2), x - (el.x + el.w / 2)) * 180) / Math.PI +
    90;
  if (step) a = Math.round(a / 15) * 15;
  else {
    const right = Math.round(a / 90) * 90;
    if (Math.abs(right - a) < 3) a = right;
  }
  return (Math.round(turn(a) * 10) / 10) % 360;
}

/** Ponta da linha a partir da outra, em ângulos de 45°. */
export function straightEnd(fx, fy, x, y) {
  const a =
    Math.round(Math.atan2(y - fy, x - fx) / (Math.PI / 4)) * (Math.PI / 4);
  const len = Math.hypot(x - fx, y - fy);
  return [fx + Math.cos(a) * len, fy + Math.sin(a) * len];
}

/** Objetos inteiros dentro do retângulo de seleção. */
export const elementsInside = (elements, r) =>
  elements
    .filter((el) => {
      const b = bbox(el);
      return (
        b.x >= r.x &&
        b.y >= r.y &&
        b.x + b.w <= r.x + r.w &&
        b.y + b.h <= r.y + r.h
      );
    })
    .map((el) => el.id);

/**
 * Recorte da imagem (cima, direita, baixo, esquerda, de 0 a 1). A caixa encolhe junto,
 * para o que sobra continuar do mesmo tamanho e no mesmo lugar.
 */
export function cropImage(el, next) {
  const old = el.crop || [0, 0, 0, 0];
  const crop = next.map((n) => Math.min(0.95, Math.max(0, n || 0)));
  // Pelo menos 5% da imagem continua aparecendo
  if (crop[0] + crop[2] > 0.95) crop[2] = 0.95 - crop[0];
  if (crop[1] + crop[3] > 0.95) crop[3] = 0.95 - crop[1];
  const fullW = el.w / (1 - old[1] - old[3]);
  const fullH = el.h / (1 - old[0] - old[2]);
  const w = fullW * (1 - crop[1] - crop[3]);
  const h = fullH * (1 - crop[0] - crop[2]);
  // Quanto o centro anda dentro da imagem, e depois no slide (inversão e giro)
  const mx =
    ((crop[3] - crop[1] - (old[3] - old[1])) / 2) * fullW * (el.flipH ? -1 : 1);
  const my =
    ((crop[0] - crop[2] - (old[0] - old[2])) / 2) * fullH * (el.flipV ? -1 : 1);
  const [dx, dy] = rotatePoint(mx, my, el.rot || 0);
  return {
    crop: crop.some(Boolean) ? crop : null,
    x: el.x + el.w / 2 + dx - w / 2,
    y: el.y + el.h / 2 + dy - h / 2,
    w,
    h,
  };
}

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map(
    (i) => parseInt(hex.slice(i, i + 2), 16) / 255
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/**
 * Objeto da ferramenta escolhida. area: { x, y, w, h } ou { x1, y1, x2, y2 };
 * só o ponto { x, y } usa o tamanho padrão.
 */
export function drawnElement(tool, area, themeId) {
  const theme = themeOf(themeId);
  if (tool === "line" || tool === "arrow") {
    const { x1, y1, x2, y2 } =
      area.x2 != null
        ? area
        : { x1: area.x, y1: area.y, x2: area.x + 160, y2: area.y };
    return {
      id: uid(),
      type: "line",
      x1,
      y1,
      x2,
      y2,
      stroke: theme.title,
      strokeWidth: 2,
      dash: "solid",
      arrowStart: false,
      arrowEnd: tool === "arrow",
    };
  }
  if (tool === "text") {
    const box = area.w > MIN ? area : { x: area.x, y: area.y, w: 320, h: 40 };
    return shapeEl({
      ...box,
      h: Math.max(box.h, 30),
      text: emptyText(),
      autoHeight: true,
    });
  }
  const fill = theme.accent[0];
  return shapeEl({
    ...(area.w > 4 && area.h > 4
      ? area
      : { x: area.x - 75, y: area.y - 75, w: 150, h: 150 }),
    shape: tool.slice("shape:".length),
    fill,
    valign: "middle",
    text: {
      type: "doc",
      content: [{ type: "paragraph", attrs: { textAlign: "center" } }],
    },
    font: { color: luminance(fill) < 0.55 ? "#ffffff" : "#000000" },
  });
}

/** Altura que a caixa precisa para o texto caber, ou null se já cabe ou se ela não cresce. */
export function grownHeight(el, textHeight) {
  if (!el.autoHeight && (el.fill || el.stroke)) return null;
  const pad = el.pad || DEFAULT_PAD;
  const need = textHeight + pad[0] + pad[2];
  return need > el.h + 0.5 ? need : null;
}

/** Caixa de texto sem nada dentro e sem desenho: some ao sair dela. */
export const isLeftover = (el) =>
  el?.type === "shape" &&
  !el.ph &&
  !el.fill &&
  !el.stroke &&
  !plainText(el.text).trim();

const PLACEHOLDER = { title: "Título", subtitle: "Subtítulo", body: "Texto" };
const excerpt = (value) => {
  const text = value.replace(/\s+/g, " ").trim();
  return text.length > 80 ? `${text.slice(0, 80)}…` : text;
};
/** Nome do objeto para o leitor de tela. */
export function elementName(el) {
  if (el.type === "line")
    return el.arrowEnd || el.arrowStart ? "Seta" : "Linha";
  if (el.type === "image")
    return el.alt
      ? `Imagem: ${excerpt(el.alt)}`
      : "Imagem sem texto alternativo";
  if (el.type === "locked") return `${el.label || "Objeto"}, não editável`;
  const drawn = el.fill || el.stroke;
  const kind =
    PLACEHOLDER[el.ph] ||
    (el.geom ? "Forma livre" : drawn ? SHAPE_BY_ID[el.shape]?.label : null) ||
    "Caixa de texto";
  const text = excerpt(plainText(el.text));
  return text ? `${kind}: ${text}` : `${kind}, vazio`;
}
/** Título do slide, ou o primeiro texto que houver. */
export function slideName(slide) {
  const texts = slide.elements.filter(
    (el) => el.type === "shape" && plainText(el.text).trim()
  );
  const main = texts.find((el) => el.ph === "title") || texts[0];
  return main ? excerpt(plainText(main.text)) : "";
}

/** Onde fica o cursor quando outra pessoa muda o texto do campo. */
export function mapCaret(before, after, pos) {
  const max = Math.min(before.length, after.length);
  let start = 0;
  while (start < max && before[start] === after[start]) start += 1;
  if (pos <= start) return pos;
  let end = 0;
  while (
    end < max - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  )
    end += 1;
  return pos >= before.length - end
    ? pos + after.length - before.length
    : start;
}
