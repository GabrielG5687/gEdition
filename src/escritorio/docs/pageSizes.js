// Tamanhos de papel (em mm, retrato) e utilitários do modelo de página:
// { size, orientation: 'portrait'|'landscape', custom?: { w, h } (mm), margins: { top, right, bottom, left } (cm) }

export const PAPER_GROUPS = [
  {
    label: "Série A",
    sizes: [
      {
        id: "a0",
        name: "A0",
        mm: [841, 1189],
        hint: "plantas, banners e cartazes",
      },
      {
        id: "a1",
        name: "A1",
        mm: [594, 841],
        hint: "cartazes grandes e sinalização",
      },
      { id: "a2", name: "A2", mm: [420, 594], hint: "pôsteres e painéis" },
      {
        id: "a3",
        name: "A3",
        mm: [297, 420],
        hint: "certificados, tabelas, cardápios",
      },
      { id: "a4", name: "A4", mm: [210, 297], hint: "padrão de escritório" },
      {
        id: "a5",
        name: "A5",
        mm: [148, 210],
        hint: "cadernos, agendas, livretos",
      },
      {
        id: "a6",
        name: "A6",
        mm: [105, 148],
        hint: "cartões-postais, blocos, crachás",
      },
      { id: "a7", name: "A7", mm: [74, 105], hint: "mini bloquinhos e fichas" },
    ],
  },
  {
    label: "Série B",
    sizes: [
      {
        id: "b4",
        name: "B4 (ISO)",
        mm: [250, 353],
        hint: "cartazes e encartes",
      },
      {
        id: "b5",
        name: "B5 (ISO)",
        mm: [176, 250],
        hint: "livros e encadernações",
      },
      {
        id: "b5jis",
        name: "B5 (JIS)",
        mm: [182, 257],
        hint: "cadernos e algumas impressoras",
      },
    ],
  },
  {
    label: "Outros formatos",
    sizes: [
      {
        id: "letter",
        name: "Carta / Letter",
        mm: [215.9, 279.4],
        hint: "padrão EUA e Canadá",
      },
      {
        id: "legal",
        name: "Ofício / Legal",
        mm: [215.9, 355.6],
        hint: "documentos jurídicos e formulários",
      },
      {
        id: "sra3",
        name: "SRA3",
        mm: [320, 450],
        hint: "gráfica, com sangria (A3 + margem de corte)",
      },
      {
        id: "sra4",
        name: "SRA4",
        mm: [225, 320],
        hint: "gráfica, com sangria (A4 + margem de corte)",
      },
      {
        id: "colegial",
        name: "Colegial",
        mm: [170, 240],
        hint: "cadernos e álbuns",
      },
    ],
  },
];

export const PAPER_SIZES = Object.fromEntries(
  PAPER_GROUPS.flatMap((g) => g.sizes).map((s) => [s.id, s])
);

const fmtMm = (n) => String(Math.round(n * 10) / 10).replace(".", ",");
export const paperLabel = (s) =>
  `${s.name} (${fmtMm(s.mm[0])} × ${fmtMm(s.mm[1])} mm)`;

export const DEFAULT_PAGE = {
  size: "a4",
  orientation: "portrait",
  margins: { top: 2.54, right: 2.54, bottom: 2.54, left: 2.54 },
};

// Aceita formatos antigos ({ margin } único, sem orientação) e devolve sempre o modelo completo.
export function normPage(p) {
  if (!p) return DEFAULT_PAGE;
  const m = p.margin ?? 2.54;
  return {
    size: p.size === "custom" || PAPER_SIZES[p.size] ? p.size : "a4",
    orientation: p.orientation === "landscape" ? "landscape" : "portrait",
    ...(p.size === "custom"
      ? {
          custom: {
            w: Number(p.custom?.w) || 210,
            h: Number(p.custom?.h) || 297,
          },
        }
      : {}),
    margins: p.margins || { top: m, right: m, bottom: m, left: m },
  };
}

const MM_TO_PX = 96 / 25.4;
export const cmToPx = (cm) => (cm / 2.54) * 96;

// Dimensões reais da página (já considerando a orientação).
export function pageDims(page) {
  const p = normPage(page);
  let [w, h] =
    p.size === "custom" ? [p.custom.w, p.custom.h] : PAPER_SIZES[p.size].mm;
  if ((p.orientation === "landscape") !== w > h) [w, h] = [h, w];
  return { wMm: w, hMm: h, w: w * MM_TO_PX, h: h * MM_TO_PX };
}

export const mmToTwips = (mm) => Math.round((mm / 25.4) * 1440);

// A partir do tamanho em twips do DOCX, descobre o papel conhecido (tolerância de ~1,5 mm) e a orientação.
export function pageFromTwips(wTw, hTw, orient) {
  const w = (wTw / 1440) * 25.4;
  const h = (hTw / 1440) * 25.4;
  const orientation =
    orient === "landscape" || w > h ? "landscape" : "portrait";
  const [a, b] = w < h ? [w, h] : [h, w];
  const hit = Object.values(PAPER_SIZES).find(
    (s) => Math.abs(s.mm[0] - a) < 1.5 && Math.abs(s.mm[1] - b) < 1.5
  );
  if (hit) return { size: hit.id, orientation };
  return {
    size: "custom",
    orientation,
    custom: { w: Math.round(a * 10) / 10, h: Math.round(b * 10) / 10 },
  };
}
