/**
 * Pixels de um texto: separar a letra do fundo, medir cor e tinta, e reconstruir o que
 * estava atrás. Trabalha em recortes { data: RGBA, width, height }.
 */
const COMPLEX = 14; // quanto o fundo foge de um degradê suave, em níveis de cor

const median = (values) => {
  if (!values.length) return 0;
  const sorted = Float32Array.from(values).sort();
  return sorted[sorted.length >> 1];
};
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Resolve um sistema pequeno por eliminação. */
function solve(matrix, vector) {
  const n = vector.length;
  const m = matrix.map((row, i) => [...row, vector[i]]);
  for (let i = 0; i < n; i += 1) {
    let pivot = i;
    for (let r = i + 1; r < n; r += 1) if (Math.abs(m[r][i]) > Math.abs(m[pivot][i])) pivot = r;
    [m[i], m[pivot]] = [m[pivot], m[i]];
    if (Math.abs(m[i][i]) < 1e-9) return null;
    for (let r = 0; r < n; r += 1) {
      if (r === i) continue;
      const k = m[r][i] / m[i][i];
      for (let c = i; c <= n; c += 1) m[r][c] -= k * m[i][c];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

/** Fundo como um degradê suave (superfície de 2º grau por cor), ajustado aos pixels dados. */
export function fitBackground(data, width, height, pixels) {
  const basis = (at) => {
    const x = ((at % width) / width) * 2 - 1;
    const y = (Math.floor(at / width) / height) * 2 - 1;
    return [1, x, y, x * x, x * y, y * y];
  };
  const stride = Math.max(1, Math.floor(pixels.length / 4000));
  const matrix = Array.from({ length: 6 }, () => new Array(6).fill(0));
  const sums = [0, 1, 2].map(() => new Array(6).fill(0));
  for (let i = 0; i < pixels.length; i += stride) {
    const f = basis(pixels[i]);
    for (let r = 0; r < 6; r += 1) {
      for (let c = 0; c < 6; c += 1) matrix[r][c] += f[r] * f[c];
      for (let k = 0; k < 3; k += 1) sums[k][r] += f[r] * data[pixels[i] * 4 + k];
    }
  }
  for (let r = 0; r < 6; r += 1) matrix[r][r] += 1e-3; // recorte minúsculo continua com solução
  const weights = sums.map((s) => solve(matrix, s) || [0, 0, 0, 0, 0, 0]);
  const model = (at) => {
    const f = basis(at);
    return weights.map((w) => w.reduce((sum, v, i) => sum + v * f[i], 0));
  };
  model.weights = weights;
  return model;
}

/**
 * Letra e fundo de um recorte reto. margin: quantos pixels em volta não são da caixa do texto.
 * → { ink: 0 a 1 por pixel, erase: 1 no que precisa sumir, color: [r,g,b], complex }
 */
export function separateText({ data, width, height }, margin = 0) {
  const total = width * height;
  const at = (i) => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
  const inBox = (i) => {
    const x = i % width;
    const y = (i - x) / width;
    return x >= margin && y >= margin && x < width - margin && y < height - margin;
  };
  // Duas cores principais: parte da mediana e do ponto mais distante dela
  const step = Math.max(1, Math.floor(total / 6000));
  const sample = [];
  for (let i = 0; i < total; i += step) if (inBox(i)) sample.push(at(i));
  let a = [0, 1, 2].map((k) => median(sample.map((p) => p[k])));
  const far = [...sample].sort((p, q) => distance(q, a) - distance(p, a));
  let b = far[Math.floor(far.length * 0.03)] || a;
  for (let round = 0; round < 8; round += 1) {
    const sums = [[0, 0, 0, 0], [0, 0, 0, 0]];
    for (const p of sample) {
      const s = sums[distance(p, a) <= distance(p, b) ? 0 : 1];
      s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3] += 1;
    }
    if (sums[0][3]) a = sums[0].slice(0, 3).map((v) => v / sums[0][3]);
    if (sums[1][3]) b = sums[1].slice(0, 3).map((v) => v / sums[1][3]);
  }
  // Fundo é a cor que manda na beirada da caixa
  let votes = 0;
  let ring = 0;
  for (let y = margin; y < height - margin; y += 1)
    for (let x = margin; x < width - margin; x += 1) {
      if (y > margin + 1 && y < height - margin - 2 && x > margin + 1 && x < width - margin - 2) continue;
      const p = at(y * width + x);
      votes += distance(p, a) <= distance(p, b) ? 1 : 0;
      ring += 1;
    }
  const [ground, letter] = votes * 2 >= ring ? [a, b] : [b, a];

  let pixels = [];
  for (let i = 0; i < total; i += 1) if (inBox(i) && distance(at(i), ground) < distance(at(i), letter) * 0.8) pixels.push(i);
  if (pixels.length < 12) for (let i = 0; i < total; i += 1) pixels.push(i);
  let model = fitBackground(data, width, height, pixels);
  // Segunda volta sem as bordas das letras, que puxam o ajuste
  const errors = pixels.map((i) => distance(at(i), model(i)));
  const limit = Math.max(4, median(errors) * 3);
  const kept = pixels.filter((_, i) => errors[i] <= limit);
  if (kept.length > 12) model = fitBackground(data, width, height, kept);
  const rough = median(pixels.map((i) => distance(at(i), model(i))));
  const complex = rough > COMPLEX || kept.length < pixels.length * 0.6;

  // Cor da letra: o miolo do traço, longe da borda suavizada
  const strokes = [];
  for (let i = 0; i < total; i += 1) if (inBox(i) && distance(at(i), letter) < distance(at(i), ground)) strokes.push(at(i));
  strokes.sort((p, q) => distance(q, ground) - distance(p, ground));
  const core = strokes.slice(0, Math.max(1, Math.ceil(strokes.length * 0.5)));
  const color = [0, 1, 2].map((k) => Math.round(median(core.map((p) => p[k]))));

  const ink = new Float32Array(total);
  const off = new Uint8Array(total); // foge do fundo
  const tolerance = Math.max(10, rough * 4);
  for (let i = 0; i < total; i += 1) {
    const p = at(i);
    const back = complex ? ground : model(i);
    const axis = [0, 1, 2].map((k) => color[k] - back[k]);
    const length = axis[0] ** 2 + axis[1] ** 2 + axis[2] ** 2 || 1;
    let t = ((p[0] - back[0]) * axis[0] + (p[1] - back[1]) * axis[1] + (p[2] - back[2]) * axis[2]) / length;
    // Sobre foto, claro como a letra não basta: precisa ter a cor dela
    if (complex) t = Math.min(t, 1 - distance(p, color) / Math.sqrt(length));
    ink[i] = Math.min(1, Math.max(0, t));
    off[i] = complex ? (ink[i] > 0.5 ? 1 : 0) : distance(p, back) > tolerance ? 1 : 0;
  }

  // Só manchas que são do texto: o que está quase todo fora da caixa é vizinho
  const erase = new Uint8Array(total);
  const speck = (height - margin * 2) ** 2 * 0.004;
  const seen = new Uint8Array(total);
  for (let start = 0; start < total; start += 1) {
    if (!off[start] || seen[start]) continue;
    const blob = [start];
    seen[start] = 1;
    let inner = 0;
    for (let k = 0; k < blob.length; k += 1) {
      const i = blob[k];
      const x = i % width;
      if (inBox(i)) inner += 1;
      for (const [dx, d] of [[-1, -1], [1, 1], [0, -width], [0, width]]) {
        const n = i + d;
        if (x + dx < 0 || x + dx >= width || n < 0 || n >= total || seen[n] || !off[n]) continue;
        seen[n] = 1;
        blob.push(n);
      }
    }
    // Sobre foto, pontinho solto é da foto, não da letra
    const ours = inner > blob.length * 0.5 && !(complex && blob.length < speck);
    for (const i of blob) {
      if (ours) erase[i] = 1;
      else ink[i] = 0;
    }
  }
  for (let i = 0; i < total; i += 1) if (!erase[i] && (complex || !inBox(i))) ink[i] = 0;
  return { ink, erase, color, complex, width, height };
}

/** Engorda a máscara em um raio, para levar junto a borda suavizada e a sujeira do JPG. */
export function dilate(mask, width, height, radius) {
  let from = mask;
  // Dois passos (linhas e colunas) dão o quadrado inteiro
  for (const [step, size, lines, jump] of [[1, width, height, width], [width, height, width, 1]]) {
    const out = new Uint8Array(from.length);
    for (let l = 0; l < lines; l += 1) {
      let until = -1;
      for (let i = 0; i < size + radius; i += 1) {
        if (i < size && from[l * jump + i * step]) until = i + radius;
        const back = i - radius;
        if (back >= 0 && until >= 0 && back + radius <= until + radius && i <= until + radius) {
          if (back <= until) out[l * jump + back * step] = 1;
        }
      }
    }
    from = out;
  }
  return from;
}

/** Retângulo com tinta → { x, y, w, h } ou null. */
export function inkBounds({ ink, width, height }, limit = 0.5) {
  let [x0, y0, x1, y1] = [width, height, -1, -1];
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1)
      if (ink[y * width + x] >= limit) {
        x0 = Math.min(x0, x); x1 = Math.max(x1, x);
        y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/**
 * Reconstrói os pixels marcados a partir dos vizinhos: a cor passa de uma beirada à outra sem
 * degrau, o que refaz cor lisa e degradê. Muda data no lugar; o resto não é tocado.
 */
export function rebuild({ data, width, height }, mask, rounds = 160) {
  const holes = [];
  for (let i = 0; i < mask.length; i += 1) if (mask[i]) holes.push(i);
  if (!holes.length || holes.length === mask.length) return;
  const colors = [0, 1, 2].map((k) => {
    const plane = new Float32Array(mask.length);
    for (let i = 0; i < mask.length; i += 1) plane[i] = data[i * 4 + k];
    return plane;
  });
  // Primeiro palpite: média entre o conhecido mais perto de cada lado, pesada pela distância
  const guess = colors.map(() => new Float32Array(mask.length));
  const weight = new Float32Array(mask.length);
  const sweep = (start, step, count) => {
    let last = -1;
    for (let n = 0; n < count; n += 1) {
      const i = start + n * step;
      if (!mask[i]) { last = n; continue; }
      if (last < 0) continue;
      const w = 1 / (n - last);
      const from = start + last * step;
      weight[i] += w;
      for (let k = 0; k < 3; k += 1) guess[k][i] += colors[k][from] * w;
    }
  };
  for (let y = 0; y < height; y += 1) { sweep(y * width, 1, width); sweep(y * width + width - 1, -1, width); }
  for (let x = 0; x < width; x += 1) { sweep(x, width, height); sweep((height - 1) * width + x, -width, height); }
  for (const i of holes) if (weight[i]) for (let k = 0; k < 3; k += 1) colors[k][i] = guess[k][i] / weight[i];
  // Depois alisa até cada ponto valer a média dos quatro vizinhos
  for (const plane of colors)
    for (let round = 0; round < rounds; round += 1) {
      let moved = 0;
      for (const i of holes) {
        const x = i % width;
        let sum = 0;
        let n = 0;
        if (x) { sum += plane[i - 1]; n += 1; }
        if (x < width - 1) { sum += plane[i + 1]; n += 1; }
        if (i >= width) { sum += plane[i - width]; n += 1; }
        if (i + width < mask.length) { sum += plane[i + width]; n += 1; }
        const change = (sum / n - plane[i]) * 1.7;
        plane[i] += change;
        moved = Math.max(moved, Math.abs(change));
      }
      if (moved < 0.05) break;
    }
  for (const i of holes) for (let k = 0; k < 3; k += 1) data[i * 4 + k] = Math.min(255, Math.max(0, Math.round(colors[k][i])));
}

export const toHex = (color) => `#${color.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
