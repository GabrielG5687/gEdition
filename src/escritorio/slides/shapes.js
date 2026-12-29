// Formas: geometria (caminho SVG só com M, L, C e Z, para servir também ao ODP),
// nome do preset no PPTX (prstGeom) e tipo no ODP (draw:type).
const K = 0.5523; // aproximação de arco por curva de Bézier

const poly = (pts) => (w, h) => `M${pts.map(([x, y]) => `${(x * w).toFixed(2)} ${(y * h).toFixed(2)}`).join(' L')} Z`;

function ellipse(w, h) {
  const rx = w / 2; const ry = h / 2; const kx = rx * K; const ky = ry * K;
  return `M${rx} 0 C${rx + kx} 0 ${w} ${ry - ky} ${w} ${ry} C${w} ${ry + ky} ${rx + kx} ${h} ${rx} ${h} `
    + `C${rx - kx} ${h} 0 ${ry + ky} 0 ${ry} C0 ${ry - ky} ${rx - kx} 0 ${rx} 0 Z`;
}

function roundRect(w, h) {
  const r = Math.min(w, h) * 0.1667; const k = r * K;
  return `M${r} 0 L${w - r} 0 C${w - r + k} 0 ${w} ${r - k} ${w} ${r} L${w} ${h - r} C${w} ${h - r + k} ${w - r + k} ${h} ${w - r} ${h} `
    + `L${r} ${h} C${r - k} ${h} 0 ${h - r + k} 0 ${h - r} L0 ${r} C0 ${r - k} ${r - k} 0 ${r} 0 Z`;
}

function star(n, inner) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / n;
    const r = i % 2 ? inner : 0.5;
    pts.push([0.5 + r * Math.cos(a), 0.5 + r * Math.sin(a) * 1.05 + 0.03]);
  }
  return poly(pts);
}

const arrow = (dir) => (w, h) => {
  const m = Math.min(w, h) * 0.5;
  if (dir === 'right') return poly([[0, 0.25], [(w - m) / w, 0.25], [(w - m) / w, 0], [1, 0.5], [(w - m) / w, 1], [(w - m) / w, 0.75], [0, 0.75]])(w, h);
  if (dir === 'left') return poly([[1, 0.25], [m / w, 0.25], [m / w, 0], [0, 0.5], [m / w, 1], [m / w, 0.75], [1, 0.75]])(w, h);
  if (dir === 'down') return poly([[0.25, 0], [0.25, (h - m) / h], [0, (h - m) / h], [0.5, 1], [1, (h - m) / h], [0.75, (h - m) / h], [0.75, 0]])(w, h);
  return poly([[0.25, 1], [0.25, m / h], [0, m / h], [0.5, 0], [1, m / h], [0.75, m / h], [0.75, 1]])(w, h);
};

const cut = (fn) => (w, h) => { const c = Math.min(w, h); return fn(w, h, c); };

export const SHAPES = [
  { id: 'rect', label: 'Retângulo', prst: 'rect', odp: 'rectangle', path: poly([[0, 0], [1, 0], [1, 1], [0, 1]]) },
  { id: 'roundRect', label: 'Retângulo arredondado', prst: 'roundRect', odp: 'round-rectangle', path: roundRect },
  { id: 'ellipse', label: 'Elipse', prst: 'ellipse', odp: 'ellipse', path: ellipse },
  { id: 'triangle', label: 'Triângulo', prst: 'triangle', odp: 'isosceles-triangle', path: poly([[0.5, 0], [1, 1], [0, 1]]) },
  { id: 'rtTriangle', label: 'Triângulo retângulo', prst: 'rtTriangle', odp: 'right-triangle', path: poly([[0, 0], [1, 1], [0, 1]]) },
  { id: 'diamond', label: 'Losango', prst: 'diamond', odp: 'diamond', path: poly([[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]) },
  { id: 'parallelogram', label: 'Paralelogramo', prst: 'parallelogram', odp: 'parallelogram', path: cut((w, h, c) => poly([[c * 0.25 / w, 0], [1, 0], [1 - c * 0.25 / w, 1], [0, 1]])(w, h)) },
  { id: 'trapezoid', label: 'Trapézio', prst: 'trapezoid', odp: 'trapezoid', path: cut((w, h, c) => poly([[c * 0.25 / w, 0], [1 - c * 0.25 / w, 0], [1, 1], [0, 1]])(w, h)) },
  { id: 'pentagon', label: 'Pentágono', prst: 'pentagon', odp: 'pentagon', path: poly([[0.5, 0], [1, 0.38], [0.81, 1], [0.19, 1], [0, 0.38]]) },
  { id: 'hexagon', label: 'Hexágono', prst: 'hexagon', odp: 'hexagon', path: cut((w, h, c) => poly([[c * 0.25 / w, 0], [1 - c * 0.25 / w, 0], [1, 0.5], [1 - c * 0.25 / w, 1], [c * 0.25 / w, 1], [0, 0.5]])(w, h)) },
  { id: 'octagon', label: 'Octógono', prst: 'octagon', odp: 'octagon', path: cut((w, h, c) => { const a = (c * 0.29) / w; const b = (c * 0.29) / h; return poly([[a, 0], [1 - a, 0], [1, b], [1, 1 - b], [1 - a, 1], [a, 1], [0, 1 - b], [0, b]])(w, h); }) },
  { id: 'plus', label: 'Cruz', prst: 'plus', odp: 'cross', path: cut((w, h, c) => { const a = (c * 0.25) / w; const b = (c * 0.25) / h; return poly([[a, 0], [1 - a, 0], [1 - a, b], [1, b], [1, 1 - b], [1 - a, 1 - b], [1 - a, 1], [a, 1], [a, 1 - b], [0, 1 - b], [0, b], [a, b]])(w, h); }) },
  { id: 'star5', label: 'Estrela', prst: 'star5', odp: 'star5', path: star(5, 0.19) },
  { id: 'star8', label: 'Estrela de 8 pontas', prst: 'star8', odp: 'star8', path: star(8, 0.38) },
  { id: 'rightArrow', label: 'Seta para a direita', prst: 'rightArrow', odp: 'right-arrow', path: arrow('right') },
  { id: 'leftArrow', label: 'Seta para a esquerda', prst: 'leftArrow', odp: 'left-arrow', path: arrow('left') },
  { id: 'upArrow', label: 'Seta para cima', prst: 'upArrow', odp: 'up-arrow', path: arrow('up') },
  { id: 'downArrow', label: 'Seta para baixo', prst: 'downArrow', odp: 'down-arrow', path: arrow('down') },
  { id: 'chevron', label: 'Divisa', prst: 'chevron', odp: 'chevron', path: cut((w, h, c) => { const a = (c * 0.5) / w; return poly([[0, 0], [1 - a, 0], [1, 0.5], [1 - a, 1], [0, 1], [a, 0.5]])(w, h); }) },
  { id: 'homePlate', label: 'Pentágono (seta)', prst: 'homePlate', odp: 'pentagon-right', path: cut((w, h, c) => { const a = (c * 0.5) / w; return poly([[0, 0], [1 - a, 0], [1, 0.5], [1 - a, 1], [0, 1]])(w, h); }) },
  { id: 'heart', label: 'Coração', prst: 'heart', odp: 'heart', path: (w, h) => `M${w / 2} ${h * 0.25} C${w * 0.5} ${h * -0.05} ${w * -0.05} ${h * -0.05} ${0} ${h * 0.3} C${0} ${h * 0.55} ${w * 0.3} ${h * 0.75} ${w / 2} ${h} C${w * 0.7} ${h * 0.75} ${w} ${h * 0.55} ${w} ${h * 0.3} C${w * 1.05} ${h * -0.05} ${w * 0.5} ${h * -0.05} ${w / 2} ${h * 0.25} Z` },
  { id: 'callout', label: 'Balão de fala', prst: 'wedgeRectCallout', odp: 'rectangular-callout', path: poly([[0, 0], [1, 0], [1, 1], [0.35, 1], [0.29, 1.125], [0.2, 1], [0, 1]]) },
];
export const SHAPE_BY_ID = Object.fromEntries(SHAPES.map((s) => [s.id, s]));
export const SHAPE_BY_PRST = Object.fromEntries(SHAPES.map((s) => [s.prst, s]));
export const SHAPE_BY_ODP = Object.fromEntries(SHAPES.map((s) => [s.odp, s]));
export const shapePath = (id, w, h) => (SHAPE_BY_ID[id] || SHAPES[0]).path(Math.max(w, 1), Math.max(h, 1));

export const DASHES = [
  { id: 'solid', label: 'Contínua' },
  { id: 'dash', label: 'Tracejada' },
  { id: 'dot', label: 'Pontilhada' },
  { id: 'dashDot', label: 'Traço e ponto' },
];
export function dashArray(dash, width = 1) {
  const w = Math.max(1, width);
  if (dash === 'dash') return `${w * 4} ${w * 3}`;
  if (dash === 'dot') return `${w} ${w * 2}`;
  if (dash === 'dashDot') return `${w * 4} ${w * 2} ${w} ${w * 2}`;
  return undefined;
}
