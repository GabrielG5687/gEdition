// Motor de fórmulas do gEdition Sheets (portado do gEdition Sheets).
// Não usa eval/Function: fórmulas podem vir de arquivos de terceiros, então são tokenizadas
// e interpretadas aqui, aceitando só o que é conhecido.
//
// Forma canônica (gravada no modelo e nos arquivos): nomes em inglês, ponto decimal e vírgula
// entre argumentos — como o Excel grava. Forma local (pt-BR, a que o usuário vê e digita):
// nomes em português, vírgula decimal e ponto e vírgula entre argumentos.

import { filteredRows } from "./sheetsHiddenRows.logic.js";

const colName = (n0) => {
  let s = "";
  for (let x = n0 + 1; x > 0; x = Math.floor((x - 1) / 26))
    s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
};
const colIndex = (letters) =>
  [...letters.toUpperCase()].reduce(
    (acc, ch) => acc * 26 + ch.charCodeAt(0) - 64,
    0
  ) - 1;

export class Err {
  constructor(code) {
    this.code = code;
  }
  toString() {
    return this.code;
  }
  // O Escritório salva com JSON.stringify comum: sem isto o erro viraria { code } e se perderia.
  toJSON() {
    return { $err: this.code };
  }
}
const E = {
  div0: () => new Err("#DIV/0!"),
  value: () => new Err("#VALOR!"),
  ref: () => new Err("#REF!"),
  name: () => new Err("#NOME?"),
  num: () => new Err("#NÚM!"),
  na: () => new Err("#N/D"),
  err: () => new Err("#ERRO!"),
  // A célula depende dela mesma. Separado de #REF!, que é referência excluída
  circ: () => new Err("#CICLO!"),
  // A fórmula devolve várias células e não há espaço livre para todas
  spill: () => new Err("#DESPEJAR!"),
  calc: () => new Err("#CALC!"),
};
const ERR_TEXT = {
  "#DIV/0!": "#DIV/0!",
  "#VALUE!": "#VALOR!",
  "#VALOR!": "#VALOR!",
  "#REF!": "#REF!",
  "#NAME?": "#NOME?",
  "#NOME?": "#NOME?",
  "#NUM!": "#NÚM!",
  "#NÚM!": "#NÚM!",
  "#N/A": "#N/D",
  "#N/D": "#N/D",
  "#ERROR!": "#ERRO!",
  "#ERRO!": "#ERRO!",
  "#NULL!": "#NULO!",
  "#CICLO!": "#CICLO!",
  "#SPILL!": "#DESPEJAR!",
  "#DESPEJAR!": "#DESPEJAR!",
  "#CALC!": "#CALC!",
};
const ERR_EXCEL = {
  "#VALOR!": "#VALUE!",
  "#NOME?": "#NAME?",
  "#NÚM!": "#NUM!",
  "#N/D": "#N/A",
  "#ERRO!": "#VALUE!",
  "#NULO!": "#NULL!",
  "#CICLO!": "#REF!",
  "#DESPEJAR!": "#VALUE!",
  "#CALC!": "#VALUE!",
};
export const isErrText = (v) => typeof v === "string" && v in ERR_TEXT;
class Thrown extends Error {
  constructor(err) {
    super(err.code);
    this.err = err;
  }
}
const fail = (e) => {
  throw new Thrown(e);
};

// ---------------------------------------------------------------- nomes das funções (pt-BR ⇄ en)
const PT = {
  SUM: "SOMA",
  AVERAGE: "MÉDIA",
  MIN: "MÍNIMO",
  MAX: "MÁXIMO",
  COUNT: "CONT.NÚM",
  COUNTA: "CONT.VALORES",
  COUNTBLANK: "CONTAR.VAZIO",
  PRODUCT: "MULT",
  ABS: "ABS",
  SQRT: "RAIZ",
  POWER: "POTÊNCIA",
  MOD: "MOD",
  INT: "INT",
  ROUND: "ARRED",
  ROUNDUP: "ARREDONDAR.PARA.CIMA",
  ROUNDDOWN: "ARREDONDAR.PARA.BAIXO",
  TRUNC: "TRUNCAR",
  CEILING: "TETO",
  FLOOR: "ARREDMULTB",
  PI: "PI",
  RAND: "ALEATÓRIO",
  RANDBETWEEN: "ALEATÓRIOENTRE",
  SIGN: "SINAL",
  EXP: "EXP",
  LN: "LN",
  LOG: "LOG",
  LOG10: "LOG10",
  MEDIAN: "MED",
  MODE: "MODO",
  STDEV: "DESVPAD",
  "STDEV.S": "DESVPAD.A",
  "STDEV.P": "DESVPAD.P",
  VAR: "VAR",
  SUMPRODUCT: "SOMARPRODUTO",
  SUMIF: "SOMASE",
  SUMIFS: "SOMASES",
  COUNTIF: "CONT.SE",
  COUNTIFS: "CONT.SES",
  AVERAGEIF: "MÉDIASE",
  AVERAGEIFS: "MÉDIASES",
  MAXIFS: "MÁXIMOSES",
  MINIFS: "MÍNIMOSES",
  LARGE: "MAIOR",
  SMALL: "MENOR",
  RANK: "ORDEM",
  IF: "SE",
  IFS: "SES",
  IFERROR: "SEERRO",
  IFNA: "SENÃODISP",
  AND: "E",
  OR: "OU",
  NOT: "NÃO",
  XOR: "OUEXCL",
  SWITCH: "PARÂMETRO",
  TRUE: "VERDADEIRO",
  FALSE: "FALSO",
  CONCATENATE: "CONCATENAR",
  CONCAT: "CONCAT",
  TEXTJOIN: "UNIRTEXTO",
  LEFT: "ESQUERDA",
  RIGHT: "DIREITA",
  MID: "EXT.TEXTO",
  LEN: "NÚM.CARACT",
  UPPER: "MAIÚSCULA",
  LOWER: "MINÚSCULA",
  PROPER: "PRI.MAIÚSCULA",
  TRIM: "ARRUMAR",
  SUBSTITUTE: "SUBSTITUIR",
  REPLACE: "MUDAR",
  FIND: "PROCURAR",
  SEARCH: "LOCALIZAR",
  REPT: "REPT",
  TEXT: "TEXTO",
  VALUE: "VALOR",
  EXACT: "EXATO",
  CHAR: "CARACT",
  CODE: "CÓDIGO",
  VLOOKUP: "PROCV",
  HLOOKUP: "PROCH",
  XLOOKUP: "PROCX",
  INDEX: "ÍNDICE",
  MATCH: "CORRESP",
  CHOOSE: "ESCOLHER",
  ROW: "LIN",
  COLUMN: "COL",
  ROWS: "LINS",
  COLUMNS: "COLS",
  TODAY: "HOJE",
  NOW: "AGORA",
  DATE: "DATA",
  YEAR: "ANO",
  MONTH: "MÊS",
  DAY: "DIA",
  WEEKDAY: "DIA.DA.SEMANA",
  HOUR: "HORA",
  MINUTE: "MINUTO",
  SECOND: "SEGUNDO",
  EDATE: "DATAM",
  EOMONTH: "FIMMÊS",
  DATEDIF: "DATADIF",
  DAYS: "DIAS",
  NETWORKDAYS: "DIATRABALHOTOTAL",
  ISBLANK: "ÉCÉL.VAZIA",
  ISNUMBER: "ÉNÚM",
  ISTEXT: "ÉTEXTO",
  ISERROR: "ÉERROS",
  ISNA: "É.NÃO.DISP",
  NA: "NÃO.DISP",
  PERCENTAGE: "PORCENTAGEM",
  SUBTOTAL: "SUBTOTAL",
  AGGREGATE: "AGREGAR",
  QUARTILE: "QUARTIL",
  PERCENTILE: "PERCENTIL",
  CORREL: "CORREL",
  COVAR: "COVAR",
  FREQUENCY: "FREQUÊNCIA",
  FILTER: "FILTRO",
  SORT: "CLASSIFICAR",
  SORTBY: "CLASSIFICARPOR",
  UNIQUE: "ÚNICO",
  SEQUENCE: "SEQUÊNCIA",
  CHOOSECOLS: "ESCOLHERCOLS",
  CHOOSEROWS: "ESCOLHERLINS",
  TRANSPOSE: "TRANSPOR",
  EXPAND: "EXPANDIR",
  PMT: "PGTO",
  PV: "VP",
  FV: "VF",
  RATE: "TAXA",
  NPER: "NPER",
  IPMT: "IPGTO",
  PPMT: "PPGTO",
  IRR: "TIR",
  NPV: "VPL",
  TEXTBEFORE: "TEXTOANTES",
  TEXTAFTER: "TEXTODEPOIS",
  TEXTSPLIT: "DIVIDIRTEXTO",
  UNICODE: "UNICODE",
  UNICHAR: "CARACTUNICODE",
  CLEAN: "TIRAR",
  WORKDAY: "DIATRABALHO",
  "WORKDAY.INTL": "DIATRABALHO.INTL",
  "NETWORKDAYS.INTL": "DIATRABALHOTOTAL.INTL",
  WEEKNUM: "NÚMSEMANA",
  ISOWEEKNUM: "NÚMSEMANAISO",
  TIME: "TEMPO",
  ISLOGICAL: "ÉLÓGICO",
  ISNONTEXT: "É.NÃO.TEXTO",
  ISREF: "ÉREF",
  CELL: "CÉL",
  TYPE: "TIPO",
  FORMULATEXT: "FÓRMULATEXTO",
};
const FROM_PT = Object.fromEntries(
  Object.entries(PT).map(([en, pt]) => [pt, en])
);
// Variantes sem acento e nomes antigos aceitos ao digitar.
Object.assign(FROM_PT, {
  MEDIA: "AVERAGE",
  MINIMO: "MIN",
  MAXIMO: "MAX",
  "CONT.NUM": "COUNT",
  POTENCIA: "POWER",
  ALEATORIO: "RAND",
  ALEATORIOENTRE: "RANDBETWEEN",
  "NUM.CARACT": "LEN",
  MAIUSCULA: "UPPER",
  MINUSCULA: "LOWER",
  NAO: "NOT",
  MEDIASE: "AVERAGEIF",
  MEDIASES: "AVERAGEIFS",
  INDICE: "INDEX",
  MES: "MONTH",
  FIMMES: "EOMONTH",
  CODIGO: "CODE",
  SENAODISP: "IFNA",
  MEDIANA: "MEDIAN",
  MAXIMOSES: "MAXIFS",
  MINIMOSES: "MINIFS",
  "PRI.MAIUSCULA": "PROPER",
  "ARREDONDAR.PARA.CIMA": "ROUNDUP",
  "ARREDONDAR.PARA.BAIXO": "ROUNDDOWN",
  PARAMETRO: "SWITCH",
  "ECEL.VAZIA": "ISBLANK",
  ENUM: "ISNUMBER",
  ETEXTO: "ISTEXT",
  EERROS: "ISERROR",
  "E.NAO.DISP": "ISNA",
  "NAO.DISP": "NA",
  "DESVPAD.A": "STDEV.S",
  CONCATENAR: "CONCATENATE",
  "DIA.DA.SEMANA": "WEEKDAY",
  ARREDMULTB: "FLOOR",
  // Outros nomes que as pessoas usam para a mesma função
  "CONTAR.SE.CONJUNTO": "COUNTIFS",
  ENCONTRAR: "FIND",
  LIMPAR: "CLEAN",
  ESCOLHERLINHAS: "CHOOSEROWS",
  SEMANA: "WEEKNUM",
  "ISO.NÚMSEMANA": "ISOWEEKNUM",
  "NÚMSEMANA.ISO": "ISOWEEKNUM",
  FORMULATEXTO: "FORMULATEXT",
  "QUARTILE.INC": "QUARTILE",
  "QUARTIL.INC": "QUARTILE",
  "PERCENTILE.INC": "PERCENTILE",
  "PERCENTIL.INC": "PERCENTILE",
  "COVARIANCE.P": "COVAR",
  "COVARIAÇÃO.P": "COVAR",
});
// Sem acento também vale, quando não vira o nome de outra função (É… e E, por exemplo)
for (const [pt, en] of Object.entries(FROM_PT)) {
  const plain = pt.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (!(plain in FROM_PT) && !(plain in PT)) FROM_PT[plain] = en;
}
export const toCanonicalName = (name) => {
  const up = name.toUpperCase().replace(/^(_XL(FN|WS|PM)\.)+/, "");
  return Object.hasOwn(FROM_PT, up) ? FROM_PT[up] : up;
};
/** Outros nomes aceitos ao digitar, para a busca da lista de fórmulas. */
export const otherNames = (en) =>
  Object.keys(FROM_PT).filter((pt) => FROM_PT[pt] === en && pt !== PT[en]);

// ---------------------------------------------------------------- tokenização
const SHEET = String.raw`(?:'(?:[^']|'')+'|[A-Za-zÀ-ÿ_][A-Za-zÀ-ÿ0-9_.]*)!`;
const CELL = String.raw`\$?[A-Za-z]{1,3}\$?\d+`;
const COLS = String.raw`\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3}`;
const ROWS = String.raw`\$?\d+:\$?\d+`;
const REF = String.raw`(?:${SHEET})?(?:${CELL}(?::${CELL})?|${COLS}|${ROWS})(?![A-Za-z0-9_(.!])`;

function makeTokenRe(local) {
  const num = local
    ? String.raw`\d+(?:,\d+)?(?:[eE][+-]?\d+)?|,\d+`
    : String.raw`\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\.\d+`;
  return new RegExp(
    String.raw`(\s+)|("(?:[^"]|"")*")|(#(?:DIV\/0!|VALUE!|VALOR!|REF!|NAME\?|NOME\?|NUM!|NÚM!|N\/A|N\/D|ERROR!|ERRO!|NULL!|NULO!|SPILL!|DESPEJAR!|CALC!))|(${REF})|(${num})|([A-Za-zÀ-ÿ_][A-Za-zÀ-ÿ0-9_.]*)|(<>|<=|>=|[-+*/^&=<>%(),;{}:])`,
    "y"
  );
}
const RE_CANON = makeTokenRe(false);
const RE_LOCAL = makeTokenRe(true);

function tokenize(src, local = false) {
  const re = local ? RE_LOCAL : RE_CANON;
  const out = [];
  re.lastIndex = 0;
  let braces = 0; // dentro de {1,2;3,4} a vírgula separa colunas e o ponto e vírgula, linhas
  while (re.lastIndex < src.length) {
    const start = re.lastIndex;
    const m = re.exec(src);
    if (!m || re.lastIndex === start) {
      if (local && braces && src[start] === "\\") {
        out.push({ t: ",", v: ",", arr: true, s: start, e: start + 1 });
        re.lastIndex = start + 1;
        continue;
      }
      // Caractere desconhecido: vira um token "bruto" (o avaliador acusa #ERRO!).
      out.push({ t: "raw", v: src[start], s: start, e: start + 1 });
      re.lastIndex = start + 1;
      continue;
    }
    const s = start;
    const e = re.lastIndex;
    if (m[1]) out.push({ t: "ws", v: m[1], s, e });
    else if (m[2])
      out.push({
        t: "str",
        v: m[2].slice(1, -1).replace(/""/g, '"'),
        raw: m[2],
        s,
        e,
      });
    else if (m[3]) out.push({ t: "errlit", v: ERR_TEXT[m[3]] || m[3], s, e });
    else if (m[4])
      out.push({ t: "ref", ...parseRefText(m[4]), raw: m[4], s, e });
    else if (m[5])
      out.push({
        t: "num",
        v: Number(local ? m[5].replace(",", ".") : m[5]),
        raw: m[5],
        s,
        e,
      });
    else if (m[6]) out.push({ t: "id", v: m[6], s, e });
    else if (m[7]) {
      let t = m[7];
      if (t === "{") braces += 1;
      else if (t === "}") braces = Math.max(0, braces - 1);
      if (braces && (t === ";" || (t === "," && !local))) {
        out.push({ t, v: t, arr: true, s, e });
        continue;
      }
      if (local && t === ";") t = ",";
      else if (local && t === ",") t = "raw";
      else if (!local && t === ";") t = ",";
      out.push({ t, v: m[7], s, e });
    }
  }
  return out;
}

// "Planilha 2'!$A$1:B3" → { sheet, a: {r,c,ar,ac}, b?, kind }
function parseRefText(text) {
  let sheet = null;
  let rest = text;
  const bang = text.lastIndexOf("!");
  if (bang >= 0) {
    const sp = text.slice(0, bang);
    sheet = sp.startsWith("'") ? sp.slice(1, -1).replace(/''/g, "'") : sp;
    rest = text.slice(bang + 1);
  }
  const [x, y] = rest.split(":");
  const cell = (p) => {
    const m = /^(\$?)([A-Za-z]{1,3})(\$?)(\d+)$/.exec(p);
    return m
      ? { c: colIndex(m[2]), ac: !!m[1], r: parseInt(m[4], 10) - 1, ar: !!m[3] }
      : null;
  };
  const colOnly = (p) => {
    const m = /^(\$?)([A-Za-z]{1,3})$/.exec(p);
    return m ? { c: colIndex(m[2]), ac: !!m[1], r: null, ar: false } : null;
  };
  const rowOnly = (p) => {
    const m = /^(\$?)(\d+)$/.exec(p);
    return m
      ? { r: parseInt(m[2], 10) - 1, ar: !!m[1], c: null, ac: false }
      : null;
  };
  let a = cell(x);
  let b = y != null ? cell(y) : null;
  let kind = "cell";
  if (!a && y != null) {
    a = colOnly(x);
    b = colOnly(y);
    kind = "cols";
  }
  if (!a && y != null) {
    a = rowOnly(x);
    b = rowOnly(y);
    kind = "rows";
  }
  if (a && b && kind === "cell") kind = "range";
  return { sheet, a, b, kind };
}

const quoteSheet = (name) =>
  /^[A-Za-zÀ-ÿ_][A-Za-zÀ-ÿ0-9_.]*$/.test(name) &&
  !/^[A-Za-z]{1,3}\d+$/.test(name)
    ? name
    : `'${name.replace(/'/g, "''")}'`;
function refToText(tk) {
  const p = (pt) => {
    if (!pt) return "";
    if (pt.r == null) return `${pt.ac ? "$" : ""}${colName(pt.c)}`;
    if (pt.c == null) return `${pt.ar ? "$" : ""}${pt.r + 1}`;
    return `${pt.ac ? "$" : ""}${colName(pt.c)}${pt.ar ? "$" : ""}${pt.r + 1}`;
  };
  return `${tk.sheet != null ? `${quoteSheet(tk.sheet)}!` : ""}${p(tk.a)}${
    tk.b ? `:${p(tk.b)}` : ""
  }`;
}

/** Nomes soltos da fórmula (variáveis de LET e LAMBDA), em minúsculas. */
const variablesOf = (tokens) =>
  new Set(
    tokens
      .filter((tk, i) => tk.t === "id" && nextNonWs(tokens, i)?.t !== "(")
      .map((tk) => tk.v.toLowerCase())
      .filter((v) => !/^(true|false|verdadeiro|falso)$/.test(v))
  );
export const formulaVariables = (f) => variablesOf(tokenize(f, false));

function serialize(tokens, local) {
  const variables = variablesOf(tokens);
  return tokens
    .map((tk, i) => {
      switch (tk.t) {
        case "ref":
          return tk.invalid ? "#REF!" : refToText(tk);
        case "str":
          return `"${tk.v.replace(/"/g, '""')}"`;
        case "num":
          return local
            ? String(tk.raw ?? tk.v).replace(".", ",")
            : String(tk.raw ?? tk.v).replace(",", ".");
        case "id": {
          const isFn = nextNonWs(tokens, i)?.t === "(";
          const canon = toCanonicalName(tk.v);
          // Variável com o nome de uma função: só é a função quando vem com parênteses
          if (variables.has(tk.v.toLowerCase()) && !(isFn && isKnown(canon)))
            return tk.v;
          if (isFn || canon === "TRUE" || canon === "FALSE")
            return local ? PT[canon] || canon : canon;
          return tk.v;
        }
        case ",":
          return tk.arr && local ? "\\" : local ? ";" : ",";
        case "errlit":
          return local ? tk.v : ERR_EXCEL[tk.v] || tk.v;
        default:
          return tk.v;
      }
    })
    .join("");
}
const nextNonWs = (tokens, i) => {
  for (let j = i + 1; j < tokens.length; j++)
    if (tokens[j].t !== "ws") return tokens[j];
  return null;
};

// Texto digitado (sem "=") → forma canônica.
export function fromLocale(text) {
  return serialize(tokenize(text, true), false);
}
// Forma canônica → texto mostrado ao usuário.
export function toLocale(f) {
  return serialize(tokenize(f, false), true);
}

// Referências do texto local digitado, com posições (para colorir enquanto edita).
export function formulaRefs(text) {
  return tokenize(text, true)
    .filter((t) => t.t === "ref" && t.a)
    .map((t) => ({
      start: t.s,
      end: t.e,
      sheet: t.sheet,
      a: t.a,
      b: t.b,
      kind: t.kind,
    }));
}

// Ajusta referências relativas ao copiar uma fórmula dr linhas e dc colunas.
export function shiftFormula(f, dr, dc) {
  if (!dr && !dc) return f;
  const toks = tokenize(f, false);
  for (const tk of toks) {
    if (tk.t !== "ref" || !tk.a) continue;
    for (const pt of [tk.a, tk.b]) {
      if (!pt) continue;
      if (pt.r != null && !pt.ar) pt.r += dr;
      if (pt.c != null && !pt.ac) pt.c += dc;
      if ((pt.r != null && pt.r < 0) || (pt.c != null && pt.c < 0))
        tk.invalid = true;
    }
  }
  return serialize(toks, false);
}

// Inserção/exclusão de linhas ou colunas na aba sheetName.
export function adjustFormulaForInsert(f, { sheetName, own, dim, at, count }) {
  const toks = tokenize(f, false);
  let changed = false;
  const lower = sheetName.toLowerCase();
  for (const tk of toks) {
    if (tk.t !== "ref" || !tk.a) continue;
    const targetsSheet =
      tk.sheet != null ? tk.sheet.toLowerCase() === lower : own;
    if (!targetsSheet) continue;
    const k = dim === "row" ? "r" : "c";
    const pts = [tk.a, tk.b].filter((p) => p && p[k] != null);
    if (!pts.length) continue;
    if (count > 0) {
      pts.forEach((p) => {
        if (p[k] >= at) {
          p[k] += count;
          changed = true;
        }
      });
    } else {
      const del = -count;
      const end = at + del - 1;
      if (pts.length === 1 || !tk.b) {
        const p = pts[0];
        if (p[k] >= at && p[k] <= end) tk.invalid = true;
        else if (p[k] > end) p[k] += count;
      } else {
        const [p, q] = tk.a[k] <= tk.b[k] ? [tk.a, tk.b] : [tk.b, tk.a];
        if (p[k] >= at && q[k] <= end) tk.invalid = true;
        else {
          if (p[k] > end) p[k] += count;
          else if (p[k] >= at) p[k] = at;
          if (q[k] > end) q[k] += count;
          else if (q[k] >= at) q[k] = at - 1;
        }
      }
      changed = true;
    }
  }
  return changed ? serialize(toks, false) : f;
}

/**
 * Passa por cada referência da fórmula: visit(ref) altera a referência e devolve true.
 * ref = { sheet, a: { r, c }, b, kind, invalid }; invalid vira #REF!.
 */
export function editRefs(f, visit) {
  const toks = tokenize(f, false);
  let changed = false;
  for (const tk of toks)
    if (tk.t === "ref" && tk.a) changed = visit(tk) || changed;
  return changed ? serialize(toks, false) : f;
}

export function renameSheetInFormula(f, oldName, newName) {
  if (!f.includes("!")) return f;
  const toks = tokenize(f, false);
  let changed = false;
  for (const tk of toks)
    if (
      tk.t === "ref" &&
      tk.sheet != null &&
      tk.sheet.toLowerCase() === oldName.toLowerCase()
    ) {
      tk.sheet = newName;
      changed = true;
    }
  return changed ? serialize(toks, false) : f;
}

// ---------------------------------------------------------------- análise sintática
function parse(tokensIn) {
  const tokens = tokensIn.filter((t) => t.t !== "ws");
  let i = 0;
  const peek = () => tokens[i];
  const take = (t) => {
    if (tokens[i]?.t !== t) fail(E.err());
    return tokens[i++];
  };
  const binary = (next, ops) => () => {
    let left = next();
    while (peek() && ops.includes(peek().t)) {
      const op = tokens[i++].t;
      left = { k: "bin", op, left, right: next() };
    }
    return left;
  };
  const listOfArgs = () => {
    take("(");
    const args = [];
    if (peek()?.t !== ")") {
      args.push(peek()?.t === "," ? { k: "empty" } : comparison());
      while (peek()?.t === ",") {
        i++;
        args.push(
          peek()?.t === "," || peek()?.t === ")" ? { k: "empty" } : comparison()
        );
      }
    }
    take(")");
    return args;
  };
  // LAMBDA(x;x*2)(5): o resultado pode ser chamado em seguida
  const primary = () => {
    let e = single();
    while (peek()?.t === "(" && (e.k === "fn" || e.k === "call"))
      e = { k: "call", fn: e, args: listOfArgs() };
    return e;
  };
  const single = () => {
    const tk = tokens[i++];
    if (!tk) fail(E.err());
    if (tk.t === "num" || tk.t === "str") return { k: "lit", v: tk.v };
    if (tk.t === "errlit") return { k: "lit", v: new Err(tk.v) };
    if (tk.t === "ref") {
      if (tk.invalid || !tk.a) return { k: "lit", v: E.ref() };
      return { k: "ref", sheet: tk.sheet, a: tk.a, b: tk.b, kind: tk.kind };
    }
    if (tk.t === "(") {
      const e = comparison();
      take(")");
      return e;
    }
    if (tk.t === "-" || tk.t === "+")
      return { k: "neg", sign: tk.t, e: percent() };
    if (tk.t === "{") {
      // Matriz constante {1,2;3,4} (na tela: {1\2;3\4}).
      const rows = [[]];
      if (peek()?.t !== "}") {
        rows[0].push(comparison());
        while (peek()?.t === "," || peek()?.t === ";") {
          const sep = tokens[i++].t;
          if (sep === ";") rows.push([]);
          rows[rows.length - 1].push(comparison());
        }
      }
      take("}");
      return { k: "arr", rows };
    }
    if (tk.t === "id") {
      const name = toCanonicalName(tk.v);
      if (peek()?.t !== "(") {
        if (name === "TRUE") return { k: "lit", v: true };
        if (name === "FALSE") return { k: "lit", v: false };
        return { k: "name", name: tk.v.toLowerCase() };
      }
      const args = listOfArgs();
      return { k: "fn", name, raw: tk.v.toLowerCase(), args };
    }
    fail(E.err());
    return null;
  };
  const percent = () => {
    let e = primary();
    while (peek()?.t === "%") {
      i++;
      e = { k: "bin", op: "/", left: e, right: { k: "lit", v: 100 } };
    }
    return e;
  };
  const power = binary(percent, ["^"]);
  const mult = binary(power, ["*", "/"]);
  const add = binary(mult, ["+", "-"]);
  const concat = binary(add, ["&"]);
  const comparison = binary(concat, ["=", "<>", "<", ">", "<=", ">="]);
  const ast = comparison();
  if (i !== tokens.length) fail(E.err());
  return ast;
}

const astCache = new Map();
function compile(f) {
  let a = astCache.get(f);
  if (!a) {
    try {
      a = { ast: parse(tokenize(f, false)) };
    } catch (e) {
      if (e instanceof Thrown) a = { err: e.err };
      else throw e;
    }
    if (astCache.size > 5000) astCache.clear();
    astCache.set(f, a);
  }
  return a;
}

// ---------------------------------------------------------------- fórmulas de várias células
/** Devolvem uma lista ou tabela inteira. */
const SPILLERS = new Set(
  "FILTER SORT SORTBY UNIQUE SEQUENCE CHOOSECOLS CHOOSEROWS TRANSPOSE EXPAND FREQUENCY TEXTSPLIT WRAPROWS WRAPCOLS MAP REDUCE SCAN BYROW BYCOL LET".split(
    " "
  )
);
const PASS_THROUGH = new Set(
  "IF IFS IFERROR IFNA ISERROR ISNA SWITCH CHOOSE".split(" ")
);
/** O resultado deste trecho pode ter mais de uma célula? Na dúvida, sim. */
function isWide(node) {
  switch (node.k) {
    case "ref":
      return node.kind !== "cell";
    case "arr":
    case "call":
      return true;
    case "neg":
      return isWide(node.e);
    case "bin":
      return isWide(node.left) || isWide(node.right);
    case "fn":
      if (SPILLERS.has(node.name)) return true;
      if (PASS_THROUGH.has(node.name)) return node.args.some(isWide);
      return (
        Boolean(LIFT[node.name]) &&
        node.args.some((x, i) => LIFT[node.name](i) && isWide(x))
      );
    default:
      return false;
  }
}
const SPILL_TEXT = new RegExp(
  `(?:${[...SPILLERS].join("|")}|LAMBDA)\\(|\\{`,
  "i"
);
const PLAIN_CALL =
  /\b(?:SUM|AVERAGE|COUNT|COUNTA|MIN|MAX|PRODUCT|MEDIAN|SUBTOTAL)\([^()"]*\)/g;
export function canSpill(f) {
  // Maioria das fórmulas: nem precisa analisar
  if (!SPILL_TEXT.test(f)) {
    if (!f.includes(":")) return false;
    if (!f.replace(PLAIN_CALL, "0").includes(":")) return false;
  }
  const { ast } = compile(f);
  return Boolean(ast) && isWide(ast);
}
const childrenOf = (node) =>
  node.args
    ? [...node.args, ...(node.fn ? [node.fn] : [])]
    : [node.e, node.left, node.right].filter(Boolean);
/** Calcula com intervalos inteiros em algum trecho? O Excel precisa saber ao abrir. */
export function usesArrays(f) {
  const { ast } = compile(f);
  const visit = (node) =>
    (!["ref", "arr"].includes(node.k) && isWide(node)) ||
    childrenOf(node).some(visit);
  return Boolean(ast) && (ast.k === "ref" ? isWide(ast) : visit(ast));
}
/** Todas as funções da fórmula são conhecidas pelo motor? */
export function isSupported(f) {
  const { ast } = compile(f);
  const vars = formulaVariables(f);
  const visit = (node) =>
    (node.k !== "fn" ||
      FUNCTION_NAMES.includes(node.name) ||
      vars.has(node.raw)) &&
    childrenOf(node).every(visit);
  return Boolean(ast) && visit(ast);
}

// ---------------------------------------------------------------- valores
// Um intervalo avaliado: lê as células sob demanda.
class Range {
  constructor(engine, si, r1, c1, r2, c2) {
    Object.assign(this, { engine, si, r1, c1, r2, c2 });
  }
  get h() {
    return this.r2 - this.r1 + 1;
  }
  get w() {
    return this.c2 - this.c1 + 1;
  }
  get(i, j) {
    return this.engine.value(this.si, this.r1 + i, this.c1 + j);
  }
  rows() {
    const out = [];
    for (let i = 0; i < this.h; i++) {
      const row = [];
      for (let j = 0; j < this.w; j++) row.push(this.get(i, j));
      out.push(row);
    }
    return out;
  }
  flat() {
    return this.rows().flat();
  }
}
const isRange = (v) => v instanceof Range;
const isArr = (v) => Array.isArray(v);
/** Função criada com LAMBDA, com as variáveis visíveis onde ela nasceu. */
class Lambda {
  constructor(params, body, scope) {
    Object.assign(this, { params, body, scope });
  }
}
const isLambda = (v) => v instanceof Lambda;
const OMITTED = Symbol("omitido");
/** Mais de uma célula? Matriz é sempre uma lista de linhas. */
const multi = (v) =>
  isRange(v)
    ? v.h * v.w !== 1
    : isArr(v) && (v.length !== 1 || (isArr(v[0]) && v[0].length !== 1));
// Resultado gigante travaria o navegador
const MAX_RESULT = 200_000;
const checkSize = (h, w) => {
  if (h * w > MAX_RESULT) fail(E.num());
};
const attempt = (fn) => {
  try {
    return fn();
  } catch (e) {
    if (e instanceof Thrown) return e.err;
    throw e;
  }
};
/** Aplica fn célula a célula; um lado de uma linha ou coluna só se repete. */
function broadcast(values, fn) {
  const list = values.map(toMatrix);
  const h = Math.max(...list.map((m) => m.length));
  const w = Math.max(...list.map((m) => m[0].length));
  checkSize(h, w);
  return Array.from({ length: h }, (_, i) =>
    Array.from({ length: w }, (__, j) =>
      attempt(() =>
        fn(
          ...list.map((m) => {
            const row = m.length === 1 ? m[0] : m[i];
            const k = row?.length === 1 ? 0 : j;
            return row && k < row.length ? row[k] : fail(E.na());
          })
        )
      )
    )
  );
}
const toMatrix = (v) =>
  isRange(v) ? v.rows() : isArr(v) ? (isArr(v[0]) ? v : [v]) : [[v]];
const flatVals = (v) =>
  isRange(v) ? v.flat() : isArr(v) ? v.flat(Infinity) : [v];

const blank = (v) => v === null || v === undefined || v === "";
const toNum = (v) => {
  if (v instanceof Err) fail(v);
  if (blank(v)) return 0;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "number") return v;
  const s = String(v).trim();
  const n = Number(s);
  if (s !== "" && !isNaN(n)) return n;
  const pct = /^(-?\d+(?:[.,]\d+)?)%$/.exec(s);
  if (pct) return Number(pct[1].replace(",", ".")) / 100;
  const br = /^-?\d{1,3}(?:\.\d{3})*(?:,\d+)?$|^-?\d+,\d+$/.test(s)
    ? Number(s.replace(/\./g, "").replace(",", "."))
    : NaN;
  if (!isNaN(br)) return br;
  return fail(E.value());
};
const toStr = (v) => {
  if (v instanceof Err) fail(v);
  if (typeof v === "boolean") return v ? "VERDADEIRO" : "FALSO";
  if (blank(v)) return "";
  if (typeof v === "number") return fmtNum(v);
  return String(v);
};
const fmtNum = (n) => {
  if (Number.isInteger(n)) return String(n);
  return String(Number(n.toPrecision(15))).replace(".", ",");
};
const toBool = (v) => {
  if (v instanceof Err) fail(v);
  if (typeof v === "boolean") return v;
  if (typeof v === "string") {
    const u = v.toUpperCase();
    if (u === "TRUE" || u === "VERDADEIRO") return true;
    if (u === "FALSE" || u === "FALSO") return false;
    if (u === "") return false;
    return fail(E.value());
  }
  return toNum(v) !== 0;
};
// Números dos argumentos, como SOMA: em intervalos ignora textos e lógicos; direto, converte.
const numsOf = (args) => {
  const out = [];
  for (const a of args) {
    if (isRange(a) || isArr(a)) {
      for (const v of flatVals(a)) {
        if (v instanceof Err) fail(v);
        if (typeof v === "number") out.push(v);
      }
    } else if (a !== undefined && !(a && a.empty)) out.push(toNum(a));
  }
  return out;
};
// Sem espalhar os valores: Math.max(...lista) estoura a pilha em intervalos grandes.
const minOf = (list) => list.reduce((m, x) => (x < m ? x : m), Infinity);
const maxOf = (list) => list.reduce((m, x) => (x > m ? x : m), -Infinity);
const scalar = (v) => {
  if (isRange(v)) {
    if (v.h === 1 && v.w === 1) return v.get(0, 0);
    return fail(E.value());
  }
  if (isLambda(v)) return fail(E.calc());
  if (isArr(v)) return multi(v) ? fail(E.value()) : scalar(v.flat(2)[0]);
  return v;
};

// Datas: número de série do Excel (dias desde 30/12/1899).
const EPOCH = Date.UTC(1899, 11, 30);
export const dateToSerial = (y, m, d) =>
  (Date.UTC(y, m - 1, d) - EPOCH) / 86400000;
export const serialToDate = (s) => new Date(EPOCH + Math.round(s * 86400000));
const ymd = (s) => {
  const d = serialToDate(Math.floor(toNum(s)));
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
};

// Critério de SOMASE/CONT.SE: ">=10", "<>x", "a*", 5…
function criterion(cv) {
  let op = "=";
  let val = cv;
  if (typeof cv === "string") {
    const m = /^(<>|>=|<=|=|>|<)?(.*)$/s.exec(cv);
    op = m[1] || "=";
    val = m[2];
  }
  const numVal =
    typeof val === "number"
      ? val
      : val !== "" && !isNaN(Number(val))
      ? Number(val)
      : null;
  let re = null;
  if (typeof val === "string" && numVal == null && /[*?]/.test(val)) {
    re = new RegExp(
      `^${val
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")
        .replace(/~\*/g, "\u0001")
        .replace(/\*/g, ".*")
        .replace(/\?/g, ".")
        .replace(/\u0001/g, "\\*")}$`,
      "i"
    );
  }
  return (v) => {
    if (v instanceof Err) return false;
    if (numVal != null && typeof v === "number") {
      switch (op) {
        case "=":
          return v === numVal;
        case "<>":
          return v !== numVal;
        case ">":
          return v > numVal;
        case "<":
          return v < numVal;
        case ">=":
          return v >= numVal;
        default:
          return v <= numVal;
      }
    }
    if (numVal != null && op !== "=" && op !== "<>") return false;
    const s = blank(v)
      ? ""
      : typeof v === "boolean"
      ? v
        ? "VERDADEIRO"
        : "FALSO"
      : String(v);
    const target = String(val);
    const eq = re ? re.test(s) : s.toLowerCase() === target.toLowerCase();
    if (op === "=") return eq;
    if (op === "<>") return !eq;
    const cmp =
      s.toLowerCase() < target.toLowerCase()
        ? -1
        : s.toLowerCase() > target.toLowerCase()
        ? 1
        : 0;
    return op === ">"
      ? cmp > 0
      : op === "<"
      ? cmp < 0
      : op === ">="
      ? cmp >= 0
      : cmp <= 0;
  };
}
const ifsMask = (pairs) => {
  const ranges = pairs.map(([rg]) => flatVals(rg));
  const tests = pairs.map(([, c]) => criterion(scalar(c)));
  const n = ranges[0].length;
  if (ranges.some((r) => r.length !== n)) fail(E.value());
  return Array.from({ length: n }, (_, i) =>
    tests.every((t, k) => t(ranges[k][i]))
  );
};

function compareVals(op, a, b) {
  if (a instanceof Err) fail(a);
  if (b instanceof Err) fail(b);
  const norm0 = (v) =>
    blank(v) ? (typeof (v === a ? b : a) === "number" ? 0 : "") : v;
  const x0 = norm0(a);
  const y0 = norm0(b);
  const rank = (v) =>
    typeof v === "number" ? 0 : typeof v === "string" ? 1 : 2;
  let cmp;
  if (rank(x0) !== rank(y0)) cmp = rank(x0) - rank(y0);
  else if (typeof x0 === "string") {
    const p = x0.toLowerCase();
    const q = y0.toLowerCase();
    cmp = p < q ? -1 : p > q ? 1 : 0;
  } else cmp = Number(x0) - Number(y0);
  switch (op) {
    case "=":
      return cmp === 0;
    case "<>":
      return cmp !== 0;
    case "<":
      return cmp < 0;
    case ">":
      return cmp > 0;
    case "<=":
      return cmp <= 0;
    default:
      return cmp >= 0;
  }
}

function lookupMatch(arr, v, mode) {
  // mode 0: exato (aceita curingas em texto); 1: maior valor <= v (lista crescente); -1: menor >= v.
  if (mode === 0) {
    const test =
      typeof v === "string"
        ? criterion(`=${v}`)
        : (x) =>
            x === v ||
            (typeof x === "string" && typeof v === "number" && Number(x) === v);
    return arr.findIndex((x) => test(x));
  }
  let best = -1;
  for (let i = 0; i < arr.length; i++) {
    const x = arr[i];
    if (blank(x)) continue;
    if (mode === 1 ? compareVals("<=", x, v) : compareVals(">=", x, v))
      best = i;
    else if (mode === 1) break;
  }
  return best;
}

const COMPARE = new Set(["=", "<>", "<", ">", "<=", ">="]);
function operate(op, l, rr) {
  if (op === "&") return toStr(l) + toStr(rr);
  if (COMPARE.has(op)) return compareVals(op, l, rr);
  const a = toNum(l);
  const b = toNum(rr);
  switch (op) {
    case "+":
      return a + b;
    case "-":
      return a - b;
    case "*":
      return a * b;
    case "^":
      return a ** b;
    default:
      if (b === 0) fail(E.div0());
      return a / b;
  }
}

const STAT = {
  stdev(n, pop) {
    if (n.length < (pop ? 1 : 2)) fail(E.div0());
    const m = n.reduce((s, x) => s + x, 0) / n.length;
    return Math.sqrt(
      n.reduce((s, x) => s + (x - m) ** 2, 0) / (n.length - (pop ? 0 : 1))
    );
  },
};

const scalarOr = (ev, v, args) => {
  const x = scalar(v);
  if (x instanceof Err) return args[1] ? ev(args[1]) : "";
  return x;
};
const TYPE_CODES = { number: 1, string: 2, boolean: 4 };
const CELL_INFO = {
  address: (a) => `$${colName(a.c)}$${a.r + 1}`,
  row: (a) => a.r + 1,
  col: (a) => a.c + 1,
  contents: (a, v) => (blank(v) ? 0 : v),
  type: (a, v) => (blank(v) ? "b" : typeof v === "string" ? "l" : "v"),
};
const CELL_INFO_PT = {
  endereço: "address",
  endereco: "address",
  lin: "row",
  linha: "row",
  coluna: "col",
  conteúdo: "contents",
  conteudo: "contents",
  tipo: "type",
};
// Funções que recebem os nós sem avaliar (curto-circuito).
const LAZY = {
  LET: (ev, args, { scope, run }) => {
    if (args.length < 3 || args.length % 2 === 0) fail(E.value());
    const own = Object.create(scope.vars);
    for (let i = 0; i + 1 < args.length; i += 2) {
      if (args[i].k !== "name") fail(E.name());
      own[args[i].name] = attempt(() => run(args[i + 1], own)) ?? null;
    }
    return run(args[args.length - 1], own);
  },
  LAMBDA: (ev, args, { scope }) => {
    const params = args.slice(0, -1);
    if (!args.length || params.some((x) => x.k !== "name")) fail(E.value());
    return new Lambda(
      params.map((x) => x.name),
      args[args.length - 1],
      scope
    );
  },
  ISOMITTED: (ev, [x], { scope }) => {
    if (x?.k !== "name" || scope.vars[x.name] === undefined) fail(E.value());
    return scope.vars[x.name] === OMITTED;
  },
  ISREF: (ev, [x]) => {
    if (x?.k !== "ref") return false;
    const v = attempt(() => ev(x));
    return !(v instanceof Err && v.code === "#REF!");
  },
  TYPE: (ev, [x]) => {
    const v = attempt(() => ev(x));
    if (v instanceof Err) return 16;
    if (multi(v)) return 64;
    if (isLambda(v)) return 128;
    const one = scalar(v);
    return one instanceof Err ? 16 : TYPE_CODES[typeof one] || 1;
  },
  CELL: (ev, [info, ref]) => {
    const name = toStr(scalar(ev(info))).toLowerCase();
    const get = CELL_INFO[CELL_INFO_PT[name] || name];
    if (!get || ref?.k !== "ref" || !ref.a) fail(E.value());
    const { a, b } = ref;
    const at = {
      r: Math.min(a.r ?? 0, b?.r ?? a.r ?? 0),
      c: Math.min(a.c ?? 0, b?.c ?? a.c ?? 0),
    };
    const v = ev(ref);
    return get(at, isRange(v) ? v.get(0, 0) : v);
  },
  FORMULATEXT: (ev, [ref], { formulaAt }) => {
    if (ref?.k !== "ref" || ref.a.r == null || ref.a.c == null) fail(E.value());
    const f = formulaAt(ref);
    return f == null ? fail(E.na()) : `=${toLocale(f)}`;
  },
  IF: (ev, args) => {
    const cond = ev(args[0]);
    if (multi(cond)) {
      const branch = (node, other) =>
        attempt(() => (node && node.k !== "empty" ? ev(node) : other));
      return broadcast(
        [cond, branch(args[1], 0), branch(args[2], args[2] ? 0 : false)],
        (c, a, b) => (toBool(c) ? a : b)
      );
    }
    const c = toBool(scalar(cond));
    const b = c ? args[1] : args[2];
    if (!b || b.k === "empty") return c ? 0 : false;
    return ev(b);
  },
  IFS: (ev, args) => {
    for (let i = 0; i + 1 < args.length; i += 2)
      if (toBool(scalar(ev(args[i])))) return ev(args[i + 1]);
    return fail(E.na());
  },
  IFERROR: (ev, args) => {
    try {
      const v = ev(args[0]);
      if (v instanceof Err) return args[1] ? ev(args[1]) : "";
      if (!multi(v)) return isRange(v) || isArr(v) ? scalarOr(ev, v, args) : v;
      return broadcast([v, args[1] ? ev(args[1]) : ""], (x, other) =>
        x instanceof Err ? other : x
      );
    } catch (e) {
      if (e instanceof Thrown) return args[1] ? ev(args[1]) : "";
      throw e;
    }
  },
  IFNA: (ev, args) => {
    try {
      const v = ev(args[0]);
      if (v instanceof Err && v.code === "#N/D") return ev(args[1]);
      if (!multi(v)) return v;
      return broadcast([v, ev(args[1])], (x, other) =>
        x instanceof Err && x.code === "#N/D" ? other : x
      );
    } catch (e) {
      if (e instanceof Thrown && e.err.code === "#N/D") return ev(args[1]);
      throw e;
    }
  },
  ISERROR: (ev, args) => {
    try {
      const all = ev(args[0]);
      if (multi(all)) return broadcast([all], (x) => x instanceof Err);
      return scalar(all) instanceof Err;
    } catch (e) {
      if (e instanceof Thrown) return true;
      throw e;
    }
  },
  ISNA: (ev, args) => {
    try {
      const all = ev(args[0]);
      const test = (x) => x instanceof Err && x.code === "#N/D";
      if (multi(all)) return broadcast([all], test);
      return test(scalar(all));
    } catch (e) {
      if (e instanceof Thrown) return e.err.code === "#N/D";
      throw e;
    }
  },
  SWITCH: (ev, args) => {
    const v = scalar(ev(args[0]));
    let i = 1;
    for (; i + 1 < args.length; i += 2)
      if (compareVals("=", v, scalar(ev(args[i])))) return ev(args[i + 1]);
    return i < args.length ? ev(args[i]) : fail(E.na());
  },
};

// ---------------- ajudantes das funções
const transpose = (m) => m[0].map((_, j) => m.map((row) => row[j]));
const collator = new Intl.Collator("pt-BR", { sensitivity: "accent" });
/** Números, textos, lógicos e erros; vazias sempre no fim. */
const sortRank = (v) =>
  blank(v)
    ? 9
    : v instanceof Err
    ? 3
    : { number: 0, string: 1, boolean: 2 }[typeof v];
function sortRows(rows, keys) {
  if (keys.some((k) => k.order !== 1 && k.order !== -1)) fail(E.value());
  return rows
    .map((row, i) => ({ row, i }))
    .sort((a, b) => {
      for (const { values, order } of keys) {
        const x = values[a.i];
        const y = values[b.i];
        const p = sortRank(x);
        const q = sortRank(y);
        let cmp = p - q;
        if (!cmp && p === 1) cmp = collator.compare(x, y);
        else if (!cmp && p !== 3 && p !== 9) cmp = Number(x) - Number(y);
        if (cmp) return p === 9 || q === 9 ? cmp : cmp * order;
      }
      return a.i - b.i;
    })
    .map((x) => x.row);
}
const pickIndexes = (list, size) => {
  const at = list.flatMap(flatVals).map((v) => {
    const n = Math.trunc(toNum(v));
    if (!n || Math.abs(n) > size) fail(E.value());
    return n > 0 ? n - 1 : size + n;
  });
  return at.length ? at : fail(E.value());
};
function wrap([rg, count, pad]) {
  const m = toMatrix(rg);
  if (m.length > 1 && m[0].length > 1) fail(E.value());
  const n = Math.floor(toNum(scalar(count)));
  if (n < 1) fail(E.num());
  const list = m.flat();
  checkSize(Math.ceil(list.length / n), n);
  const fill = pad === undefined ? E.na() : scalar(pad);
  return Array.from({ length: Math.ceil(list.length / n) }, (_, i) =>
    Array.from({ length: n }, (__, j) =>
      i * n + j < list.length ? list[i * n + j] : fill
    )
  );
}
/** Linhas ou colunas, uma a uma, para BYROW e BYCOL. */
const slices = (rg, byRow) =>
  byRow
    ? toMatrix(rg).map((row) => [row])
    : transpose(toMatrix(rg)).map((col) => col.map((v) => [v]));

const delimiter = (delims, mode) => {
  const list = flatVals(delims).map(toStr).filter(Boolean);
  if (!list.length) fail(E.value());
  return new RegExp(
    list
      .sort((a, b) => b.length - a.length)
      .map((d) => d.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("|"),
    mode !== undefined && toNum(scalar(mode)) ? "gi" : "g"
  );
};
/** TEXTOANTES e TEXTODEPOIS: instância negativa conta a partir do fim. */
function cutText([x, delims, instance, mode, atEnd, missing], before) {
  const text = toStr(scalar(x));
  const n = instance === undefined ? 1 : Math.trunc(toNum(scalar(instance)));
  if (!n) fail(E.value());
  const hits = [...text.matchAll(delimiter(delims, mode))].map((m) => ({
    s: m.index,
    e: m.index + m[0].length,
  }));
  if (atEnd !== undefined && toBool(scalar(atEnd))) {
    if (n > 0) hits.push({ s: text.length, e: text.length });
    else hits.unshift({ s: 0, e: 0 });
  }
  const hit = hits[n > 0 ? n - 1 : hits.length + n];
  if (!hit) return missing === undefined ? fail(E.na()) : scalar(missing);
  return before ? text.slice(0, hit.s) : text.slice(hit.e);
}

function percentile(nums, k, exclusive = false) {
  const n = nums.length;
  if (!n || k < 0 || k > 1) fail(E.num());
  const list = nums.sort((a, b) => a - b);
  const pos = exclusive ? k * (n + 1) - 1 : k * (n - 1);
  if (pos < 0 || pos > n - 1) fail(E.num());
  const i = Math.floor(pos);
  const next = list[Math.min(i + 1, n - 1)];
  return list[i] + (next - list[i]) * (pos - i);
}
function pairStats(x, y) {
  const a = flatVals(x);
  const b = flatVals(y);
  if (a.length !== b.length) fail(E.na());
  const pairs = [];
  a.forEach((v, i) => {
    if (v instanceof Err) fail(v);
    if (b[i] instanceof Err) fail(b[i]);
    if (typeof v === "number" && typeof b[i] === "number")
      pairs.push([v, b[i]]);
  });
  const n = pairs.length;
  if (!n) fail(E.div0());
  const mx = pairs.reduce((s, p) => s + p[0], 0) / n;
  const my = pairs.reduce((s, p) => s + p[1], 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const [p, q] of pairs) {
    sxy += (p - mx) * (q - my);
    sxx += (p - mx) ** 2;
    syy += (q - my) ** 2;
  }
  return { n, sxy, sxx, syy };
}
/** Valores para SUBTOTAL e AGREGAR, sem o que a opção manda pular. */
function visibleValues(refs, { nested, hidden, errors }) {
  const out = [];
  for (const ref of refs) {
    if (!isRange(ref)) {
      for (const v of flatVals(ref))
        if (!errors || !(v instanceof Err)) out.push(v);
      continue;
    }
    const { engine, si, r1, c1 } = ref;
    for (let i = 0; i < ref.h; i++) {
      if (engine.isHidden(si, r1 + i, hidden)) continue;
      for (let j = 0; j < ref.w; j++) {
        if (nested && engine.isSubtotal(si, r1 + i, c1 + j)) continue;
        const v = ref.get(i, j);
        if (!errors || !(v instanceof Err)) out.push(v);
      }
    }
  }
  return [out];
}
/** Códigos de SUBTOTAL (1 a 11) e de AGREGAR (1 a 19). */
const AGGREGATES = {
  1: (m) => F.AVERAGE([m]),
  2: (m) => F.COUNT([m]),
  3: (m) => F.COUNTA([m]),
  4: (m) => F.MAX([m]),
  5: (m) => F.MIN([m]),
  6: (m) => F.PRODUCT([m]),
  7: (m) => F.STDEV([m]),
  8: (m) => F["STDEV.P"]([m]),
  9: (m) => F.SUM([m]),
  10: (m) => F.VAR([m]),
  11: (m) => STAT.stdev(numsOf([m]), true) ** 2,
  12: (m) => F.MEDIAN([m]),
  13: (m) => F.MODE([m]),
  14: (m, k) => F.LARGE([m, k]),
  15: (m, k) => F.SMALL([m, k]),
  16: (m, k) => F.PERCENTILE([m, k]),
  17: (m, k) => F.QUARTILE([m, k]),
  18: (m, k) => percentile(numsOf([m]), toNum(scalar(k)), true),
  19: (m, k) => percentile(numsOf([m]), toNum(scalar(k)) / 4, true),
};

/** Taxa, períodos, valores e tipo como números; o que faltar vale 0. */
const finance = (args, required) => {
  if (args.slice(0, required - 1).some((v) => v === undefined)) fail(E.value());
  const list = Array.from({ length: 5 }, (_, i) =>
    args[i] === undefined ? 0 : toNum(scalar(args[i]))
  );
  list[4] = list[4] ? 1 : 0;
  return list;
};
function payment(i, n, v, f, t) {
  if (!n) fail(E.num());
  if (!i) return -(v + f) / n;
  const g = (1 + i) ** n;
  return (-(v * g + f) * i) / ((1 + i * t) * (g - 1));
}
function futureValue(i, n, p, v, t) {
  if (!i) return -(v + p * n);
  const g = (1 + i) ** n;
  return -(v * g + (p * (1 + i * t) * (g - 1)) / i);
}
function interest(rate, per, rest) {
  const [i, n, v, f, t] = finance([rate, ...rest], 3);
  const k = toNum(scalar(per));
  if (k < 1 || k > n) fail(E.num());
  if (t && k === 1) return 0;
  const p = payment(i, n, v, f, t);
  const owed = futureValue(i, k - 1, p, v, t);
  return t ? (owed * i) / (1 + i) : owed * i;
}
/** Taxa que zera a conta: Newton a partir do palpite; se falhar, procura por trechos. */
function findRate(fn, guess) {
  let x = guess;
  for (let k = 0; k < 60 && x > -1; k++) {
    const y = fn(x);
    const d = (fn(x + 1e-6) - fn(x - 1e-6)) / 2e-6;
    const next = x - y / d;
    if (!isFinite(next)) break;
    if (Math.abs(next - x) < 1e-12) return next > -1 ? next : fail(E.num());
    x = next;
  }
  const steps = [-0.99, -0.9, -0.7, -0.5, -0.3, -0.1, -0.01, 0, 0.01, 0.05];
  steps.push(0.1, 0.2, 0.5, 1, 2, 5, 10, 100);
  for (let k = 0; k + 1 < steps.length; k++) {
    let a = steps[k];
    let b = steps[k + 1];
    if (!(fn(a) * fn(b) <= 0)) continue;
    for (let j = 0; j < 200; j++) {
      const m = (a + b) / 2;
      if (fn(a) * fn(m) <= 0) b = m;
      else a = m;
    }
    return (a + b) / 2;
  }
  return fail(E.num());
}

const dayOf = (v) => Math.floor(toNum(scalar(v)));
const weekdayOf = (serial) => serialToDate(serial).getUTCDay(); // 0 = domingo
/** Dias de folga: 1 a 7 (duplas), 11 a 17 (um dia) ou "0000011", de segunda a domingo. */
function daysOff(weekend) {
  const v = weekend === undefined ? 1 : scalar(weekend);
  if (typeof v === "string" && /^[01]{7}$/.test(v)) {
    if (!v.includes("0")) fail(E.value());
    return new Set([...v].flatMap((x, i) => (x === "1" ? [(i + 1) % 7] : [])));
  }
  const n = toNum(v);
  if (n >= 1 && n <= 7 && n % 1 === 0)
    return new Set([(n + 5) % 7, (n + 6) % 7]);
  if (n >= 11 && n <= 17 && n % 1 === 0) return new Set([n - 11]);
  return fail(E.num());
}
const workdayTest = (weekend, holidays) => {
  const off = daysOff(weekend);
  const free = new Set(
    holidays === undefined
      ? []
      : flatVals(holidays)
          .filter((v) => !blank(v))
          .map((v) => Math.floor(toNum(v)))
  );
  return (d) => !off.has(weekdayOf(d)) && !free.has(d);
};
const MAX_DAYS = 3_000_000; // o calendário inteiro do Excel
function countWorkdays(start, end, weekend, holidays) {
  const a = dayOf(start);
  const b = dayOf(end);
  if (Math.abs(b - a) > MAX_DAYS) fail(E.num());
  const works = workdayTest(weekend, holidays);
  let n = 0;
  for (let d = Math.min(a, b); d <= Math.max(a, b); d++) if (works(d)) n += 1;
  return a <= b ? n : -n;
}
function addWorkdays(start, days, weekend, holidays) {
  const works = workdayTest(weekend, holidays);
  const total = Math.trunc(toNum(scalar(days)));
  const step = total < 0 ? -1 : 1;
  let d = dayOf(start);
  let left = Math.abs(total);
  for (let guard = 0; left; guard++) {
    if (guard > MAX_DAYS) fail(E.num());
    d += step;
    if (works(d)) left -= 1;
  }
  return d;
}
const yearStart = (year) => dateToSerial(year, 1, 1);
function isoWeek(s) {
  const d = dayOf(s);
  // A semana pertence ao ano da quinta-feira dela
  const thursday = d - ((weekdayOf(d) + 6) % 7) + 3;
  return Math.floor((thursday - yearStart(ymd(thursday).y)) / 7) + 1;
}
function weekNumber(s, type) {
  if (type === 21) return isoWeek(s);
  const first =
    { 1: 0, 2: 1 }[type] ?? (type >= 11 && type <= 17 ? (type - 10) % 7 : null);
  if (first == null) fail(E.num());
  const d = dayOf(s);
  const jan1 = yearStart(ymd(d).y);
  return Math.floor((d - jan1 + ((weekdayOf(jan1) - first + 7) % 7)) / 7) + 1;
}

const F = {
  SUM: (a) => numsOf(a).reduce((s, x) => s + x, 0),
  AVERAGE: (a) => {
    const n = numsOf(a);
    if (!n.length) fail(E.div0());
    return n.reduce((s, x) => s + x, 0) / n.length;
  },
  MIN: (a) => {
    const n = numsOf(a);
    return n.length ? minOf(n) : 0;
  },
  MAX: (a) => {
    const n = numsOf(a);
    return n.length ? maxOf(n) : 0;
  },
  COUNT: (a) =>
    a.reduce(
      (s, x) =>
        s +
        (isRange(x) || isArr(x)
          ? flatVals(x).filter((v) => typeof v === "number").length
          : (() => {
              try {
                toNum(x);
                return 1;
              } catch {
                return 0;
              }
            })()),
      0
    ),
  COUNTA: (a) =>
    a.reduce(
      (s, x) =>
        s +
        (isRange(x) || isArr(x)
          ? flatVals(x).filter((v) => !blank(v)).length
          : blank(x)
          ? 0
          : 1),
      0
    ),
  COUNTBLANK: (a) => flatVals(a[0]).filter(blank).length,
  PRODUCT: (a) => numsOf(a).reduce((s, x) => s * x, 1),
  ABS: ([x]) => Math.abs(toNum(scalar(x))),
  SQRT: ([x]) => {
    const n = toNum(scalar(x));
    if (n < 0) fail(E.num());
    return Math.sqrt(n);
  },
  POWER: ([x, y]) => toNum(scalar(x)) ** toNum(scalar(y)),
  MOD: ([x, y]) => {
    const d = toNum(scalar(y));
    if (!d) fail(E.div0());
    const v = toNum(scalar(x));
    return v - d * Math.floor(v / d);
  },
  INT: ([x]) => Math.floor(toNum(scalar(x))),
  ROUND: ([x, d]) => {
    const f = 10 ** toNum(scalar(d ?? 0));
    const v = toNum(scalar(x)) * f;
    return (Math.sign(v) * Math.round(Math.abs(v) + 1e-9)) / f;
  },
  ROUNDDOWN: ([x, d]) => {
    const f = 10 ** toNum(scalar(d ?? 0));
    return Math.trunc(toNum(scalar(x)) * f + 0) / f;
  },
  ROUNDUP: ([x, d]) => {
    const f = 10 ** toNum(scalar(d ?? 0));
    const v = toNum(scalar(x)) * f;
    return (v < 0 ? Math.floor(v - 1e-9) : Math.ceil(v - 1e-9)) / f;
  },
  TRUNC: ([x, d]) => {
    const f = 10 ** toNum(scalar(d ?? 0));
    return Math.trunc(toNum(scalar(x)) * f) / f;
  },
  CEILING: ([x, s]) => {
    const st = toNum(scalar(s ?? 1));
    if (!st) return 0;
    return Math.ceil(toNum(scalar(x)) / st) * st;
  },
  FLOOR: ([x, s]) => {
    const st = toNum(scalar(s ?? 1));
    if (!st) fail(E.div0());
    return Math.floor(toNum(scalar(x)) / st) * st;
  },
  PI: () => Math.PI,
  RAND: () => Math.random(),
  RANDBETWEEN: ([a, b]) => {
    const lo = Math.ceil(toNum(scalar(a)));
    const hi = Math.floor(toNum(scalar(b)));
    return lo + Math.floor(Math.random() * (hi - lo + 1));
  },
  SIGN: ([x]) => Math.sign(toNum(scalar(x))),
  EXP: ([x]) => Math.exp(toNum(scalar(x))),
  LN: ([x]) => {
    const v = toNum(scalar(x));
    if (v <= 0) fail(E.num());
    return Math.log(v);
  },
  LOG: ([x, b]) => {
    const v = toNum(scalar(x));
    if (v <= 0) fail(E.num());
    return Math.log(v) / Math.log(b == null ? 10 : toNum(scalar(b)));
  },
  LOG10: ([x]) => {
    const v = toNum(scalar(x));
    if (v <= 0) fail(E.num());
    return Math.log10(v);
  },
  MEDIAN: (a) => {
    const n = numsOf(a).sort((x, y) => x - y);
    if (!n.length) fail(E.num());
    const m = n.length >> 1;
    return n.length % 2 ? n[m] : (n[m - 1] + n[m]) / 2;
  },
  MODE: (a) => {
    const n = numsOf(a);
    const cnt = new Map();
    let best = null;
    let bc = 1;
    n.forEach((x) => {
      const c = (cnt.get(x) || 0) + 1;
      cnt.set(x, c);
      if (c > bc) {
        bc = c;
        best = x;
      }
    });
    return best == null ? fail(E.na()) : best;
  },
  STDEV: (a) => STAT.stdev(numsOf(a), false),
  "STDEV.S": (a) => STAT.stdev(numsOf(a), false),
  "STDEV.P": (a) => STAT.stdev(numsOf(a), true),
  VAR: (a) => STAT.stdev(numsOf(a), false) ** 2,
  SUMPRODUCT: (a) => {
    const arrs = a.map(flatVals);
    const n = arrs[0].length;
    if (arrs.some((x) => x.length !== n)) fail(E.value());
    let s = 0;
    for (let i = 0; i < n; i++)
      s += arrs.reduce(
        (p, arr) =>
          p *
          (typeof arr[i] === "number"
            ? arr[i]
            : typeof arr[i] === "boolean"
            ? 0
            : 0),
        1
      );
    return s;
  },
  SUMIF: ([rg, c, sr]) => {
    const test = criterion(scalar(c));
    const vals = flatVals(rg);
    const sums = flatVals(sr ?? rg);
    return vals.reduce(
      (s, v, i) => s + (test(v) && typeof sums[i] === "number" ? sums[i] : 0),
      0
    );
  },
  SUMIFS: ([sr, ...rest]) => {
    const pairs = [];
    for (let i = 0; i + 1 < rest.length; i += 2)
      pairs.push([rest[i], rest[i + 1]]);
    const m = ifsMask(pairs);
    const s = flatVals(sr);
    return m.reduce(
      (t, ok, i) => t + (ok && typeof s[i] === "number" ? s[i] : 0),
      0
    );
  },
  COUNTIF: ([rg, c]) => {
    const test = criterion(scalar(c));
    return flatVals(rg).filter(test).length;
  },
  COUNTIFS: (a) => {
    const pairs = [];
    for (let i = 0; i + 1 < a.length; i += 2) pairs.push([a[i], a[i + 1]]);
    return ifsMask(pairs).filter(Boolean).length;
  },
  AVERAGEIF: ([rg, c, ar]) => {
    const test = criterion(scalar(c));
    const vals = flatVals(rg);
    const av = flatVals(ar ?? rg);
    const n = vals
      .map((v, i) => (test(v) && typeof av[i] === "number" ? av[i] : null))
      .filter((x) => x != null);
    if (!n.length) fail(E.div0());
    return n.reduce((s, x) => s + x, 0) / n.length;
  },
  AVERAGEIFS: ([ar, ...rest]) => {
    const pairs = [];
    for (let i = 0; i + 1 < rest.length; i += 2)
      pairs.push([rest[i], rest[i + 1]]);
    const m = ifsMask(pairs);
    const s = flatVals(ar);
    const n = s.filter((v, i) => m[i] && typeof v === "number");
    if (!n.length) fail(E.div0());
    return n.reduce((t, x) => t + x, 0) / n.length;
  },
  MAXIFS: ([ar, ...rest]) => {
    const pairs = [];
    for (let i = 0; i + 1 < rest.length; i += 2)
      pairs.push([rest[i], rest[i + 1]]);
    const m = ifsMask(pairs);
    const n = flatVals(ar).filter((v, i) => m[i] && typeof v === "number");
    return n.length ? maxOf(n) : 0;
  },
  MINIFS: ([ar, ...rest]) => {
    const pairs = [];
    for (let i = 0; i + 1 < rest.length; i += 2)
      pairs.push([rest[i], rest[i + 1]]);
    const m = ifsMask(pairs);
    const n = flatVals(ar).filter((v, i) => m[i] && typeof v === "number");
    return n.length ? minOf(n) : 0;
  },
  LARGE: ([rg, k]) => {
    const n = numsOf([rg]).sort((x, y) => y - x);
    const i = toNum(scalar(k)) - 1;
    if (i < 0 || i >= n.length) fail(E.num());
    return n[i];
  },
  SMALL: ([rg, k]) => {
    const n = numsOf([rg]).sort((x, y) => x - y);
    const i = toNum(scalar(k)) - 1;
    if (i < 0 || i >= n.length) fail(E.num());
    return n[i];
  },
  RANK: ([x, rg, ord]) => {
    const v = toNum(scalar(x));
    const n = numsOf([rg]);
    if (!n.includes(v)) fail(E.na());
    return (
      1 + n.filter((y) => (ord && toNum(scalar(ord)) ? y < v : y > v)).length
    );
  },
  AND: (a) =>
    a.every((x) =>
      isRange(x) || isArr(x)
        ? flatVals(x)
            .filter((v) => !blank(v))
            .every(toBool)
        : toBool(x)
    ),
  OR: (a) =>
    a.some((x) =>
      isRange(x) || isArr(x)
        ? flatVals(x)
            .filter((v) => !blank(v))
            .some(toBool)
        : toBool(x)
    ),
  XOR: (a) =>
    a
      .flatMap((x) =>
        isRange(x) || isArr(x) ? flatVals(x).filter((v) => !blank(v)) : [x]
      )
      .filter(toBool).length %
      2 ===
    1,
  NOT: ([x]) => !toBool(scalar(x)),
  TRUE: () => true,
  FALSE: () => false,
  CONCATENATE: (a) =>
    a
      .map((x) => (isRange(x) ? x.flat().map(toStr).join("") : toStr(x)))
      .join(""),
  CONCAT: (a) =>
    a
      .map((x) => (isRange(x) ? x.flat().map(toStr).join("") : toStr(x)))
      .join(""),
  TEXTJOIN: ([d, ig, ...a]) => {
    const skip = toBool(scalar(ig));
    return a
      .flatMap(flatVals)
      .map(toStr)
      .filter((s) => !(skip && s === ""))
      .join(toStr(scalar(d)));
  },
  LEFT: ([x, n]) => toStr(scalar(x)).slice(0, n == null ? 1 : toNum(scalar(n))),
  RIGHT: ([x, n]) => {
    const s = toStr(scalar(x));
    const k = n == null ? 1 : toNum(scalar(n));
    return k ? s.slice(-k) : "";
  },
  MID: ([x, st, n]) =>
    toStr(scalar(x)).substr(toNum(scalar(st)) - 1, toNum(scalar(n))),
  LEN: ([x]) => toStr(scalar(x)).length,
  UPPER: ([x]) => toStr(scalar(x)).toUpperCase(),
  LOWER: ([x]) => toStr(scalar(x)).toLowerCase(),
  PROPER: ([x]) =>
    toStr(scalar(x))
      .toLowerCase()
      .replace(/(^|[^A-Za-zÀ-ÿ])([a-zà-ÿ])/g, (m, p, l) => p + l.toUpperCase()),
  TRIM: ([x]) => toStr(scalar(x)).replace(/ +/g, " ").trim(),
  SUBSTITUTE: ([x, o, nw, inst]) => {
    const s = toStr(scalar(x));
    const from = toStr(scalar(o));
    const to = toStr(scalar(nw));
    if (!from) return s;
    if (inst == null) return s.split(from).join(to);
    const k = toNum(scalar(inst));
    let idx = -1;
    for (let i = 0; i < k; i++) {
      idx = s.indexOf(from, idx + 1);
      if (idx < 0) return s;
    }
    return s.slice(0, idx) + to + s.slice(idx + from.length);
  },
  REPLACE: ([x, st, n, nw]) => {
    const s = toStr(scalar(x));
    const i = toNum(scalar(st)) - 1;
    return s.slice(0, i) + toStr(scalar(nw)) + s.slice(i + toNum(scalar(n)));
  },
  FIND: ([f, x, st]) => {
    const i = toStr(scalar(x)).indexOf(
      toStr(scalar(f)),
      st == null ? 0 : toNum(scalar(st)) - 1
    );
    if (i < 0) fail(E.value());
    return i + 1;
  },
  SEARCH: ([f, x, st]) => {
    const i = toStr(scalar(x))
      .toLowerCase()
      .indexOf(
        toStr(scalar(f)).toLowerCase(),
        st == null ? 0 : toNum(scalar(st)) - 1
      );
    if (i < 0) fail(E.value());
    return i + 1;
  },
  REPT: ([x, n]) => toStr(scalar(x)).repeat(Math.max(0, toNum(scalar(n)))),
  TEXT: ([x, f]) =>
    textFormatter
      ? textFormatter(scalar(x), toStr(scalar(f)))
      : toStr(scalar(x)),
  VALUE: ([x]) => toNum(scalar(x)),
  EXACT: ([a, b]) => toStr(scalar(a)) === toStr(scalar(b)),
  CHAR: ([x]) => String.fromCharCode(toNum(scalar(x))),
  CODE: ([x]) => {
    const s = toStr(scalar(x));
    if (!s) fail(E.value());
    return s.charCodeAt(0);
  },
  VLOOKUP: ([v, rg, col, approx]) => {
    const rows = toMatrix(rg);
    const k = toNum(scalar(col)) - 1;
    if (k < 0 || k >= (rows[0]?.length || 0)) fail(E.ref());
    const mode = approx == null || toBool(scalar(approx)) ? 1 : 0;
    const i = lookupMatch(
      rows.map((r) => r[0]),
      scalar(v),
      mode
    );
    if (i < 0) fail(E.na());
    return rows[i][k];
  },
  HLOOKUP: ([v, rg, row, approx]) => {
    const rows = toMatrix(rg);
    const k = toNum(scalar(row)) - 1;
    if (k < 0 || k >= rows.length) fail(E.ref());
    const mode = approx == null || toBool(scalar(approx)) ? 1 : 0;
    const i = lookupMatch(rows[0], scalar(v), mode);
    if (i < 0) fail(E.na());
    return rows[k][i];
  },
  XLOOKUP: ([v, la, ra, nf]) => {
    const i = lookupMatch(flatVals(la), scalar(v), 0);
    if (i < 0) return nf !== undefined ? nf : fail(E.na());
    const rm = toMatrix(ra);
    return rm.length === 1 ? rm[0][i] : rm[i][0];
  },
  INDEX: ([rg, r, c]) => {
    const rows = toMatrix(rg);
    let ri = r == null || r.empty ? 0 : toNum(scalar(r)) - 1;
    let ci = c == null || c.empty ? 0 : toNum(scalar(c)) - 1;
    if (rows.length === 1 && c == null) {
      ci = ri;
      ri = 0;
    }
    if (ri < 0 || ci < 0 || ri >= rows.length || ci >= rows[0].length)
      fail(E.ref());
    return rows[ri][ci];
  },
  MATCH: ([v, rg, t]) => {
    const mode = t == null ? 1 : toNum(scalar(t));
    const i = lookupMatch(
      flatVals(rg),
      scalar(v),
      mode > 0 ? 1 : mode < 0 ? -1 : 0
    );
    if (i < 0) fail(E.na());
    return i + 1;
  },
  CHOOSE: ([i, ...opts]) => {
    const k = toNum(scalar(i));
    if (k < 1 || k > opts.length) fail(E.value());
    return opts[k - 1];
  },
  ROWS: ([rg]) => toMatrix(rg).length,
  COLUMNS: ([rg]) => toMatrix(rg)[0].length,
  TODAY: () => {
    const d = new Date();
    return dateToSerial(d.getFullYear(), d.getMonth() + 1, d.getDate());
  },
  NOW: () => {
    const d = new Date();
    return (
      dateToSerial(d.getFullYear(), d.getMonth() + 1, d.getDate()) +
      (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400
    );
  },
  DATE: ([y, m, d]) => {
    const dt = new Date(
      Date.UTC(toNum(scalar(y)), toNum(scalar(m)) - 1, toNum(scalar(d)))
    );
    return (dt.getTime() - EPOCH) / 86400000;
  },
  YEAR: ([s]) => ymd(scalar(s)).y,
  MONTH: ([s]) => ymd(scalar(s)).m,
  DAY: ([s]) => ymd(scalar(s)).d,
  WEEKDAY: ([s, t]) => {
    const wd = serialToDate(Math.floor(toNum(scalar(s)))).getUTCDay();
    const type = t == null ? 1 : toNum(scalar(t));
    return type === 2 ? ((wd + 6) % 7) + 1 : type === 3 ? (wd + 6) % 7 : wd + 1;
  },
  HOUR: ([s]) => Math.floor((toNum(scalar(s)) % 1) * 24 + 1e-9),
  MINUTE: ([s]) => Math.floor(((toNum(scalar(s)) % 1) * 1440 + 1e-9) % 60),
  SECOND: ([s]) => Math.round(((toNum(scalar(s)) % 1) * 86400) % 60),
  EDATE: ([s, m]) => {
    const { y, m: mo, d } = ymd(scalar(s));
    const t = new Date(Date.UTC(y, mo - 1 + toNum(scalar(m)), 1));
    const last = new Date(
      Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)
    ).getUTCDate();
    return dateToSerial(
      t.getUTCFullYear(),
      t.getUTCMonth() + 1,
      Math.min(d, last)
    );
  },
  EOMONTH: ([s, m]) => {
    const { y, m: mo } = ymd(scalar(s));
    return (Date.UTC(y, mo + toNum(scalar(m)), 0) - EPOCH) / 86400000;
  },
  DAYS: ([e, s]) => Math.floor(toNum(scalar(e))) - Math.floor(toNum(scalar(s))),
  DATEDIF: ([s, e, u]) => {
    const a = ymd(scalar(s));
    const b = ymd(scalar(e));
    const unit = toStr(scalar(u)).toUpperCase();
    const days = Math.floor(toNum(scalar(e))) - Math.floor(toNum(scalar(s)));
    if (days < 0) fail(E.num());
    let months = (b.y - a.y) * 12 + (b.m - a.m);
    if (b.d < a.d) months--;
    if (unit === "D") return days;
    if (unit === "M") return months;
    if (unit === "Y") return Math.floor(months / 12);
    if (unit === "YM") return months % 12;
    return fail(E.num());
  },
  NETWORKDAYS: ([s, e, h]) => countWorkdays(s, e, undefined, h),
  "NETWORKDAYS.INTL": ([s, e, w, h]) => countWorkdays(s, e, w, h),
  WORKDAY: ([s, n, h]) => addWorkdays(s, n, undefined, h),
  "WORKDAY.INTL": ([s, n, w, h]) => addWorkdays(s, n, w, h),
  WEEKNUM: ([s, t]) => weekNumber(s, t == null ? 1 : toNum(scalar(t))),
  ISOWEEKNUM: ([s]) => isoWeek(s),
  TIME: ([h, m, s]) => {
    const all =
      (toNum(scalar(h)) * 3600 + toNum(scalar(m)) * 60 + toNum(scalar(s))) /
      86400;
    if (all < 0) fail(E.num());
    return all % 1;
  },
  ISBLANK: ([x]) => blank(scalar(x)),
  ISNUMBER: ([x]) => typeof scalar(x) === "number",
  ISTEXT: ([x]) => typeof scalar(x) === "string" && scalar(x) !== "",
  NA: () => fail(E.na()),
  ISLOGICAL: ([x]) => typeof scalar(x) === "boolean",
  ISNONTEXT: ([x]) => typeof scalar(x) !== "string" || scalar(x) === "",
  N: ([x]) => {
    const v = isRange(x) ? x.get(0, 0) : scalar(x);
    if (v instanceof Err) fail(v);
    return typeof v === "number" ? v : Number(v === true);
  },
  UNICODE: ([x]) => {
    const s = toStr(scalar(x));
    if (!s) fail(E.value());
    return s.codePointAt(0);
  },
  UNICHAR: ([x]) => {
    const n = Math.floor(toNum(scalar(x)));
    if (n < 1 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) fail(E.value());
    return String.fromCodePoint(n);
  },
  // eslint-disable-next-line no-control-regex
  CLEAN: ([x]) => toStr(scalar(x)).replace(/[\u0000-\u001f]/g, ""),
  TEXTBEFORE: (a) => cutText(a, true),
  TEXTAFTER: (a) => cutText(a, false),
  TEXTSPLIT: ([x, cols, rows, skip, mode, pad]) => {
    const split = (text, delims) => {
      if (delims === undefined || blank(isRange(delims) ? 0 : delims))
        return [text];
      const parts = text.split(delimiter(delims, mode));
      return skip !== undefined && toBool(scalar(skip))
        ? parts.filter((p) => p !== "")
        : parts;
    };
    if (blank(cols) && blank(rows)) fail(E.value());
    const lines = split(toStr(scalar(x)), rows).map((l) => split(l, cols));
    const w = Math.max(1, ...lines.map((l) => l.length));
    const fill = pad === undefined ? E.na() : scalar(pad);
    if (!lines.length) fail(E.calc());
    checkSize(lines.length, w);
    return lines.map((l) =>
      Array.from({ length: w }, (_, i) => (i < l.length ? l[i] : fill))
    );
  },

  // -------- estatística
  SUBTOTAL: ([code, ...refs]) => {
    const n = toNum(scalar(code));
    const kind = n > 100 ? n - 100 : n;
    if (!Number.isInteger(n) || kind < 1 || kind > 11) fail(E.value());
    if (!refs.length) fail(E.value());
    return AGGREGATES[kind](
      visibleValues(refs, { nested: true, hidden: n > 100 })
    );
  },
  AGGREGATE: ([code, option, ...refs]) => {
    const kind = toNum(scalar(code));
    const opt = option === undefined ? 0 : toNum(scalar(option));
    if (!AGGREGATES[kind] || !Number.isInteger(opt) || opt < 0 || opt > 7)
      fail(E.value());
    const k = kind >= 14 ? refs.pop() : undefined;
    if (!refs.length) fail(E.value());
    const list = visibleValues(refs, {
      nested: opt < 4,
      hidden: opt % 2 === 1,
      errors: [2, 3, 6, 7].includes(opt),
    });
    return AGGREGATES[kind](list, k);
  },
  QUARTILE: ([rg, q]) => {
    const n = Math.floor(toNum(scalar(q)));
    if (n < 0 || n > 4) fail(E.num());
    return percentile(numsOf([rg]), n / 4);
  },
  PERCENTILE: ([rg, k]) => percentile(numsOf([rg]), toNum(scalar(k))),
  CORREL: ([x, y]) => {
    const { sxy, sxx, syy } = pairStats(x, y);
    if (!sxx || !syy) fail(E.div0());
    return sxy / Math.sqrt(sxx * syy);
  },
  COVAR: ([x, y]) => {
    const { sxy, n } = pairStats(x, y);
    return sxy / n;
  },
  FREQUENCY: ([data, bins]) => {
    const limits = numsOf([bins]);
    const order = limits.map((_, i) => i).sort((i, j) => limits[i] - limits[j]);
    const counts = Array(limits.length + 1).fill(0);
    for (const v of numsOf([data])) {
      const at = order.find((i) => v <= limits[i]);
      counts[at === undefined ? limits.length : at] += 1;
    }
    return counts.map((n) => [n]);
  },

  // -------- listas e tabelas
  FILTER: ([rg, include, empty]) => {
    const m = toMatrix(rg);
    const test = toMatrix(include);
    const byCol = test.length === 1 && test[0].length === m[0].length;
    const keep = (v) => toBool(v);
    let out;
    if (test[0].length === 1 && test.length === m.length)
      out = m.filter((_, i) => keep(test[i][0]));
    else if (byCol) {
      const cols = test[0].flatMap((v, j) => (keep(v) ? [j] : []));
      out = cols.length ? m.map((row) => cols.map((j) => row[j])) : [];
    } else fail(E.value());
    if (out.length) return out;
    return empty === undefined ? fail(E.calc()) : empty;
  },
  SORT: ([rg, index, order, byCol]) => {
    const flip = byCol !== undefined && toBool(scalar(byCol));
    const m = flip ? transpose(toMatrix(rg)) : toMatrix(rg);
    const keys = index === undefined ? [1] : flatVals(index).map(toNum);
    const orders = order === undefined ? [1] : flatVals(order).map(toNum);
    if (keys.some((k) => k < 1 || k > m[0].length || k % 1)) fail(E.value());
    const out = sortRows(
      m,
      keys.map((k, i) => ({
        values: m.map((row) => row[k - 1]),
        order: orders.length === 1 ? orders[0] : orders[i],
      }))
    );
    return flip ? transpose(out) : out;
  },
  SORTBY: ([rg, ...rest]) => {
    const m = toMatrix(rg);
    if (!rest.length) fail(E.value());
    const byCol =
      toMatrix(rest[0]).length === 1 &&
      m.length !== 1 &&
      toMatrix(rest[0])[0].length === m[0].length;
    const rows = byCol ? transpose(m) : m;
    const keys = [];
    for (let i = 0; i < rest.length; i += 2) {
      const values = flatVals(rest[i]);
      if (values.length !== rows.length) fail(E.value());
      keys.push({
        values,
        order: rest[i + 1] === undefined ? 1 : toNum(scalar(rest[i + 1])),
      });
    }
    const out = sortRows(rows, keys);
    return byCol ? transpose(out) : out;
  },
  UNIQUE: ([rg, byCol, once]) => {
    const flip = byCol !== undefined && toBool(scalar(byCol));
    const m = flip ? transpose(toMatrix(rg)) : toMatrix(rg);
    const seen = new Map();
    for (const row of m) {
      const id = JSON.stringify(
        row.map((v) =>
          typeof v === "string" ? v.toLowerCase() : v === undefined ? null : v
        )
      );
      if (seen.has(id)) seen.get(id).n += 1;
      else seen.set(id, { row, n: 1 });
    }
    const only = once !== undefined && toBool(scalar(once));
    const out = [...seen.values()]
      .filter((x) => !only || x.n === 1)
      .map((x) => x.row);
    if (!out.length) fail(E.calc());
    return flip ? transpose(out) : out;
  },
  SEQUENCE: ([rows, cols, start, step]) => {
    const or = (v, d) => (v === undefined ? d : toNum(scalar(v)));
    const h = Math.floor(or(rows, 1));
    const w = Math.floor(or(cols, 1));
    if (h < 1 || w < 1) fail(E.calc());
    checkSize(h, w);
    const a = or(start, 1);
    const d = or(step, 1);
    return Array.from({ length: h }, (_, i) =>
      Array.from({ length: w }, (__, j) => a + (i * w + j) * d)
    );
  },
  CHOOSECOLS: ([rg, ...list]) => {
    const m = toMatrix(rg);
    const at = pickIndexes(list, m[0].length);
    return m.map((row) => at.map((j) => row[j]));
  },
  CHOOSEROWS: ([rg, ...list]) => {
    const m = toMatrix(rg);
    return pickIndexes(list, m.length).map((i) => m[i]);
  },
  TRANSPOSE: ([rg]) => transpose(toMatrix(rg)),
  EXPAND: ([rg, rows, cols, pad]) => {
    const m = toMatrix(rg);
    const h = rows === undefined ? m.length : toNum(scalar(rows));
    const w = cols === undefined ? m[0].length : toNum(scalar(cols));
    if (h < m.length || w < m[0].length) fail(E.value());
    checkSize(h, w);
    const fill = pad === undefined ? E.na() : scalar(pad);
    return Array.from({ length: Math.floor(h) }, (_, i) =>
      Array.from({ length: Math.floor(w) }, (__, j) =>
        i < m.length && j < m[0].length ? m[i][j] : fill
      )
    );
  },
  WRAPROWS: (a) => wrap(a),
  WRAPCOLS: (a) => transpose(wrap(a)),
  MAP: (args, call) => {
    const fn = args[args.length - 1];
    const lists = args.slice(0, -1);
    if (!lists.length) fail(E.value());
    return broadcast(lists, (...cells) => scalar(call(fn, ...cells)));
  },
  REDUCE: ([first, rg, fn], call) =>
    flatVals(rg).reduce((acc, v) => call(fn, acc, v), first ?? null),
  SCAN: ([first, rg, fn], call) => {
    let acc = first ?? null;
    return toMatrix(rg).map((row) =>
      row.map((v) => {
        acc = scalar(call(fn, acc, v));
        return acc;
      })
    );
  },
  BYROW: ([rg, fn], call) =>
    slices(rg, true).map((row) => [attempt(() => scalar(call(fn, row)))]),
  BYCOL: ([rg, fn], call) => [
    slices(rg, false).map((col) => attempt(() => scalar(call(fn, col)))),
  ],

  // -------- financeiras
  PMT: (a) => payment(...finance(a, 3)),
  PV: ([rate, nper, pmt, fv, type]) => {
    const [i, n, p, f, t] = finance([rate, nper, pmt, fv, type], 3);
    if (!i) return -(f + p * n);
    const g = (1 + i) ** n;
    return -(f + (p * (1 + i * t) * (g - 1)) / i) / g;
  },
  FV: (a) => futureValue(...finance(a, 3)),
  NPER: (a) => {
    const [i, p, v, f, t] = finance(a, 3);
    if (!i) return p ? -(v + f) / p : fail(E.num());
    const x = p * (1 + i * t);
    const ratio = (x - f * i) / (x + v * i);
    if (!(ratio > 0)) fail(E.num());
    return Math.log(ratio) / Math.log(1 + i);
  },
  RATE: ([nper, pmt, pv, fv, type, guess]) => {
    const [n, p, v, f, t] = finance([nper, pmt, pv, fv, type], 3);
    if (n <= 0) fail(E.num());
    return findRate(
      (i) => {
        if (Math.abs(i) < 1e-10) return v + p * n + f;
        const g = (1 + i) ** n;
        return v * g + (p * (1 + i * t) * (g - 1)) / i + f;
      },
      guess === undefined ? 0.1 : toNum(scalar(guess))
    );
  },
  IPMT: ([rate, per, ...rest]) => interest(rate, per, rest),
  PPMT: ([rate, per, ...rest]) =>
    payment(...finance([rate, ...rest], 3)) - interest(rate, per, rest),
  IRR: ([rg, guess]) => {
    const flow = numsOf([rg]);
    if (!flow.some((v) => v > 0) || !flow.some((v) => v < 0)) fail(E.num());
    return findRate(
      (i) => flow.reduce((s, v, k) => s + v / (1 + i) ** k, 0),
      guess === undefined ? 0.1 : toNum(scalar(guess))
    );
  },
  NPV: ([rate, ...a]) => {
    const i = toNum(scalar(rate));
    if (i === -1) fail(E.div0());
    return numsOf(a).reduce((s, v, k) => s + v / (1 + i) ** (k + 1), 0);
  },
};

/** Argumentos que aceitam vários valores: a função roda uma vez para cada um. */
const all = () => true;
const only =
  (...list) =>
  (i) =>
    list.includes(i);
const LIFT = {
  ...Object.fromEntries(
    "ABS SQRT POWER MOD INT ROUND ROUNDUP ROUNDDOWN TRUNC CEILING FLOOR SIGN EXP LN LOG LOG10 NOT LEFT RIGHT MID LEN UPPER LOWER PROPER TRIM SUBSTITUTE REPLACE FIND SEARCH REPT TEXT VALUE EXACT CHAR CODE UNICODE UNICHAR CLEAN DATE YEAR MONTH DAY WEEKDAY HOUR MINUTE SECOND EDATE EOMONTH DATEDIF DAYS WEEKNUM ISOWEEKNUM TIME ISBLANK ISNUMBER ISTEXT ISLOGICAL ISNONTEXT PMT PV FV NPER IPMT PPMT RANDBETWEEN"
      .split(" ")
      .map((name) => [name, all])
  ),
  SUMIF: only(1),
  COUNTIF: only(1),
  AVERAGEIF: only(1),
  COUNTIFS: (i) => i % 2 === 1,
  SUMIFS: (i) => i > 0 && i % 2 === 0,
  AVERAGEIFS: (i) => i > 0 && i % 2 === 0,
  MAXIFS: (i) => i > 0 && i % 2 === 0,
  MINIFS: (i) => i > 0 && i % 2 === 0,
  VLOOKUP: only(0, 2),
  HLOOKUP: only(0, 2),
  XLOOKUP: only(0),
  MATCH: only(0),
  INDEX: only(1, 2),
  LARGE: only(1),
  SMALL: only(1),
  QUARTILE: only(1),
  PERCENTILE: only(1),
  RANK: only(0),
  TEXTBEFORE: only(0),
  TEXTAFTER: only(0),
  WORKDAY: only(0, 1),
  "WORKDAY.INTL": only(0, 1),
  NETWORKDAYS: only(0, 1),
  "NETWORKDAYS.INTL": only(0, 1),
};

// Formatador usado por TEXTO(): injetado por format.js para evitar dependência circular.
let textFormatter = null;
export const setTextFormatter = (fn) => {
  textFormatter = fn;
};

export const FUNCTION_NAMES = Object.keys({ ...F, ...LAZY, ROW: 1, COLUMN: 1 })
  .filter((n) => n !== "TRUE" && n !== "FALSE")
  .sort();
function isKnown(name) {
  return Object.hasOwn(F, name) || Object.hasOwn(LAZY, name) || name in PT;
}
export const localName = (en) => PT[en] || en;

// Formato exibido quando a célula não tem um próprio, conforme a função que começa a fórmula.
const HINTS = Object.fromEntries(
  [
    ["dd/mm/yyyy", "TODAY DATE EDATE EOMONTH WORKDAY WORKDAY.INTL"],
    ["dd/mm/yyyy hh:mm:ss", "NOW"],
    ["hh:mm", "TIME"],
    ['"R$" #,##0.00', "PMT PV FV IPMT PPMT NPV"],
    ["0.00%", "RATE IRR"],
  ].flatMap(([fmt, names]) => names.split(" ").map((n) => [n, fmt]))
);
export function formulaHint(f) {
  const m = /^\s*([A-Za-z.]+)\s*\(/.exec(f || "");
  return (m && HINTS[toCanonicalName(m[1])]) || null;
}

// ---------------------------------------------------------------- motor
// createEngine(wb).value(si, r, c) devolve o valor calculado (número, texto, booleano, Err ou null).
const MAX_DEPTH = 100;
class TooDeep {
  constructor(k, si, r, c) {
    Object.assign(this, { k, si, r, c });
  }
}
/** Funções que mudam sozinhas: recalculam a cada alteração. */
const VOLATILE = new Set(["TODAY", "NOW", "RAND", "RANDBETWEEN"]);
/** Limites das funções criadas pela pessoa: uma fórmula ruim não pode travar a tela. */
const MAX_CALLS = 500_000;
const MAX_CALL_DEPTH = 150;
/** Trocas de lugar antes de concluir que o resultado depende dele mesmo. */
const MAX_FLIPS = 20;
const NO_END = Object.freeze({ r: -1, c: -1 });
const NO_VARS = Object.freeze(Object.create(null));
const WIDE_COLS = 64;
// Passou disso ao procurar dependentes, recomeçar do zero sai mais barato
const MAX_CHECKS = 2_000_000;

/** Quem lê quem. Só entra o que uma fórmula já calculada leu de verdade. */
function createReaders() {
  const single = new Map(); // "página|l,c" → fórmula, ou Set de fórmulas
  const ranges = new Map(); // "página|coluna" → Map(intervalo → { r1, r2, c1, c2, readers })
  const wide = new Map(); // página → Map de intervalos largos
  const listOf = (map, id) => {
    if (!map.has(id)) map.set(id, new Map());
    return map.get(id);
  };
  return {
    addCell(k, reader) {
      const cur = single.get(k);
      if (cur === undefined) single.set(k, reader);
      else if (cur instanceof Set) cur.add(reader);
      else if (cur !== reader) single.set(k, new Set([cur, reader]));
    },
    addRange(si, r1, c1, r2, c2, reader) {
      const id = `${r1},${c1},${r2},${c2}`;
      const isWide = c2 - c1 >= WIDE_COLS;
      const first = isWide ? listOf(wide, si) : listOf(ranges, `${si}|${c1}`);
      let entry = first.get(id);
      if (!entry) {
        entry = { r1, c1, r2, c2, readers: new Set() };
        first.set(id, entry);
        for (let c = c1 + 1; !isWide && c <= c2; c++)
          listOf(ranges, `${si}|${c}`).set(id, entry);
      }
      entry.readers.add(reader);
    },
    /** Chama fn(fórmula) para quem lê a célula. Devolve quantos intervalos conferiu. */
    each(k, fn) {
      const cur = single.get(k);
      if (cur instanceof Set) cur.forEach(fn);
      else if (cur !== undefined) fn(cur);
      const bar = k.indexOf("|");
      const comma = k.indexOf(",", bar);
      const r = +k.slice(bar + 1, comma);
      const c = +k.slice(comma + 1);
      let checks = 0;
      const look = (list) => {
        if (!list) return;
        checks += list.size;
        for (const e of list.values())
          if (r >= e.r1 && r <= e.r2 && c >= e.c1 && c <= e.c2) {
            checks += e.readers.size;
            e.readers.forEach(fn);
          }
      };
      look(ranges.get(`${k.slice(0, bar)}|${c}`));
      look(wide.get(+k.slice(0, bar)));
      return checks;
    },
  };
}

/**
 * Motor de cálculo de uma pasta. Guarda os resultados e, em `update`, esquece só
 * os que dependem do que mudou. Depois de `update`, use o motor devolvido.
 */
export function createEngine(book) {
  let wb = book;
  const memo = new Map();
  const readers = createReaders();
  const volatile = new Set();
  // Fórmulas com função desconhecida: mostram o valor que veio no arquivo
  const fromFile = new Set();
  const cyclic = new Set(); // fórmulas que dependem delas mesmas
  const hiddenReaders = new Set(); // SUBTOTAL e AGREGAR que pulam linhas ocultas
  // Fórmulas que podem ocupar várias células (FILTRO, A1:A9*2…)
  const anchors = new Map(); // fórmula → { si, r, c }
  const arrays = new Map(); // fórmula → matriz calculada
  let owners = new Map(); // célula ocupada → fórmula
  let blocked = new Map(); // fórmula sem espaço → { r, c } do impedimento, ou { edge }
  let ends = []; // última linha e coluna ocupadas, por página
  const pinned = new Set(); // não param de trocar de lugar: #CICLO!
  const pages = new Map();
  let dirty = false;
  let settling = false;
  let calls = 0;
  let callDepth = 0;
  const call = (fn, ...values) => callLambda(fn, values);
  const spillEnd = (si) => ends[si] || NO_END;
  const stack = []; // fórmulas em cálculo, da primeira à atual
  let current = null; // a atual, que passa a ser leitora do que consultar
  const CIRC = Symbol("circ");
  const byName = new Map(wb.sheets.map((s, i) => [s.name.toLowerCase(), i]));
  const engine = {
    value(si, r, c) {
      ready();
      const sh = wb.sheets[si];
      if (!sh) return E.ref();
      const cell = sh.cells.get(`${r},${c}`);
      if (cell?.f == null) {
        if (!owners.size || !blank(cell?.v)) return cell?.v ?? null;
        return spilled(si, r, c) ?? cell?.v ?? null;
      }
      const k = `${si}|${r},${c}`;
      if (memo.has(k)) {
        const v = memo.get(k);
        if (v !== CIRC) return v;
        // Todas daqui até a atual estão no ciclo, mesmo que uma função esconda o erro
        for (let i = stack.lastIndexOf(k); i < stack.length; i++)
          cyclic.add(stack[i]);
        return E.circ();
      }
      if (stack.length >= MAX_DEPTH) throw new TooDeep(k, si, r, c);
      return stack.length ? calculate(k, si, r, c) : calculateAll(k, si, r, c);
    },
    /** Só para fórmula: "calculated", "file" (valor do arquivo, não recalculado) ou "error". */
    state(si, r, c) {
      const v = engine.value(si, r, c);
      if (blocked.has(`${si}|${r},${c}`)) return "blocked";
      if (fromFile.has(`${si}|${r},${c}`)) return "file";
      return v instanceof Err ? "error" : "calculated";
    },
    /** Fórmula que ocupa a célula com parte do resultado: { r, c } ou null. */
    ownerOf(si, r, c) {
      ready();
      return anchors.get(owners.get(`${si}|${r},${c}`)) || null;
    },
    /** Por que o resultado não coube: { r, c } da célula no caminho ou { edge: true }. */
    blockedBy(si, r, c) {
      ready();
      return blocked.get(`${si}|${r},${c}`) || null;
    },
    /** Tamanho do resultado que começa nesta célula: { h, w } ou null. */
    spillSize(si, r, c) {
      ready();
      const k = `${si}|${r},${c}`;
      const m = blocked.has(k) ? null : arrays.get(k);
      return m ? { h: m.length, w: m[0].length } : null;
    },
    /** A página como aparece na tela: com o que as fórmulas espalharam nas células vazias. */
    page(si) {
      ready();
      const sheet = wb.sheets[si];
      if (!sheet || spillEnd(si) === NO_END) return sheet;
      if (pages.get(si)?.from !== sheet) {
        const list = [];
        for (const k of owners.keys()) {
          const bar = k.indexOf("|");
          if (+k.slice(0, bar) !== si) continue;
          const id = k.slice(bar + 1);
          const comma = id.indexOf(",");
          const v = engine.value(si, +id.slice(0, comma), +id.slice(comma + 1));
          if (v != null) list.push([id, { ...sheet.cells.get(id), v }]);
        }
        pages.set(si, {
          from: sheet,
          page: { ...sheet, cells: sheet.cells.with(list) },
        });
      }
      return pages.get(si).page;
    },
    /** Linha filtrada nunca entra; a oculta à mão, só quando `manual` pede. */
    isHidden(si, r, manual) {
      if (current != null) hiddenReaders.add(current);
      const sheet = wb.sheets[si];
      return (
        Boolean(filteredRows(sheet)?.has(r)) ||
        (manual && sheet.rowH?.[r] === 0)
      );
    },
    isSubtotal(si, r, c) {
      const f = wb.sheets[si].cells.get(`${r},${c}`)?.f;
      return f != null && /\b(SUBTOTAL|AGGREGATE)\(/i.test(f);
    },
    evaluate(si, f, r, c, cached) {
      ready();
      const v = compute(si, f, r, c, cached);
      return isArr(v) ? v[0][0] ?? 0 : v;
    },
    /** Motor para a pasta alterada, aproveitando tudo o que não foi afetado. */
    update(next) {
      if (next === wb) return engine;
      const same =
        next.sheets.length === wb.sheets.length &&
        next.sheets.every((s, i) => {
          const old = wb.sheets[i];
          return (
            s.id === old.id &&
            s.name === old.name &&
            s.rows === old.rows &&
            s.cols === old.cols
          );
        });
      if (!same) return createEngine(next);
      const queue = [...volatile, ...pinned];
      const edited = [];
      pinned.clear();
      pages.clear();
      next.sheets.forEach((sheet, si) => {
        const old = wb.sheets[si].cells;
        if (
          sheet.rowH !== wb.sheets[si].rowH ||
          sheet.filter !== wb.sheets[si].filter
        )
          queue.push(...hiddenReaders);
        if (sheet.cells === old) return;
        for (const k of sheet.cells.changedFrom(old)) {
          const a = old.get(k);
          const b = sheet.cells.get(k);
          // Mudou só a formatação ou o link: o resultado continua valendo
          if ((a?.v ?? null) !== (b?.v ?? null) || a?.f !== b?.f)
            queue.push(`${si}|${k}`);
          if (a?.f !== b?.f) edited.push([`${si}|${k}`, b?.f]);
        }
      });
      [...queue].forEach((k) => forget(k, queue));
      if (!spread(queue, MAX_CHECKS)) return createEngine(next);
      for (const [k, f] of edited) noteAnchor(k, f);
      wb = next;
      dirty = anchors.size > 0 || owners.size > 0;
      return { ...engine };
    },
  };
  // Valor da fórmula; várias células viram uma matriz (lista de linhas)
  function compute(si, f, r, c, cached) {
    const comp = compile(f);
    if (comp.err) return comp.err;
    if (!stack.length || (stack.length === 1 && current != null)) calls = 0;
    try {
      let v = run(comp.ast, si, r, c);
      if (isLambda(v)) return E.calc();
      if (isRange(v) || isArr(v)) {
        if (isRange(v)) checkSize(v.h, v.w);
        const m = toMatrix(v);
        if (multi(m)) return m;
        [[v]] = m;
      }
      if (v == null) return 0;
      if (typeof v === "number" && !isFinite(v)) return E.num();
      return v;
    } catch (e) {
      if (!(e instanceof Thrown)) throw e;
      // Função não suportada localmente: usa o último valor calculado pelo programa de origem.
      if (e.err.code === "#NOME?" && cached != null) {
        if (current != null) fromFile.add(current);
        return isErrText(cached) ? new Err(ERR_TEXT[cached]) : cached;
      }
      return e.err;
    }
  }
  function spilled(si, r, c) {
    const k = owners.get(`${si}|${r},${c}`);
    if (!k) return null;
    const at = anchors.get(k);
    if (!at) return null;
    const head = engine.value(at.si, at.r, at.c);
    const m = arrays.get(k);
    if (!m) return head instanceof Err ? head : null;
    return m[r - at.r]?.[c - at.c] ?? null;
  }
  function forget(k, queue) {
    if (pinned.has(k)) return;
    // Quem lê o resultado espalhado também precisa ser refeito
    const m = arrays.get(k);
    if (m && !blocked.has(k)) {
      const { si, r, c } = anchors.get(k) || {};
      for (let i = 0; si != null && i < m.length; i++)
        for (let j = 0; j < m[i].length; j++)
          if (i || j) queue.push(`${si}|${r + i},${c + j}`);
    }
    arrays.delete(k);
    memo.delete(k);
    volatile.delete(k);
    fromFile.delete(k);
    cyclic.delete(k);
    hiddenReaders.delete(k);
  }
  /** Esquece tudo o que depende das células da fila. */
  function spread(queue, limit = Infinity) {
    let checks = 0;
    while (queue.length) {
      checks += readers.each(queue.pop(), (k) => {
        if (!memo.has(k) || pinned.has(k)) return;
        forget(k, queue);
        queue.push(k);
      });
      if (checks > limit) return false;
    }
    return true;
  }
  /** Reserva as células de cada resultado e devolve as que mudaram de dono. */
  function reserve() {
    const order = [...anchors].sort(
      ([, a], [, b]) => a.si - b.si || a.r - b.r || a.c - b.c
    );
    const own = new Map();
    const stuck = new Map();
    const last = [];
    for (const [k, { si, r, c }] of order) {
      const m = arrays.get(k);
      if (!m) continue;
      const sheet = wb.sheets[si];
      const r2 = r + m.length - 1;
      const c2 = c + m[0].length - 1;
      let why = null;
      if (r2 >= sheet.rows || c2 >= sheet.cols) why = { edge: true };
      const merge = (sheet.merges || []).find(
        (g) => g.r1 <= r2 && g.r2 >= r && g.c1 <= c2 && g.c2 >= c
      );
      if (!why && merge) why = { r: merge.r1, c: merge.c1 };
      const keys = [];
      for (let i = r; !why && i <= r2; i++)
        for (let j = c; j <= c2; j++) {
          if (i === r && j === c) continue;
          const id = `${si}|${i},${j}`;
          const cell = sheet.cells.get(`${i},${j}`);
          if (own.has(id) || (cell && (cell.f != null || !blank(cell.v)))) {
            why = { r: i, c: j };
            break;
          }
          keys.push(id);
        }
      if (why) stuck.set(k, why);
      else {
        for (const id of keys) own.set(id, k);
        const end = last[si] || NO_END;
        last[si] = { r: Math.max(end.r, r2), c: Math.max(end.c, c2) };
      }
    }
    const changed = [];
    const moved = new Set();
    for (const [id, k] of own)
      if (owners.get(id) !== k) {
        changed.push(id);
        moved.add(k);
      }
    for (const [id, k] of owners)
      if (!own.has(id)) {
        changed.push(id);
        moved.add(k);
      }
    for (const [k] of anchors)
      if (stuck.has(k) !== blocked.has(k)) {
        changed.push(k);
        moved.add(k);
        if (stuck.has(k)) memo.set(k, E.spill());
        else if (arrays.has(k)) memo.set(k, arrays.get(k)[0][0] ?? null);
      }
    owners = own;
    blocked = stuck;
    ends = last;
    return { changed, moved };
  }
  /**
   * Antes de responder qualquer valor: calcula as fórmulas que ocupam várias células
   * e repete enquanto o espaço ocupado por uma mudar o resultado de outra.
   */
  function ready() {
    if (!dirty || settling) return;
    settling = true;
    dirty = false;
    pages.clear();
    const flips = new Map();
    try {
      for (;;) {
        for (const { si, r, c } of anchors.values()) engine.value(si, r, c);
        const { changed, moved } = reserve();
        if (!changed.length) break;
        for (const k of moved) {
          flips.set(k, (flips.get(k) || 0) + 1);
          if (flips.get(k) > MAX_FLIPS && anchors.has(k)) {
            pinned.add(k);
            arrays.delete(k);
            memo.set(k, E.circ());
          }
        }
        spread(changed);
      }
    } finally {
      settling = false;
    }
  }
  function calculate(k, si, r, c) {
    const cell = wb.sheets[si].cells.get(`${r},${c}`);
    const outer = current;
    memo.set(k, CIRC);
    stack.push(k);
    current = k;
    try {
      let v = compute(si, cell.f, r, c, cell.v);
      if (cyclic.has(k)) {
        v = E.circ();
        fromFile.delete(k);
      }
      if (isArr(v)) {
        if (anchors.has(k)) arrays.set(k, v);
        v = blocked.has(k) ? E.spill() : v[0][0] ?? null;
      }
      memo.set(k, v);
      return v;
    } catch (e) {
      // Parou no meio: a célula será calculada de novo quando a de baixo estiver pronta
      memo.delete(k);
      throw e;
    } finally {
      current = outer;
      stack.pop();
    }
  }
  // Cadeia longa (saldo acumulado): calcula primeiro o trecho mais fundo, por partes,
  // em vez de uma chamada dentro da outra até estourar a pilha do navegador.
  function calculateAll(k, si, r, c) {
    const pending = [{ k, si, r, c }];
    const waiting = new Set([k]);
    let v = null;
    while (pending.length) {
      const top = pending[pending.length - 1];
      try {
        v = memo.has(top.k)
          ? memo.get(top.k)
          : calculate(top.k, top.si, top.r, top.c);
        pending.pop();
        waiting.delete(top.k);
      } catch (e) {
        if (!(e instanceof TooDeep)) throw e;
        // Já esperava por ela: a cadeia volta para si mesma
        if (waiting.has(e.k)) {
          const from = pending.findIndex((p) => p.k === e.k);
          for (const p of pending.slice(from)) cyclic.add(p.k);
          memo.set(e.k, E.circ());
        } else {
          waiting.add(e.k);
          pending.push(e);
        }
      }
    }
    return v;
  }
  function noteAnchor(k, f) {
    if (f == null || !canSpill(f)) {
      anchors.delete(k);
      return;
    }
    const [si, r, c] = k.split(/[|,]/).map(Number);
    anchors.set(k, { si, r, c });
  }
  function resolveSheet(name, si) {
    if (name == null) return si;
    const i = byName.get(name.toLowerCase());
    if (i == null) fail(E.ref());
    return i;
  }
  function callLambda(fn, values) {
    if (!isLambda(fn)) fail(E.value());
    if (values.length > fn.params.length) fail(E.value());
    calls += 1;
    if (calls > MAX_CALLS || callDepth >= MAX_CALL_DEPTH) fail(E.num());
    const { si, r0, c0, vars } = fn.scope;
    const inner = Object.create(vars);
    fn.params.forEach((name, i) => {
      inner[name] = i < values.length ? values[i] : OMITTED;
    });
    callDepth += 1;
    try {
      return run(fn.body, si, r0, c0, inner);
    } finally {
      callDepth -= 1;
    }
  }
  function run(node, si, r0, c0, vars = NO_VARS) {
    const ev = (n0) => run(n0, si, r0, c0, vars);
    switch (node.k) {
      case "lit":
        return node.v;
      case "empty":
        return { empty: true };
      case "arr":
        return node.rows.map((row) => row.map((x) => scalar(ev(x))));
      case "neg": {
        const sign = (x) => (node.sign === "-" ? -toNum(x) : toNum(x));
        const v = ev(node.e);
        return multi(v) ? broadcast([v], sign) : sign(scalar(v));
      }
      case "name": {
        const v = vars[node.name];
        if (v === undefined) fail(E.name());
        if (v instanceof Err) fail(v);
        return v === OMITTED ? null : v;
      }
      case "call":
        return callLambda(ev(node.fn), node.args.map(ev));
      case "ref": {
        const ti = resolveSheet(node.sheet, si);
        const sh = wb.sheets[ti];
        const { a, b } = node;
        if (node.kind === "cell") {
          if (a.r >= sh.rows + 10000 || a.c >= sh.cols + 1000) fail(E.ref());
          if (current != null) readers.addCell(`${ti}|${a.r},${a.c}`, current);
          const v = engine.value(ti, a.r, a.c);
          if (v instanceof Err) fail(v);
          return v;
        }
        let r1;
        let r2;
        let c1;
        let c2;
        if (node.kind === "cols") {
          r1 = 0;
          r2 = Math.max(0, sh.cells.last().r);
          c1 = Math.min(a.c, b.c);
          c2 = Math.max(a.c, b.c);
        } else if (node.kind === "rows") {
          c1 = 0;
          c2 = Math.max(0, sh.cells.last().c);
          r1 = Math.min(a.r, b.r);
          r2 = Math.max(a.r, b.r);
        } else {
          r1 = Math.min(a.r, b.r);
          r2 = Math.max(a.r, b.r);
          c1 = Math.min(a.c, b.c);
          c2 = Math.max(a.c, b.c);
        }
        // O que uma fórmula espalhou abaixo da última célula também conta
        if (node.kind === "cols") r2 = Math.max(r2, spillEnd(ti).r);
        if (node.kind === "rows") c2 = Math.max(c2, spillEnd(ti).c);
        // Coluna ou linha inteira: vale também para o que for preenchido depois do fim
        if (current != null)
          readers.addRange(
            ti,
            r1,
            c1,
            node.kind === "cols" ? Infinity : r2,
            node.kind === "rows" ? Infinity : c2,
            current
          );
        return new Range(engine, ti, r1, c1, r2, c2);
      }
      case "fn": {
        if (current != null && VOLATILE.has(node.name)) volatile.add(current);
        if (vars[node.raw] !== undefined && !isKnown(node.name))
          return callLambda(vars[node.raw], node.args.map(ev));
        if (LAZY[node.name])
          return LAZY[node.name](ev, node.args, {
            scope: { si, r0, c0, vars },
            run: (n0, own) => run(n0, si, r0, c0, own),
            formulaAt: (ref) => {
              const ti = resolveSheet(ref.sheet, si);
              if (current != null)
                readers.addCell(`${ti}|${ref.a.r},${ref.a.c}`, current);
              return wb.sheets[ti].cells.get(`${ref.a.r},${ref.a.c}`)?.f;
            },
          });
        if (node.name === "ROW" || node.name === "COLUMN") {
          const arg = node.args[0];
          if (!arg) return node.name === "ROW" ? r0 + 1 : c0 + 1;
          if (arg.k !== "ref") fail(E.value());
          return node.name === "ROW"
            ? Math.min(arg.a.r, arg.b?.r ?? arg.a.r) + 1
            : Math.min(arg.a.c, arg.b?.c ?? arg.a.c) + 1;
        }
        const fn = F[node.name];
        if (!fn) fail(E.name());
        const args = node.args.map((x) => {
          const v = x.k === "empty" ? undefined : ev(x);
          if (v instanceof Err) fail(v);
          return v;
        });
        const lifts = LIFT[node.name];
        const at = lifts
          ? args.flatMap((v, i) => (lifts(i) && multi(v) ? [i] : []))
          : [];
        if (!at.length) return fn(args, call);
        return broadcast(
          at.map((i) => args[i]),
          (...cells) => {
            const own = [...args];
            at.forEach((i, n) => {
              if (cells[n] instanceof Err) fail(cells[n]);
              own[i] = cells[n];
            });
            return scalar(fn(own, call));
          }
        );
      }
      case "bin": {
        const l = ev(node.left);
        const rr = ev(node.right);
        if (multi(l) || multi(rr))
          return broadcast([l, rr], (a, b) => operate(node.op, a, b));
        return operate(node.op, scalar(l), scalar(rr));
      }
      default:
        return fail(E.err());
    }
  }
  wb.sheets.forEach((sheet, si) => {
    for (const [k, cell] of sheet.cells)
      if (cell.f != null && canSpill(cell.f)) noteAnchor(`${si}|${k}`, cell.f);
  });
  dirty = anchors.size > 0;
  return engine;
}

// Avalia uma fórmula avulsa (usado para testes e para "Mostrar fórmulas").
export function evaluateFormula(wb, si, f) {
  return createEngine(wb).evaluate(si, f, 0, 0, null);
}
export const errorText = (v) => (v instanceof Err ? v.code : null);
export const excelErrorCode = (code) => ERR_EXCEL[code] || code;
export const errFromText = (t) => (isErrText(t) ? new Err(ERR_TEXT[t]) : null);
