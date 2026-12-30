/** Modelos prontos do gQuadro: cada um devolve os elementos a partir do ponto (0, 0). */
import { NOTE_COLORS, createElement } from "./quadroDocument.logic.js";

const [YELLOW, ORANGE, PINK, , PURPLE, BLUE, GREEN, GRAY] = NOTE_COLORS;
const make = (type, x, y, w, h, props) => createElement(type, { x, y, w, h, ...props });
const title = (text, x, y, w, size = 40) =>
  make("text", x, y, w, size * 1.25, { text, size, bold: true });
const section = (text, x, y, w, h, fill = "#ffffff") => make("section", x, y, w, h, { text, fill });
const note = (x, y, fill, text = "", size = 160) => make("note", x, y, size, size, { fill, text, size: 20 });
const shape = (kind, x, y, w, h, text, fill, stroke, props) =>
  make("shape", x, y, w, h, { shape: kind, text, fill, stroke, size: 20, ...props });
const link = (from, fromSide, to, toSide, props) =>
  createElement("line", {
    a: { x: 0, y: 0, ref: from.id, side: fromSide },
    b: { x: 0, y: 0, ref: to.id, side: toSide },
    route: "elbow",
    stroke: "#4b5563",
    strokeWidth: 2,
    ...props,
  });

function brainstorm() {
  const notes = [YELLOW, ORANGE, PINK, PURPLE, BLUE, GREEN].flatMap((color, i) => {
    const x = 40 + (i % 3) * 380;
    const y = 140 + Math.floor(i / 3) * 220;
    return [note(x, y, color, i ? "" : "Escreva uma ideia"), note(x + 176, y, color)];
  });
  return [
    section("Chuva de ideias", 0, 0, 1180, 580),
    title("Qual problema queremos resolver?", 40, 40, 1000),
    ...notes,
  ];
}

function kanban() {
  return [
    ["A fazer", "#fef3c7", YELLOW, ["Primeira tarefa", "Outra tarefa"]],
    ["Em andamento", "#dbeafe", BLUE, ["O que está sendo feito"]],
    ["Em revisão", "#ede9fe", PURPLE, []],
    ["Concluído", "#dcfce7", GREEN, ["Já entregue"]],
  ].flatMap(([name, fill, color, tasks], i) => [
    section(name, i * 280, 0, 260, 640, fill),
    ...tasks.map((text, n) => note(i * 280 + 40, 30 + n * 196, color, text, 180)),
  ]);
}

function flowchart() {
  const start = shape("roundRect", 220, 0, 200, 80, "Início", "#bbf7d0", "#15803d");
  const step = shape("rect", 220, 150, 200, 90, "Receber o pedido", "#dbeafe", "#2563eb");
  const choice = shape("diamond", 200, 310, 240, 170, "Está completo?", "#fef3c7", "#d97706");
  const yes = shape("rect", 220, 560, 200, 90, "Processar", "#dbeafe", "#2563eb");
  const no = shape("rect", 560, 350, 200, 90, "Pedir o que falta", "#fee2e2", "#dc2626");
  const end = shape("roundRect", 220, 720, 200, 80, "Fim", "#bbf7d0", "#15803d");
  return [
    link(start, "b", step, "t"),
    link(step, "b", choice, "t"),
    link(choice, "b", yes, "t"),
    link(choice, "r", no, "l"),
    link(no, "t", step, "r"),
    link(yes, "b", end, "t"),
    start, step, choice, yes, no, end,
    title("Sim", 335, 500, 60, 18),
    title("Não", 470, 362, 60, 18),
  ];
}

function mindMap() {
  const center = shape("ellipse", 420, 240, 260, 140, "Tema central", "#be185d", "#9d174d", { color: "#ffffff", size: 26, bold: true });
  const branches = [
    [0, 40, "#dbeafe", "#2563eb"], [0, 270, "#dcfce7", "#15803d"], [0, 500, "#fef3c7", "#d97706"],
    [880, 40, "#ede9fe", "#7c3aed"], [880, 270, "#fee2e2", "#dc2626"], [880, 500, "#ccfbf1", "#0f766e"],
  ].map(([x, y, fill, stroke], i) => ({
    left: x === 0,
    el: shape("roundRect", x, y, 220, 80, `Assunto ${i + 1}`, fill, stroke),
  }));
  return [
    ...branches.map(({ left, el }) =>
      link(center, left ? "l" : "r", el, left ? "r" : "l", { route: "curve", endArrow: false, stroke: el.stroke, strokeWidth: 3 })
    ),
    center,
    ...branches.map(({ el }) => el),
  ];
}

const grid = (heading, cells) => [
  title(heading, 0, 0, 1000),
  ...cells.flatMap(([name, fill, color], i) => {
    const x = (i % 2) * 520;
    const y = 120 + Math.floor(i / 2) * 370;
    return [section(name, x, y, 500, 310, fill), note(x + 30, y + 40, color, "", 170), note(x + 230, y + 40, color, "", 170)];
  }),
];
const swot = () => grid("Análise SWOT", [
  ["Forças", "#dcfce7", GREEN], ["Fraquezas", "#fee2e2", PINK],
  ["Oportunidades", "#dbeafe", BLUE], ["Ameaças", "#ffedd5", ORANGE],
]);
const priorities = () => grid("Matriz de prioridades", [
  ["Urgente e importante: fazer já", "#fee2e2", PINK], ["Importante, sem urgência: planejar", "#dbeafe", BLUE],
  ["Urgente, pouco importante: delegar", "#fef3c7", YELLOW], ["Nem um nem outro: eliminar", "#f3f4f6", GRAY],
]);

function retrospective() {
  return [
    title("Retrospectiva", 0, 0, 800),
    ...[
      ["O que foi bem", "#dcfce7", GREEN], ["O que pode melhorar", "#fee2e2", PINK], ["Próximas ações", "#dbeafe", BLUE],
    ].flatMap(([name, fill, color], i) => [
      section(name, i * 400, 120, 380, 560, fill),
      ...[0, 1, 2, 3].map((n) => note(i * 400 + 20 + (n % 2) * 176, 150 + Math.floor(n / 2) * 180, color)),
    ]),
  ];
}

function timeline() {
  const steps = ["Início", "Planejamento", "Execução", "Testes", "Entrega"].map((text, i) =>
    shape("ellipse", i * 240, 120, 130, 130, text, ["#dbeafe", "#ede9fe", "#fce7f3", "#ffedd5", "#dcfce7"][i], ["#2563eb", "#7c3aed", "#be185d", "#ea580c", "#15803d"][i], { size: 18 })
  );
  return [
    title("Linha do tempo", 0, 0, 800),
    ...steps.slice(1).map((el, i) => link(steps[i], "r", el, "l", { route: "straight", strokeWidth: 3 })),
    ...steps,
    ...steps.map((el, i) => make("text", el.x - 25, 270, 180, 50, { text: "Data e descrição", size: 16, align: "center", color: i % 2 ? "#4b5563" : "#111827" })),
  ];
}

export const TEMPLATES = [
  { id: "brainstorm", label: "Chuva de ideias", build: brainstorm },
  { id: "kanban", label: "Quadro Kanban", build: kanban },
  { id: "fluxograma", label: "Fluxograma", build: flowchart },
  { id: "mapa", label: "Mapa mental", build: mindMap },
  { id: "swot", label: "Análise SWOT", build: swot },
  { id: "prioridades", label: "Matriz de prioridades", build: priorities },
  { id: "retro", label: "Retrospectiva", build: retrospective },
  { id: "linha", label: "Linha do tempo", build: timeline },
];
