import test from "node:test";
import assert from "node:assert/strict";

import "./format.js"; // liga o formatador usado por TEXTO()
import {
  Err,
  createEngine,
  dateToSerial,
  fromLocale,
  toLocale,
} from "./formulas.js";
import { newWorkbook } from "./model.js";
import { Cells } from "./sheetsCells.logic.js";

const colOf = (letters) =>
  [...letters].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1;
const at = (a) => {
  const [, c, r] = /^([A-Z]+)(\d+)$/.exec(a);
  return [Number(r) - 1, colOf(c)];
};
const cellOf = (x) =>
  typeof x === "string" && x[0] === "="
    ? { v: null, f: fromLocale(x.slice(1)) }
    : { v: x };
const put = (book, cells, extra = {}) => {
  const [first, ...rest] = book.sheets;
  const list = Object.entries(cells).map(([a, x]) => [
    at(a).join(","),
    x === null ? null : cellOf(x),
  ]);
  return {
    ...book,
    sheets: [{ ...first, cells: first.cells.with(list), ...extra }, ...rest],
  };
};
const bookOf = (cells, extra) => {
  const book = newWorkbook();
  book.sheets[0].cells = Cells.from({});
  return put(book, cells, extra);
};
const show = (v) => (v instanceof Err ? v.code : v);
const read = (engine, a) => show(engine.value(0, ...at(a)));
/** Resultado inteiro da fórmula, como aparece na página. */
const table = (text, cells = {}) => {
  const engine = createEngine(bookOf({ ...cells, J1: text }));
  const head = engine.value(0, 0, 9);
  const size = engine.spillSize(0, 0, 9);
  if (!size) return show(head);
  return Array.from({ length: size.h }, (_, i) =>
    Array.from({ length: size.w }, (__, j) => show(engine.value(0, i, 9 + j)))
  );
};
const near = (text, expected, cells, digits = 6) => {
  const v = table(text, cells);
  assert.equal(typeof v, "number", `${text}: ${v}`);
  assert.ok(Math.abs(v - expected) < 10 ** -digits, `${text}: ${v}`);
};
const TEAM = {
  A1: "Nome", B1: "Setor", C1: "Status",
  A2: "Ana", B2: "Financeiro", C2: "Ativo",
  A3: "João", B3: "TI", C3: "Ativo",
  A4: "Carlos", B4: "TI", C4: "Inativo",
  A5: "Maria", B5: "RH", C5: "Ativo",
}; // prettier-ignore
const NUMS = {
  A1: 1,
  A2: 2,
  A3: 3,
  A4: 4,
  A5: 5,
  B1: 2,
  B2: 4,
  B3: 6,
  B4: 8,
  B5: 11,
};

test("filtrar, classificar e tirar repetidos ocupam várias células", () => {
  assert.deepEqual(table('=FILTRO(A2:C5;C2:C5="Ativo")', TEAM), [
    ["Ana", "Financeiro", "Ativo"],
    ["João", "TI", "Ativo"],
    ["Maria", "RH", "Ativo"],
  ]);
  assert.deepEqual(table("=ÚNICO(B2:B5)", TEAM), [
    ["Financeiro"],
    ["TI"],
    ["RH"],
  ]);
  assert.deepEqual(table("=ÚNICO(B2:B5;;VERDADEIRO)", TEAM), [
    ["Financeiro"],
    ["RH"],
  ]);
  const names = (t) => table(t, TEAM).map((row) => row[0]);
  assert.deepEqual(names("=CLASSIFICAR(A2:C5;1;1)"), [
    "Ana", "Carlos", "João", "Maria",
  ]); // prettier-ignore
  assert.deepEqual(names("=CLASSIFICAR(A2:C5;{2\\1};{1\\-1})"), [
    "Ana", "Maria", "João", "Carlos",
  ]); // prettier-ignore
  assert.deepEqual(names("=CLASSIFICARPOR(A2:C5;B2:B5;-1)"), [
    "João", "Carlos", "Maria", "Ana",
  ]); // prettier-ignore
  assert.deepEqual(
    names('=CLASSIFICAR(FILTRO(A2:C5;(B2:B5="TI")*(C2:C5="Ativo")))'),
    ["João"]
  );
  assert.equal(table('=FILTRO(A2:C5;C2:C5="X")', TEAM), "#CALC!");
  assert.equal(table('=FILTRO(A2:C5;C2:C5="X";"Ninguém")', TEAM), "Ninguém");
  assert.equal(table("=FILTRO(A2:C5;C2:C4=1)", TEAM), "#VALOR!");
});

test("montar e remontar tabelas", () => {
  assert.deepEqual(table("=SEQUÊNCIA(3)"), [[1], [2], [3]]);
  assert.deepEqual(table("=SEQUÊNCIA(2;3;10;5)"), [
    [10, 15, 20],
    [25, 30, 35],
  ]);
  assert.deepEqual(table("=TRANSPOR(A1:B3)", NUMS), [
    [1, 2, 3],
    [2, 4, 6],
  ]);
  assert.deepEqual(table("=ESCOLHERCOLS(A1:B2;2;-2)", NUMS), [
    [2, 1],
    [4, 2],
  ]);
  assert.deepEqual(table("=ESCOLHERLINHAS(A1:B5;1;-1)", NUMS), [
    [1, 2],
    [5, 11],
  ]);
  assert.deepEqual(table("=EXPANDIR(A1:B1;2;3;0)", NUMS), [
    [1, 2, 0],
    [0, 0, 0],
  ]);
  assert.deepEqual(table("=WRAPROWS(A1:A5;3)", NUMS), [
    [1, 2, 3],
    [4, 5, "#N/D"],
  ]);
  assert.deepEqual(table('=WRAPCOLS(A1:A5;3;"")', NUMS), [
    [1, 4],
    [2, 5],
    [3, ""],
  ]);
  assert.deepEqual(table("=FREQUÊNCIA(B1:B5;{4;8})", NUMS), [[2], [2], [1]]);
  assert.equal(table("=ESCOLHERCOLS(A1:B2;3)", NUMS), "#VALOR!");
  assert.equal(table("=SEQUÊNCIA(1000000;50)"), "#NÚM!");
});

test("contas com intervalos inteiros", () => {
  assert.deepEqual(table("=A1:A3*B1:B3", NUMS), [[2], [8], [18]]);
  assert.deepEqual(table('=A1:A2&{"x"\\"y"}', NUMS), [
    ["1x", "1y"],
    ["2x", "2y"],
  ]);
  assert.equal(table("=SOMA(A1:A3*B1:B3)", NUMS), 28);
  assert.equal(table("=SOMARPRODUTO((A1:A5>2)*B1:B5)", NUMS), 25);
  assert.equal(table("=SOMA(SE(A1:A5>3;B1:B5;0))", NUMS), 19);
  assert.deepEqual(table("=ARRED(A1:A2/3;2)", NUMS), [[0.33], [0.67]]);
  assert.deepEqual(table('=SEERRO(1/(A1:A2-1);"-")', NUMS), [["-"], [1]]);
  assert.deepEqual(table("=CONT.SE(B2:B5;ÚNICO(B2:B5))", TEAM), [
    [1],
    [2],
    [1],
  ]);
  assert.deepEqual(table('=PROCV({"Ana"\\"Maria"};A2:C5;2;FALSO)', TEAM), [
    ["Financeiro", "RH"],
  ]);
  assert.equal(
    table('=UNIRTEXTO(", ";1;FILTRO(A2:A5;B2:B5="TI"))', TEAM),
    "João, Carlos"
  );
});

test("LET e LAMBDA", () => {
  assert.equal(table("=LET(x;A2*2;x+10)", NUMS), 14);
  assert.equal(
    table('=LET(total;SOMA(A1:A5);media;total/5;total&"/"&media)', NUMS),
    "15/3"
  );
  assert.equal(table("=LAMBDA(x;x*2)(5)"), 10);
  assert.equal(table("=LET(dobro;LAMBDA(n;n*2);dobro(dobro(3)))"), 12);
  assert.deepEqual(table("=MAP(A1:A3;LAMBDA(x;x*2))", NUMS), [[2], [4], [6]]);
  assert.equal(table("=REDUCE(0;A1:A5;LAMBDA(a;b;a+b))", NUMS), 15);
  assert.deepEqual(table("=SCAN(0;A1:A4;LAMBDA(a;b;a+b))", NUMS), [
    [1],
    [3],
    [6],
    [10],
  ]);
  assert.deepEqual(table("=BYROW(A1:B2;LAMBDA(linha;SOMA(linha)))", NUMS), [
    [3],
    [6],
  ]);
  assert.deepEqual(table("=BYCOL(A1:B5;LAMBDA(coluna;MÁXIMO(coluna)))", NUMS), [
    [5, 11],
  ]);
  assert.equal(table("=LAMBDA(x;y;SE(ISOMITTED(y);x;x+y))(5)"), 5);
  assert.equal(table("=LAMBDA(x;x)"), "#CALC!");
  assert.equal(table("=x+1"), "#NOME?");
  // Recursão sem fim não trava a tela
  assert.equal(table("=LET(f;LAMBDA(g;g(g));f(f))"), "#NÚM!");
  // A variável mantém a escrita e o nome da função é traduzido
  const f = fromLocale("LET(Soma;SOMA(A1:A2);Soma*2)");
  assert.equal(f, "LET(Soma,SUM(A1:A2),Soma*2)");
  assert.equal(toLocale(f), "LET(Soma;SOMA(A1:A2);Soma*2)");
});

test("financeiras", () => {
  near("=PGTO(1%;12;-1000)", 88.848789);
  near("=PGTO(1%;12;-1000;0;1)", 87.969098);
  near("=PGTO(0;10;-1000)", 100);
  near("=VP(1%;12;-100)", 1125.507747);
  near("=VF(1%;12;-100)", 1268.250301);
  near("=TAXA(12;-100;1000)", 0.029229);
  near("=NPER(1%;-100;1000)", 10.588644);
  near("=IPGTO(1%;1;12;-1000)", 10);
  near("=PPGTO(1%;1;12;-1000)", 78.848789);
  near("=IPGTO(1%;5;12;-1000)+PPGTO(1%;5;12;-1000)-PGTO(1%;12;-1000)", 0);
  const flow = {
    A1: -70000,
    A2: 12000,
    A3: 15000,
    A4: 18000,
    A5: 21000,
    A6: 26000,
  };
  near("=TIR(A1:A6)", 0.086631, flow);
  near("=VPL(10%;A2:A6)+A1", -2683.3115, flow, 1);
  assert.equal(table("=TIR(A2:A6)", flow), "#NÚM!");
});

test("estatística, subtotal e agregar", () => {
  const list = { A1: 1, A2: 2, A3: 4, A4: 7, A5: 8, A6: 9, A7: 10, A8: 12 };
  near("=QUARTIL(A1:A8;1)", 3.5, list);
  near("=PERCENTIL(A1:A8;0,9)", 10.6, list);
  near("=AGREGAR(19;6;A1:A8;1)", 2.5, list);
  near("=CORREL(A1:A5;B1:B5)", 0.995893, NUMS, 5);
  near("=COVAR(A1:A5;B1:B5)", 4.4, NUMS);
  const mixed = { A1: 10, A2: "=1/0", A3: 30, A4: "=SUBTOTAL(9;A3)" };
  assert.equal(table("=AGREGAR(9;6;A1:A3)", mixed), 40);
  assert.equal(table("=SUBTOTAL(9;A1:A4)", mixed), "#DIV/0!");
  assert.equal(table("=SUBTOTAL(9;A3:A4)", mixed), 30);
  assert.equal(table("=AGREGAR(14;6;A1:A3;2)", mixed), 10);
  assert.equal(table("=SUBTOTAL(1;A1:A5)", NUMS), 3);
  assert.equal(table('=CONTAR.SE.CONJUNTO(A:A;">3")', NUMS), 2);
});

test("ocultar uma linha muda SUBTOTAL(109) e não muda SUBTOTAL(9)", () => {
  const book = bookOf({
    ...NUMS,
    D1: "=SUBTOTAL(109;A1:A5)",
    D2: "=SUBTOTAL(9;A1:A5)",
    D3: "=D1*2",
  });
  let engine = createEngine(book);
  assert.equal(read(engine, "D3"), 30);
  engine = engine.update(put(book, {}, { rowH: { 4: 0 } }));
  assert.deepEqual(
    ["D1", "D2", "D3"].map((a) => read(engine, a)),
    [10, 15, 20]
  );
});

test("texto", () => {
  const c = { A1: "Gabriel - TI", A2: "a-b-c" };
  assert.equal(table('=TEXTOANTES(A1;" - ")', c), "Gabriel");
  assert.equal(table('=TEXTODEPOIS(A1;" - ")', c), "TI");
  assert.equal(table('=TEXTOANTES(A2;"-";-1)', c), "a-b");
  assert.equal(table('=TEXTODEPOIS(A2;"-";2)', c), "c");
  assert.equal(table('=TEXTOANTES(A2;"x")', c), "#N/D");
  assert.equal(table('=TEXTOANTES(A2;"x";;;;"nada")', c), "nada");
  assert.deepEqual(table('=DIVIDIRTEXTO("a;b;c";";")'), [["a", "b", "c"]]);
  assert.deepEqual(table('=DIVIDIRTEXTO("1,2;3";",";";")'), [
    ["1", "2"],
    ["3", "#N/D"],
  ]);
  assert.equal(table('=UNICODE("A")'), 65);
  assert.equal(table("=UNICHAR(8364)"), "€");
  assert.equal(table('=LIMPAR(CARACT(7)&"ok")'), "ok");
  assert.equal(table('=ENCONTRAR("TI";A1)', c), 11);
});

test("datas", () => {
  const day = (...x) => dateToSerial(...x);
  const c = {
    A1: day(2026, 12, 24),
    F1: day(2026, 12, 25),
    F2: day(2027, 1, 1),
  };
  assert.equal(table("=DIATRABALHO.INTL(A1;10;1;F1:F5)", c), day(2027, 1, 11));
  assert.equal(table("=DIATRABALHO(A1;1)", c), day(2026, 12, 25));
  assert.equal(table("=DIATRABALHO(A1;-4)", c), day(2026, 12, 18));
  assert.equal(table('=DIATRABALHO.INTL(A1;1;"1111111")', c), "#VALOR!");
  assert.equal(table("=DIATRABALHOTOTAL.INTL(A1;A1+7;11;F1:F2)", c), 6);
  assert.equal(table("=DIATRABALHOTOTAL(A1;A1+7;F1:F2)", c), 5);
  assert.equal(table("=NÚMSEMANA(DATA(2026;1;4);2)"), 1);
  assert.equal(table("=NÚMSEMANA(DATA(2026;1;4))"), 2);
  assert.equal(table("=NÚMSEMANA.ISO(DATA(2027;1;1))"), 53);
  near("=TEMPO(14;30;0)", 14.5 / 24);
});

test("informação", () => {
  const c = { A1: 5, A2: "x", A3: "=A1*2" };
  const expected = {
    "=ÉLÓGICO(A1>1)": true,
    "=É.NÃO.TEXTO(A1)": true,
    "=É.NÃO.TEXTO(A2)": false,
    "=ÉREF(A1)": true,
    "=ÉREF(5)": false,
    '=CÉL("endereço";A2)': "$A$2",
    '=CÉL("lin";A2)': 2,
    "=TIPO(A1)": 1,
    "=TIPO(A2)": 2,
    "=TIPO(1/0)": 16,
    "=TIPO(A1:A2)": 64,
    "=N(A2)": 0,
    "=N(VERDADEIRO)": 1,
    "=FORMULATEXTO(A3)": "=A1*2",
    "=FORMULATEXTO(A1)": "#N/D",
  };
  for (const [f, v] of Object.entries(expected))
    assert.equal(table(f, c), v, f);
});

test("sem espaço mostra #DESPEJAR! e volta quando o caminho é liberado", () => {
  let book = bookOf({
    A1: 3,
    C1: "=SEQUÊNCIA(A1)",
    D1: "=SOMA(C:C)",
    D2: "=C3",
  });
  let engine = createEngine(book);
  const see = (...list) => list.map((a) => read(engine, a));
  const change = (cells) => {
    book = put(book, cells);
    engine = engine.update(book);
  };
  assert.deepEqual(see("C1", "C2", "C3", "C4", "D1", "D2"), [
    1,
    2,
    3,
    null,
    6,
    3,
  ]);
  assert.deepEqual(engine.ownerOf(0, 2, 2), { si: 0, r: 0, c: 2 });
  change({ C2: "ocupada" });
  assert.deepEqual(see("C1", "C2", "C3", "D1", "D2"), [
    "#DESPEJAR!",
    "ocupada",
    null,
    "#DESPEJAR!",
    0,
  ]);
  assert.equal(engine.state(0, 0, 2), "blocked");
  assert.deepEqual(engine.blockedBy(0, 0, 2), { r: 1, c: 2 });
  change({ C2: null, A1: 2 });
  assert.deepEqual(see("C1", "C2", "C3", "D1", "D2"), [1, 2, null, 3, 0]);
  change({ C1: null });
  assert.deepEqual(see("C1", "C2", "D1"), [null, null, 0]);
  assert.equal(engine.page(0), book.sheets[0]);
  change({ C1: "=SEQUÊNCIA(5000)" });
  assert.deepEqual(engine.blockedBy(0, 0, 2), { edge: true });
});

test("resultado que cai no próprio intervalo vira #CICLO! sem travar", () => {
  const engine = createEngine(
    bookOf({ A1: "=ÚNICO(A3:A9)", A8: 1, A9: 2, B1: "=A1" })
  );
  assert.equal(read(engine, "A1"), "#CICLO!");
  assert.equal(read(engine, "B1"), "#CICLO!");
  assert.equal(read(engine, "A8"), 1);
  // Uma fórmula empurra a outra em cadeia e as duas se acertam
  const chain = createEngine(
    bookOf({ A1: "=SEQUÊNCIA(4)", C1: "=A1:A6*10", E1: "=SOMA(C1:C9)" })
  );
  assert.equal(read(chain, "E1"), 100);
});

test("recalcular em parte dá o mesmo que recalcular tudo", () => {
  let seed = 7;
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const A = (r, c) => `${"ABCDEFGH"[c]}${r + 1}`;
  const make = () => {
    const from = A(rnd(8), rnd(8));
    const block = `${A(rnd(4), rnd(4))}:${A(4 + rnd(4), 4 + rnd(4))}`;
    const col = "ABCDEFGH"[rnd(8)];
    const forms = [
      `=SEQUÊNCIA(${1 + rnd(4)};${1 + rnd(3)})`,
      `=ÚNICO(${col}1:${col}6)`,
      `=CLASSIFICAR(${block})`,
      `=FILTRO(${col}1:${col}6;${col}1:${col}6>2;"-")`,
      `=${col}1:${col}3*2`,
      `=SOMA(${block})`,
      `=SOMA(${col}:${col})`,
      `=${from}+1`,
      `=TRANSPOR(${col}2:${col}5)`,
      `=SUBTOTAL(109;${block})`,
    ];
    return [null, null, rnd(9), "x", ...forms][rnd(forms.length + 4)];
  };
  let circular = 0;
  for (let round = 0; round < 60; round++) {
    let book = bookOf({});
    let engine = createEngine(book);
    for (let step = 0; step < 25; step++) {
      const cells = {};
      for (let i = 0; i <= rnd(3); i++) cells[A(rnd(8), rnd(8))] = make();
      book = put(book, cells, rnd(6) ? {} : { rowH: { [rnd(8)]: 0 } });
      engine = engine.update(book);
      const all = (e) => {
        const out = [];
        for (let r = 0; r < 14; r++)
          for (let c = 0; c < 14; c++) out.push(show(e.value(0, r, c)) ?? null);
        return out;
      };
      const part = all(engine);
      const whole = all(createEngine(book));
      // Com referência circular a ordem do cálculo decide quem mostra o aviso
      if (whole.includes("#CICLO!") || part.includes("#CICLO!")) {
        circular += 1;
        book = bookOf({});
        engine = createEngine(book);
      } else assert.deepEqual(part, whole, `rodada ${round}, passo ${step}`);
    }
  }
  assert.ok(circular < 600, `quase tudo circular: ${circular}`);
});
