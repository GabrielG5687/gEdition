/**
 * Filtro e menus suspensos no .xlsx. A biblioteca não guarda as regras do filtro e
 * abre os menus célula por célula, o que trava em colunas inteiras: aqui o XML da
 * página é lido e escrito direto. A cor de cada opção vai como formatação
 * condicional, e assim aparece também no Excel.
 */
import JSZip from "jszip";
import { SSF } from "xlsx";
import { inRange, key, parseRange, rangeAddr } from "./model.js";
import {
  columnReader,
  columnValues,
  isCondition,
} from "./sheetsFilter.logic.js";
import {
  CHIP_GRAY,
  chipText,
  quoted,
  readAddress,
} from "./sheetsRules.logic.js";
import { LISTS_SHEET, all, attr, child, first, parseXml } from "./xlsxParts.js";

const LIST_MAX = 255;
const MANY_TITLE = "Vários itens";
const MANY_HELP = "Separe os itens com vírgula.";

const escape = (text) =>
  String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\n/g, "&#10;");
const absolute = (rg) => {
  const [a, b] = rangeAddr(rg).split(":");
  const fix = (x) => x.replace(/([A-Z]+)(\d+)/, "$$$1$$$2");
  return `${fix(a)}:${fix(b || a)}`;
};
const text2 = (t) => `"${t.replace(/"/g, '""')}"`;
const swap = (t) => t.replace(/[.,]/g, (x) => (x === "." ? "," : "."));

// ---------------- gravar
const OPERATORS = {
  gt: "greaterThan",
  gte: "greaterThanOrEqual",
  lt: "lessThan",
  lte: "lessThanOrEqual",
  eq: "equal",
  neq: "notEqual",
};
const wild = (t) => t.replace(/[~*?]/g, "~$&");
const PATTERNS = {
  contains: (t) => `*${t}*`,
  starts: (t) => `${t}*`,
  ends: (t) => `*${t}`,
  is: (t) => t,
};
function conditionXml({ type, a, b }) {
  const one = (operator, val) =>
    `<customFilter${
      operator === "equal" ? "" : ` operator="${operator}"`
    } val="${escape(val)}"/>`;
  const list = (items, and) =>
    `<customFilters${and ? ' and="1"' : ""}>${items.join("")}</customFilters>`;
  if (type === "empty") return '<filters blank="1"/>';
  if (type === "notEmpty") return list([one("notEqual", " ")]);
  if (type === "notContains") return list([one("notEqual", `*${wild(a)}*`)]);
  if (PATTERNS[type]) return list([one("equal", PATTERNS[type](wild(a)))]);
  const [min, max] = a < b ? [a, b] : [b, a];
  if (type === "between")
    return list(
      [one("greaterThanOrEqual", min), one("lessThanOrEqual", max)],
      true
    );
  if (type === "notBetween")
    return list([one("lessThan", min), one("greaterThan", max)]);
  return list([one(OPERATORS[type], a)]);
}
/** Como o Excel escreve o valor na lista do filtro. */
const excelText = (sheet, item, r, c) => {
  if (typeof item.value !== "number") return item.text;
  const fmt = sheet.cells.get(key(r, c))?.s?.fmt;
  return !fmt || fmt === "General" ? String(item.value) : swap(item.text);
};
function filterXml(sheet, valueAt) {
  const { range, columns } = sheet.filter;
  const read = columnReader(sheet, valueAt);
  const body = Object.entries(columns).map(([col, rule]) => {
    const c = Number(col);
    let inner = "";
    if (rule.cond) inner = conditionXml(rule.cond);
    else {
      const wanted = new Set(rule.only);
      const vals = new Set();
      const days = new Set();
      for (let r = range.r1 + 1; r <= range.r2; r++) {
        const item = read(r, c);
        if (item.text === "" || !wanted.delete(item.text)) continue;
        const d = item.date && SSF.parse_date_code(item.value);
        if (d && item.value >= 1)
          days.add(
            `<dateGroupItem year="${d.y}" month="${d.m}" day="${d.d}" dateTimeGrouping="day"/>`
          );
        else
          vals.add(`<filter val="${escape(excelText(sheet, item, r, c))}"/>`);
      }
      inner = `<filters${wanted.has("") ? ' blank="1"' : ""}>${[
        ...vals,
        ...days,
      ].join("")}</filters>`;
    }
    return `<filterColumn colId="${c - range.c1}">${inner}</filterColumn>`;
  });
  return `<autoFilter ref="${rangeAddr(range)}">${body.join("")}</autoFilter>`;
}

const fitsInline = (items) =>
  items.every(({ text }) => !/[,\n]/.test(text) && text === text.trim()) &&
  items.map((i) => i.text).join(",").length <= LIST_MAX;

/** Onde estão as opções de cada regra, e a página extra quando alguma não cabe. */
export function prepareRules(workbook, book) {
  const formulas = new Map();
  const extra = [];
  for (const sheet of book.sheets)
    for (const rule of sheet.rules || []) {
      let formula = null;
      if (rule.source) {
        const from = book.sheets.find((s) => s.id === rule.source.sheetId);
        formula = from && `${quoted(from.name)}!${absolute(rule.source)}`;
      } else if (fitsInline(rule.items))
        formula = text2(rule.items.map((i) => i.text).join(","));
      else {
        const c = extra.push(rule.items) - 1;
        formula = `${quoted(LISTS_SHEET)}!${absolute({
          r1: 0,
          c1: c,
          r2: rule.items.length - 1,
          c2: c,
        })}`;
      }
      formulas.set(rule, formula);
    }
  if (extra.length) {
    const ws = workbook.addWorksheet(LISTS_SHEET, { state: "veryHidden" });
    extra.forEach((items, c) =>
      items.forEach(({ text }, r) => {
        const cell = ws.getCell(r + 1, c + 1);
        cell.value = text;
        cell.numFmt = "@";
      })
    );
  }
  return formulas;
}

/** Etiquetas coloridas como formatação condicional (o Excel também mostra). */
export function addRuleColors(ws, sheet) {
  let priority = 1;
  for (const rule of sheet.rules || []) {
    if (rule.source || rule.style !== "chip") continue;
    ws.addConditionalFormatting({
      ref: rule.ranges.map(rangeAddr).join(" "),
      rules: rule.items.map(({ text, color }) => ({
        type: "cellIs",
        operator: "equal",
        priority: priority++,
        formulae: [text2(text)],
        style: {
          font: {
            color: { argb: `FF${chipText(color).slice(1).toUpperCase()}` },
          },
          fill: {
            type: "pattern",
            pattern: "solid",
            bgColor: {
              argb: `FF${(color || CHIP_GRAY).slice(1, 7).toUpperCase()}`,
            },
          },
        },
      })),
    });
  }
}

function rulesXml(rules, formulas) {
  const list = rules
    .filter((rule) => formulas.get(rule))
    .map((rule) => {
      const help = rule.multiple
        ? [MANY_HELP, rule.help].filter(Boolean).join(" ").slice(0, 255)
        : rule.help;
      return `<dataValidation type="list"${
        rule.strict ? "" : ' errorStyle="warning"'
      } allowBlank="1"${
        // No Excel este atributo, ligado, esconde a seta
        rule.style === "plain" ? ' showDropDown="1"' : ""
      }${help ? ' showInputMessage="1"' : ""} showErrorMessage="1"${
        rule.multiple ? ` promptTitle="${MANY_TITLE}"` : ""
      }${help ? ` prompt="${escape(help)}"` : ""} sqref="${rule.ranges
        .map(rangeAddr)
        .join(" ")}"><formula1>${escape(formulas.get(rule)).replace(
        /&quot;/g,
        '"'
      )}</formula1></dataValidation>`;
    });
  return list.length
    ? `<dataValidations count="${list.length}">${list.join(
        ""
      )}</dataValidations>`
    : "";
}

/** Escreve filtro e menus no arquivo pronto. valueAt(página, linha, coluna). */
export async function addRulesToXlsx(buffer, book, formulas, valueAt) {
  if (!book.sheets.some((s) => s.filter || s.rules)) return buffer;
  const zip = await JSZip.loadAsync(buffer);
  for (const [si, sheet] of book.sheets.entries()) {
    if (!sheet.filter && !sheet.rules) continue;
    const path = `xl/worksheets/sheet${si + 1}.xml`;
    // eslint-disable-next-line no-await-in-loop
    let xml = await zip.file(path).async("string");
    if (sheet.filter)
      xml = xml.replace(/<autoFilter\b[^>]*\/>/, () =>
        filterXml(sheet, (r, c) => valueAt(si, r, c))
      );
    const validations = rulesXml(sheet.rules || [], formulas);
    // A ordem das partes é fixa no formato: antes dos links e da impressão
    if (validations)
      xml = xml.replace(
        /<(hyperlinks|printOptions|pageMargins|pageSetup|headerFooter|rowBreaks|colBreaks|drawing|legacyDrawing|tableParts|extLst)\b|<\/worksheet>/,
        (part) => validations + part
      );
    zip.file(path, xml);
  }
  return zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
}

// ---------------- ler
const flag = (node, name) => /^(1|true)$/.test(attr(node, name) || "");
const FROM_OPERATOR = Object.fromEntries(
  Object.entries(OPERATORS).map(([k, v]) => [v, k])
);
const unwild = (t) => t.replace(/~([~*?])/g, "$1");
function readCondition(node) {
  const parts = all(node, "customFilter").map((n) => ({
    op: attr(n, "operator") || "equal",
    val: n.getAttribute("val") ?? "",
  }));
  const num = (v) =>
    v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null;
  if (parts.length === 2) {
    const [a, b] = parts.map((p) => num(p.val));
    const ops = parts.map((p) => p.op).join();
    if (a == null || b == null) return null;
    if (flag(node, "and") && ops === "greaterThanOrEqual,lessThanOrEqual")
      return { type: "between", a, b };
    if (!flag(node, "and") && ops === "lessThan,greaterThan")
      return { type: "notBetween", a, b };
    return null;
  }
  if (parts.length !== 1) return null;
  const [{ op, val }] = parts;
  if (op === "notEqual" && val.trim() === "") return { type: "notEmpty" };
  const n = num(val);
  if (n != null && FROM_OPERATOR[op]) return { type: FROM_OPERATOR[op], a: n };
  if (op !== "equal" && op !== "notEqual") return null;
  const m = /^(\*?)((?:~[~*?]|[^*?~])+)(\*?)$/.exec(val);
  if (!m) return null;
  const a = unwild(m[2]);
  if (op === "notEqual")
    return m[1] && m[3] ? { type: "notContains", a } : null;
  if (m[1] && m[3]) return { type: "contains", a };
  if (m[1]) return { type: "ends", a };
  return { type: m[3] ? "starts" : "is", a };
}
/** Data guardada por ano, mês, dia… cobre este valor? */
const coversDate = (item, value) => {
  const d = SSF.parse_date_code(value);
  if (!d) return false;
  const parts = [d.y, d.m, d.d, d.H, d.M, Math.floor(d.S)];
  return ["year", "month", "day", "hour", "minute", "second"].every(
    (name, i) => {
      const want = attr(item, name);
      return want == null || Number(want) === parts[i];
    }
  );
};

/**
 * Filtro da página. `sheet` já tem as células; as linhas ocultas do intervalo
 * passam a ser do filtro. Devolve se alguma regra não foi entendida.
 */
function readFilter(xml, sheet, cells) {
  const main = xml.replace(/<customSheetViews[\s\S]*?<\/customSheetViews>/, "");
  const found = /<autoFilter\b[^>]*?(?:\/>|>[\s\S]*?<\/autoFilter>)/.exec(main);
  const node = found && parseXml(found[0]).documentElement;
  const range =
    node && parseRange((attr(node, "ref") || "").replace(/\$/g, ""));
  if (!range || range.r2 >= sheet.rows || range.c2 >= sheet.cols) return false;
  const page = { ...sheet, cells };
  const read = columnReader(page, (r, c) => cells.get(key(r, c))?.v ?? null);
  const columns = {};
  let unknown = false;
  for (const column of all(node, "filterColumn")) {
    const c = range.c1 + Number(attr(column, "colId"));
    const custom = child(column, "customFilters");
    const filters = child(column, "filters");
    if (custom) {
      const cond = readCondition(custom);
      if (cond && isCondition(cond)) columns[c] = { cond };
      else unknown = true;
    } else if (filters) {
      const vals = new Set(
        all(filters, "filter").map((n) => n.getAttribute("val") ?? "")
      );
      const dates = all(filters, "dateGroupItem");
      const blank = flag(filters, "blank");
      if (blank && !vals.size && !dates.length)
        columns[c] = { cond: { type: "empty" } };
      else
        columns[c] = {
          only: columnValues(range, c, read)
            .filter(({ text, value, date }) => {
              if (text === "") return blank;
              if (vals.has(text)) return true;
              if (typeof value !== "number") return false;
              return (
                vals.has(String(value)) ||
                vals.has(swap(text)) ||
                (date && dates.some((d) => coversDate(d, value)))
              );
            })
            .map(({ text }) => text),
        };
    } else if (Array.from(column.childNodes).some((n) => n.nodeType === 1))
      unknown = true;
  }
  const hidden = [];
  if (Object.keys(columns).length)
    for (let r = range.r1 + 1; r <= range.r2; r++)
      if (sheet.rowH[r] === 0) {
        delete sheet.rowH[r];
        const last = hidden[hidden.length - 1];
        if (last && last[1] + 1 === r) last[1] = r;
        else hidden.push([r, r]);
      }
  sheet.filter = { range, columns, hidden };
  return unknown || Boolean(first(node, "sortState"));
}

const clip = (rg, sheet) =>
  rg && rg.r1 < sheet.rows && rg.c1 < sheet.cols
    ? {
        ...rg,
        r2: Math.min(rg.r2, sheet.rows - 1),
        c2: Math.min(rg.c2, sheet.cols - 1),
      }
    : null;

/** Validações da página, tanto as comuns quanto as do Excel 2010 (outra página). */
function readRules(xml, sheet, sheets, lists) {
  const blocks =
    xml.match(
      /<(?:\w+:)?dataValidations\b[\s\S]*?<\/(?:\w+:)?dataValidations>/g
    ) || [];
  const rules = [];
  let unknown = false;
  for (const block of blocks) {
    // Os prefixos foram declarados no começo da página, que não vem junto
    const root = parseXml(
      block.replace(/(<\/?)\w+:/g, "$1").replace(/\s\w+:\w+="[^"]*"/g, "")
    );
    for (const node of all(root, "dataValidation")) {
      const formula = (first(node, "formula1")?.textContent || "").trim();
      const ranges = (
        attr(node, "sqref") ||
        first(node, "sqref")?.textContent ||
        ""
      )
        .trim()
        .split(/\s+/)
        .map((ref) => clip(parseRange(ref), sheet))
        .filter(Boolean);
      if (attr(node, "type") !== "list" || !ranges.length) {
        // "Qualquer valor" não restringe nada
        if ((attr(node, "type") || "none") !== "none") unknown = true;
        continue;
      }
      let texts = null;
      let source = null;
      if (/^".*"$/s.test(formula))
        texts = formula
          .slice(1, -1)
          .replace(/""/g, '"')
          .split(",")
          .map((t) => t.trim());
      else {
        const from = readAddress(formula, sheet.name);
        const target =
          from?.range &&
          sheets.find((s) => s.name.toLowerCase() === from.name.toLowerCase());
        if (from?.name === LISTS_SHEET && lists) texts = lists(from.range);
        else if (target) source = { sheetId: target.id, ...from.range };
      }
      if (!texts && !source) {
        unknown = true;
        continue;
      }
      const multiple = attr(node, "promptTitle") === MANY_TITLE;
      const prompt = attr(node, "prompt") || "";
      rules.push({
        id: `xl${rules.length + 1}`,
        ranges,
        items: [...new Set(texts || [])]
          .filter(Boolean)
          .slice(0, 500)
          .map((text) => ({ text, color: null })),
        source,
        multiple,
        strict:
          attr(node, "errorStyle") !== "warning" &&
          attr(node, "errorStyle") !== "information" &&
          flag(node, "showErrorMessage"),
        style: flag(node, "showDropDown") ? "plain" : "arrow",
        help: multiple ? prompt.replace(MANY_HELP, "").trim() : prompt,
      });
    }
  }
  return { rules, unknown };
}

/** Cores das opções; devolve quantas formatações condicionais não são dos menus. */
function readColors(ws, rules) {
  let others = 0;
  for (const { ref, rules: formats } of ws.conditionalFormattings || []) {
    const at = parseRange(String(ref).split(" ")[0]);
    const rule =
      at &&
      rules.find(
        (r) => !r.source && r.ranges.some((rg) => inRange(rg, at.r1, at.c1))
      );
    for (const format of formats) {
      const m = /^"([\s\S]*)"$/.exec(format.formulae?.[0] ?? "");
      const item =
        rule &&
        m &&
        format.type === "cellIs" &&
        format.operator === "equal" &&
        rule.items.find((i) => i.text === m[1].replace(/""/g, '"'));
      const hex = format.style?.fill?.bgColor?.argb?.slice(-6);
      if (!item || !hex) {
        others += 1;
        continue;
      }
      rule.style = rule.style === "plain" ? "plain" : "chip";
      const color = `#${hex.toLowerCase()}`;
      item.color = color === CHIP_GRAY ? null : color;
    }
  }
  return others;
}

/**
 * Completa as páginas já lidas com filtro e menus suspensos.
 * Devolve o que o editor não consegue manter, em frases prontas.
 */
export function readXlsxRules(workbook, pages, sheets, cellsOf) {
  const listsWs = workbook.getWorksheet(LISTS_SHEET);
  const lists =
    listsWs &&
    (({ r1, r2, c1 }) =>
      Array.from({ length: Math.min(r2 - r1 + 1, 500) }, (_, i) =>
        String(listsWs.getCell(r1 + i + 1, c1 + 1).value ?? "")
      ));
  const lost = { filter: false, rule: false, color: 0 };
  workbook.worksheets.forEach((ws, i) => {
    const xml = pages.find((p) => p.name === ws.name)?.xml || "";
    const sheet = sheets[i];
    if (/<autoFilter\b/.test(xml) && readFilter(xml, sheet, cellsOf(sheet)))
      lost.filter = true;
    const { rules, unknown } = readRules(xml, sheet, sheets, lists);
    if (unknown) lost.rule = true;
    // Sem a leitura da biblioteca não dá para saber de quem são as cores
    lost.color +=
      /<conditionalFormatting[ >]/.test(xml) &&
      !ws.conditionalFormattings?.length
        ? 1
        : readColors(ws, rules);
    if (rules.length) sheet.rules = rules;
  });
  return [
    lost.color > 0 && "Formatação condicional",
    lost.rule && "Validação de dados que não é lista suspensa",
    lost.filter &&
      "Regras de filtro por cor, por data automática ou de classificação",
  ].filter(Boolean);
}
