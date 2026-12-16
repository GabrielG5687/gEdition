// Motor de fórmulas do gEdition Sheets.
// Não usa eval/Function: fórmulas podem vir de arquivos de terceiros, então são tokenizadas
// e interpretadas aqui, aceitando só o que é conhecido.
//
// Forma canônica (gravada no modelo e nos arquivos): nomes em inglês, ponto decimal e vírgula
// entre argumentos — como o Excel grava. Forma local (pt-BR, a que o usuário vê e digita):
// nomes em português, vírgula decimal e ponto e vírgula entre argumentos.

const colName = (n0) => {
  let s = '';
  for (let x = n0 + 1; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
};
const colIndex = (letters) => [...letters.toUpperCase()].reduce((acc, ch) => acc * 26 + ch.charCodeAt(0) - 64, 0) - 1;

export class Err {
  constructor(code) { this.code = code; }
  toString() { return this.code; }
}
const E = {
  div0: () => new Err('#DIV/0!'), value: () => new Err('#VALOR!'), ref: () => new Err('#REF!'),
  name: () => new Err('#NOME?'), num: () => new Err('#NÚM!'), na: () => new Err('#N/D'), err: () => new Err('#ERRO!'),
};
const ERR_TEXT = {
  '#DIV/0!': '#DIV/0!', '#VALUE!': '#VALOR!', '#VALOR!': '#VALOR!', '#REF!': '#REF!', '#NAME?': '#NOME?', '#NOME?': '#NOME?',
  '#NUM!': '#NÚM!', '#NÚM!': '#NÚM!', '#N/A': '#N/D', '#N/D': '#N/D', '#ERROR!': '#ERRO!', '#ERRO!': '#ERRO!', '#NULL!': '#NULO!',
};
const ERR_EXCEL = { '#VALOR!': '#VALUE!', '#NOME?': '#NAME?', '#NÚM!': '#NUM!', '#N/D': '#N/A', '#ERRO!': '#VALUE!', '#NULO!': '#NULL!' };
export const isErrText = (v) => typeof v === 'string' && v in ERR_TEXT;
class Thrown extends Error { constructor(err) { super(err.code); this.err = err; } }
const fail = (e) => { throw new Thrown(e); };

// ---------------------------------------------------------------- nomes das funções (pt-BR ⇄ en)
const PT = {
  SUM: 'SOMA', AVERAGE: 'MÉDIA', MIN: 'MÍNIMO', MAX: 'MÁXIMO', COUNT: 'CONT.NÚM', COUNTA: 'CONT.VALORES', COUNTBLANK: 'CONTAR.VAZIO',
  PRODUCT: 'MULT', ABS: 'ABS', SQRT: 'RAIZ', POWER: 'POTÊNCIA', MOD: 'MOD', INT: 'INT', ROUND: 'ARRED', ROUNDUP: 'ARREDONDAR.PARA.CIMA',
  ROUNDDOWN: 'ARREDONDAR.PARA.BAIXO', TRUNC: 'TRUNCAR', CEILING: 'TETO', FLOOR: 'ARREDMULTB', PI: 'PI', RAND: 'ALEATÓRIO',
  RANDBETWEEN: 'ALEATÓRIOENTRE', SIGN: 'SINAL', EXP: 'EXP', LN: 'LN', LOG: 'LOG', LOG10: 'LOG10', MEDIAN: 'MED', MODE: 'MODO',
  STDEV: 'DESVPAD', 'STDEV.S': 'DESVPAD.A', 'STDEV.P': 'DESVPAD.P', VAR: 'VAR', SUMPRODUCT: 'SOMARPRODUTO', SUMIF: 'SOMASE', SUMIFS: 'SOMASES',
  COUNTIF: 'CONT.SE', COUNTIFS: 'CONT.SES', AVERAGEIF: 'MÉDIASE', AVERAGEIFS: 'MÉDIASES', MAXIFS: 'MÁXIMOSES', MINIFS: 'MÍNIMOSES',
  LARGE: 'MAIOR', SMALL: 'MENOR', RANK: 'ORDEM', IF: 'SE', IFS: 'SES', IFERROR: 'SEERRO', IFNA: 'SENÃODISP', AND: 'E', OR: 'OU', NOT: 'NÃO',
  XOR: 'OUEXCL', SWITCH: 'PARÂMETRO', TRUE: 'VERDADEIRO', FALSE: 'FALSO', CONCATENATE: 'CONCATENAR', CONCAT: 'CONCAT', TEXTJOIN: 'UNIRTEXTO',
  LEFT: 'ESQUERDA', RIGHT: 'DIREITA', MID: 'EXT.TEXTO', LEN: 'NÚM.CARACT', UPPER: 'MAIÚSCULA', LOWER: 'MINÚSCULA', PROPER: 'PRI.MAIÚSCULA',
  TRIM: 'ARRUMAR', SUBSTITUTE: 'SUBSTITUIR', REPLACE: 'MUDAR', FIND: 'PROCURAR', SEARCH: 'LOCALIZAR', REPT: 'REPT', TEXT: 'TEXTO', VALUE: 'VALOR',
  EXACT: 'EXATO', CHAR: 'CARACT', CODE: 'CÓDIGO', VLOOKUP: 'PROCV', HLOOKUP: 'PROCH', XLOOKUP: 'PROCX', INDEX: 'ÍNDICE', MATCH: 'CORRESP',
  CHOOSE: 'ESCOLHER', ROW: 'LIN', COLUMN: 'COL', ROWS: 'LINS', COLUMNS: 'COLS', TODAY: 'HOJE', NOW: 'AGORA', DATE: 'DATA', YEAR: 'ANO',
  MONTH: 'MÊS', DAY: 'DIA', WEEKDAY: 'DIA.DA.SEMANA', HOUR: 'HORA', MINUTE: 'MINUTO', SECOND: 'SEGUNDO', EDATE: 'DATAM', EOMONTH: 'FIMMÊS',
  DATEDIF: 'DATADIF', DAYS: 'DIAS', NETWORKDAYS: 'DIATRABALHOTOTAL', ISBLANK: 'ÉCÉL.VAZIA', ISNUMBER: 'ÉNÚM', ISTEXT: 'ÉTEXTO', ISERROR: 'ÉERROS',
  ISNA: 'É.NÃO.DISP', NA: 'NÃO.DISP', PERCENTAGE: 'PORCENTAGEM',
};
const FROM_PT = Object.fromEntries(Object.entries(PT).map(([en, pt]) => [pt, en]));
// Variantes sem acento e nomes antigos aceitos ao digitar.
Object.assign(FROM_PT, {
  MEDIA: 'AVERAGE', MINIMO: 'MIN', MAXIMO: 'MAX', 'CONT.NUM': 'COUNT', POTENCIA: 'POWER', ALEATORIO: 'RAND', ALEATORIOENTRE: 'RANDBETWEEN',
  'NUM.CARACT': 'LEN', MAIUSCULA: 'UPPER', MINUSCULA: 'LOWER', NAO: 'NOT', 'MEDIASE': 'AVERAGEIF', MEDIASES: 'AVERAGEIFS', INDICE: 'INDEX',
  MES: 'MONTH', FIMMES: 'EOMONTH', CODIGO: 'CODE', SENAODISP: 'IFNA', MEDIANA: 'MEDIAN', MAXIMOSES: 'MAXIFS', MINIMOSES: 'MINIFS',
  'PRI.MAIUSCULA': 'PROPER', 'ARREDONDAR.PARA.CIMA': 'ROUNDUP', 'ARREDONDAR.PARA.BAIXO': 'ROUNDDOWN', PARAMETRO: 'SWITCH',
  'ECEL.VAZIA': 'ISBLANK', ENUM: 'ISNUMBER', ETEXTO: 'ISTEXT', EERROS: 'ISERROR', 'E.NAO.DISP': 'ISNA', 'NAO.DISP': 'NA',
  'DESVPAD.A': 'STDEV.S', 'CONCATENAR': 'CONCATENATE', 'DIA.DA.SEMANA': 'WEEKDAY', 'ARREDMULTB': 'FLOOR',
});
export const toCanonicalName = (name) => {
  const up = name.toUpperCase();
  if (FROM_PT[up]) return FROM_PT[up];
  if (up.startsWith('_XLFN.')) return up.slice(6);
  return up;
};

// ---------------------------------------------------------------- tokenização
const SHEET = String.raw`(?:'(?:[^']|'')+'|[A-Za-zÀ-ÿ_][A-Za-zÀ-ÿ0-9_.]*)!`;
const CELL = String.raw`\$?[A-Za-z]{1,3}\$?\d+`;
const COLS = String.raw`\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3}`;
const ROWS = String.raw`\$?\d+:\$?\d+`;
const REF = String.raw`(?:${SHEET})?(?:${CELL}(?::${CELL})?|${COLS}|${ROWS})(?![A-Za-z0-9_(.!])`;

function makeTokenRe(local) {
  const num = local ? String.raw`\d+(?:,\d+)?(?:[eE][+-]?\d+)?|,\d+` : String.raw`\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\.\d+`;
  return new RegExp(String.raw`(\s+)|("(?:[^"]|"")*")|(#(?:DIV\/0!|VALUE!|VALOR!|REF!|NAME\?|NOME\?|NUM!|NÚM!|N\/A|N\/D|ERROR!|ERRO!|NULL!|NULO!))|(${REF})|(${num})|([A-Za-zÀ-ÿ_][A-Za-zÀ-ÿ0-9_.]*)|(<>|<=|>=|[-+*/^&=<>%(),;{}:])`, 'y');
}
const RE_CANON = makeTokenRe(false);
const RE_LOCAL = makeTokenRe(true);

function tokenize(src, local = false) {
  const re = local ? RE_LOCAL : RE_CANON;
  const out = [];
  re.lastIndex = 0;
  while (re.lastIndex < src.length) {
    const start = re.lastIndex;
    const m = re.exec(src);
    if (!m || re.lastIndex === start) {
      // Caractere desconhecido: vira um token "bruto" (o avaliador acusa #ERRO!).
      out.push({ t: 'raw', v: src[start], s: start, e: start + 1 });
      re.lastIndex = start + 1;
      continue;
    }
    const s = start; const e = re.lastIndex;
    if (m[1]) out.push({ t: 'ws', v: m[1], s, e });
    else if (m[2]) out.push({ t: 'str', v: m[2].slice(1, -1).replace(/""/g, '"'), raw: m[2], s, e });
    else if (m[3]) out.push({ t: 'errlit', v: ERR_TEXT[m[3]] || m[3], s, e });
    else if (m[4]) out.push({ t: 'ref', ...parseRefText(m[4]), raw: m[4], s, e });
    else if (m[5]) out.push({ t: 'num', v: Number(local ? m[5].replace(',', '.') : m[5]), raw: m[5], s, e });
    else if (m[6]) out.push({ t: 'id', v: m[6], s, e });
    else if (m[7]) {
      let t = m[7];
      if (local && t === ';') t = ',';
      else if (local && t === ',') t = 'raw';
      else if (!local && t === ';') t = ',';
      out.push({ t, v: m[7], s, e });
    }
  }
  return out;
}

// "Planilha 2'!$A$1:B3" → { sheet, a: {r,c,ar,ac}, b?, kind }
function parseRefText(text) {
  let sheet = null;
  let rest = text;
  const bang = text.lastIndexOf('!');
  if (bang >= 0) {
    const sp = text.slice(0, bang);
    sheet = sp.startsWith("'") ? sp.slice(1, -1).replace(/''/g, "'") : sp;
    rest = text.slice(bang + 1);
  }
  const [x, y] = rest.split(':');
  const cell = (p) => {
    const m = /^(\$?)([A-Za-z]{1,3})(\$?)(\d+)$/.exec(p);
    return m ? { c: colIndex(m[2]), ac: !!m[1], r: parseInt(m[4], 10) - 1, ar: !!m[3] } : null;
  };
  const colOnly = (p) => { const m = /^(\$?)([A-Za-z]{1,3})$/.exec(p); return m ? { c: colIndex(m[2]), ac: !!m[1], r: null, ar: false } : null; };
  const rowOnly = (p) => { const m = /^(\$?)(\d+)$/.exec(p); return m ? { r: parseInt(m[2], 10) - 1, ar: !!m[1], c: null, ac: false } : null; };
  let a = cell(x); let b = y != null ? cell(y) : null; let kind = 'cell';
  if (!a && y != null) { a = colOnly(x); b = colOnly(y); kind = 'cols'; }
  if (!a && y != null) { a = rowOnly(x); b = rowOnly(y); kind = 'rows'; }
  if (a && b && kind === 'cell') kind = 'range';
  return { sheet, a, b, kind };
}

const quoteSheet = (name) => (/^[A-Za-zÀ-ÿ_][A-Za-zÀ-ÿ0-9_.]*$/.test(name) && !/^[A-Za-z]{1,3}\d+$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`);
function refToText(tk) {
  const p = (pt) => {
    if (!pt) return '';
    if (pt.r == null) return `${pt.ac ? '$' : ''}${colName(pt.c)}`;
    if (pt.c == null) return `${pt.ar ? '$' : ''}${pt.r + 1}`;
    return `${pt.ac ? '$' : ''}${colName(pt.c)}${pt.ar ? '$' : ''}${pt.r + 1}`;
  };
  return `${tk.sheet != null ? `${quoteSheet(tk.sheet)}!` : ''}${p(tk.a)}${tk.b ? `:${p(tk.b)}` : ''}`;
}

function serialize(tokens, local) {
  return tokens.map((tk, i) => {
    switch (tk.t) {
      case 'ref': return tk.invalid ? '#REF!' : refToText(tk);
      case 'str': return `"${tk.v.replace(/"/g, '""')}"`;
      case 'num': return local ? String(tk.raw ?? tk.v).replace('.', ',') : String(tk.raw ?? tk.v).replace(',', '.');
      case 'id': {
        const isFn = nextNonWs(tokens, i)?.t === '(';
        const canon = toCanonicalName(tk.v);
        if (isFn || canon === 'TRUE' || canon === 'FALSE') return local ? (PT[canon] || canon) : canon;
        return tk.v;
      }
      case ',': return local ? ';' : ',';
      case 'errlit': return local ? tk.v : (ERR_EXCEL[tk.v] || tk.v);
      default: return tk.v;
    }
  }).join('');
}
const nextNonWs = (tokens, i) => { for (let j = i + 1; j < tokens.length; j++) if (tokens[j].t !== 'ws') return tokens[j]; return null; };

// Texto digitado (sem "=") → forma canônica.
export function fromLocale(text) { return serialize(tokenize(text, true), false); }
// Forma canônica → texto mostrado ao usuário.
export function toLocale(f) { return serialize(tokenize(f, false), true); }

// Referências do texto local digitado, com posições (para colorir enquanto edita).
export function formulaRefs(text) {
  return tokenize(text, true).filter((t) => t.t === 'ref' && t.a).map((t) => ({ start: t.s, end: t.e, sheet: t.sheet, a: t.a, b: t.b, kind: t.kind }));
}

// Ajusta referências relativas ao copiar uma fórmula dr linhas e dc colunas.
export function shiftFormula(f, dr, dc) {
  if (!dr && !dc) return f;
  const toks = tokenize(f, false);
  for (const tk of toks) {
    if (tk.t !== 'ref' || !tk.a) continue;
    for (const pt of [tk.a, tk.b]) {
      if (!pt) continue;
      if (pt.r != null && !pt.ar) pt.r += dr;
      if (pt.c != null && !pt.ac) pt.c += dc;
      if ((pt.r != null && pt.r < 0) || (pt.c != null && pt.c < 0)) tk.invalid = true;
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
    if (tk.t !== 'ref' || !tk.a) continue;
    const targetsSheet = tk.sheet != null ? tk.sheet.toLowerCase() === lower : own;
    if (!targetsSheet) continue;
    const k = dim === 'row' ? 'r' : 'c';
    const pts = [tk.a, tk.b].filter((p) => p && p[k] != null);
    if (!pts.length) continue;
    if (count > 0) {
      pts.forEach((p) => { if (p[k] >= at) { p[k] += count; changed = true; } });
    } else {
      const del = -count; const end = at + del - 1;
      if (pts.length === 1 || !tk.b) {
        const p = pts[0];
        if (p[k] >= at && p[k] <= end) tk.invalid = true;
        else if (p[k] > end) p[k] += count;
      } else {
        const [p, q] = tk.a[k] <= tk.b[k] ? [tk.a, tk.b] : [tk.b, tk.a];
        if (p[k] >= at && q[k] <= end) tk.invalid = true;
        else {
          if (p[k] > end) p[k] += count; else if (p[k] >= at) p[k] = at;
          if (q[k] > end) q[k] += count; else if (q[k] >= at) q[k] = at - 1;
        }
      }
      changed = true;
    }
  }
  return changed ? serialize(toks, false) : f;
}

export function renameSheetInFormula(f, oldName, newName) {
  if (!f.toLowerCase().includes(oldName.toLowerCase())) return f;
  const toks = tokenize(f, false);
  let changed = false;
  for (const tk of toks) if (tk.t === 'ref' && tk.sheet != null && tk.sheet.toLowerCase() === oldName.toLowerCase()) { tk.sheet = newName; changed = true; }
  return changed ? serialize(toks, false) : f;
}

// ---------------------------------------------------------------- análise sintática
function parse(tokensIn) {
  const tokens = tokensIn.filter((t) => t.t !== 'ws');
  let i = 0;
  const peek = () => tokens[i];
  const take = (t) => { if (tokens[i]?.t !== t) fail(E.err()); return tokens[i++]; };
  const binary = (next, ops) => () => {
    let left = next();
    while (peek() && ops.includes(peek().t)) { const op = tokens[i++].t; left = { k: 'bin', op, left, right: next() }; }
    return left;
  };
  const primary = () => {
    const tk = tokens[i++];
    if (!tk) fail(E.err());
    if (tk.t === 'num' || tk.t === 'str') return { k: 'lit', v: tk.v };
    if (tk.t === 'errlit') return { k: 'lit', v: new Err(tk.v) };
    if (tk.t === 'ref') {
      if (tk.invalid || !tk.a) return { k: 'lit', v: E.ref() };
      return { k: 'ref', sheet: tk.sheet, a: tk.a, b: tk.b, kind: tk.kind };
    }
    if (tk.t === '(') { const e = comparison(); take(')'); return e; }
    if (tk.t === '-' || tk.t === '+') return { k: 'neg', sign: tk.t, e: power() };
    if (tk.t === '{') {
      // Matriz constante {1,2;3,4} (só na forma canônica com vírgulas).
      const rows = [[]];
      if (peek()?.t !== '}') {
        rows[0].push(comparison());
        while (peek()?.t === ',' || peek()?.t === ';') { const sep = tokens[i++].t; if (sep === ';') rows.push([]); rows[rows.length - 1].push(comparison()); }
      }
      take('}');
      return { k: 'arr', rows };
    }
    if (tk.t === 'id') {
      const name = toCanonicalName(tk.v);
      if (peek()?.t !== '(') {
        if (name === 'TRUE') return { k: 'lit', v: true };
        if (name === 'FALSE') return { k: 'lit', v: false };
        fail(E.name());
      }
      take('(');
      const args = [];
      if (peek()?.t !== ')') {
        args.push(peek()?.t === ',' ? { k: 'empty' } : comparison());
        while (peek()?.t === ',') { i++; args.push(peek()?.t === ',' || peek()?.t === ')' ? { k: 'empty' } : comparison()); }
      }
      take(')');
      return { k: 'fn', name, args };
    }
    fail(E.err());
    return null;
  };
  const percent = () => {
    let e = primary();
    while (peek()?.t === '%') { i++; e = { k: 'bin', op: '/', left: e, right: { k: 'lit', v: 100 } }; }
    return e;
  };
  const power = binary(percent, ['^']);
  const mult = binary(power, ['*', '/']);
  const add = binary(mult, ['+', '-']);
  const concat = binary(add, ['&']);
  const comparison = binary(concat, ['=', '<>', '<', '>', '<=', '>=']);
  const ast = comparison();
  if (i !== tokens.length) fail(E.err());
  return ast;
}

const astCache = new Map();
function compile(f) {
  let a = astCache.get(f);
  if (!a) {
    try { a = { ast: parse(tokenize(f, false)) }; } catch (e) { if (e instanceof Thrown) a = { err: e.err }; else throw e; }
    if (astCache.size > 5000) astCache.clear();
    astCache.set(f, a);
  }
  return a;
}

// ---------------------------------------------------------------- valores
// Um intervalo avaliado: lê as células sob demanda.
class Range {
  constructor(engine, si, r1, c1, r2, c2) { Object.assign(this, { engine, si, r1, c1, r2, c2 }); }
  get h() { return this.r2 - this.r1 + 1; }
  get w() { return this.c2 - this.c1 + 1; }
  get(i, j) { return this.engine.value(this.si, this.r1 + i, this.c1 + j); }
  rows() { const out = []; for (let i = 0; i < this.h; i++) { const row = []; for (let j = 0; j < this.w; j++) row.push(this.get(i, j)); out.push(row); } return out; }
  flat() { return this.rows().flat(); }
}
const isRange = (v) => v instanceof Range;
const isArr = (v) => Array.isArray(v);
const toMatrix = (v) => (isRange(v) ? v.rows() : isArr(v) ? (isArr(v[0]) ? v : [v]) : [[v]]);
const flatVals = (v) => (isRange(v) ? v.flat() : isArr(v) ? v.flat(Infinity) : [v]);

const blank = (v) => v === null || v === undefined || v === '';
const toNum = (v) => {
  if (v instanceof Err) fail(v);
  if (blank(v)) return 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number') return v;
  const s = String(v).trim();
  const n = Number(s);
  if (s !== '' && !isNaN(n)) return n;
  const pct = /^(-?\d+(?:[.,]\d+)?)%$/.exec(s);
  if (pct) return Number(pct[1].replace(',', '.')) / 100;
  const br = /^-?\d{1,3}(?:\.\d{3})*(?:,\d+)?$|^-?\d+,\d+$/.test(s) ? Number(s.replace(/\./g, '').replace(',', '.')) : NaN;
  if (!isNaN(br)) return br;
  return fail(E.value());
};
const toStr = (v) => {
  if (v instanceof Err) fail(v);
  if (typeof v === 'boolean') return v ? 'VERDADEIRO' : 'FALSO';
  if (blank(v)) return '';
  if (typeof v === 'number') return fmtNum(v);
  return String(v);
};
const fmtNum = (n) => {
  if (Number.isInteger(n)) return String(n);
  return String(Number(n.toPrecision(15))).replace('.', ',');
};
const toBool = (v) => {
  if (v instanceof Err) fail(v);
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') { const u = v.toUpperCase(); if (u === 'TRUE' || u === 'VERDADEIRO') return true; if (u === 'FALSE' || u === 'FALSO') return false; if (u === '') return false; return fail(E.value()); }
  return toNum(v) !== 0;
};
// Números dos argumentos, como SOMA: em intervalos ignora textos e lógicos; direto, converte.
const numsOf = (args) => {
  const out = [];
  for (const a of args) {
    if (isRange(a) || isArr(a)) { for (const v of flatVals(a)) { if (v instanceof Err) fail(v); if (typeof v === 'number') out.push(v); } } else if (a !== undefined && !(a && a.empty)) out.push(toNum(a));
  }
  return out;
};
const scalar = (v) => {
  if (isRange(v)) { if (v.h === 1 && v.w === 1) return v.get(0, 0); return fail(E.value()); }
  if (isArr(v)) return scalar(v.flat(Infinity)[0]);
  return v;
};

// Datas: número de série do Excel (dias desde 30/12/1899).
const EPOCH = Date.UTC(1899, 11, 30);
export const dateToSerial = (y, m, d) => (Date.UTC(y, m - 1, d) - EPOCH) / 86400000;
export const serialToDate = (s) => new Date(EPOCH + Math.round(s * 86400000));
const ymd = (s) => { const d = serialToDate(Math.floor(toNum(s))); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; };

// Critério de SOMASE/CONT.SE: ">=10", "<>x", "a*", 5…
function criterion(cv) {
  let op = '=';
  let val = cv;
  if (typeof cv === 'string') {
    const m = /^(<>|>=|<=|=|>|<)?(.*)$/s.exec(cv);
    op = m[1] || '=';
    val = m[2];
  }
  const numVal = typeof val === 'number' ? val : (val !== '' && !isNaN(Number(val)) ? Number(val) : null);
  let re = null;
  if (typeof val === 'string' && numVal == null && /[*?]/.test(val)) {
    re = new RegExp(`^${val.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/~\*/g, '\u0001').replace(/\*/g, '.*').replace(/\?/g, '.').replace(/\u0001/g, '\\*')}$`, 'i');
  }
  return (v) => {
    if (v instanceof Err) return false;
    if (numVal != null && typeof v === 'number') {
      switch (op) { case '=': return v === numVal; case '<>': return v !== numVal; case '>': return v > numVal; case '<': return v < numVal; case '>=': return v >= numVal; default: return v <= numVal; }
    }
    if (numVal != null && op !== '=' && op !== '<>') return false;
    const s = blank(v) ? '' : typeof v === 'boolean' ? (v ? 'VERDADEIRO' : 'FALSO') : String(v);
    const target = String(val);
    const eq = re ? re.test(s) : s.toLowerCase() === target.toLowerCase();
    if (op === '=') return eq;
    if (op === '<>') return !eq;
    const cmp = s.toLowerCase() < target.toLowerCase() ? -1 : s.toLowerCase() > target.toLowerCase() ? 1 : 0;
    return op === '>' ? cmp > 0 : op === '<' ? cmp < 0 : op === '>=' ? cmp >= 0 : cmp <= 0;
  };
}
const ifsMask = (pairs) => {
  const ranges = pairs.map(([rg]) => flatVals(rg));
  const tests = pairs.map(([, c]) => criterion(scalar(c)));
  const n = ranges[0].length;
  if (ranges.some((r) => r.length !== n)) fail(E.value());
  return Array.from({ length: n }, (_, i) => tests.every((t, k) => t(ranges[k][i])));
};

function compareVals(op, a, b) {
  if (a instanceof Err) fail(a);
  if (b instanceof Err) fail(b);
  const norm0 = (v) => (blank(v) ? (typeof (v === a ? b : a) === 'number' ? 0 : '') : v);
  const x0 = norm0(a); const y0 = norm0(b);
  const rank = (v) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2);
  let cmp;
  if (rank(x0) !== rank(y0)) cmp = rank(x0) - rank(y0);
  else if (typeof x0 === 'string') { const p = x0.toLowerCase(); const q = y0.toLowerCase(); cmp = p < q ? -1 : p > q ? 1 : 0; } else cmp = Number(x0) - Number(y0);
  switch (op) { case '=': return cmp === 0; case '<>': return cmp !== 0; case '<': return cmp < 0; case '>': return cmp > 0; case '<=': return cmp <= 0; default: return cmp >= 0; }
}

function lookupMatch(arr, v, mode) {
  // mode 0: exato (aceita curingas em texto); 1: maior valor <= v (lista crescente); -1: menor >= v.
  if (mode === 0) {
    const test = typeof v === 'string' ? criterion(`=${v}`) : (x) => x === v || (typeof x === 'string' && typeof v === 'number' && Number(x) === v);
    return arr.findIndex((x) => test(x));
  }
  let best = -1;
  for (let i = 0; i < arr.length; i++) {
    const x = arr[i];
    if (blank(x)) continue;
    if (mode === 1 ? compareVals('<=', x, v) : compareVals('>=', x, v)) best = i; else if (mode === 1) break;
  }
  return best;
}

const STAT = {
  stdev(n, pop) {
    if (n.length < (pop ? 1 : 2)) fail(E.div0());
    const m = n.reduce((s, x) => s + x, 0) / n.length;
    return Math.sqrt(n.reduce((s, x) => s + (x - m) ** 2, 0) / (n.length - (pop ? 0 : 1)));
  },
};

// Funções que recebem os nós sem avaliar (curto-circuito).
const LAZY = {
  IF: (ev, args) => {
    const c = toBool(scalar(ev(args[0])));
    const b = c ? args[1] : args[2];
    if (!b || b.k === 'empty') return c ? 0 : false;
    return ev(b);
  },
  IFS: (ev, args) => {
    for (let i = 0; i + 1 < args.length; i += 2) if (toBool(scalar(ev(args[i])))) return ev(args[i + 1]);
    return fail(E.na());
  },
  IFERROR: (ev, args) => {
    try { const v = ev(args[0]); const s = isRange(v) ? v : v; if (s instanceof Err) return args[1] ? ev(args[1]) : ''; return s; } catch (e) { if (e instanceof Thrown) return args[1] ? ev(args[1]) : ''; throw e; }
  },
  IFNA: (ev, args) => {
    try { const v = ev(args[0]); if (v instanceof Err && v.code === '#N/D') return ev(args[1]); return v; } catch (e) { if (e instanceof Thrown && e.err.code === '#N/D') return ev(args[1]); throw e; }
  },
  ISERROR: (ev, args) => { try { const v = scalar(ev(args[0])); return v instanceof Err; } catch (e) { if (e instanceof Thrown) return true; throw e; } },
  ISNA: (ev, args) => { try { const v = scalar(ev(args[0])); return v instanceof Err && v.code === '#N/D'; } catch (e) { if (e instanceof Thrown) return e.err.code === '#N/D'; throw e; } },
  SWITCH: (ev, args) => {
    const v = scalar(ev(args[0]));
    let i = 1;
    for (; i + 1 < args.length; i += 2) if (compareVals('=', v, scalar(ev(args[i])))) return ev(args[i + 1]);
    return i < args.length ? ev(args[i]) : fail(E.na());
  },
};

const F = {
  SUM: (a) => numsOf(a).reduce((s, x) => s + x, 0),
  AVERAGE: (a) => { const n = numsOf(a); if (!n.length) fail(E.div0()); return n.reduce((s, x) => s + x, 0) / n.length; },
  MIN: (a) => { const n = numsOf(a); return n.length ? Math.min(...n) : 0; },
  MAX: (a) => { const n = numsOf(a); return n.length ? Math.max(...n) : 0; },
  COUNT: (a) => a.reduce((s, x) => s + (isRange(x) || isArr(x) ? flatVals(x).filter((v) => typeof v === 'number').length : (() => { try { toNum(x); return 1; } catch { return 0; } })()), 0),
  COUNTA: (a) => a.reduce((s, x) => s + (isRange(x) || isArr(x) ? flatVals(x).filter((v) => !blank(v)).length : blank(x) ? 0 : 1), 0),
  COUNTBLANK: (a) => flatVals(a[0]).filter(blank).length,
  PRODUCT: (a) => numsOf(a).reduce((s, x) => s * x, 1),
  ABS: ([x]) => Math.abs(toNum(scalar(x))),
  SQRT: ([x]) => { const n = toNum(scalar(x)); if (n < 0) fail(E.num()); return Math.sqrt(n); },
  POWER: ([x, y]) => toNum(scalar(x)) ** toNum(scalar(y)),
  MOD: ([x, y]) => { const d = toNum(scalar(y)); if (!d) fail(E.div0()); const v = toNum(scalar(x)); return v - d * Math.floor(v / d); },
  INT: ([x]) => Math.floor(toNum(scalar(x))),
  ROUND: ([x, d]) => { const f = 10 ** toNum(scalar(d ?? 0)); const v = toNum(scalar(x)) * f; return Math.sign(v) * Math.round(Math.abs(v) + 1e-9) / f; },
  ROUNDDOWN: ([x, d]) => { const f = 10 ** toNum(scalar(d ?? 0)); return Math.trunc(toNum(scalar(x)) * f + 0) / f; },
  ROUNDUP: ([x, d]) => { const f = 10 ** toNum(scalar(d ?? 0)); const v = toNum(scalar(x)) * f; return (v < 0 ? Math.floor(v - 1e-9) : Math.ceil(v - 1e-9)) / f; },
  TRUNC: ([x, d]) => { const f = 10 ** toNum(scalar(d ?? 0)); return Math.trunc(toNum(scalar(x)) * f) / f; },
  CEILING: ([x, s]) => { const st = toNum(scalar(s ?? 1)); if (!st) return 0; return Math.ceil(toNum(scalar(x)) / st) * st; },
  FLOOR: ([x, s]) => { const st = toNum(scalar(s ?? 1)); if (!st) fail(E.div0()); return Math.floor(toNum(scalar(x)) / st) * st; },
  PI: () => Math.PI,
  RAND: () => Math.random(),
  RANDBETWEEN: ([a, b]) => { const lo = Math.ceil(toNum(scalar(a))); const hi = Math.floor(toNum(scalar(b))); return lo + Math.floor(Math.random() * (hi - lo + 1)); },
  SIGN: ([x]) => Math.sign(toNum(scalar(x))),
  EXP: ([x]) => Math.exp(toNum(scalar(x))),
  LN: ([x]) => { const v = toNum(scalar(x)); if (v <= 0) fail(E.num()); return Math.log(v); },
  LOG: ([x, b]) => { const v = toNum(scalar(x)); if (v <= 0) fail(E.num()); return Math.log(v) / Math.log(b == null ? 10 : toNum(scalar(b))); },
  LOG10: ([x]) => { const v = toNum(scalar(x)); if (v <= 0) fail(E.num()); return Math.log10(v); },
  MEDIAN: (a) => { const n = numsOf(a).sort((x, y) => x - y); if (!n.length) fail(E.num()); const m = n.length >> 1; return n.length % 2 ? n[m] : (n[m - 1] + n[m]) / 2; },
  MODE: (a) => { const n = numsOf(a); const cnt = new Map(); let best = null; let bc = 1; n.forEach((x) => { const c = (cnt.get(x) || 0) + 1; cnt.set(x, c); if (c > bc) { bc = c; best = x; } }); return best == null ? fail(E.na()) : best; },
  STDEV: (a) => STAT.stdev(numsOf(a), false),
  'STDEV.S': (a) => STAT.stdev(numsOf(a), false),
  'STDEV.P': (a) => STAT.stdev(numsOf(a), true),
  VAR: (a) => STAT.stdev(numsOf(a), false) ** 2,
  SUMPRODUCT: (a) => {
    const arrs = a.map(flatVals);
    const n = arrs[0].length;
    if (arrs.some((x) => x.length !== n)) fail(E.value());
    let s = 0;
    for (let i = 0; i < n; i++) s += arrs.reduce((p, arr) => p * (typeof arr[i] === 'number' ? arr[i] : typeof arr[i] === 'boolean' ? 0 : 0), 1);
    return s;
  },
  SUMIF: ([rg, c, sr]) => { const test = criterion(scalar(c)); const vals = flatVals(rg); const sums = flatVals(sr ?? rg); return vals.reduce((s, v, i) => s + (test(v) && typeof sums[i] === 'number' ? sums[i] : 0), 0); },
  SUMIFS: ([sr, ...rest]) => { const pairs = []; for (let i = 0; i + 1 < rest.length; i += 2) pairs.push([rest[i], rest[i + 1]]); const m = ifsMask(pairs); const s = flatVals(sr); return m.reduce((t, ok, i) => t + (ok && typeof s[i] === 'number' ? s[i] : 0), 0); },
  COUNTIF: ([rg, c]) => { const test = criterion(scalar(c)); return flatVals(rg).filter(test).length; },
  COUNTIFS: (a) => { const pairs = []; for (let i = 0; i + 1 < a.length; i += 2) pairs.push([a[i], a[i + 1]]); return ifsMask(pairs).filter(Boolean).length; },
  AVERAGEIF: ([rg, c, ar]) => { const test = criterion(scalar(c)); const vals = flatVals(rg); const av = flatVals(ar ?? rg); const n = vals.map((v, i) => (test(v) && typeof av[i] === 'number' ? av[i] : null)).filter((x) => x != null); if (!n.length) fail(E.div0()); return n.reduce((s, x) => s + x, 0) / n.length; },
  AVERAGEIFS: ([ar, ...rest]) => { const pairs = []; for (let i = 0; i + 1 < rest.length; i += 2) pairs.push([rest[i], rest[i + 1]]); const m = ifsMask(pairs); const s = flatVals(ar); const n = s.filter((v, i) => m[i] && typeof v === 'number'); if (!n.length) fail(E.div0()); return n.reduce((t, x) => t + x, 0) / n.length; },
  MAXIFS: ([ar, ...rest]) => { const pairs = []; for (let i = 0; i + 1 < rest.length; i += 2) pairs.push([rest[i], rest[i + 1]]); const m = ifsMask(pairs); const n = flatVals(ar).filter((v, i) => m[i] && typeof v === 'number'); return n.length ? Math.max(...n) : 0; },
  MINIFS: ([ar, ...rest]) => { const pairs = []; for (let i = 0; i + 1 < rest.length; i += 2) pairs.push([rest[i], rest[i + 1]]); const m = ifsMask(pairs); const n = flatVals(ar).filter((v, i) => m[i] && typeof v === 'number'); return n.length ? Math.min(...n) : 0; },
  LARGE: ([rg, k]) => { const n = numsOf([rg]).sort((x, y) => y - x); const i = toNum(scalar(k)) - 1; if (i < 0 || i >= n.length) fail(E.num()); return n[i]; },
  SMALL: ([rg, k]) => { const n = numsOf([rg]).sort((x, y) => x - y); const i = toNum(scalar(k)) - 1; if (i < 0 || i >= n.length) fail(E.num()); return n[i]; },
  RANK: ([x, rg, ord]) => { const v = toNum(scalar(x)); const n = numsOf([rg]); if (!n.includes(v)) fail(E.na()); return 1 + n.filter((y) => (ord && toNum(scalar(ord)) ? y < v : y > v)).length; },
  AND: (a) => a.every((x) => (isRange(x) || isArr(x) ? flatVals(x).filter((v) => !blank(v)).every(toBool) : toBool(x))),
  OR: (a) => a.some((x) => (isRange(x) || isArr(x) ? flatVals(x).filter((v) => !blank(v)).some(toBool) : toBool(x))),
  XOR: (a) => a.flatMap((x) => (isRange(x) || isArr(x) ? flatVals(x).filter((v) => !blank(v)) : [x])).filter(toBool).length % 2 === 1,
  NOT: ([x]) => !toBool(scalar(x)),
  TRUE: () => true,
  FALSE: () => false,
  CONCATENATE: (a) => a.map((x) => (isRange(x) ? x.flat().map(toStr).join('') : toStr(x))).join(''),
  CONCAT: (a) => a.map((x) => (isRange(x) ? x.flat().map(toStr).join('') : toStr(x))).join(''),
  TEXTJOIN: ([d, ig, ...a]) => { const skip = toBool(scalar(ig)); return a.flatMap(flatVals).map(toStr).filter((s) => !(skip && s === '')).join(toStr(scalar(d))); },
  LEFT: ([x, n]) => toStr(scalar(x)).slice(0, n == null ? 1 : toNum(scalar(n))),
  RIGHT: ([x, n]) => { const s = toStr(scalar(x)); const k = n == null ? 1 : toNum(scalar(n)); return k ? s.slice(-k) : ''; },
  MID: ([x, st, n]) => toStr(scalar(x)).substr(toNum(scalar(st)) - 1, toNum(scalar(n))),
  LEN: ([x]) => toStr(scalar(x)).length,
  UPPER: ([x]) => toStr(scalar(x)).toUpperCase(),
  LOWER: ([x]) => toStr(scalar(x)).toLowerCase(),
  PROPER: ([x]) => toStr(scalar(x)).toLowerCase().replace(/(^|[^A-Za-zÀ-ÿ])([a-zà-ÿ])/g, (m, p, l) => p + l.toUpperCase()),
  TRIM: ([x]) => toStr(scalar(x)).replace(/ +/g, ' ').trim(),
  SUBSTITUTE: ([x, o, nw, inst]) => {
    const s = toStr(scalar(x)); const from = toStr(scalar(o)); const to = toStr(scalar(nw));
    if (!from) return s;
    if (inst == null) return s.split(from).join(to);
    const k = toNum(scalar(inst)); let idx = -1;
    for (let i = 0; i < k; i++) { idx = s.indexOf(from, idx + 1); if (idx < 0) return s; }
    return s.slice(0, idx) + to + s.slice(idx + from.length);
  },
  REPLACE: ([x, st, n, nw]) => { const s = toStr(scalar(x)); const i = toNum(scalar(st)) - 1; return s.slice(0, i) + toStr(scalar(nw)) + s.slice(i + toNum(scalar(n))); },
  FIND: ([f, x, st]) => { const i = toStr(scalar(x)).indexOf(toStr(scalar(f)), st == null ? 0 : toNum(scalar(st)) - 1); if (i < 0) fail(E.value()); return i + 1; },
  SEARCH: ([f, x, st]) => { const i = toStr(scalar(x)).toLowerCase().indexOf(toStr(scalar(f)).toLowerCase(), st == null ? 0 : toNum(scalar(st)) - 1); if (i < 0) fail(E.value()); return i + 1; },
  REPT: ([x, n]) => toStr(scalar(x)).repeat(Math.max(0, toNum(scalar(n)))),
  TEXT: ([x, f]) => (textFormatter ? textFormatter(scalar(x), toStr(scalar(f))) : toStr(scalar(x))),
  VALUE: ([x]) => toNum(scalar(x)),
  EXACT: ([a, b]) => toStr(scalar(a)) === toStr(scalar(b)),
  CHAR: ([x]) => String.fromCharCode(toNum(scalar(x))),
  CODE: ([x]) => { const s = toStr(scalar(x)); if (!s) fail(E.value()); return s.charCodeAt(0); },
  VLOOKUP: ([v, rg, col, approx]) => {
    const rows = toMatrix(rg); const k = toNum(scalar(col)) - 1;
    if (k < 0 || k >= (rows[0]?.length || 0)) fail(E.ref());
    const mode = approx == null || toBool(scalar(approx)) ? 1 : 0;
    const i = lookupMatch(rows.map((r) => r[0]), scalar(v), mode);
    if (i < 0) fail(E.na());
    return rows[i][k];
  },
  HLOOKUP: ([v, rg, row, approx]) => {
    const rows = toMatrix(rg); const k = toNum(scalar(row)) - 1;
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
    let ri = r == null || r.empty ? 0 : toNum(scalar(r)) - 1; let ci = c == null || c.empty ? 0 : toNum(scalar(c)) - 1;
    if (rows.length === 1 && c == null) { ci = ri; ri = 0; }
    if (ri < 0 || ci < 0 || ri >= rows.length || ci >= rows[0].length) fail(E.ref());
    return rows[ri][ci];
  },
  MATCH: ([v, rg, t]) => { const mode = t == null ? 1 : toNum(scalar(t)); const i = lookupMatch(flatVals(rg), scalar(v), mode > 0 ? 1 : mode < 0 ? -1 : 0); if (i < 0) fail(E.na()); return i + 1; },
  CHOOSE: ([i, ...opts]) => { const k = toNum(scalar(i)); if (k < 1 || k > opts.length) fail(E.value()); return opts[k - 1]; },
  ROWS: ([rg]) => toMatrix(rg).length,
  COLUMNS: ([rg]) => toMatrix(rg)[0].length,
  TODAY: () => { const d = new Date(); return dateToSerial(d.getFullYear(), d.getMonth() + 1, d.getDate()); },
  NOW: () => { const d = new Date(); return dateToSerial(d.getFullYear(), d.getMonth() + 1, d.getDate()) + (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400; },
  DATE: ([y, m, d]) => { const dt = new Date(Date.UTC(toNum(scalar(y)), toNum(scalar(m)) - 1, toNum(scalar(d)))); return (dt.getTime() - EPOCH) / 86400000; },
  YEAR: ([s]) => ymd(scalar(s)).y,
  MONTH: ([s]) => ymd(scalar(s)).m,
  DAY: ([s]) => ymd(scalar(s)).d,
  WEEKDAY: ([s, t]) => { const wd = serialToDate(Math.floor(toNum(scalar(s)))).getUTCDay(); const type = t == null ? 1 : toNum(scalar(t)); return type === 2 ? ((wd + 6) % 7) + 1 : type === 3 ? (wd + 6) % 7 : wd + 1; },
  HOUR: ([s]) => Math.floor(((toNum(scalar(s)) % 1) * 24) + 1e-9),
  MINUTE: ([s]) => Math.floor((((toNum(scalar(s)) % 1) * 1440) + 1e-9) % 60),
  SECOND: ([s]) => Math.round(((toNum(scalar(s)) % 1) * 86400) % 60),
  EDATE: ([s, m]) => { const { y, m: mo, d } = ymd(scalar(s)); const t = new Date(Date.UTC(y, mo - 1 + toNum(scalar(m)), 1)); const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); return dateToSerial(t.getUTCFullYear(), t.getUTCMonth() + 1, Math.min(d, last)); },
  EOMONTH: ([s, m]) => { const { y, m: mo } = ymd(scalar(s)); return (Date.UTC(y, mo + toNum(scalar(m)), 0) - EPOCH) / 86400000; },
  DAYS: ([e, s]) => Math.floor(toNum(scalar(e))) - Math.floor(toNum(scalar(s))),
  DATEDIF: ([s, e, u]) => {
    const a = ymd(scalar(s)); const b = ymd(scalar(e)); const unit = toStr(scalar(u)).toUpperCase();
    const days = Math.floor(toNum(scalar(e))) - Math.floor(toNum(scalar(s)));
    if (days < 0) fail(E.num());
    let months = (b.y - a.y) * 12 + (b.m - a.m); if (b.d < a.d) months--;
    if (unit === 'D') return days; if (unit === 'M') return months; if (unit === 'Y') return Math.floor(months / 12);
    if (unit === 'YM') return months % 12;
    return fail(E.num());
  },
  NETWORKDAYS: ([s, e]) => { let a = Math.floor(toNum(scalar(s))); const b = Math.floor(toNum(scalar(e))); let n = 0; const step = a <= b ? 1 : -1; for (; step > 0 ? a <= b : a >= b; a += step) { const wd = serialToDate(a).getUTCDay(); if (wd && wd !== 6) n += step; } return n; },
  ISBLANK: ([x]) => blank(scalar(x)),
  ISNUMBER: ([x]) => typeof scalar(x) === 'number',
  ISTEXT: ([x]) => typeof scalar(x) === 'string' && scalar(x) !== '',
  NA: () => fail(E.na()),
};

// Formatador usado por TEXTO(): injetado por format.js para evitar dependência circular.
let textFormatter = null;
export const setTextFormatter = (fn) => { textFormatter = fn; };

export const FUNCTION_NAMES = Object.keys({ ...F, ...LAZY, ROW: 1, COLUMN: 1 }).filter((n) => n !== 'TRUE' && n !== 'FALSE').sort();
export const localName = (en) => PT[en] || en;

// Funções cujo resultado é data (a célula sem formato próprio exibe como data).
const DATE_FNS = new Set(['TODAY', 'DATE', 'EDATE', 'EOMONTH']);
export function formulaHint(f) {
  const m = /^\s*([A-Za-z.]+)\s*\(/.exec(f || '');
  if (!m) return null;
  const n0 = toCanonicalName(m[1]);
  if (DATE_FNS.has(n0)) return 'dd/mm/yyyy';
  if (n0 === 'NOW') return 'dd/mm/yyyy hh:mm:ss';
  return null;
}

// ---------------------------------------------------------------- motor
// createEngine(wb).value(si, r, c) devolve o valor calculado (número, texto, booleano, Err ou null).
export function createEngine(wb) {
  const memo = new Map();
  const CIRC = Symbol('circ');
  const byName = new Map(wb.sheets.map((s, i) => [s.name.toLowerCase(), i]));
  const engine = {
    value(si, r, c) {
      const sh = wb.sheets[si];
      if (!sh) return E.ref();
      const cell = sh.cells[`${r},${c}`];
      if (!cell) return null;
      if (cell.f == null) return cell.v ?? null;
      const k = `${si}|${r},${c}`;
      if (memo.has(k)) { const v = memo.get(k); return v === CIRC ? E.ref() : v; }
      memo.set(k, CIRC);
      const v = engine.evaluate(si, cell.f, r, c, cell.v);
      memo.set(k, v);
      return v;
    },
    evaluate(si, f, r, c, cached) {
      const comp = compile(f);
      if (comp.err) return comp.err;
      try {
        let v = run(comp.ast, si, r, c);
        if (isRange(v)) v = v.h === 1 && v.w === 1 ? v.get(0, 0) : v.get(0, 0);
        else if (isArr(v)) v = v.flat(Infinity)[0];
        if (v == null) return 0;
        if (typeof v === 'number' && !isFinite(v)) return E.num();
        return v;
      } catch (e) {
        if (!(e instanceof Thrown)) throw e;
        // Função não suportada localmente: usa o último valor calculado pelo programa de origem.
        if (e.err.code === '#NOME?' && cached != null) return isErrText(cached) ? new Err(ERR_TEXT[cached]) : cached;
        return e.err;
      }
    },
  };
  function resolveSheet(name, si) {
    if (name == null) return si;
    const i = byName.get(name.toLowerCase());
    if (i == null) fail(E.ref());
    return i;
  }
  function run(node, si, r0, c0) {
    const ev = (n0) => run(n0, si, r0, c0);
    switch (node.k) {
      case 'lit': return node.v;
      case 'empty': return { empty: true };
      case 'arr': return node.rows.map((row) => row.map((x) => scalar(ev(x))));
      case 'neg': { const v = toNum(scalar(ev(node.e))); return node.sign === '-' ? -v : v; }
      case 'ref': {
        const ti = resolveSheet(node.sheet, si);
        const sh = wb.sheets[ti];
        const { a, b } = node;
        if (node.kind === 'cell') {
          if (a.r >= sh.rows + 10000 || a.c >= sh.cols + 1000) fail(E.ref());
          const v = engine.value(ti, a.r, a.c);
          if (v instanceof Err) fail(v);
          return v;
        }
        let r1; let r2; let c1; let c2;
        if (node.kind === 'cols') { r1 = 0; r2 = lastRow(sh); c1 = Math.min(a.c, b.c); c2 = Math.max(a.c, b.c); } else if (node.kind === 'rows') { c1 = 0; c2 = lastCol(sh); r1 = Math.min(a.r, b.r); r2 = Math.max(a.r, b.r); } else { r1 = Math.min(a.r, b.r); r2 = Math.max(a.r, b.r); c1 = Math.min(a.c, b.c); c2 = Math.max(a.c, b.c); }
        return new Range(engine, ti, r1, c1, r2, c2);
      }
      case 'fn': {
        if (LAZY[node.name]) return LAZY[node.name](ev, node.args);
        if (node.name === 'ROW' || node.name === 'COLUMN') {
          const arg = node.args[0];
          if (!arg) return node.name === 'ROW' ? r0 + 1 : c0 + 1;
          if (arg.k !== 'ref') fail(E.value());
          return node.name === 'ROW' ? Math.min(arg.a.r, arg.b?.r ?? arg.a.r) + 1 : Math.min(arg.a.c, arg.b?.c ?? arg.a.c) + 1;
        }
        const fn = F[node.name];
        if (!fn) fail(E.name());
        const args = node.args.map((x) => {
          const v = x.k === 'empty' ? undefined : ev(x);
          if (v instanceof Err) fail(v);
          return v;
        });
        return fn(args);
      }
      case 'bin': {
        const l = scalar(ev(node.left));
        const rr = scalar(ev(node.right));
        if (node.op === '&') return toStr(l) + toStr(rr);
        if (['=', '<>', '<', '>', '<=', '>='].includes(node.op)) return compareVals(node.op, l, rr);
        const a = toNum(l); const b = toNum(rr);
        switch (node.op) {
          case '+': return a + b;
          case '-': return a - b;
          case '*': return a * b;
          case '^': return a ** b;
          default: if (b === 0) fail(E.div0()); return a / b;
        }
      }
      default: return fail(E.err());
    }
  }
  const lastRow = (sh) => { let m = 0; for (const k of Object.keys(sh.cells)) { const r = +k.split(',')[0]; if (r > m) m = r; } return m; };
  const lastCol = (sh) => { let m = 0; for (const k of Object.keys(sh.cells)) { const c = +k.split(',')[1]; if (c > m) m = c; } return m; };
  return engine;
}

// Avalia uma fórmula avulsa (usado para testes e para "Mostrar fórmulas").
export function evaluateFormula(wb, si, f) {
  return createEngine(wb).evaluate(si, f, 0, 0, null);
}
export const errorText = (v) => (v instanceof Err ? v.code : null);
export const excelErrorCode = (code) => ERR_EXCEL[code] || code;
export const errFromText = (t) => (isErrText(t) ? new Err(ERR_TEXT[t]) : null);
