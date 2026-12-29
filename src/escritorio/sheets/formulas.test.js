import test from "node:test";
import assert from "node:assert/strict";
import {
  Err,
  FUNCTION_NAMES,
  adjustFormulaForInsert,
  dateToSerial,
  evaluateFormula,
  fromLocale,
  renameSheetInFormula,
  shiftFormula,
  toLocale,
} from "./formulas.js";
import "./format.js";
import { Cells } from "./sheetsCells.logic.js";

// A: números | B: textos | C: datas e lógicos | D: vazio
const grid = [
  [10, "Ana", dateToSerial(2026, 3, 15), null],
  [20, "Bia", dateToSerial(2026, 12, 31), null],
  [30, "ana", true, null],
  [20, "Caio Souza", false, null],
];
const cells = {};
grid.forEach((row, r) =>
  row.forEach((v, c) => {
    if (v != null) cells[`${r},${c}`] = { v };
  })
);
const book = {
  sheets: [
    { name: "Página1", rows: 100, cols: 26, cells: Cells.from(cells) },
    {
      name: "D'Água 2",
      rows: 100,
      cols: 26,
      cells: Cells.from({ "0,0": { v: 7 } }),
    },
  ],
};
const calc = (f) => evaluateFormula(book, 0, f);
const D = dateToSerial;

// Valor esperado de cada função (forma do arquivo: nomes em inglês)
const EXPECTED = {
  AGGREGATE: ["AGGREGATE(14,6,A1:A4,1)", 30],
  BYCOL: ["BYCOL(A1:A4,LAMBDA(c,SUM(c)))", 80],
  BYROW: ["BYROW(A1:A4,LAMBDA(r,SUM(r)*2))", 20],
  CELL: ['CELL("address",B2)', "$B$2"],
  CHOOSECOLS: ["CHOOSECOLS(A1:B4,2)", "Ana"],
  CHOOSEROWS: ["CHOOSEROWS(A1:B4,-2)", 30],
  CLEAN: ['CLEAN(CHAR(9)&"a")', "a"],
  CORREL: ["CORREL(A1:A3,{1;2;3})", 1],
  COVAR: ["COVAR(A1:A3,{1;2;3})", 20 / 3],
  EXPAND: ["SUM(EXPAND(A1:A4,5,2,1))", 86],
  FILTER: ["FILTER(A1:A4,A1:A4>15)", 20],
  FORMULATEXT: ["FORMULATEXT(A1)", "#N/D"],
  FREQUENCY: ["FREQUENCY(A1:A4,{20})", 3],
  FV: ["FV(0.1,2,-100)", 210],
  IPMT: ["IPMT(0.1,1,3,-1000)", 100],
  IRR: ["IRR({-100,110})", 0.1],
  ISLOGICAL: ["ISLOGICAL(C3)", true],
  ISNONTEXT: ["ISNONTEXT(B1)", false],
  ISOMITTED: ["LAMBDA(x,ISOMITTED(x))()", true],
  ISOWEEKNUM: ["ISOWEEKNUM(DATE(2026,12,24))", 52],
  ISREF: ["ISREF(A1)", true],
  LAMBDA: ["LAMBDA(x,y,x*y)(3,4)", 12],
  LET: ["LET(x,A1,y,x*2,x+y)", 30],
  MAP: ["MAP(A1:A4,LAMBDA(x,x+1))", 11],
  N: ["N(C3)", 1],
  "NETWORKDAYS.INTL": [
    "NETWORKDAYS.INTL(DATE(2026,12,21),DATE(2026,12,27),11)",
    6,
  ],
  NPER: ["NPER(0,-100,1000)", 10],
  NPV: ["NPV(0.1,110,121)", 200],
  PERCENTILE: ["PERCENTILE(A1:A4,0.5)", 20],
  PMT: ["PMT(0,10,-1000)", 100],
  PPMT: ["PPMT(0,1,10,-1000)", 100],
  PV: ["PV(0,10,-100)", 1000],
  QUARTILE: ["QUARTILE(A1:A4,4)", 30],
  RATE: ["RATE(1,-110,100)", 0.1],
  REDUCE: ["REDUCE(1,A1:A2,LAMBDA(a,b,a*b))", 200],
  SCAN: ["SUM(SCAN(0,A1:A4,LAMBDA(a,b,a+b)))", 180],
  SEQUENCE: ["SUM(SEQUENCE(4))", 10],
  SORT: ["SORT(A1:A4,1,-1)", 30],
  SORTBY: ["SORTBY(B1:B4,A1:A4,-1)", "ana"],
  SUBTOTAL: ["SUBTOTAL(4,A1:A4)", 30],
  TEXTAFTER: ['TEXTAFTER("a-b-c","-",2)', "c"],
  TEXTBEFORE: ['TEXTBEFORE("a-b-c","-",2)', "a-b"],
  TEXTSPLIT: ['INDEX(TEXTSPLIT("a,b;c",",",";"),2,1)', "c"],
  TIME: ["TIME(12,0,0)", 0.5],
  TRANSPOSE: ["COLUMNS(TRANSPOSE(A1:B4))", 4],
  TYPE: ["TYPE(B1)", 2],
  UNICHAR: ["UNICHAR(231)", "ç"],
  UNICODE: ['UNICODE("ç")', 231],
  UNIQUE: ["ROWS(UNIQUE(B1:B4))", 3],
  WEEKNUM: ["WEEKNUM(DATE(2026,1,4),2)", 1],
  WORKDAY: ["WORKDAY(DATE(2026,12,24),1)", dateToSerial(2026, 12, 25)],
  "WORKDAY.INTL": [
    'WORKDAY.INTL(DATE(2026,12,24),1,"0000111")',
    dateToSerial(2026, 12, 28),
  ],
  WRAPCOLS: ["COLUMNS(WRAPCOLS(A1:A4,2))", 2],
  WRAPROWS: ["ROWS(WRAPROWS(A1:A4,3,0))", 2],
  ABS: ["ABS(-3)", 3],
  AND: ["AND(1=1,2>1)", true],
  AVERAGE: ["AVERAGE(A1:A4)", 20],
  AVERAGEIF: ['AVERAGEIF(A1:A4,">10")', 70 / 3],
  AVERAGEIFS: ['AVERAGEIFS(A1:A4,A1:A4,">10",B1:B4,"Bia")', 20],
  CEILING: ["CEILING(7,5)", 10],
  CHAR: ["CHAR(65)", "A"],
  CHOOSE: ['CHOOSE(2,"a","b")', "b"],
  CODE: ['CODE("A")', 65],
  COLUMN: ["COLUMN(C1)", 3],
  COLUMNS: ["COLUMNS(A1:C2)", 3],
  CONCAT: ['CONCAT("a",1)', "a1"],
  CONCATENATE: ['CONCATENATE("a","b")', "ab"],
  COUNT: ["COUNT(A1:B4)", 4],
  COUNTA: ["COUNTA(A1:B4)", 8],
  COUNTBLANK: ["COUNTBLANK(D1:D4)", 4],
  COUNTIF: ['COUNTIF(B1:B4,"ana")', 2],
  COUNTIFS: ['COUNTIFS(A1:A4,20,B1:B4,"B*")', 1],
  DATE: ["DATE(2026,3,15)", D(2026, 3, 15)],
  DATEDIF: ['DATEDIF(DATE(2026,1,31),DATE(2026,3,30),"M")', 1],
  DAY: ["DAY(C1)", 15],
  DAYS: ["DAYS(C2,C1)", 291],
  EDATE: ["EDATE(DATE(2026,1,31),1)", D(2026, 2, 28)],
  EOMONTH: ["EOMONTH(DATE(2024,1,10),1)", D(2024, 2, 29)],
  EXACT: ['EXACT("a","A")', false],
  EXP: ["EXP(0)", 1],
  FIND: ['FIND("u","Souza")', 3],
  FLOOR: ["FLOOR(7,5)", 5],
  HLOOKUP: ["HLOOKUP(10,A1:B2,2,FALSE)", 20],
  HOUR: ["HOUR(0.75)", 18],
  IF: ['IF(A1>5,"sim","não")', "sim"],
  IFERROR: ["IFERROR(1/0,9)", 9],
  IFNA: ["IFNA(NA(),9)", 9],
  IFS: ["IFS(1=2,1,1=1,2)", 2],
  INDEX: ["INDEX(A1:B4,2,2)", "Bia"],
  INT: ["INT(-1.5)", -2],
  ISBLANK: ["ISBLANK(D1)", true],
  ISERROR: ["ISERROR(1/0)", true],
  ISNA: ["ISNA(NA())", true],
  ISNUMBER: ["ISNUMBER(A1)", true],
  ISTEXT: ["ISTEXT(B1)", true],
  LARGE: ["LARGE(A1:A4,2)", 20],
  LEFT: ['LEFT("Souza",2)', "So"],
  LEN: ['LEN("Souza")', 5],
  LN: ["LN(1)", 0],
  LOG: ["LOG(8,2)", 3],
  LOG10: ["LOG10(1000)", 3],
  LOWER: ['LOWER("AÇÃO")', "ação"],
  MATCH: ["MATCH(30,A1:A4,0)", 3],
  MAX: ["MAX(A1:A4)", 30],
  MAXIFS: ['MAXIFS(A1:A4,B1:B4,"ana")', 30],
  MEDIAN: ["MEDIAN(A1:A4)", 20],
  MID: ['MID("Souza",2,3)', "ouz"],
  MIN: ["MIN(A1:A4)", 10],
  MINIFS: ['MINIFS(A1:A4,B1:B4,"ana")', 10],
  MINUTE: ["MINUTE(0.5+30/1440)", 30],
  MOD: ["MOD(-1,3)", 2],
  MODE: ["MODE(A1:A4)", 20],
  MONTH: ["MONTH(C1)", 3],
  NA: ["NA()", "#N/D"],
  NETWORKDAYS: ["NETWORKDAYS(DATE(2026,12,21),DATE(2026,12,27))", 5],
  NOT: ["NOT(1=1)", false],
  NOW: ["NOW()>TODAY()-1", true],
  OR: ["OR(1=2,1=1)", true],
  PI: ["PI()", Math.PI],
  POWER: ["POWER(2,10)", 1024],
  PRODUCT: ["PRODUCT(2,3,4)", 24],
  PROPER: ['PROPER("caio souza")', "Caio Souza"],
  RAND: ["AND(RAND()>=0,RAND()<1)", true],
  RANDBETWEEN: ["RANDBETWEEN(3,3)", 3],
  RANK: ["RANK(30,A1:A4)", 1],
  REPLACE: ['REPLACE("abcd",2,2,"X")', "aXd"],
  REPT: ['REPT("ab",2)', "abab"],
  RIGHT: ['RIGHT("Souza",2)', "za"],
  ROUND: ["ROUND(2.345,2)", 2.35],
  ROUNDDOWN: ["ROUNDDOWN(2.349,2)", 2.34],
  ROUNDUP: ["ROUNDUP(2.341,2)", 2.35],
  ROW: ["ROW(A5)", 5],
  ROWS: ["ROWS(A1:A4)", 4],
  SEARCH: ['SEARCH("S","caio souza")', 6],
  SECOND: ["SECOND(15/86400)", 15],
  SIGN: ["SIGN(-9)", -1],
  SMALL: ["SMALL(A1:A4,1)", 10],
  SQRT: ["SQRT(81)", 9],
  STDEV: ["STDEV(1,3)", Math.SQRT2],
  "STDEV.P": ["STDEV.P(1,3)", 1],
  "STDEV.S": ["STDEV.S(1,3)", Math.SQRT2],
  SUBSTITUTE: ['SUBSTITUTE("a-b-c","-","+",2)', "a-b+c"],
  SUM: ["SUM(A1:A4,5)", 85],
  SUMIF: ['SUMIF(B1:B4,"ana",A1:A4)', 40],
  SUMIFS: ['SUMIFS(A1:A4,A1:A4,">=20",B1:B4,"<>Bia")', 50],
  SUMPRODUCT: ["SUMPRODUCT(A1:A2,A1:A2)", 500],
  SWITCH: ['SWITCH(3,1,"a","outro")', "outro"],
  TEXT: ['TEXT(1234.5,"#.##0,00")', "1.234,50"],
  TEXTJOIN: ['TEXTJOIN("; ",TRUE,B1:B2,D1)', "Ana; Bia"],
  TODAY: ["TODAY()-TODAY()", 0],
  TRIM: ['TRIM("  a   b ")', "a b"],
  TRUNC: ["TRUNC(-2.79,1)", -2.7],
  UPPER: ['UPPER("ação")', "AÇÃO"],
  VALUE: ['VALUE("1.234,5")', 1234.5],
  VAR: ["VAR(1,3)", 2],
  VLOOKUP: ["VLOOKUP(30,A1:B4,2,FALSE)", "ana"],
  WEEKDAY: ["WEEKDAY(DATE(2026,12,24))", 5],
  XLOOKUP: ['XLOOKUP("Zé",B1:B4,A1:A4,"nada")', "nada"],
  XOR: ["XOR(1=1,1=1)", false],
  YEAR: ["YEAR(C1)", 2026],
};

test("toda função tem um valor esperado", () => {
  assert.equal(FUNCTION_NAMES.length, 160);
  assert.deepEqual(Object.keys(EXPECTED).sort(), FUNCTION_NAMES);
});

for (const [name, [formula, expected]] of Object.entries(EXPECTED)) {
  test(`função ${name}`, () => {
    const got = calc(formula);
    if (typeof expected === "number")
      assert.ok(Math.abs(got - expected) < 1e-9, `${formula} = ${got}`);
    else assert.equal(got instanceof Err ? got.code : got, expected, formula);
  });
}

test("erros e precedência seguem o Excel", () => {
  assert.equal(calc("1/0").code, "#DIV/0!");
  assert.equal(calc('"a"+1').code, "#VALOR!");
  assert.equal(calc("SQRT(-1)").code, "#NÚM!");
  assert.equal(calc("NAOEXISTE(1)").code, "#NOME?");
  assert.equal(calc("Sumiu!A1").code, "#REF!");
  assert.equal(calc("-2^2"), 4);
  assert.equal(calc("2^-1"), 0.5);
  assert.equal(calc("-5%"), -0.05);
  assert.equal(calc('1+2*3&"x"'), "7x");
});

test("erro de fórmula sobrevive ao JSON comum do Escritório (C1)", () => {
  assert.equal(JSON.stringify({ v: new Err("#N/D") }), '{"v":{"$err":"#N/D"}}');
});

test("referência a outra página, com apóstrofo no nome", () => {
  assert.equal(calc("'D''Água 2'!A1*2"), 14);
  assert.equal(
    renameSheetInFormula("'D''Água 2'!A1", "D'Água 2", "Rio"),
    "Rio!A1"
  );
});

test("português na tela, inglês no arquivo", () => {
  assert.equal(
    fromLocale('SE(A1>1,5;SOMA(B1:B2);"a;b")'),
    'IF(A1>1.5,SUM(B1:B2),"a;b")'
  );
  assert.equal(
    toLocale('IF(A1>1.5,SUM(B1:B2),"a;b")'),
    'SE(A1>1,5;SOMA(B1:B2);"a;b")'
  );
});

test("matriz constante mantém linhas e colunas", () => {
  const f = "INDEX({1,2;3,4},2,1)";
  assert.equal(calc(f), 3);
  assert.equal(toLocale(f), "ÍNDICE({1\\2;3\\4};2;1)");
  assert.equal(fromLocale(toLocale(f)), f);
  assert.equal(shiftFormula(`${f}+A1`, 1, 0), `${f}+A2`);
});

test("copiar e inserir ajustam as referências", () => {
  assert.equal(shiftFormula("A1+$B$2+C$3", 1, 1), "B2+$B$2+D$3");
  assert.equal(shiftFormula("A1", -1, 0), "#REF!");
  const at = (count) => ({
    sheetName: "P",
    own: true,
    dim: "row",
    at: 1,
    count,
  });
  assert.equal(adjustFormulaForInsert("SUM(A1:A5)", at(2)), "SUM(A1:A7)");
  assert.equal(adjustFormulaForInsert("SUM(A1:A5)", at(-2)), "SUM(A1:A3)");
  assert.equal(adjustFormulaForInsert("A2", at(-1)), "#REF!");
});

test("máximo e mínimo aceitam intervalo muito grande", () => {
  const many = {};
  for (let r = 0; r < 200_000; r++) many[`${r},0`] = { v: r };
  const wb = {
    sheets: [{ name: "P", rows: 200_000, cols: 2, cells: Cells.from(many) }],
  };
  assert.equal(evaluateFormula(wb, 0, "MAX(A:A)-MIN(A:A)"), 199_999);
});
