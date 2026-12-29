/**
 * Formas prontas do gEdition Draw, por assunto: [assunto, [[nome, formas], ...]].
 * O nome aparece embaixo da miniatura; manter curto.
 */
const BLUE = "#a5d8ff";
const GREEN = "#b2f2bb";
const YELLOW = "#ffec99";
const RED = "#ffc9c9";
const PURPLE = "#d0bfff";
const ORANGE = "#ffd8a8";
const GRAY = "#e9ecef";
const WHITE = "#ffffff";
const DARK = "#495057";
const ROUND = { roundness: { type: 3 } };
const CURVE = { roundness: { type: 2 } };

const fill = (backgroundColor) => ({ backgroundColor, fillStyle: "solid" });
const stroke = (strokeColor) => ({ strokeColor });
const label = (text, fontSize = 18) => ({ label: { text, fontSize } });

const box = (x, y, width, height, ...extra) =>
  Object.assign({ type: "rectangle", x, y, width, height }, ...extra);
const oval = (x, y, width, height, ...extra) =>
  Object.assign(box(x, y, width, height, ...extra), { type: "ellipse" });
const circle = (cx, cy, r, ...extra) =>
  oval(cx - r, cy - r, r * 2, r * 2, ...extra);
const text = (x, y, value, fontSize = 16) => ({
  type: "text",
  x,
  y,
  text: value,
  fontSize,
});

/** Linha pelos pontos, nas coordenadas do desenho. */
const path = (points, ...extra) => {
  const [[x, y]] = points;
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  return Object.assign(
    {
      type: "line",
      x,
      y,
      points: points.map(([px, py]) => [px - x, py - y]),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    },
    ...extra
  );
};
/** Forma fechada: aceita cor de fundo. */
const poly = (points, ...extra) => path([...points, points[0]], ...extra);
const arrow = (points, ...extra) =>
  Object.assign(path(points, ...extra), { type: "arrow" });
/** Pontos de um arco, em graus (0 = direita, 90 = embaixo). */
const arc = (cx, cy, r, from, to, steps = 12, ry = r) =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const angle = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
    return [cx + r * Math.cos(angle), cy + ry * Math.sin(angle)];
  });

const person = (x, y, color = YELLOW, s = 1) => [
  poly(
    [...arc(x, y + 58 * s, 26 * s, 180, 360, 10, 30 * s), [x + 26 * s, y + 66 * s], [x - 26 * s, y + 66 * s]],
    fill(color)
  ),
  circle(x, y + 14 * s, 14 * s, fill(WHITE)),
];
const cloud = (x, y, k, color) =>
  poly(
    [
      ...arc(x + 30 * k, y + 60 * k, 24 * k, 90, 250, 6),
      ...arc(x + 62 * k, y + 36 * k, 30 * k, 190, 320, 7),
      ...arc(x + 104 * k, y + 46 * k, 22 * k, 250, 380, 6),
      ...arc(x + 122 * k, y + 66 * k, 18 * k, 300, 450, 6),
    ],
    fill(color)
  );
const wheel = (cx, cy, r = 13) => [
  circle(cx, cy, r, fill(DARK)),
  circle(cx, cy, r * 0.4, fill(WHITE)),
];
const star = (cx, cy, r) =>
  Array.from({ length: 10 }, (_, i) => {
    const angle = ((i * 36 - 90) * Math.PI) / 180;
    const radius = i % 2 ? r * 0.42 : r;
    return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
  });

const FLOW = [
  ["Início ou fim", [oval(0, 0, 160, 70, fill(GREEN), label("Início"))]],
  ["Processo", [box(0, 0, 160, 80, fill(BLUE), ROUND, label("Processo"))]],
  [
    "Decisão",
    [Object.assign(box(0, 0, 170, 120, fill(YELLOW), label("Decisão?")), { type: "diamond" })],
  ],
  [
    "Dados",
    [
      poly([[30, 0], [180, 0], [150, 80], [0, 80]], fill(PURPLE)),
      text(66, 29, "Dados", 18),
    ],
  ],
  [
    "Documento",
    [
      poly([[0, 0], [150, 0], [150, 85], [112, 74], [75, 85], [38, 96], [0, 85]], fill(GRAY)),
      text(30, 28, "Documento", 18),
    ],
  ],
  [
    "Subprocesso",
    [
      box(0, 0, 180, 80, fill(BLUE), label("Subprocesso", 16)),
      path([[16, 0], [16, 80]]),
      path([[164, 0], [164, 80]]),
    ],
  ],
  [
    "Espera",
    [
      poly([[0, 0], [90, 0], ...arc(90, 40, 40, -90, 90, 10), [0, 80]], fill(ORANGE)),
      text(32, 29, "Espera", 18),
    ],
  ],
  ["Conector", [circle(30, 30, 30, fill(GRAY), label("A", 20))]],
  ["Seta Sim", [arrow([[0, 0], [170, 0]], label("Sim", 16))]],
  ["Seta Não", [arrow([[0, 0], [170, 0]], stroke("#e03131"), label("Não", 16))]],
  [
    "Raias por setor",
    [
      ...["Setor 1", "Setor 2", "Setor 3"].flatMap((name, i) => [
        box(0, i * 90, 420, 90),
        box(0, i * 90, 90, 90, fill([BLUE, GREEN, YELLOW][i]), label(name, 16)),
      ]),
    ],
  ],
  [
    "Fluxo pronto",
    [
      oval(35, 0, 130, 50, fill(GREEN), label("Início", 16)),
      arrow([[100, 52], [100, 82]]),
      box(25, 85, 150, 55, fill(BLUE), ROUND, label("Pedido", 16)),
      arrow([[100, 142], [100, 172]]),
      Object.assign(box(20, 175, 160, 100, fill(YELLOW), label("Aprovado?", 14)), {
        type: "diamond",
      }),
      arrow([[100, 277], [100, 317]]),
      text(110, 285, "Sim", 14),
      oval(35, 320, 130, 50, fill(GREEN), label("Fim", 16)),
      arrow([[182, 225], [240, 225]]),
      text(195, 200, "Não", 14),
      box(243, 198, 120, 55, fill(RED), ROUND, label("Corrigir", 16)),
      arrow([[303, 196], [303, 112], [178, 112]]),
    ],
  ],
];

const MARKS = [
  ["Seta", [arrow([[0, 0], [150, 0]])]],
  [
    "Vai e volta",
    [arrow([[0, 0], [150, 0]], { startArrowhead: "arrow", endArrowhead: "arrow" })],
  ],
  ["Seta curva", [arrow([[0, 60], [70, 0], [150, 50]], CURVE)]],
  [
    "Seta cheia",
    [poly([[0, 22], [90, 22], [90, 0], [150, 45], [90, 90], [90, 68], [0, 68]], fill(GREEN))],
  ],
  [
    "Pontilhado",
    [box(0, 0, 180, 110, { strokeStyle: "dashed" }, ROUND)],
  ],
  [
    "Passos 1 2 3",
    [1, 2, 3].map((n, i) =>
      circle(24 + i * 64, 24, 24, fill([BLUE, GREEN, YELLOW][i]), label(String(n), 20))
    ),
  ],
  [
    "Certo",
    [
      circle(35, 35, 35, fill(GREEN)),
      path([[18, 36], [30, 50], [54, 22]], stroke("#2f9e44"), { strokeWidth: 4 }),
    ],
  ],
  [
    "Errado",
    [
      circle(35, 35, 35, fill(RED)),
      path([[22, 22], [48, 48]], stroke("#e03131"), { strokeWidth: 4 }),
      path([[48, 22], [22, 48]], stroke("#e03131"), { strokeWidth: 4 }),
    ],
  ],
  [
    "Atenção",
    [
      poly([[50, 0], [100, 88], [0, 88]], fill(YELLOW)),
      path([[50, 30], [50, 58]], { strokeWidth: 4 }),
      circle(50, 72, 3, fill("#1e1e1e")),
    ],
  ],
  ["Dúvida", [circle(35, 35, 35, fill(PURPLE), label("?", 36))]],
  ["Destaque", [poly(star(45, 45, 45), fill(YELLOW))]],
  [
    "Local",
    [
      poly([...arc(35, 35, 35, 150, 390, 14), [35, 100]], fill(RED)),
      circle(35, 35, 13, fill(WHITE)),
    ],
  ],
];

const swot = [
  ["Forças", GREEN],
  ["Fraquezas", RED],
  ["Oportunidades", BLUE],
  ["Ameaças", YELLOW],
];
const IDEAS = [
  ["Bilhete", [box(0, 0, 140, 140, fill(YELLOW), label("Anotação"))]],
  [
    "Bilhetes",
    [YELLOW, GREEN, RED, BLUE].map((color, i) =>
      box((i % 2) * 115, Math.floor(i / 2) * 115, 105, 105, fill(color), label(`Ideia ${i + 1}`, 16))
    ),
  ],
  [
    "Balão de fala",
    [
      poly([[0, 0], [190, 0], [190, 80], [75, 80], [45, 110], [45, 80], [0, 80]], fill(GRAY)),
      text(44, 28, "Comentário", 18),
    ],
  ],
  [
    "Pensamento",
    [cloud(0, 0, 1.3, WHITE), circle(40, 128, 9, fill(WHITE)), circle(22, 148, 5, fill(WHITE)), text(66, 58, "Ideia", 20)],
  ],
  [
    "Lâmpada",
    [
      poly([...arc(40, 40, 38, 130, 410, 16), [56, 92], [24, 92]], fill(YELLOW)),
      path([[30, 50], [40, 62], [50, 50]]),
      path([[40, 62], [40, 90]]),
      box(24, 92, 32, 16, fill(GRAY)),
      path([[32, 114], [48, 114]]),
    ],
  ],
  [
    "Mapa mental",
    [
      ...[[40, 30], [40, 190], [360, 30], [360, 190]].map(([x, y]) =>
        path([[200, 110], [x < 200 ? 110 : 290, y], [x, y]], CURVE)
      ),
      oval(125, 75, 150, 70, fill(YELLOW), label("Tema", 20)),
      ...[[0, 8, BLUE], [0, 168, GREEN], [290, 8, RED], [290, 168, PURPLE]].map(
        ([x, y, color], i) => box(x, y, 110, 44, fill(color), ROUND, label(`Ideia ${i + 1}`, 16))
      ),
    ],
  ],
  [
    "Tarefas",
    [
      box(0, 0, 200, 150, fill(GRAY), ROUND),
      text(18, 14, "Tarefas", 18),
      ...[50, 80, 110].flatMap((y, i) => [
        box(18, y, 18, 18, fill(WHITE)),
        text(48, y - 1, `Tarefa ${i + 1}`),
      ]),
      path([[21, 58], [26, 64], [35, 50]], stroke("#2f9e44")),
    ],
  ],
  [
    "Etapas",
    [["A fazer", RED], ["Fazendo", YELLOW], ["Feito", GREEN]].flatMap(([name, color], i) => [
      box(i * 130, 0, 120, 190, ROUND),
      box(i * 130 + 8, 8, 104, 34, fill(color), label(name, 16)),
      box(i * 130 + 12, 54, 96, 36, fill(GRAY)),
    ]),
  ],
  [
    "Linha do tempo",
    [
      arrow([[0, 40], [360, 40]]),
      ...["Etapa 1", "Etapa 2", "Etapa 3"].flatMap((name, i) => [
        circle(50 + i * 110, 40, 10, fill(BLUE)),
        text(23 + i * 110, 0, name),
      ]),
    ],
  ],
  [
    "Cronograma",
    [
      box(0, 0, 380, 160),
      box(0, 0, 380, 32, fill(GRAY)),
      path([[100, 0], [100, 160]]),
      ...["Sem 1", "Sem 2", "Sem 3", "Sem 4"].map((name, i) => text(110 + i * 70, 7, name, 14)),
      ...["Etapa 1", "Etapa 2", "Etapa 3"].map((name, i) => text(14, 46 + i * 38, name, 14)),
      box(106, 42, 110, 24, fill(BLUE), ROUND),
      box(180, 80, 110, 24, fill(GREEN), ROUND),
      box(262, 118, 110, 24, fill(YELLOW), ROUND),
    ],
  ],
  [
    "SWOT",
    swot.flatMap(([name, color], i) => {
      const x = (i % 2) * 180;
      const y = Math.floor(i / 2) * 120;
      return [box(x, y, 175, 115, fill(color)), text(x + 12, y + 10, name, 16)];
    }),
  ],
  [
    "5W2H",
    [
      box(0, 0, 330, 252),
      ...["O quê?", "Por quê?", "Quem?", "Quando?", "Onde?", "Como?", "Quanto custa?"].flatMap(
        (name, i) => [
          box(0, i * 36, 120, 36, fill(i % 2 ? GRAY : BLUE)),
          text(10, i * 36 + 9, name, 14),
          box(120, i * 36, 210, 36),
        ]
      ),
    ],
  ],
  [
    "Prioridade",
    [
      ...[YELLOW, GREEN, GRAY, RED].map((color, i) =>
        box(30 + (i % 2) * 130, Math.floor(i / 2) * 95, 126, 91, fill(color))
      ),
      text(42, 10, "Planejar", 16),
      text(172, 10, "Fazer já", 16),
      text(42, 105, "Deixar", 16),
      text(172, 105, "Delegar", 16),
      arrow([[14, 188], [14, 0]]),
      arrow([[30, 204], [288, 204]]),
      text(120, 212, "Urgência", 14),
    ],
  ],
  [
    "Causa e efeito",
    [
      arrow([[0, 100], [290, 100]]),
      box(294, 70, 110, 60, fill(RED), ROUND, label("Problema", 16)),
      ...[40, 130, 220].flatMap((x, i) => [
        path([[x, 20], [x + 45, 100]]),
        path([[x, 180], [x + 45, 100]]),
        text(x - 28, -2, ["Pessoas", "Método", "Material"][i], 14),
        text(x - 28, 184, ["Máquina", "Medida", "Ambiente"][i], 14),
      ]),
    ],
  ],
  [
    "Ciclo PDCA",
    [["Planejar", BLUE, 180], ["Fazer", GREEN, 270], ["Agir", YELLOW, 90], ["Checar", RED, 0]].flatMap(
      ([name, color, from], i) => [
        poly([[110, 110], ...arc(110, 110, 110, from, from + 90, 9)], fill(color)),
        text([32, 132, 48, 128][i], [62, 62, 140, 140][i], name, 16),
      ]
    ),
  ],
  [
    "Meta",
    [
      circle(55, 55, 55, fill(RED)),
      circle(55, 55, 36, fill(WHITE)),
      circle(55, 55, 17, fill(RED)),
      arrow([[125, -12], [58, 52]], { strokeWidth: 3 }),
    ],
  ],
];

const NUMBERS = [
  [
    "Tabela",
    [
      box(0, 0, 270, 120),
      box(0, 0, 270, 40, fill(BLUE)),
      path([[0, 80], [270, 80]]),
      path([[90, 0], [90, 120]]),
      path([[180, 0], [180, 120]]),
    ],
  ],
  [
    "Colunas",
    [
      path([[0, 0], [0, 130], [190, 130]]),
      ...[[60, BLUE], [90, GREEN], [45, YELLOW], [110, RED]].map(([h, color], i) =>
        box(14 + i * 43, 130 - h, 30, h, fill(color))
      ),
    ],
  ],
  [
    "Evolução",
    [
      path([[0, 0], [0, 130], [190, 130]]),
      path([[10, 110], [55, 75], [100, 88], [145, 40], [185, 14]], stroke("#1971c2"), {
        strokeWidth: 4,
      }),
      ...[[55, 75], [100, 88], [145, 40]].map(([x, y]) => circle(x, y, 5, fill(BLUE))),
    ],
  ],
  [
    "Pizza",
    [
      [-90, 60, BLUE],
      [60, 170, GREEN],
      [170, 270, YELLOW],
    ].map(([from, to, color]) =>
      poly([[65, 65], ...arc(65, 65, 65, from, to, 14)], fill(color))
    ),
  ],
  [
    "Indicador",
    [
      box(0, 0, 180, 100, fill(GREEN), ROUND),
      text(16, 12, "Vendas do mês", 14),
      text(16, 38, "R$ 0,00", 28),
      text(16, 76, "+0% no mês", 12),
    ],
  ],
  [
    "Funil",
    [
      poly([[0, 0], [220, 0], [190, 45], [30, 45]], fill(BLUE)),
      poly([[33, 50], [187, 50], [157, 95], [63, 95]], fill(GREEN)),
      poly([[66, 100], [154, 100], [130, 145], [90, 145]], fill(YELLOW)),
      text(78, 13, "Contatos", 16),
      text(75, 63, "Propostas", 16),
      text(87, 113, "Vendas", 14),
    ],
  ],
  [
    "Pirâmide",
    [
      poly([[100, 0], [133, 55], [67, 55]], fill(RED)),
      poly([[64, 60], [136, 60], [166, 110], [34, 110]], fill(YELLOW)),
      poly([[31, 115], [169, 115], [200, 165], [0, 165]], fill(GREEN)),
    ],
  ],
  [
    "Calendário",
    [
      box(0, 10, 150, 120, fill(WHITE), ROUND),
      box(0, 10, 150, 32, fill(RED), ROUND),
      path([[38, 0], [38, 22]], { strokeWidth: 4 }),
      path([[112, 0], [112, 22]], { strokeWidth: 4 }),
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) =>
        box(17 + (i % 4) * 31, 56 + Math.floor(i / 4) * 34, 22, 22, fill(i === 5 ? YELLOW : GRAY))
      ),
    ],
  ],
  ["Dinheiro", [
    box(0, 0, 160, 80, fill(GREEN)),
    circle(80, 40, 24, fill(WHITE), label("R$", 18)),
    circle(20, 40, 5),
    circle(140, 40, 5),
  ]],
  [
    "Contrato",
    [
      poly([[0, 0], [80, 0], [110, 30], [110, 145], [0, 145]], fill(WHITE)),
      path([[80, 0], [80, 30], [110, 30]]),
      ...[45, 62, 79].map((y) => path([[16, y], [94, y]])),
      path([[18, 122], [32, 106], [40, 124], [54, 108], [70, 120]], CURVE, stroke("#1971c2")),
    ],
  ],
  [
    "Aprovado",
    [
      box(0, 0, 190, 60, stroke("#2f9e44"), { strokeWidth: 4 }, ROUND, label("APROVADO", 24)),
    ],
  ],
  [
    "Pasta",
    [
      poly([[0, 0], [50, 0], [64, 16], [140, 16], [140, 100], [0, 100]], fill(ORANGE)),
      path([[0, 34], [140, 34]]),
    ],
  ],
];

const PEOPLE = [
  ["Pessoa", [...person(30, 0), text(3, 74, "Pessoa")]],
  ["Equipe", [...person(30, 14, BLUE), ...person(130, 14, GREEN), ...person(80, 0, YELLOW, 1.2)]],
  [
    "Organograma",
    [
      box(110, 0, 140, 50, fill(BLUE), ROUND, label("Gerência", 16)),
      path([[180, 50], [180, 80]]),
      path([[60, 110], [60, 80], [300, 80], [300, 110]]),
      path([[180, 80], [180, 110]]),
      ...["Setor 1", "Setor 2", "Setor 3"].map((name, i) =>
        box(5 + i * 120, 110, 110, 50, fill(GREEN), ROUND, label(name, 16))
      ),
    ],
  ],
  [
    "Reunião",
    [
      ...[40, 100, 160].flatMap((x) => [
        circle(x, 12, 12, fill(YELLOW)),
        circle(x, 128, 12, fill(BLUE)),
      ]),
      box(10, 32, 180, 76, fill(ORANGE), ROUND, label("Reunião", 18)),
    ],
  ],
  [
    "Atendimento",
    [
      ...person(30, 0, BLUE),
      ...person(170, 0, GREEN),
      box(68, 52, 64, 60, fill(ORANGE)),
      path([[60, 52], [140, 52]], { strokeWidth: 4 }),
    ],
  ],
  [
    "Conversa",
    [
      poly([[0, 0], [120, 0], [120, 50], [35, 50], [18, 68], [18, 50], [0, 50]], fill(BLUE)),
      poly([[60, 62], [180, 62], [180, 112], [162, 112], [162, 130], [145, 112], [60, 112]], fill(GREEN)),
      path([[16, 18], [100, 18]]),
      path([[16, 32], [76, 32]]),
      path([[76, 80], [160, 80]]),
      path([[76, 95], [136, 95]]),
    ],
  ],
  [
    "E-mail",
    [box(0, 0, 140, 90, fill(WHITE)), path([[0, 0], [70, 52], [140, 0]])],
  ],
  [
    "Aviso",
    [
      poly([[0, 34], [30, 34], [100, 0], [100, 100], [30, 66], [0, 66]], fill(ORANGE)),
      path([[16, 66], [28, 100], [44, 100], [36, 69]]),
      path([[114, 30], [134, 18]]),
      path([[116, 50], [140, 50]]),
      path([[114, 70], [134, 82]]),
    ],
  ],
  [
    "Aniversário",
    [
      box(10, 60, 120, 56, fill(RED), ROUND),
      path([[10, 82], [30, 92], [50, 80], [70, 92], [90, 80], [110, 92], [130, 82]], CURVE),
      ...[40, 70, 100].flatMap((x) => [
        path([[x, 60], [x, 34]], { strokeWidth: 4 }),
        oval(x - 4, 16, 8, 14, fill(YELLOW)),
      ]),
      path([[0, 118], [140, 118]]),
    ],
  ],
  [
    "Troféu",
    [
      path([[25, 14], [0, 14], [6, 46], [32, 52]]),
      path([[85, 14], [110, 14], [104, 46], [78, 52]]),
      poly([[22, 0], [88, 0], [82, 48], [64, 68], [46, 68], [28, 48]], fill(YELLOW)),
      path([[55, 68], [55, 92]], { strokeWidth: 4 }),
      box(30, 92, 50, 16, fill(ORANGE)),
    ],
  ],
  [
    "Crachá",
    [
      path([[40, 24], [55, 0], [70, 24]]),
      box(0, 24, 110, 140, fill(WHITE), ROUND),
      box(0, 24, 110, 28, fill(BLUE), ROUND),
      ...person(55, 60, GREEN, 0.8),
      path([[24, 128], [86, 128]]),
      path([[34, 144], [76, 144]]),
    ],
  ],
  [
    "Saúde",
    [
      box(0, 18, 130, 90, fill(WHITE), ROUND),
      path([[42, 18], [42, 0], [88, 0], [88, 18]]),
      poly(
        [[56, 38], [74, 38], [74, 54], [90, 54], [90, 72], [74, 72], [74, 88], [56, 88], [56, 72], [40, 72], [40, 54], [56, 54]],
        fill(RED)
      ),
    ],
  ],
];

const STORE = [
  [
    "Loja",
    [
      box(10, 40, 180, 110, fill(WHITE)),
      ...[0, 1, 2, 3, 4].map((i) =>
        poly(
          [[i * 40, 40], [10 + i * 36, 8], [46 + i * 36, 8], [40 + i * 40, 40], ...arc(20 + i * 40, 40, 20, 0, 180, 6, 14)],
          fill(i % 2 ? WHITE : RED)
        )
      ),
      box(124, 78, 44, 72, fill(BLUE)),
      box(28, 74, 78, 46, fill(BLUE)),
    ],
  ],
  [
    "Gôndola",
    [
      box(0, 0, 170, 140, fill(GRAY)),
      ...[0, 1, 2].flatMap((row) => [
        path([[0, 46 + row * 47], [170, 46 + row * 47]], { strokeWidth: 4 }),
        ...[0, 1, 2, 3].map((i) =>
          box(12 + i * 39, 16 + row * 47, 26, 28, fill([BLUE, GREEN, YELLOW, RED][(i + row) % 4]))
        ),
      ]),
    ],
  ],
  [
    "Carrinho",
    [
      path([[0, 0], [22, 0], [44, 76], [122, 76]], { strokeWidth: 4 }),
      poly([[27, 16], [136, 16], [122, 62], [40, 62]], fill(BLUE)),
      path([[33, 38], [129, 38]]),
      path([[62, 16], [66, 62]]),
      path([[98, 16], [95, 62]]),
      ...wheel(54, 92, 9),
      ...wheel(112, 92, 9),
    ],
  ],
  [
    "Sacola",
    [
      path([...arc(50, 34, 20, 180, 360, 8, 30)]),
      poly([[8, 32], [92, 32], [100, 120], [0, 120]], fill(ORANGE)),
    ],
  ],
  [
    "Preço",
    [
      poly([[0, 40], [34, 0], [170, 0], [170, 80], [34, 80]], fill(YELLOW)),
      circle(32, 40, 6, fill(WHITE)),
      text(52, 25, "R$ 0,00", 24),
    ],
  ],
  [
    "Promoção",
    [
      poly(
        Array.from({ length: 24 }, (_, i) => {
          const angle = (i * 15 * Math.PI) / 180;
          const r = i % 2 ? 50 : 65;
          return [65 + r * Math.cos(angle), 65 + r * Math.sin(angle)];
        }),
        fill(RED)
      ),
      text(38, 48, "-20%", 26),
    ],
  ],
  [
    "Caixa",
    [
      box(20, 0, 80, 34, fill(BLUE)),
      path([[60, 34], [60, 50]]),
      box(0, 50, 130, 44, fill(GRAY), ROUND),
      ...[0, 1, 2, 3, 4, 5].map((i) =>
        box(16 + (i % 3) * 18, 58 + Math.floor(i / 3) * 16, 11, 10, fill(WHITE))
      ),
      box(82, 58, 34, 14, fill(GREEN)),
      box(0, 94, 130, 24, fill(ORANGE)),
    ],
  ],
  [
    "Volume",
    [
      poly([[0, 28], [60, 0], [120, 28], [60, 56]], fill(ORANGE)),
      poly([[0, 28], [60, 56], [60, 126], [0, 98]], fill(ORANGE)),
      poly([[120, 28], [60, 56], [60, 126], [120, 98]], fill(YELLOW)),
      path([[30, 14], [90, 42], [90, 62]]),
    ],
  ],
  [
    "Palete",
    [
      ...[0, 1, 2].flatMap((i) => [box(5 + i * 52, 50, 48, 44, fill(ORANGE))]),
      ...[0, 1].map((i) => box(31 + i * 52, 4, 48, 44, fill(YELLOW))),
      box(0, 96, 164, 10, fill(GRAY)),
      ...[0, 1, 2].map((i) => box(4 + i * 67, 106, 22, 14, fill(GRAY))),
    ],
  ],
  [
    "Caminhão",
    [
      box(0, 0, 130, 80, fill(BLUE)),
      poly([[130, 26], [164, 26], [188, 54], [188, 80], [130, 80]], fill(WHITE)),
      poly([[140, 34], [160, 34], [174, 54], [140, 54]], fill(GRAY)),
      ...wheel(34, 84),
      ...wheel(158, 84),
    ],
  ],
  [
    "Empilhadeira",
    [
      path([[62, 46], [62, 0], [104, 0], [116, 46]], { strokeWidth: 3 }),
      poly([[20, 46], [116, 46], [122, 84], [10, 84], [10, 60]], fill(YELLOW)),
      path([[132, 4], [132, 92], [176, 92]], { strokeWidth: 4 }),
      box(138, 54, 36, 34, fill(ORANGE)),
      ...wheel(34, 88),
      ...wheel(104, 88),
    ],
  ],
  [
    "Depósito",
    [
      poly([[0, 50], [100, 0], [200, 50], [200, 140], [0, 140]], fill(GRAY)),
      box(50, 70, 100, 70, fill(WHITE)),
      ...[88, 105, 122].map((y) => path([[50, y], [150, y]])),
    ],
  ],
  [
    "Entrega",
    [
      circle(8, 92, 20, fill(GREEN), label("A", 14)),
      path([[30, 86], [70, 40], [120, 84], [172, 40]], CURVE, { strokeStyle: "dashed" }),
      poly([...arc(186, 14, 16, 150, 390, 10), [186, 46]], fill(RED)),
      circle(186, 14, 5, fill(WHITE)),
    ],
  ],
  [
    "Alimentos",
    [
      poly(
        [[50, 26], ...arc(28, 58, 30, 260, 90, 9, 36), [50, 98], ...arc(72, 58, 30, 90, -80, 9, 36)],
        fill(RED)
      ),
      path([[50, 26], [54, 4]], { strokeWidth: 3 }),
      poly([[54, 14], [70, 0], [84, 6], [72, 18]], fill(GREEN)),
    ],
  ],
];

const BUILDING = [
  [
    "Sala",
    [
      path([[150, 140], [220, 140], [220, 0], [0, 0], [0, 140], [100, 140]], { strokeWidth: 4 }),
      path([[100, 140], [100, 90]]),
      path(arc(100, 140, 50, -90, 0, 8), { strokeStyle: "dashed" }),
      text(90, 50, "Sala", 20),
    ],
  ],
  [
    "Porta",
    [
      path([[0, 70], [20, 70]], { strokeWidth: 4 }),
      path([[90, 70], [110, 70]], { strokeWidth: 4 }),
      path([[20, 70], [20, 0]]),
      path(arc(20, 70, 70, -90, 0, 9), { strokeStyle: "dashed" }),
    ],
  ],
  [
    "Janela",
    [
      path([[0, 8], [20, 8]], { strokeWidth: 4 }),
      path([[120, 8], [140, 8]], { strokeWidth: 4 }),
      box(20, 0, 100, 16, fill(BLUE)),
      path([[20, 8], [120, 8]]),
    ],
  ],
  [
    "Escada",
    [
      box(0, 0, 150, 60),
      ...[1, 2, 3, 4, 5, 6].map((i) => path([[i * 21.4, 0], [i * 21.4, 60]])),
      arrow([[10, 30], [140, 30]]),
    ],
  ],
  [
    "Medida",
    [
      arrow([[0, 28], [180, 28]], { startArrowhead: "bar", endArrowhead: "bar" }),
      text(64, 2, "0,00 m", 16),
    ],
  ],
  [
    "Mesa",
    [
      box(0, 0, 120, 60, fill(ORANGE), ROUND),
      box(38, 6, 44, 22, fill(GRAY)),
      circle(60, 84, 18, fill(BLUE)),
    ],
  ],
  [
    "Mesa redonda",
    [
      ...[0, 90, 180, 270].map((angle) => {
        const [[x, y]] = arc(70, 70, 56, angle, angle, 1);
        return circle(x, y, 14, fill(BLUE));
      }),
      circle(70, 70, 40, fill(ORANGE)),
    ],
  ],
  [
    "Banheiro",
    [
      box(0, 0, 60, 22, fill(WHITE), ROUND),
      oval(6, 22, 48, 62, fill(WHITE)),
      oval(15, 33, 30, 40, fill(BLUE)),
    ],
  ],
  [
    "Vagas",
    [
      path([[0, 100], [0, 0], [180, 0], [180, 100]]),
      path([[60, 0], [60, 100]]),
      path([[120, 0], [120, 100]]),
      box(72, 14, 36, 72, fill(BLUE), ROUND),
      box(78, 30, 24, 14, fill(WHITE)),
    ],
  ],
  [
    "Árvore",
    [
      box(38, 70, 14, 46, fill(ORANGE)),
      circle(45, 42, 42, fill(GREEN)),
    ],
  ],
  [
    "Prédio",
    [
      box(0, 0, 110, 160, fill(GRAY)),
      ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) =>
        box(14 + (i % 3) * 30, 14 + Math.floor(i / 3) * 34, 20, 22, fill(BLUE))
      ),
      box(42, 122, 26, 38, fill(ORANGE)),
    ],
  ],
  [
    "Obra",
    [
      poly([...arc(60, 62, 46, 180, 360, 12), [120, 62], [120, 76], [0, 76], [0, 62]], fill(YELLOW)),
      path([[46, 18], [46, 50]]),
      path([[74, 18], [74, 50]]),
    ],
  ],
];

const TECH = [
  [
    "Computador",
    [
      box(0, 0, 160, 100, fill(GRAY), ROUND),
      box(10, 10, 140, 80, fill(BLUE)),
      poly([[68, 100], [92, 100], [98, 124], [62, 124]], fill(GRAY)),
      path([[44, 126], [116, 126]], { strokeWidth: 4 }),
    ],
  ],
  [
    "Notebook",
    [
      box(20, 0, 130, 84, fill(GRAY), ROUND),
      box(29, 9, 112, 66, fill(BLUE)),
      poly([[20, 86], [150, 86], [170, 106], [0, 106]], fill(GRAY)),
    ],
  ],
  [
    "Celular",
    [
      box(0, 0, 110, 200, ROUND, fill(WHITE)),
      box(8, 20, 94, 150, fill(GRAY)),
      circle(55, 185, 7),
    ],
  ],
  [
    "Janela de site",
    [
      box(0, 0, 260, 170, fill(WHITE)),
      path([[0, 32], [260, 32]]),
      circle(17, 16, 5, fill(RED)),
      circle(33, 16, 5, fill(YELLOW)),
      circle(49, 16, 5, fill(GREEN)),
      box(66, 8, 180, 16, fill(GRAY)),
    ],
  ],
  [
    "Formulário",
    [
      box(0, 0, 210, 200, fill(WHITE), ROUND),
      text(18, 14, "Nome", 14),
      box(18, 34, 174, 28, fill(GRAY)),
      text(18, 74, "Mensagem", 14),
      box(18, 94, 174, 48, fill(GRAY)),
      box(112, 156, 80, 30, fill(GREEN), ROUND, label("Enviar", 14)),
    ],
  ],
  ["Botão", [box(0, 0, 130, 46, fill(BLUE), ROUND, label("Botão"))]],
  [
    "Banco de dados",
    [
      poly([[0, 18], ...arc(60, 122, 60, 180, 0, 12, 18), [120, 18]], fill(BLUE)),
      oval(0, 0, 120, 36, fill(BLUE)),
      text(35, 66, "Dados", 18),
    ],
  ],
  [
    "Servidor",
    [0, 1, 2].flatMap((i) => [
      box(0, i * 42, 130, 38, fill(GRAY), ROUND),
      circle(18, 19 + i * 42, 5, fill(GREEN)),
      path([[60, 19 + i * 42], [114, 19 + i * 42]]),
    ]),
  ],
  ["Nuvem", [cloud(0, 0, 1.2, BLUE)]],
  [
    "Impressora",
    [
      box(28, 0, 84, 36, fill(WHITE)),
      box(0, 34, 140, 56, fill(GRAY), ROUND),
      box(28, 70, 84, 50, fill(WHITE)),
      path([[42, 88], [98, 88]]),
      path([[42, 102], [80, 102]]),
      circle(122, 50, 4, fill(GREEN)),
    ],
  ],
  [
    "Internet",
    [
      ...[70, 47, 24].map((r) => path(arc(70, 76, r, 220, 320, 10), { strokeWidth: 4 })),
      circle(70, 74, 6, fill("#1e1e1e")),
    ],
  ],
  [
    "Segurança",
    [
      path(arc(45, 40, 26, 180, 360, 10, 38), { strokeWidth: 4 }),
      box(0, 42, 90, 70, fill(YELLOW), ROUND),
      circle(45, 70, 8, fill("#1e1e1e")),
      path([[45, 74], [45, 92]], { strokeWidth: 4 }),
    ],
  ],
];

export const LIBRARY_SECTIONS = [
  ["Fluxograma", FLOW],
  ["Setas e marcações", MARKS],
  ["Ideias e planejamento", IDEAS],
  ["Gestão e números", NUMBERS],
  ["Pessoas e comunicação", PEOPLE],
  ["Loja e logística", STORE],
  ["Espaços e obras", BUILDING],
  ["Tecnologia", TECH],
];
