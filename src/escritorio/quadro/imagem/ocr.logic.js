/**
 * Contas do reconhecimento de texto (PP-OCRv5): preparar a imagem para os modelos e
 * transformar o que eles devolvem em caixas e letras. Sem modelo nem tela aqui.
 *
 * Uma caixa é { cx, cy, w, h, angle }: centro, lados e giro em graus, em pixels da imagem.
 */
const DETECT_LONG = 1280;
const DETECT_SMALL = 640;
const PIXEL_LIMIT = 0.3;
const BOX_LIMIT = 0.6;
const UNCLIP = 1.5;
export const LINE_HEIGHT_PX = 48;
const LINE_MIN = 320;
const LINE_MAX = 3200;

/** Tamanho em que a imagem vai para o detector: múltiplos de 32. */
export function detectSize(width, height) {
  const long = Math.max(width, height);
  const k = long > DETECT_LONG ? DETECT_LONG / long : long < DETECT_SMALL ? Math.min(2, DETECT_SMALL / long) : 1;
  const fit = (n) => Math.max(32, Math.round((n * k) / 32) * 32);
  return { w: fit(width), h: fit(height) };
}

/** RGBA → tensor [3, h, w] em BGR, como os modelos foram treinados. pad: largura final. */
export function toTensor({ data, width, height }, mean, std, pad = width) {
  const plane = pad * height;
  const out = new Float32Array(plane * 3);
  for (let c = 0; c < 3; c += 1) {
    const from = 2 - c;
    for (let y = 0; y < height; y += 1)
      for (let x = 0; x < width; x += 1)
        out[c * plane + y * pad + x] = (data[(y * width + x) * 4 + from] / 255 - mean[c]) / std[c];
  }
  return out;
}
export const DETECT_NORM = [[0.485, 0.456, 0.406], [0.229, 0.224, 0.225]];
export const READ_NORM = [[0.5, 0.5, 0.5], [0.5, 0.5, 0.5]];

function hull(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = out.slice(-2);
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return sorted.length < 3 ? sorted : [...half(sorted), ...half(sorted.reverse())];
}

/** Menor retângulo girado que contém os pontos, com o giro entre -45° e 45°. */
export function smallestBox(points) {
  const edge = hull(points);
  let best = null;
  for (let i = 0; i < edge.length; i += 1) {
    const [ax, ay] = edge[i];
    const [bx, by] = edge[(i + 1) % edge.length];
    const angle = Math.atan2(by - ay, bx - ax);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [x, y] of edge) {
      const u = x * c + y * s;
      const v = y * c - x * s;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u);
      v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (best && area >= best.area - 1e-6) continue;
    const u = (u0 + u1) / 2;
    const v = (v0 + v1) / 2;
    best = { area, cx: u * c - v * s, cy: u * s + v * c, w: u1 - u0, h: v1 - v0, angle: (angle * 180) / Math.PI };
  }
  if (!best) return null;
  let { w, h, angle } = best;
  while (angle > 45) { angle -= 90; [w, h] = [h, w]; }
  while (angle <= -45) { angle += 90; [w, h] = [h, w]; }
  // Quase reto é reto: a borda da mancha treme, e mais nas caixas curtas
  if (Math.abs(angle) < Math.max(0.8, (4 * Math.min(w, h)) / Math.max(w, h))) angle = 0;
  return { cx: best.cx, cy: best.cy, w, h, angle };
}

/** Mapa do detector (0 a 1 por pixel) → caixas na imagem de width × height. */
export function boxesFromMap(map, mapW, mapH, width, height) {
  const seen = new Uint8Array(mapW * mapH);
  const kx = width / mapW;
  const ky = height / mapH;
  const boxes = [];
  const stack = [];
  for (let start = 0; start < map.length; start += 1) {
    if (seen[start] || map[start] <= PIXEL_LIMIT) continue;
    const edge = [];
    let sum = 0;
    let count = 0;
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const at = stack.pop();
      const x = at % mapW;
      const y = (at - x) / mapW;
      sum += map[at];
      count += 1;
      let border = false;
      for (let dy = -1; dy <= 1; dy += 1)
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= mapW || ny >= mapH) { border = true; continue; }
          const next = ny * mapW + nx;
          if (map[next] <= PIXEL_LIMIT) { border = true; continue; }
          if (!seen[next]) { seen[next] = 1; stack.push(next); }
        }
      // Os quatro cantos do pixel, já no tamanho da imagem
      if (border) edge.push([x * kx, y * ky], [(x + 1) * kx, y * ky], [x * kx, (y + 1) * ky], [(x + 1) * kx, (y + 1) * ky]);
    }
    if (count < 12 || sum / count < BOX_LIMIT) continue;
    const box = smallestBox(edge);
    // O detector marca só o miolo da linha: a caixa cresce na proporção usada no treino
    const grow = (box.w * box.h * UNCLIP) / (2 * (box.w + box.h));
    boxes.push({ ...box, w: box.w + grow * 2, h: box.h + grow * 2 });
  }
  return readingOrder(boxes);
}

/** De cima para baixo e, na mesma altura, da esquerda para a direita. */
export function readingOrder(boxes) {
  const left = [...boxes].sort((a, b) => a.cy - b.cy);
  const out = [];
  while (left.length) {
    const [first] = left;
    const row = left.filter((b) => Math.abs(b.cy - first.cy) < Math.min(b.h, first.h) / 2);
    out.push(...row.sort((a, b) => a.cx - b.cx));
    for (const b of row) left.splice(left.indexOf(b), 1);
  }
  return out;
}

/** Tamanho do recorte de uma linha: { w: com letra, pad: com a sobra à direita }. */
export function lineSize(box) {
  const w = Math.min(LINE_MAX, Math.max(8, Math.ceil((LINE_HEIGHT_PX * box.w) / box.h)));
  return { w, pad: Math.max(LINE_MIN, Math.ceil(w / 8) * 8) };
}

/** Saída do leitor [passos × letras] → { text, score }. letters[0] é o vazio. */
export function decodeLine(data, steps, size, letters) {
  let text = "";
  let sum = 0;
  let count = 0;
  let last = 0;
  for (let t = 0; t < steps; t += 1) {
    let best = 0;
    for (let c = 1; c < size; c += 1) if (data[t * size + c] > data[t * size + best]) best = c;
    if (best && best !== last) {
      text += letters[best] ?? "";
      sum += data[t * size + best];
      count += 1;
    }
    last = best;
  }
  return { text: text.trim().replace(/\s+/g, " "), score: count ? sum / count : 0 };
}

/** Giros a tentar: o da caixa e, se ela é alta e estreita, texto de lado. */
export const turnsFor = (box) => (box.h > box.w * 1.5 ? [90, -90, 0] : [0]);
export function turnBox(box, turn) {
  if (!turn) return box;
  const swap = Math.abs(turn) === 90;
  const angle = box.angle + turn;
  return { ...box, w: swap ? box.h : box.w, h: swap ? box.w : box.h, angle: angle > 180 ? angle - 360 : angle };
}

/**
 * Junta leituras vizinhas da mesma linha: o detector separa palavras quando o espaço é largo.
 * → grupos de leituras, na ordem do texto. Um grupo de uma só não precisa ser lido de novo.
 */
export function joinLines(readings) {
  const groups = readings.map((r) => [r]);
  const next = (a, b) => {
    const rad = (a.box.angle * Math.PI) / 180;
    const dx = b.box.cx - a.box.cx;
    const dy = b.box.cy - a.box.cy;
    const along = dx * Math.cos(rad) + dy * Math.sin(rad);
    const across = Math.abs(dy * Math.cos(rad) - dx * Math.sin(rad));
    const h = Math.min(a.box.h, b.box.h);
    const gap = along - (a.box.w + b.box.w) / 2;
    return Math.abs(a.box.angle - b.box.angle) < 6 && h / Math.max(a.box.h, b.box.h) > 0.65
      && across < h * 0.3 && gap > -h * 0.9 && gap < h * 0.7;
  };
  for (let again = true; again; ) {
    again = false;
    for (let i = 0; i < groups.length && !again; i += 1)
      for (let j = 0; j < groups.length && !again; j += 1)
        if (i !== j && next(groups[i][groups[i].length - 1], groups[j][0])) {
          groups[i].push(...groups[j]);
          groups.splice(j, 1);
          again = true;
        }
  }
  return groups;
}

/** Caixa que cobre todas, no giro da maior ou no pedido. */
export function coverBoxes(boxes, asked = null) {
  const angle = asked ?? boxes.reduce((a, b) => (b.w > a.w ? b : a)).angle;
  const turn = (x, y, deg) => {
    const c = Math.cos((deg * Math.PI) / 180);
    const s = Math.sin((deg * Math.PI) / 180);
    return [x * c - y * s, x * s + y * c];
  };
  const corners = boxes.flatMap((b) =>
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
      const [x, y] = turn((sx * b.w) / 2, (sy * b.h) / 2, b.angle);
      return turn(b.cx + x, b.cy + y, -angle);
    })
  );
  const xs = corners.map((p) => p[0]);
  const ys = corners.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const [cx, cy] = turn((x0 + x1) / 2, (y0 + y1) / 2, angle);
  return { cx, cy, w: x1 - x0, h: y1 - y0, angle };
}