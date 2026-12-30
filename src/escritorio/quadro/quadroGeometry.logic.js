/**
 * Contas do gQuadro: posição, tamanho, ligações, alinhamento e encaixe. Sem tela aqui.
 */
export const MIN_SIZE = 8;
export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 8;
export const clampZoom = (z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

const rad = (deg) => (deg * Math.PI) / 180;
export function rotate(x, y, deg) {
  if (!deg) return { x, y };
  const c = Math.cos(rad(deg));
  const s = Math.sin(rad(deg));
  return { x: x * c - y * s, y: x * s + y * c };
}
export const centerOf = (el) => ({ x: el.x + el.w / 2, y: el.y + el.h / 2 });

// ---------------- linhas e ligações
const DIR = { t: [0, -1], r: [1, 0], b: [0, 1], l: [-1, 0] };

/** Meio de um lado do elemento, já com a rotação. */
export function anchorPoint(el, side) {
  const [dx, dy] = DIR[side];
  const c = centerOf(el);
  const p = rotate((dx * el.w) / 2, (dy * el.h) / 2, el.rotation);
  return { x: c.x + p.x, y: c.y + p.y };
}

/** Lado do elemento que fica mais perto do ponto. */
export function nearestSide(el, point) {
  let best = null;
  for (const side of Object.keys(DIR)) {
    const p = anchorPoint(el, side);
    const distance = Math.hypot(p.x - point.x, p.y - point.y);
    if (!best || distance < best.distance) best = { side, distance, ...p };
  }
  return best;
}

/** Direção em que a linha sai: a do lado ligado ou, na ponta solta, rumo à outra ponta. */
function direction(end, el, from, to) {
  if (el) {
    const [x, y] = DIR[end.side];
    const p = rotate(x, y, el.rotation);
    return Math.abs(p.x) >= Math.abs(p.y) ? [Math.sign(p.x), 0] : [0, Math.sign(p.y)];
  }
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx) || 1, 0] : [0, Math.sign(dy) || 1];
}

function elbow(a, b, da, db) {
  const GAP = 24;
  const s = { x: a.x + da[0] * GAP, y: a.y + da[1] * GAP };
  const t = { x: b.x + db[0] * GAP, y: b.y + db[1] * GAP };
  const route = (p, q, u, v, dp, dq) => {
    // Escrito para a saída na horizontal; na vertical os eixos vêm trocados
    const at = (m, n) => ({ [u]: m, [v]: n });
    if (dq.along) {
      if (dp.sign * (t[u] - s[u]) >= 0 && dq.sign * (s[u] - t[u]) >= 0) {
        const mid = (s[u] + t[u]) / 2;
        return [at(mid, p[v]), at(mid, q[v])];
      }
      if (dp.sign === dq.sign) {
        const far = dp.sign > 0 ? Math.max(s[u], t[u]) : Math.min(s[u], t[u]);
        return [at(far, p[v]), at(far, q[v])];
      }
      const mid = (p[v] + q[v]) / 2;
      return [at(s[u], p[v]), at(s[u], mid), at(t[u], mid), at(t[u], q[v])];
    }
    if (dp.sign * (q[u] - p[u]) > 0 && dq.sign * (p[v] - q[v]) > 0) return [at(q[u], p[v])];
    return [at(s[u], p[v]), at(s[u], t[v]), at(q[u], t[v])];
  };
  const horizontal = da[0] !== 0;
  const along = horizontal ? db[0] !== 0 : db[1] !== 0;
  const sign = (d) => d[0] || d[1];
  const middle = horizontal
    ? route(a, b, "x", "y", { sign: sign(da) }, { sign: sign(db), along })
    : route(a, b, "y", "x", { sign: sign(da) }, { sign: sign(db), along });
  return [a, ...middle, b];
}

export const arrowSize = (width) => 8 + width * 2.5;
const fmt = (n) => Math.round(n * 100) / 100;
const toward = (p, from, distance) => {
  const length = Math.hypot(p.x - from.x, p.y - from.y) || 1;
  const k = Math.min(distance, length * 0.9) / length;
  return { x: p.x - (p.x - from.x) * k, y: p.y - (p.y - from.y) * k };
};

/**
 * Desenho de uma linha. elA/elB: os elementos ligados às pontas, se houver.
 * → { d, a, b, points, fromA, fromB }: points servem para medir; fromX diz de onde vem a seta.
 */
export function lineGeometry(line, elA = null, elB = null) {
  const a = elA ? anchorPoint(elA, line.a.side) : { x: line.a.x, y: line.a.y };
  const b = elB ? anchorPoint(elB, line.b.side) : { x: line.b.x, y: line.b.y };
  const da = direction(line.a, elA, a, b);
  const db = direction(line.b, elB, b, a);
  const back = arrowSize(line.strokeWidth) * 0.8;
  const cut = (p, from, arrow) => (arrow ? toward(p, from, back) : p);
  const xy = (p) => `${fmt(p.x)} ${fmt(p.y)}`;

  if (line.route === "curve") {
    const reach = Math.max(30, Math.hypot(b.x - a.x, b.y - a.y) / 2);
    const c1 = { x: a.x + da[0] * reach, y: a.y + da[1] * reach };
    const c2 = { x: b.x + db[0] * reach, y: b.y + db[1] * reach };
    const points = Array.from({ length: 21 }, (_, i) => {
      const t = i / 20;
      const u = 1 - t;
      const mix = (k) =>
        u * u * u * a[k] + 3 * u * u * t * c1[k] + 3 * u * t * t * c2[k] + t * t * t * b[k];
      return { x: mix("x"), y: mix("y") };
    });
    const start = cut(a, c1, line.startArrow);
    const end = cut(b, c2, line.endArrow);
    return { d: `M${xy(start)} C${xy(c1)} ${xy(c2)} ${xy(end)}`, a, b, points, fromA: c1, fromB: c2 };
  }
  const points = line.route === "elbow" ? elbow(a, b, da, db) : [a, b];
  // Pontos repetidos deixariam a seta sem direção
  const path = points.filter((p, i) => !i || Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) > 0.01);
  if (path.length < 2) path.push({ x: a.x + 0.02, y: a.y });
  const fromA = path[1];
  const fromB = path[path.length - 2];
  const drawn = [...path];
  drawn[0] = cut(a, fromA, line.startArrow);
  drawn[drawn.length - 1] = cut(path[path.length - 1], fromB, line.endArrow);
  return { d: `M${drawn.map(xy).join(" L")}`, a, b, points: path, fromA, fromB };
}

export function arrowHead(tip, from, width) {
  const size = arrowSize(width);
  const angle = Math.atan2(tip.y - from.y, tip.x - from.x);
  const wing = (turn) =>
    `${fmt(tip.x - size * Math.cos(angle + turn))} ${fmt(tip.y - size * Math.sin(angle + turn))}`;
  return `M${fmt(tip.x)} ${fmt(tip.y)} L${wing(0.45)} L${wing(-0.45)} Z`;
}

// ---------------- medidas
export const byIdOf = (elements) => new Map(elements.map((el) => [el.id, el]));

const boxOfPoints = (points) => {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
};

/** Retângulo reto que contém o elemento, com rotação e ligações. */
export function boundsOf(el, byId) {
  if (el.type === "line")
    return boxOfPoints(lineGeometry(el, byId?.get(el.a.ref), byId?.get(el.b.ref)).points);
  if (!el.rotation) return { x: el.x, y: el.y, w: el.w, h: el.h };
  const c = centerOf(el);
  return boxOfPoints(
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
      const p = rotate((sx * el.w) / 2, (sy * el.h) / 2, el.rotation);
      return { x: c.x + p.x, y: c.y + p.y };
    })
  );
}

export function unionBox(boxes) {
  if (!boxes.length) return null;
  return boxOfPoints(boxes.flatMap((b) => [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y + b.h }]));
}
export const boundsOfAll = (elements, byId = byIdOf(elements)) =>
  unionBox(elements.map((el) => boundsOf(el, byId)));

/** O que aparece na imagem exportada: inclui o nome da seção e a espessura do traço. */
export const paintedBounds = (elements, byId = byIdOf(elements)) =>
  unionBox(
    elements.map((el) => {
      const box = boundsOf(el, byId);
      const edge = el.type === "line" ? arrowSize(el.strokeWidth) : (el.strokeWidth || 0) / 2;
      const top = el.type === "section" ? 40 : edge;
      return { x: box.x - edge, y: box.y - top, w: box.w + edge * 2, h: box.h + edge + top };
    })
  );

export const contains = (box, p) =>
  p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h;
export const inside = (outer, inner) =>
  inner.x >= outer.x && inner.y >= outer.y &&
  inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;

export const boxFrom = (p, q) => ({
  x: Math.min(p.x, q.x),
  y: Math.min(p.y, q.y),
  w: Math.abs(p.x - q.x),
  h: Math.abs(p.y - q.y),
});

/** Enquadra a área na tela: { x, y, zoom } (posição do canto do quadro, em pixels). */
export function fitView(box, width, height, { padding = 80, maxZoom = 1.5 } = {}) {
  if (!box) return { x: width / 2, y: height / 2, zoom: 1 };
  const room = (size) => Math.max(50, size - padding * 2);
  const zoom = clampZoom(
    Math.min(maxZoom, room(width) / Math.max(1, box.w), room(height) / Math.max(1, box.h))
  );
  return {
    zoom,
    x: width / 2 - (box.x + box.w / 2) * zoom,
    y: height / 2 - (box.y + box.h / 2) * zoom,
  };
}
/** Zoom mantendo parado o ponto da tela. */
export function zoomAt(view, zoom, px, py) {
  const next = clampZoom(zoom);
  const k = next / view.zoom;
  return { zoom: next, x: px - (px - view.x) * k, y: py - (py - view.y) * k };
}

// ---------------- mudanças
/** Novo retângulo ao puxar uma alça ("n", "se"…). O lado oposto fica parado, mesmo girado. */
export function resizeBox(box, handle, dx, dy, keepRatio = false) {
  const d = rotate(dx, dy, -(box.rotation || 0));
  const sx = handle.includes("e") ? 1 : handle.includes("w") ? -1 : 0;
  const sy = handle.includes("s") ? 1 : handle.includes("n") ? -1 : 0;
  let w = Math.max(MIN_SIZE, box.w + sx * d.x);
  let h = Math.max(MIN_SIZE, box.h + sy * d.y);
  if (keepRatio) {
    const byWidth = w / box.w;
    const byHeight = h / box.h;
    const free = !sx ? byHeight : !sy ? byWidth : Math.abs(byWidth - 1) > Math.abs(byHeight - 1) ? byWidth : byHeight;
    const k = Math.max(free, MIN_SIZE / box.w, MIN_SIZE / box.h);
    w = box.w * k;
    h = box.h * k;
  }
  const shift = rotate((sx * (w - box.w)) / 2, (sy * (h - box.h)) / 2, box.rotation || 0);
  const c = centerOf(box);
  return { x: c.x + shift.x - w / 2, y: c.y + shift.y - h / 2, w, h };
}

/** Elemento no retângulo novo; o traço à mão acompanha. */
export function withBox(el, box) {
  const next = { ...el, ...box };
  if (el.type === "draw") {
    const kx = box.w / el.w;
    const ky = box.h / el.h;
    next.points = el.points.map(([x, y, ...rest]) => [x * kx, y * ky, ...rest]);
  }
  return next;
}

/** Aumenta ou diminui a partir de um ponto fixo (várias seleções de uma vez). */
export function scaleElement(el, origin, k) {
  const at = (p) => ({ ...p, x: origin.x + (p.x - origin.x) * k, y: origin.y + (p.y - origin.y) * k });
  if (el.type === "line") return { ...el, a: at(el.a), b: at(el.b) };
  const next = withBox(el, { ...at({ x: el.x, y: el.y }), w: el.w * k, h: el.h * k });
  if (el.size) next.size = Math.max(4, el.size * k);
  if (el.type === "draw") next.strokeWidth = el.strokeWidth * k;
  return next;
}

/** Desloca. Uma linha só leva as pontas que não estão presas a algo que ficou parado. */
export function moveElement(el, dx, dy, moving = new Set()) {
  if (el.type !== "line") return { ...el, x: el.x + dx, y: el.y + dy };
  const end = (p) =>
    p.ref && !moving.has(p.ref) ? p : { ...p, x: p.x + dx, y: p.y + dy };
  return { ...el, a: end(el.a), b: end(el.b) };
}

/** Tira elementos; as linhas ligadas a eles ficam onde estavam, com a ponta solta. */
export function removeElements(elements, ids) {
  const byId = byIdOf(elements);
  return elements
    .filter((el) => !ids.has(el.id))
    .map((el) => {
      if (el.type !== "line" || !(ids.has(el.a.ref) || ids.has(el.b.ref))) return el;
      const loose = (end) => (ids.has(end.ref) ? anchorPoint(byId.get(end.ref), end.side) : end);
      return { ...el, a: loose(el.a), b: loose(el.b) };
    });
}

/** Seleção mais o que está dentro das seções escolhidas: a seção leva o conteúdo. */
export function withSectionContents(elements, ids) {
  const byId = byIdOf(elements);
  const out = new Set(ids);
  for (const id of ids) {
    const section = byId.get(id);
    if (section?.type !== "section") continue;
    for (const el of elements)
      if (el.id !== id && !el.locked && inside(section, boundsOf(el, byId))) out.add(el.id);
  }
  return out;
}

export function reorder(elements, ids, where) {
  const chosen = (el) => ids.has(el.id);
  if (where === "front") return [...elements.filter((el) => !chosen(el)), ...elements.filter(chosen)];
  if (where === "back") return [...elements.filter(chosen), ...elements.filter((el) => !chosen(el))];
  const list = where === "forward" ? [...elements].reverse() : [...elements];
  for (let i = 1; i < list.length; i += 1)
    if (chosen(list[i]) && !chosen(list[i - 1])) [list[i - 1], list[i]] = [list[i], list[i - 1]];
  return where === "forward" ? list.reverse() : list;
}

/**
 * Deslocamentos para alinhar ou distribuir blocos (um grupo é um bloco só).
 * how: "left" | "center" | "right" | "top" | "middle" | "bottom" | "h" | "v"
 */
export function arrange(boxes, how) {
  const all = unionBox(boxes);
  if (how === "h" || how === "v") {
    const [k, s] = how === "h" ? ["x", "w"] : ["y", "h"];
    const order = boxes.map((_, i) => i).sort((i, j) => boxes[i][k] - boxes[j][k]);
    const free = all[s] - boxes.reduce((sum, b) => sum + b[s], 0);
    const gap = free / Math.max(1, boxes.length - 1);
    const out = boxes.map(() => ({ dx: 0, dy: 0 }));
    let at = all[k];
    for (const i of order) {
      out[i][how === "h" ? "dx" : "dy"] = at - boxes[i][k];
      at += boxes[i][s] + gap;
    }
    return out;
  }
  return boxes.map((b) => ({
    dx: how === "left" ? all.x - b.x
      : how === "center" ? all.x + all.w / 2 - (b.x + b.w / 2)
      : how === "right" ? all.x + all.w - (b.x + b.w) : 0,
    dy: how === "top" ? all.y - b.y
      : how === "middle" ? all.y + all.h / 2 - (b.y + b.h / 2)
      : how === "bottom" ? all.y + all.h - (b.y + b.h) : 0,
  }));
}

/** Encaixe nas bordas e centros dos vizinhos → { dx, dy, guides: [{ axis, at, from, to }] }. */
export function snapMove(box, others, tolerance) {
  const axis = (k, s, ok, os) => {
    let best = null;
    for (const other of others)
      for (const mine of [0, 0.5, 1])
        for (const its of [0, 0.5, 1]) {
          const at = other[k] + other[s] * its;
          const delta = at - (box[k] + box[s] * mine);
          if (Math.abs(delta) <= tolerance && (!best || Math.abs(delta) < Math.abs(best.delta)))
            best = { delta, at, other };
        }
    return best && {
      delta: best.delta,
      guide: {
        axis: k,
        at: best.at,
        from: Math.min(box[ok], best.other[ok]),
        to: Math.max(box[ok] + box[os], best.other[ok] + best.other[os]),
      },
    };
  };
  const x = axis("x", "w", "y", "h");
  const y = axis("y", "h", "x", "w");
  return { dx: x?.delta || 0, dy: y?.delta || 0, guides: [x?.guide, y?.guide].filter(Boolean) };
}

/** Traço à mão em coordenadas do quadro → posição, tamanho e pontos relativos. */
export function drawFromPoints(points) {
  const box = boxOfPoints(points);
  return {
    x: box.x,
    y: box.y,
    w: Math.max(1, box.w),
    h: Math.max(1, box.h),
    points: points.map((p) => [fmt(p.x - box.x), fmt(p.y - box.y)]),
  };
}

/** Traço suave: curvas que passam pelo meio de cada par de pontos. */
export function strokePath(points) {
  if (!points.length) return "";
  const [first] = points;
  if (points.length === 1) return `M${first[0]} ${first[1]} l0.01 0`;
  let d = `M${first[0]} ${first[1]}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const [x, y] = points[i];
    const [nx, ny] = points[i + 1];
    d += ` Q${fmt(x)} ${fmt(y)} ${fmt((x + nx) / 2)} ${fmt((y + ny) / 2)}`;
  }
  const last = points[points.length - 1];
  return `${d} L${fmt(last[0])} ${fmt(last[1])}`;
}

/** Seções na ordem de leitura: de cima para baixo e, na mesma linha, da esquerda para a direita. */
export function sectionsInOrder(elements) {
  const left = elements.filter((el) => el.type === "section").sort((a, b) => a.y - b.y);
  const out = [];
  while (left.length) {
    const limit = left[0].y + left[0].h / 2;
    const row = left.filter((s) => s.y < limit);
    out.push(...row.sort((a, b) => a.x - b.x));
    for (const s of row) left.splice(left.indexOf(s), 1);
  }
  return out;
}
