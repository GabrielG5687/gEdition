/** Contas da tela do editor de foto: contorno da seleção, corte e transformação livre. */

/**
 * Contorno da seleção (cobertura de 8 bits, w×h) como caminhos fechados, para o atributo d de um
 * <path> em unidades de amostra. Anda pelas arestas entre o que está dentro e o que está fora.
 */
export function contornoDaMascara({ w, h, pixels }) {
  const dentro = (x, y) => x >= 0 && y >= 0 && x < w && y < h && pixels[y * w + x] > 127;
  const passo = w + 1;
  // Cada aresta sai de um ponto da grade, com o lado de dentro à direita
  const saidas = new Map();
  const aresta = (de, para) => {
    const atual = saidas.get(de);
    if (atual === undefined) saidas.set(de, para);
    else saidas.set(de, [].concat(atual, para));
  };
  for (let y = 0; y < h; y += 1)
    for (let x = 0; x < w; x += 1) {
      if (!dentro(x, y)) continue;
      const p = y * passo + x;
      if (!dentro(x, y - 1)) aresta(p, p + 1);
      if (!dentro(x + 1, y)) aresta(p + 1, p + 1 + passo);
      if (!dentro(x, y + 1)) aresta(p + 1 + passo, p + passo);
      if (!dentro(x - 1, y)) aresta(p + passo, p);
    }
  const tirar = (de) => {
    const para = saidas.get(de);
    if (Array.isArray(para)) {
      const um = para.pop();
      if (para.length === 1) saidas.set(de, para[0]);
      return um;
    }
    saidas.delete(de);
    return para;
  };
  let d = "";
  let pontos = 0;
  for (const inicio of saidas.keys()) {
    let atual = inicio;
    let direcao = 0;
    while (saidas.has(atual)) {
      const proximo = tirar(atual);
      if (proximo - atual !== direcao) {
        d += `${direcao ? "L" : "M"}${atual % passo} ${Math.floor(atual / passo)}`;
        pontos += 1;
        direcao = proximo - atual;
      }
      atual = proximo;
    }
    d += "Z";
  }
  return { d, pontos };
}

export const areaEntre = (a, b, { quadrada = false, centro = false } = {}) => {
  let dx = b[0] - a[0];
  let dy = b[1] - a[1];
  if (quadrada) {
    const lado = Math.max(Math.abs(dx), Math.abs(dy));
    dx = lado * (dx < 0 ? -1 : 1);
    dy = lado * (dy < 0 ? -1 : 1);
  }
  const [x, y] = centro ? [a[0] - Math.abs(dx), a[1] - Math.abs(dy)] : [Math.min(a[0], a[0] + dx), Math.min(a[1], a[1] + dy)];
  const k = centro ? 2 : 1;
  return { x, y, w: Math.abs(dx) * k, h: Math.abs(dy) * k };
};

/** Puxa uma alça do corte. lado: [-1|0|1, -1|0|1]. proporcao = largura/altura, ou null. */
export function puxarCorte(area, lado, dx, dy, proporcao = null) {
  let { x, y, w, h } = area;
  if (lado[0] < 0) { x += dx; w -= dx; } else if (lado[0] > 0) w += dx;
  if (lado[1] < 0) { y += dy; h -= dy; } else if (lado[1] > 0) h += dy;
  w = Math.max(1, w);
  h = Math.max(1, h);
  if (proporcao) {
    if (lado[0]) h = w / proporcao;
    else w = h * proporcao;
    if (lado[0] < 0) x = area.x + area.w - w;
    if (lado[1] < 0) y = area.y + area.h - h;
    if (!lado[0]) x = area.x + (area.w - w) / 2;
    if (!lado[1]) y = area.y + (area.h - h) / 2;
  }
  return { x, y, w, h };
}

/** Maior área com a proporção pedida, no centro da imagem. */
export function corteInicial(docW, docH, proporcao = null) {
  if (!proporcao) return { x: 0, y: 0, w: docW, h: docH };
  const w = Math.min(docW, docH * proporcao);
  const h = w / proporcao;
  return { x: (docW - w) / 2, y: (docH - h) / 2, w, h };
}

/** Moldura ainda como abriu: arrastar dentro dela marca uma área nova em vez de movê-la. */
export const eImagemToda = ({ x, y, w, h }, docW, docH) => x === 0 && y === 0 && w === docW && h === docH;

// ---------------- transformação livre: quatro cantos em sentido horário, do alto à esquerda
export const cantosDe = ([x, y, w, h]) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
export const centroDe = (cantos) => [0, 1].map((i) => cantos.reduce((soma, c) => soma + c[i], 0) / 4);

export function girar(cantos, centro, graus) {
  const c = Math.cos((graus * Math.PI) / 180);
  const s = Math.sin((graus * Math.PI) / 180);
  return cantos.map(([x, y]) => {
    const [dx, dy] = [x - centro[0], y - centro[1]];
    return [centro[0] + dx * c - dy * s, centro[1] + dx * s + dy * c];
  });
}

/** Alças: 0–3 são os cantos, 4–7 o meio dos lados (cima, direita, baixo, esquerda). */
export const alcasDe = (cantos) => [...cantos, ...cantos.map((c, i) => [0, 1].map((k) => (c[k] + cantos[(i + 1) % 4][k]) / 2))];

/**
 * Leva a alça até o ponto, em volta do lado oposto (ou do centro). Vale também com a caixa
 * girada: as contas são feitas nos dois eixos dela.
 */
export function puxarAlca(cantos, alca, ponto, { livre = false, centro = false } = {}) {
  const fixo = centro ? centroDe(cantos) : alcasDe(cantos)[alca < 4 ? (alca + 2) % 4 : 4 + ((alca + 2) % 4)];
  const u = [cantos[1][0] - cantos[0][0], cantos[1][1] - cantos[0][1]];
  const v = [cantos[3][0] - cantos[0][0], cantos[3][1] - cantos[0][1]];
  const det = u[0] * v[1] - u[1] * v[0];
  if (Math.abs(det) < 1e-6) return cantos;
  const nosEixos = ([x, y]) => {
    const [dx, dy] = [x - fixo[0], y - fixo[1]];
    return [(dx * v[1] - dy * v[0]) / det, (dy * u[0] - dx * u[1]) / det];
  };
  const antes = nosEixos(alcasDe(cantos)[alca]);
  const agora = nosEixos(ponto);
  const minimo = (k) => (Math.abs(k) < 0.01 ? 0.01 * (k < 0 ? -1 : 1) : k);
  let sx = alca === 4 || alca === 6 ? 1 : minimo(agora[0] / antes[0]);
  let sy = alca === 5 || alca === 7 ? 1 : minimo(agora[1] / antes[1]);
  if (alca < 4 && !livre) {
    const k = Math.abs(sx) > Math.abs(sy) ? sx : sy;
    sx = k;
    sy = k;
  }
  return cantos.map((c) => {
    const [a, b] = nosEixos(c);
    return [0, 1].map((k) => fixo[k] + a * sx * u[k] + b * sy * v[k]);
  });
}

export const mover = (cantos, dx, dy) => cantos.map(([x, y]) => [x + dx, y + dy]);
export const medidas = (cantos) => ({
  w: Math.hypot(cantos[1][0] - cantos[0][0], cantos[1][1] - cantos[0][1]),
  h: Math.hypot(cantos[3][0] - cantos[0][0], cantos[3][1] - cantos[0][1]),
  graus: (Math.atan2(cantos[1][1] - cantos[0][1], cantos[1][0] - cantos[0][0]) * 180) / Math.PI,
});

// ---------------- cores
export const paraHex = (cor) => `#${cor.slice(0, 3).map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0")).join("")}`;

/** Camadas em lista, de cima para baixo, com o nível de cada uma. Grupos fechados escondem os filhos. */
export function emLista(camadas, fechados = new Set(), nivel = 0, pai = null) {
  return camadas.flatMap((c) => [
    { ...c, nivel, pai },
    ...(c.children && !fechados.has(c.id) ? emLista(c.children, fechados, nivel + 1, c.id) : []),
  ]);
}
