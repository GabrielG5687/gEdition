/**
 * Tabelas pré-criadas: cabeçalho, formatos, menus suspensos, fórmulas e filtro prontos.
 * Tudo vira célula comum: depois de inserida, a tabela é editada como qualquer outra.
 */
import { FMT } from "./format.js";
import { addr, colWidth, key, overlaps } from "./model.js";
import { roomOps } from "./sheetsEdit.logic.js";
import { assignRules } from "./sheetsRules.logic.js";

const GRAY = "#e8eaed";
const RED = "#ffcfc9";
const ORANGE = "#ffc8aa";
const YELLOW = "#ffe5a0";
const GREEN = "#d4edbc";
const BLUE = "#bfe1f6";
const PURPLE = "#e6cff2";

const text = (title, w = 140) => ({ title, w });
const date = (title) => ({ title, w: 110, s: { fmt: FMT.date } });
const hour = (title) => ({ title, w: 80, s: { fmt: "hh:mm" } });
const number = (title, w = 110) => ({ title, w, s: { fmt: "#,##0" } });
const money = (title, w = 130) => ({ title, w, s: { fmt: FMT.currency } });
const menu = (title, items, w = 140) => ({ title, w, items });
/** f: fórmula com {Título} no lugar das outras colunas da mesma linha. */
const result = (column, f) => ({ ...column, f });

const STATUS = [
  ["Não iniciado", GRAY],
  ["Em andamento", BLUE],
  ["Bloqueado", RED],
  ["Concluído", GREEN],
];
const PAID = [
  ["Pendente", YELLOW],
  ["Pago", GREEN],
  ["Atrasado", RED],
];
// Cadastro de pessoa: sempre Nome, Cargo, Setor
const PERSON = [text("Nome", 190), text("Cargo", 160), text("Setor", 150)];

export const TABLES = [
  {
    id: "tarefas",
    name: "Tarefas do projeto",
    about: "Responsável, prioridade, prazo e andamento de cada tarefa.",
    columns: [
      text("Tarefa", 240),
      text("Responsável", 160),
      menu("Status", STATUS),
      menu("Prioridade", [
        ["Alta", RED],
        ["Média", YELLOW],
        ["Baixa", GREEN],
      ]),
      date("Início"),
      date("Prazo"),
      text("Observações", 220),
    ],
  },
  {
    id: "estoque",
    name: "Controle de estoque",
    about: "Calcula o valor parado e avisa o que precisa repor.",
    columns: [
      text("Produto", 220),
      text("Código", 100),
      text("Categoria", 140),
      number("Quantidade"),
      number("Estoque mínimo", 130),
      money("Custo unitário"),
      result(
        money("Valor em estoque", 140),
        'IF({Quantidade}="","",{Quantidade}*{Custo unitário})'
      ),
      result(
        text("Situação", 110),
        'IF({Quantidade}="","",IF({Quantidade}<={Estoque mínimo},"Repor","Em dia"))'
      ),
    ],
  },
  {
    id: "despesas",
    name: "Despesas",
    about: "Lançamentos com categoria, forma de pagamento e situação.",
    columns: [
      date("Data"),
      text("Descrição", 240),
      menu("Categoria", [
        ["Operacional", BLUE],
        ["Pessoal", PURPLE],
        ["Transporte", ORANGE],
        ["Impostos", RED],
        ["Outros", GRAY],
      ]),
      menu(
        "Forma de pagamento",
        [
          ["Boleto", GRAY],
          ["Cartão", PURPLE],
          ["Pix", GREEN],
          ["Transferência", BLUE],
        ],
        170
      ),
      money("Valor"),
      menu("Status", PAID),
    ],
  },
  {
    id: "orcamento",
    name: "Orçamento",
    about: "Previsto contra realizado, com diferença e percentual usado.",
    columns: [
      text("Item", 220),
      text("Categoria", 140),
      money("Previsto"),
      money("Realizado"),
      result(money("Diferença"), 'IF({Previsto}="","",{Previsto}-{Realizado})'),
      result(
        { title: "Usado", w: 90, s: { fmt: "0%" } },
        'IF(N({Previsto})=0,"",{Realizado}/{Previsto})'
      ),
    ],
  },
  {
    id: "compras",
    name: "Pedidos de compra",
    about: "Do pedido à entrega, com o total de cada item.",
    columns: [
      text("Pedido", 90),
      text("Fornecedor", 180),
      text("Item", 200),
      number("Quantidade"),
      money("Valor unitário"),
      result(
        money("Total"),
        'IF({Quantidade}="","",{Quantidade}*{Valor unitário})'
      ),
      date("Entrega"),
      menu("Status", [
        ["Solicitado", GRAY],
        ["Aprovado", BLUE],
        ["Enviado", YELLOW],
        ["Recebido", GREEN],
        ["Cancelado", RED],
      ]),
    ],
  },
  {
    id: "contatos",
    name: "Contatos",
    about: "Pessoas com cargo, setor, empresa, telefone e e-mail.",
    columns: [
      ...PERSON,
      text("Empresa", 170),
      // Texto: o telefone não perde o zero nem vira conta
      { title: "Telefone", w: 130, s: { fmt: "@" } },
      text("E-mail", 210),
    ],
  },
  {
    id: "eventos",
    name: "Agenda de eventos",
    about: "Data, horário, local e confirmação de cada evento.",
    columns: [
      text("Evento", 220),
      date("Data"),
      hour("Início"),
      hour("Fim"),
      text("Local", 180),
      text("Responsável", 160),
      menu("Status", [
        ["A confirmar", YELLOW],
        ["Confirmado", GREEN],
        ["Cancelado", RED],
      ]),
    ],
  },
  {
    id: "reuniao",
    name: "Ações de reunião",
    about: "O que foi decidido, quem faz e até quando.",
    columns: [
      text("Assunto", 200),
      text("Decisão", 260),
      text("Responsável", 160),
      date("Prazo"),
      menu("Status", STATUS),
    ],
  },
  {
    id: "equipamentos",
    name: "Equipamentos",
    about: "Com quem está cada equipamento e o estado dele.",
    columns: [
      text("Equipamento", 200),
      { title: "Patrimônio", w: 110, s: { fmt: "@" } },
      ...PERSON,
      date("Entrega"),
      menu("Estado", [
        ["Em uso", GREEN],
        ["Disponível", BLUE],
        ["Manutenção", YELLOW],
        ["Baixado", GRAY],
      ]),
    ],
  },
  {
    id: "ferias",
    name: "Controle de férias",
    about: "Período de cada pessoa e a conta dos dias.",
    columns: [
      ...PERSON,
      date("Início"),
      date("Fim"),
      result(
        number("Dias", 70),
        'IF(OR({Início}="",{Fim}=""),"",{Fim}-{Início}+1)'
      ),
      menu("Status", [
        ["Solicitado", YELLOW],
        ["Aprovado", GREEN],
        ["Recusado", RED],
      ]),
    ],
  },
];

/** Linhas para preencher abaixo do cabeçalho. */
const BODY = 10;
const EDGE = { style: "thin", color: "#c4d3ee" };
const LINE = { t: EDGE, r: EDGE, b: EDGE, l: EDGE };
const HEAD = {
  b: true,
  color: "#ffffff",
  bg: "#0b57d0",
  va: "middle",
  bd: LINE,
};
const BAND = "#f1f5fd";

export const tableRange = (table, r, c) => ({
  r1: r,
  c1: c,
  r2: r + BODY,
  c2: c + table.columns.length - 1,
});

/** Dá para pôr a tabela aqui sem passar por cima de nada? page: com os espalhamentos. */
export function isFree(page, range) {
  const touches = (rg) => overlaps(rg, range);
  if (
    page.merges.some(touches) ||
    page.rules?.some((rule) => rule.ranges.some(touches)) ||
    (page.filter && touches(page.filter.range))
  )
    return false;
  for (let r = range.r1; r <= range.r2; r++)
    for (let c = range.c1; c <= range.c2; c++) {
      const cell = page.cells.get(key(r, c));
      if (cell && (cell.v != null || cell.f != null || cell.link)) return false;
    }
  return true;
}

/** newId(): identificador de cada menu suspenso. */
export function tableOp(sheet, r, c, table, newId) {
  const range = tableRange(table, r, c);
  const cells = [];
  const sizes = [];
  const rules = [];
  table.columns.forEach((column, i) => {
    const at = c + i;
    cells.push([key(r, at), { v: column.title, s: HEAD }]);
    if (colWidth(sheet, at) < column.w) sizes.push([at, column.w]);
    for (let row = r + 1; row <= range.r2; row++) {
      const s = { ...column.s, bd: LINE };
      if ((row - r) % 2 === 0) s.bg = BAND;
      const cell = { v: null, s };
      if (column.f)
        cell.f = column.f.replace(/\{([^}]+)\}/g, (_, title) =>
          addr(row, c + table.columns.findIndex((x) => x.title === title))
        );
      cells.push([key(row, at), cell]);
    }
    if (column.items)
      rules.push({
        range: { r1: r + 1, c1: at, r2: range.r2, c2: at },
        rule: {
          id: newId(),
          items: column.items.map(([item, color]) => ({ text: item, color })),
          source: null,
          multiple: false,
          strict: true,
          style: "chip",
          help: "",
        },
      });
  });
  const props = {};
  if (rules.length) props.rules = assignRules(sheet.rules, rules);
  // Só existe um filtro por página: o que já está lá fica
  if (!sheet.filter) props.filter = { range, columns: {}, hidden: [] };
  const sheetId = sheet.id;
  return {
    type: "batch",
    ops: [
      ...roomOps(sheet, range.r2, range.c2),
      { type: "cells", sheetId, cells },
      ...(sizes.length ? [{ type: "sizes", sheetId, dim: "col", sizes }] : []),
      ...(Object.keys(props).length
        ? [{ type: "sheetProps", sheetId, props }]
        : []),
    ],
  };
}
