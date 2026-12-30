/**
 * Separa uma imagem (já sem os textos) em peças: o fundo e, por cima, cada figura.
 * Uma figura lisa que tem outras dentro (um cartão com ícones) vira painel, e o que está
 * dentro vira peça própria. O que fica atrás de cada peça é reconstruído.
 *
 * Serve a artes com fundo liso ou em degradê. Numa foto não há fundo contínuo na beirada:
 * photo vem true e a imagem fica inteira.
 */
import { fitBackground, rebuild, toHex } from "./pixels.logic.js";
import { regionFont } from "./regions.logic.js";

const NEIGHBOR = 12; // diferença de cor entre vizinhos que ainda é a mesma superfície
const MIN_EDGE = 0.35; // quanto da beirada o fundo precisa ocupar
const PANEL = 0.45; // quanto de uma figura a cor principal ocupa para ela ser painel
const EVEN = 0.55; // quanto do fundo precisa seguir um degradê; menos que isto é foto
const SMOOTH = 0.04; // variação de tom que distingue sombra de um cinza liso
const RIM = 17; // até onde o JPG suja a cor em volta de uma borda (blocos de 16)
const WEAK = 48; // perto assim da cor de trás, na beirada, é sujeira do JPG ou mistura
const MAX_PARTS = 80;
const MAX_DEPTH = 3;

/** Superfícies contínuas: vizinhos de cor parecida têm o mesmo número. */
function surfaces(data, width, height) {
  const total = width * height;
  const labels = new Int32Array(total).fill(-1);
  const stack = new Int32Array(total);
  let count = 0;
  for (let start = 0; start < total; start += 1) {
    if (labels[start] >= 0) continue;
    let top = 0;
    stack[top++] = start;
    labels[start] = count;
    while (top) {
      const i = stack[--top];
      const x = i % width;
      for (let d = 0; d < 4; d += 1) {
        const n = d === 0 ? i - 1 : d === 1 ? i + 1 : d === 2 ? i - width : i + width;
        if ((d === 0 && !x) || (d === 1 && x === width - 1) || n < 0 || n >= total || labels[n] >= 0) continue;
        const a = i * 4;
        const b = n * 4;
        if (Math.abs(data[a] - data[b]) > NEIGHBOR || Math.abs(data[a + 1] - data[b + 1]) > NEIGHBOR
          || Math.abs(data[a + 2] - data[b + 2]) > NEIGHBOR || Math.abs(data[a + 3] - data[b + 3]) > NEIGHBOR) continue;
        labels[n] = count;
        stack[top++] = n;
      }
    }
    count += 1;
  }
  return labels;
}

/** Manchas de mask → [{ pixels, x0, y0, x1, y1 }]. */
function blobs(mask, width, height, diagonal) {
  const seen = new Uint8Array(mask.length);
  const out = [];
  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start] || seen[start]) continue;
    const pixels = [start];
    seen[start] = 1;
    let [x0, y0, x1, y1] = [width, height, 0, 0];
    for (let k = 0; k < pixels.length; k += 1) {
      const i = pixels[k];
      const x = i % width;
      const y = (i - x) / width;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy += 1)
        for (let dx = -1; dx <= 1; dx += 1) {
          if ((!dx && !dy) || (!diagonal && dx && dy)) continue;
          if (x + dx < 0 || x + dx >= width || y + dy < 0 || y + dy >= height) continue;
          const n = i + dy * width + dx;
          if (mask[n] && !seen[n]) { seen[n] = 1; pixels.push(n); }
        }
    }
    out.push({ pixels, x0, y0, x1, y1 });
  }
  return out;
}

/** Peças pequenas e coladas (letras de um logotipo, pontos de um ícone) são uma figura só. */
function joinSmall(list, width, height) {
  const small = Math.max(width, height) * 0.06;
  const size = (b) => Math.max(b.x1 - b.x0, b.y1 - b.y0) + 1;
  const parent = list.map((_, i) => i);
  const root = (i) => { while (parent[i] !== i) i = parent[i]; return i; };
  const minor = list.map((b, i) => i).filter((i) => size(list[i]) < small).slice(0, 1500);
  for (const i of minor)
    for (const j of minor) {
      if (j <= i) continue;
      const a = list[i];
      const b = list[j];
      const reach = Math.max(3, Math.min(size(a), size(b)) * 0.5);
      if (Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1) <= reach && Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1) <= reach)
        parent[root(j)] = root(i);
    }
  const groups = new Map();
  list.forEach((b, i) => {
    const r = root(i);
    const g = groups.get(r);
    if (!g) groups.set(r, { ...b });
    else {
      g.pixels = g.pixels.concat(b.pixels);
      g.x0 = Math.min(g.x0, b.x0); g.x1 = Math.max(g.x1, b.x1);
      g.y0 = Math.min(g.y0, b.y0); g.y1 = Math.max(g.y1, b.y1);
    }
  });
  return [...groups.values()];
}

/** Traços soltos do mesmo desenho (listras, raios): finos, da mesma cor e um por cima da área do outro. */
function joinStrokes(list, data) {
  const color = (b) => [0, 1, 2].map((k) => b.pixels.reduce((sum, i) => sum + data[i * 4 + k], 0) / b.pixels.length);
  const area = (b) => (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1);
  const out = [];
  for (const b of list) {
    if (b.pixels.length > area(b) * 0.25) { out.push(b); continue; }
    const mine = color(b);
    const same = out.find((o) => o.stroke
      && Math.max(0, Math.min(o.x1, b.x1) - Math.max(o.x0, b.x0) + 1) * Math.max(0, Math.min(o.y1, b.y1) - Math.max(o.y0, b.y0) + 1) > Math.min(area(o), area(b)) * 0.6
      && o.stroke.every((c, k) => Math.abs(c - mine[k]) <= 30));
    if (!same) { out.push({ ...b, stroke: mine }); continue; }
    same.pixels = same.pixels.concat(b.pixels);
    same.x0 = Math.min(same.x0, b.x0); same.x1 = Math.max(same.x1, b.x1);
    same.y0 = Math.min(same.y0, b.y0); same.y1 = Math.max(same.y1, b.y1);
  }
  return out;
}

/**
 * Cor da superfície em cada ponto: um degradê suave, ajustado sem o que foge dele (sombras).
 * even: quanto dos pontos segue o degradê.
 */
function surfaceModel(data, width, height, pixels) {
  if (pixels.length < 50) return null;
  const stride = Math.max(1, Math.floor(pixels.length / 6000));
  const sample = [];
  for (let k = 0; k < pixels.length; k += stride) sample.push(pixels[k]);
  let weights = [];
  const at = (i, k) => {
    const x = ((i % width) / width) * 2 - 1;
    const y = (Math.floor(i / width) / height) * 2 - 1;
    const w = weights[k];
    return w[0] + w[1] * x + w[2] * y + w[3] * x * x + w[4] * x * y + w[5] * y * y;
  };
  const error = (i) => Math.max(Math.abs(data[i * 4] - at(i, 0)), Math.abs(data[i * 4 + 1] - at(i, 1)), Math.abs(data[i * 4 + 2] - at(i, 2)));
  let used = sample;
  let middle = 0;
  for (let round = 0; round < 8; round += 1) {
    weights = fitBackground(data, width, height, used).weights;
    const errors = sample.map(error);
    middle = [...errors].sort((a, b) => a - b)[Math.floor(errors.length * 0.4)];
    const next = sample.filter((_, i) => errors[i] <= Math.max(2, middle * 1.5));
    if (next.length < 50) break;
    used = next;
  }
  const limit = Math.min(20, Math.max(12, middle * 3));
  return { at, error, limit, even: sample.filter((i) => error(i) <= limit).length / sample.length };
}

const cropOf = (b, width, height) => {
  const x = Math.max(0, b.x0);
  const y = Math.max(0, b.y0);
  return { x, y, w: Math.min(width, b.x1 + 1) - x, h: Math.min(height, b.y1 + 1) - y };
};

/** Retângulo, elipse ou arredondado, se o contorno bater; senão null. */
function shapeOf(inside, { w, h }) {
  if (w < 6 || h < 6) return null;
  const radius = Math.min(w, h) * 0.1667;
  const tests = {
    rect: () => true,
    ellipse: (x, y) => ((x - w / 2) / (w / 2)) ** 2 + ((y - h / 2) / (h / 2)) ** 2 <= 1,
    roundRect: (x, y) => {
      const dx = Math.max(radius - x, x - (w - radius), 0);
      const dy = Math.max(radius - y, y - (h - radius), 0);
      return dx * dx + dy * dy <= radius * radius;
    },
  };
  // A borda suavizada pode errar em um pixel ao redor de tudo
  const slack = Math.min(0.05, 0.006 + (1.5 * (w + h)) / (w * h));
  let best = null;
  for (const [id, test] of Object.entries(tests)) {
    let wrong = 0;
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) if (test(x + 0.5, y + 0.5) !== inside(x, y)) wrong += 1;
    const miss = wrong / (w * h);
    if (miss <= slack && (!best || miss < best.miss)) best = { id, miss };
  }
  return best?.id || null;
}

/**
 * → { photo, background: {data,width,height} | null, parts: [{ x, y, w, h, shape, fill, data }] }
 * parts vem na ordem de desenho. Com shape a peça é uma forma lisa e data é null.
 * background é null quando a imagem já tinha o fundo transparente.
 */
export function splitLayers({ data: source, width, height }) {
  const total = width * height;
  const data = new Uint8ClampedArray(source); // vai perdendo as peças
  const parts = [];
  const smallest = Math.max(40, total * 0.00003);
  const labels = surfaces(data, width, height);

  // Fundo: a superfície que mais aparece na beirada
  const edge = new Map();
  let around = 0;
  const visit = (i) => { edge.set(labels[i], (edge.get(labels[i]) || 0) + 1); around += 1; };
  for (let x = 0; x < width; x += 1) { visit(x); visit((height - 1) * width + x); }
  for (let y = 0; y < height; y += 1) { visit(y * width); visit(y * width + width - 1); }
  const [ground, seen] = [...edge].reduce((a, b) => (b[1] > a[1] ? b : a));
  if (seen / around < MIN_EDGE) return { photo: true, background: { data, width, height }, parts };
  const clear = data[labels.indexOf(ground) * 4 + 3] < 10;

  /** Recorta uma figura com a beirada suave e tira a mistura com a cor de trás. */
  const RING = 3;
  const cut = (blob, inside, behind) => {
    const box = cropOf(blob, width, height);
    const { w, h } = box;
    const out = new Uint8ClampedArray(w * h * 4);
    // Distância até o lado de fora, contada até RING; a beirada da imagem não conta como fora
    const depth = new Uint8Array(w * h);
    for (let p = 0; p < depth.length; p += 1) depth[p] = inside[(box.y + Math.floor(p / w)) * width + box.x + (p % w)] ? RING + 1 : 0;
    const mist = behind && blob.drawn ? mistOf(depth, box, behind) : null;
    if (mist) for (let p = 0; p < depth.length; p += 1) if (mist[p]) depth[p] = 0;
    for (let r = 1; r <= RING; r += 1)
      for (let y = 0; y < h; y += 1)
        for (let x = 0; x < w; x += 1) {
          const p = y * w + x;
          if (depth[p] <= r) continue;
          let near = false;
          for (let dy = -1; dy <= 1 && !near; dy += 1)
            for (let dx = -1; dx <= 1 && !near; dx += 1) {
              const [u, v] = [x + dx, y + dy];
              if (box.x + u < 0 || box.y + v < 0 || box.x + u >= width || box.y + v >= height) continue;
              near = u < 0 || v < 0 || u >= w || v >= h ? r === 1 : depth[v * w + u] === r - 1;
            }
          if (near) depth[p] = r;
        }
    for (const i of blob.pixels) {
      const x = (i % width) - box.x;
      const y = Math.floor(i / width) - box.y;
      const p = y * w + x;
      for (let k = 0; k < 4; k += 1) out[p * 4 + k] = data[i * 4 + k];
      if (!behind || depth[p] > RING) continue;
      // Cor cheia: o ponto mais de dentro por perto
      let core = p;
      let best = depth[p] * 100;
      for (let dy = -5; dy <= 5; dy += 1)
        for (let dx = -5; dx <= 5; dx += 1) {
          if (x + dx < 0 || y + dy < 0 || x + dx >= w || y + dy >= h) continue;
          const n = p + dy * w + dx;
          const score = depth[n] * 100 - dx * dx - dy * dy;
          if (depth[n] && score > best) { best = score; core = n; }
        }
      const full = ((box.y + Math.floor(core / w)) * width + box.x + (core % w)) * 4;
      let up = 0;
      let down = 0;
      let off = 0;
      for (let k = 0; k < 3; k += 1) {
        const back = behind(i, k);
        const axis = data[full + k] - back;
        up += (data[i * 4 + k] - back) * axis;
        down += axis * axis;
        off = Math.max(off, Math.abs(data[i * 4 + k] - back));
      }
      // Quase da cor do fundo e sem miolo por perto: é sujeira do JPG
      if (mist?.[p] ? !depth[core] : off < WEAK && depth[core] < 2) { out[p * 4 + 3] = 0; continue; }
      const alpha = down ? up / down : 1;
      if (alpha > 0.95 || down < 300) continue;
      for (let k = 0; k < 3; k += 1) out[p * 4 + k] = data[full + k];
      out[p * 4 + 3] = Math.max(0, alpha) * 255;
    }
    return { ...box, data: out };
  };

  /** Névoa em volta de uma figura forte: fina, quase da cor de trás e encostada no lado de fora. */
  const mistOf = (own, { x, y, w, h }, behind) => {
    const weak = new Uint8Array(w * h);
    let strong = 0;
    let size = 0;
    for (let p = 0; p < own.length; p += 1) {
      if (!own[p]) continue;
      const i = (y + Math.floor(p / w)) * width + x + (p % w);
      let off = 0;
      for (let k = 0; k < 3; k += 1) off = Math.max(off, Math.abs(data[i * 4 + k] - behind(i, k)));
      size += 1;
      if (off > 100) strong += 1;
      if (off < WEAK) weak[p] = 1;
    }
    if (strong < size * 0.3) return null;
    const out = new Uint8Array(w * h);
    for (const blob of blobs(weak, w, h, true)) {
      const open = blob.pixels.some((p) => !(p % w) || p % w === w - 1 || p < w || p >= w * (h - 1)
        || !own[p - 1] || !own[p + 1] || !own[p - w] || !own[p + w]);
      if (open && thickness(blob, weak, w) < 12) for (const p of blob.pixels) out[p] = 1;
    }
    return out;
  };

  const maskOf = (blob) => {
    const mask = new Uint8Array(total);
    for (const i of blob.pixels) mask[i] = 1;
    return mask;
  };

  /** O contorno, sem olhar os vãos, é o de um retângulo? */
  const cardLike = (blob, inside, { x, y, w, h }) => {
    if (blob.pixels.length < w * h * 0.3) return false;
    let gaps = 0;
    for (let v = 0; v < h; v += 1) {
      let from = 0;
      let to = w - 1;
      while (from < w && !inside[(y + v) * width + x + from]) from += 1;
      while (to >= from && !inside[(y + v) * width + x + to]) to -= 1;
      gaps += w - Math.max(0, to - from + 1);
    }
    return gaps < w * h * 0.03;
  };

  const roundLike = (blob, { w, h }) => Math.abs(blob.pixels.length / (w * h) - Math.PI / 4) < 0.03;
  /** Largura média do traço. */
  const thickness = (blob, mask, row = width) => {
    let rim = 0;
    for (const i of blob.pixels) if (!mask[i - 1] || !mask[i + 1] || !mask[i - row] || !mask[i + row]) rim += 1;
    return (2 * blob.pixels.length) / Math.max(1, rim);
  };

  /**
   * Sombras sobre o fundo: a cor do fundo escurecida, variando de tom. Saem como peças pretas
   * translúcidas, que escurecem o que estiver embaixo. → 1 nos pontos de sombra
   */
  const shadows = (model, label) => {
    const dark = new Float32Array(total); // quanto escurece, ou -1 se a cor não é a do fundo
    const stats = new Map();
    for (let i = 0; i < total; i += 1) {
      const back = [0, 1, 2].map((k) => Math.max(0, model.at(i, k)));
      const size = back[0] ** 2 + back[1] ** 2 + back[2] ** 2 || 1;
      const keep = (data[i * 4] * back[0] + data[i * 4 + 1] * back[1] + data[i * 4 + 2] * back[2]) / size;
      const off = Math.max(...back.map((b, k) => Math.abs(data[i * 4 + k] - b * keep)));
      dark[i] = off <= 16 && keep > 0.4 && keep <= 1.02 ? Math.max(0, 1 - keep) : -1;
      let s = stats.get(labels[i]);
      if (!s) stats.set(labels[i], (s = [0, 0, 0, 0]));
      s[0] += 1;
      if (dark[i] >= 0) { s[1] += 1; s[2] += dark[i]; s[3] += dark[i] ** 2; }
    }
    const soft = new Set([label]);
    for (const [id, [n, good, sum, squares]] of stats)
      if (n >= 20 && good > n * 0.85 && Math.sqrt(Math.max(0, squares / good - (sum / good) ** 2)) > SMOOTH) soft.add(id);
    const mask = new Uint8Array(total);
    for (let i = 0; i < total; i += 1) if (soft.has(labels[i]) && dark[i] > 0.015) mask[i] = 1;
    const out = new Uint8Array(total);
    for (const blob of blobs(mask, width, height, true)) {
      let strong = 0;
      for (const i of blob.pixels) if (dark[i] > 0.06) strong += 1;
      if (strong < smallest * 4) continue;
      const box = cropOf({ x0: blob.x0 - 4, y0: blob.y0 - 4, x1: blob.x1 + 4, y1: blob.y1 + 4 }, width, height);
      const alpha = new Float32Array(box.w * box.h);
      for (const i of blob.pixels) {
        out[i] = 1;
        alpha[(Math.floor(i / width) - box.y) * box.w + (i % width) - box.x] = dark[i];
      }
      // Entra um pouco por baixo das figuras, para não sobrar um filete claro na borda delas
      for (let round = 0; round < 4; round += 1) {
        const before = alpha.slice();
        for (let y = 1; y < box.h - 1; y += 1)
          for (let x = 1; x < box.w - 1; x += 1) {
            const p = y * box.w + x;
            if (before[p] || soft.has(labels[(box.y + y) * width + box.x + x])) continue;
            alpha[p] = Math.max(before[p - 1], before[p + 1], before[p - box.w], before[p + box.w]);
          }
      }
      const pixels = new Uint8ClampedArray(box.w * box.h * 4);
      for (let p = 0; p < alpha.length; p += 1) pixels[p * 4 + 3] = alpha[p] * 255;
      parts.push({ ...box, shape: null, fill: null, data: pixels });
    }
    return out;
  };

  /** Tira as figuras de cima de uma superfície e refaz o que havia atrás delas. */
  const peel = (domain, label, depth) => {
    const mine = [];
    if (domain) { for (const i of domain.pixels) if (labels[i] === label) mine.push(i); }
    else for (let i = 0; i < total; i += 1) if (labels[i] === label) mine.push(i);
    let model = clear && !domain ? null : surfaceModel(data, width, height, mine);
    if (!domain && model && model.even < EVEN) return null;
    if (model && model.even < 0.8 && domain) model = null;
    const shade = !domain && model ? shadows(model, label) : null;
    // Borda borrada liga figura e fundo na mesma superfície: conhecendo a cor do fundo, vale ela
    const isGround = (i) => (model && !domain ? data[i * 4 + 3] > 250 && model.error(i) <= model.limit
      : labels[i] === label || Boolean(model && data[i * 4 + 3] > 250 && model.error(i) <= model.limit));

    const mask = new Uint8Array(total);
    let inDomain = null;
    if (domain) {
      inDomain = new Uint8Array(total);
      for (const i of domain.pixels) inDomain[i] = 1;
      for (const i of domain.pixels) mask[i] = isGround(i) ? 0 : 1;
    } else for (let i = 0; i < total; i += 1) mask[i] = isGround(i) || shade?.[i] ? 0 : 1;

    let found = blobs(mask, width, height, !domain);
    // Dentro de um painel só vale o que está todo cercado por ele: o resto é o contorno do painel
    if (domain) found = found.filter((b) => b.pixels.every((i) => {
      const x = i % width;
      return (!x || inDomain[i - 1]) && (x === width - 1 || inDomain[i + 1])
        && (i < width || inDomain[i - width]) && (i + width >= total || inDomain[i + width]);
    }));
    // Brilho e filete de uma letra ou figura são dela; num cartão, são peças
    if (domain && !domain.card) {
      const thin = Math.min(domain.x1 - domain.x0, domain.y1 - domain.y0) * 0.05;
      found = found.filter((b) => thickness(b, mask) >= thin);
    }
    const all = joinSmall(found, width, height).sort((a, b) => b.pixels.length - a.pixels.length);
    // Lasca: fina demais ou sem pontos que destoem de verdade do fundo
    const isReal = (b) => {
      if (b.pixels.length < smallest || Math.min(b.x1 - b.x0, b.y1 - b.y0) < 2) return false;
      if (domain || !model) return true;
      let clearly = 0;
      for (const i of b.pixels) if (model.error(i) > model.limit * 2) clearly += 1;
      return clearly >= smallest / 2;
    };
    const real = all.map(isReal);
    found = joinStrokes(all.filter((_, i) => real[i]), data).slice(0, Math.max(0, MAX_PARTS - parts.length));

    const holes = new Uint8Array(total);
    // Lascas coladas numa peça são sujeira dela e somem do fundo; as soltas ficam onde estão
    if (!domain && model) all.forEach((b, k) => {
      if (real[k] || b.pixels.length > smallest * 8) return;
      if (found.some((f) => b.x0 <= f.x1 + RIM && b.x1 >= f.x0 - RIM && b.y0 <= f.y1 + RIM && b.y1 >= f.y0 - RIM))
        for (const i of b.pixels) holes[i] = 1;
    });
    const children = found.map((blob) => {
      const inside = maskOf(blob);
      const counts = new Map();
      for (const i of blob.pixels) counts.set(labels[i], (counts.get(labels[i]) || 0) + 1);
      const [main, size] = [...counts].reduce((a, b) => (b[1] > a[1] ? b : a));
      const panel = size >= blob.pixels.length * PANEL;
      // Desenho: quase tudo em poucas áreas de cor contínua. Foto se quebra em áreas miúdas
      let wide = 0;
      for (const n of counts.values()) if (n >= blob.pixels.length * 0.005) wide += n;
      blob.drawn = wide >= blob.pixels.length * 0.6;
      const { x, y, w, h } = cropOf(blob, width, height);
      // Foto com um ponto da cor do fundo no meio continua inteira, e num cartão esse ponto é
      // peça de dentro. Já o vão de um anel ou de uma letra é vão mesmo.
      const card = cardLike(blob, inside, { x, y, w, h });
      blob.card = panel && (card || roundLike(blob, { w, h }));
      const solid = blob.pixels.length > w * h * 0.7;
      if ((!panel && solid) || (panel && card)) {
        const open = new Uint8Array(w * h);
        for (let v = 0; v < h; v += 1) for (let u = 0; u < w; u += 1) open[v * w + u] = inside[(y + v) * width + x + u] ? 0 : 1;
        for (const hole of blobs(open, w, h, false)) {
          if (!hole.x0 || !hole.y0 || hole.x1 === w - 1 || hole.y1 === h - 1) continue;
          if (!panel && hole.pixels.length > w * h * 0.03) continue;
          for (const p of hole.pixels) {
            const i = (y + Math.floor(p / w)) * width + x + (p % w);
            inside[i] = 1;
            blob.pixels.push(i);
          }
        }
      }
      for (const i of blob.pixels) {
        const x = i % width;
        for (let dy = -2; dy <= 2; dy += 1)
          for (let dx = -2; dx <= 2; dx += 1) {
            const n = i + dy * width + dx;
            if (x + dx >= 0 && x + dx < width && n >= 0 && n < total && (!inDomain || inDomain[n])) holes[n] = 1;
          }
      }
      return { blob, main, panel };
    });

    const behind = model ? (i, k) => model.at(i, k) : null;
    // Sem degradê que sirva, a cor de trás é a do ponto do fundo mais próximo na linha
    const nearest = (i, k) => {
      for (let d = 1; d < 40; d += 1) {
        for (const n of [i - d, i + d, i - d * width, i + d * width])
          if (n >= 0 && n < total && labels[n] === label) return data[n * 4 + k];
      }
      return data[i * 4 + k];
    };
    for (const child of children) {
      const slot = parts.length;
      parts.push(null); // o painel fica embaixo do que sai de dentro dele
      const { blob, main, panel } = child;
      const inside = maskOf(blob); // refeita aqui: guardar uma por peça pesaria em imagem grande
      let flat = null;
      if (panel) {
        const rest = depth < MAX_DEPTH && blob.pixels.length > total * 0.004 ? peel(blob, main, depth + 1) : null;
        flat = flatColor(blob, main, inside, rest);
      }
      const outline = flat && crisp(blob, flat, clear && !domain ? null : behind || nearest);
      const shape = outline && shapeOf(outline.inside, outline.box);
      parts[slot] = shape ? { ...outline.box, shape, fill: flat, data: null } : { ...cut(blob, inside, clear && !domain ? null : behind || nearest), shape: null, fill: null };
    }

    if (clear && !domain) { for (let i = 0; i < total; i += 1) if (holes[i]) data[i * 4 + 3] = 0; }
    else if (model) {
      for (let i = 0; i < total; i += 1)
        if (holes[i] || shade?.[i]) { for (let k = 0; k < 3; k += 1) data[i * 4 + k] = Math.round(model.at(i, k)); data[i * 4 + 3] = 255; }
    } else if (children.length) rebuild({ data, width, height }, holes, 80);
    return holes;
  };

  /** Contorno firme de uma figura lisa: cada ponto é da peça ou do fundo, o que for mais parecido. */
  const crisp = (blob, fill, behind) => {
    const color = [1, 3, 5].map((k) => parseInt(fill.slice(k, k + 2), 16));
    const mask = new Uint8Array(total);
    let [x0, y0, x1, y1] = [width, height, -1, -1];
    for (const i of blob.pixels) {
      let own = 0;
      let back = 0;
      for (let k = 0; k < 3; k += 1) {
        own += (data[i * 4 + k] - color[k]) ** 2;
        back += behind ? (data[i * 4 + k] - behind(i, k)) ** 2 : 0;
      }
      if (behind ? own > back : data[i * 4 + 3] < 128) continue;
      mask[i] = 1;
      const x = i % width;
      const y = (i - x) / width;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    if (x1 < 0) return null;
    const box = cropOf({ x0, y0, x1, y1 }, width, height);
    return { box, inside: (x, y) => mask[(box.y + y) * width + box.x + x] === 1 };
  };

  /** Cor única de uma figura, sem contar a beirada; null se tiver degradê, contorno ou detalhe. */
  const flatColor = (blob, main, inside, holes) => {
    const levels = [0, 1, 2].map(() => new Uint32Array(256));
    let n = 0;
    for (const i of blob.pixels) if (labels[i] === main && !holes?.[i]) { for (let k = 0; k < 3; k += 1) levels[k][data[i * 4 + k]] += 1; n += 1; }
    if (!n) return null;
    const color = levels.map((list) => {
      let sum = 0;
      return list.findIndex((c) => { sum += c; return sum * 2 >= n; });
    });
    let odd = 0;
    for (const i of blob.pixels) {
      const x = i % width;
      const y = (i - x) / width;
      if (holes?.[i]) continue;
      if (Math.max(...color.map((c, k) => Math.abs(data[i * 4 + k] - c))) <= 6) continue;
      let off = 0;
      for (let k = 0; k < 3; k += 1) off = Math.max(off, Math.abs(data[i * 4 + k] - color[k]));
      // Bem na borda a cor é mistura; um pouco além, só a sujeira leve do JPG é perdoada
      const margin = off > 40 ? 3 : RIM;
      let rim = false;
      for (const [u, v] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-0.7, -0.7], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7]]) {
        const px = x + Math.round(u * margin);
        const py = y + Math.round(v * margin);
        if (px >= 0 && px < width && py >= 0 && py < height && (!inside[py * width + px] || holes?.[py * width + px])) rim = true;
      }
      if (!rim) odd += 1;
    }
    return odd > blob.pixels.length * 0.004 ? null : toHex(color);
  };

  if (!peel(null, ground, 0)) return { photo: true, background: { data, width, height }, parts };
  return { photo: false, background: clear ? null : { data, width, height }, parts };
}

/** Cor que manda numa peça → { color, share }: share é quanto dela tem essa cor. */
export function mainColor({ data, fill }) {
  if (!data) return { color: [1, 3, 5].map((k) => parseInt(fill.slice(k, k + 2), 16)), share: 1 };
  const seen = new Map();
  let total = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
    const s = seen.get(key) || [0, 0, 0, 0];
    s[0] += data[i]; s[1] += data[i + 1]; s[2] += data[i + 2]; s[3] += 1;
    seen.set(key, s);
    total += 1;
  }
  if (!total) return { color: [0, 0, 0], share: 0 };
  const top = [...seen.values()].reduce((a, b) => (b[3] > a[3] ? b : a));
  const color = top.slice(0, 3).map((v) => v / top[3]);
  let near = 0;
  for (let i = 0; i < data.length; i += 4)
    if (data[i + 3] >= 200 && color.every((c, k) => Math.abs(data[i + k] - c) <= 40)) near += 1;
  return { color, share: near / total };
}

/**
 * Peças que podem ser letras de uma palavra: mesma cor lisa, altura parecida, lado a lado.
 * → listas de posições em parts, da esquerda para a direita
 */
export function letterRows(parts) {
  const list = parts
    .map((p, i) => ({ i, p, ...mainColor(p) }))
    .filter(({ p, share }) => share >= 0.85 && p.h >= 12)
    .sort((a, b) => a.p.x + a.p.w / 2 - b.p.x - b.p.w / 2);
  const rows = [];
  for (const item of list) {
    const row = rows.find((r) => {
      const last = r[r.length - 1];
      const [a, b] = [last.p, item.p];
      const h = Math.min(a.h, b.h);
      const gap = b.x - a.x - a.w;
      return h / Math.max(a.h, b.h) > 0.6 && gap > -h * 0.3 && gap < h * 0.6
        && Math.abs(a.y + a.h / 2 - b.y - b.h / 2) < h * 0.45
        && last.color.every((c, k) => Math.abs(c - item.color[k]) <= 40);
    });
    if (row) row.push(item);
    else rows.push([item]);
  }
  // Só formas lisas em fila são botões ou marcadores, não letras
  return rows.filter((r) => r.length > 1 && r.some(({ p }) => !p.shape)).map((r) => r.map(({ i }) => i));
}

/** Inclinação da linha que passa pelo meio das peças, em graus. */
export function rowAngle(boxes) {
  const points = boxes.map((b) => [b.x + b.w / 2, b.y + b.h / 2]);
  const mean = [0, 1].map((k) => points.reduce((sum, p) => sum + p[k], 0) / points.length);
  let up = 0;
  let down = 0;
  for (const [x, y] of points) { up += (x - mean[0]) * (y - mean[1]); down += (x - mean[0]) ** 2; }
  const angle = down ? (Math.atan(up / down) * 180) / Math.PI : 0;
  return Math.abs(angle) < 2.5 ? 0 : angle;
}

/** O texto do quadro não tem espaço entre letras: a letra diminui para caber na mesma largura. */
function withoutSpacing(r, measure) {
  if (r.wrap || !r.spacing) return r;
  const width = Math.max(...r.text.split("\n").map((line) => measure(line, regionFont(r)).width));
  const q = width > r.w ? r.w / width : 1;
  const w = width * q;
  const h = r.h * q;
  return { ...r, spacing: 0, size: r.size * q, x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h };
}

/**
 * Peças → propriedades de elementos do quadro, na ordem de desenho.
 * at: { x, y, k } canto e escala; ids: mídia do fundo e de cada peça sem forma;
 * regions: textos da imagem, com o que a pessoa já tiver alterado.
 */
export function layersToElements({ size, parts, regions, at, ids, measure = null }) {
  const { k } = at;
  const place = (r) => ({ x: at.x + r.x * k, y: at.y + r.y * k, w: r.w * k, h: r.h * k });
  const out = [];
  // Fundo bloqueado: arrastar por cima dele escolhe as peças em vez de levá-lo junto
  if (ids.background) out.push(["image", { ...place({ x: 0, y: 0, ...size }), mediaId: ids.background, locked: true }]);
  parts.forEach((p, i) => {
    out.push(p.shape
      ? ["shape", { ...place(p), shape: p.shape, fill: p.fill, stroke: "transparent", strokeWidth: 0 }]
      : ["image", { ...place(p), mediaId: ids.parts[i] }]);
  });
  for (const region of regions) {
    if (region.deleted || !region.text.trim()) continue;
    const r = measure ? withoutSpacing(region, measure) : region;
    const box = place(r);
    const room = r.wrap ? 0 : r.size * k * 0.1; // folga para a última palavra não cair de linha
    const shift = r.align === "center" ? room / 2 : r.align === "right" ? room : 0;
    out.push(["text", {
      ...box, x: box.x - shift, w: box.w + room, rotation: r.rotation, text: r.text, font: r.font, size: r.size * k,
      color: r.color, bold: r.bold, italic: r.italic, align: r.align,
    }]);
  }
  return out;
}
