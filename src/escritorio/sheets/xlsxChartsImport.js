/**
 * Gráficos que já existem no .xlsx → gráficos do editor.
 * O gráfico do editor lê um intervalo só (títulos, categorias e séries lado a lado).
 * Só entra o que cabe nesse formato sem mudar os dados; o resto conta como perda.
 */
import { editRefs } from "./formulas.js";
import { DEFAULT_COL_W, DEFAULT_ROW_H, norm } from "./model.js";
import { chartRanges } from "./xlsxChartsExport.js";
import {
  all,
  attr,
  child,
  first,
  parseXml,
  readRels,
  readText,
} from "./xlsxParts.js";

const EMU = 9525;
const KINDS = {
  barChart: "column",
  lineChart: "line",
  areaChart: "area",
  pieChart: "pie",
  doughnutChart: "doughnut",
  scatterChart: "scatter",
};
const LEGEND = { b: "bottom", t: "top", l: "left", r: "right", tr: "right" };

/** "'Página 1'!$B$2:$B$9" → { sheet, r1, c1, r2, c2 } */
function rangeOf(text) {
  const found = [];
  editRefs(String(text || ""), (ref) => {
    found.push(ref);
    return false;
  });
  const [ref] = found;
  if (found.length !== 1 || !ref.sheet || ref.a.r == null || ref.a.c == null)
    return null;
  const b = ref.b || ref.a;
  return {
    sheet: ref.sheet,
    ...norm({ r1: ref.a.r, c1: ref.a.c, r2: b.r, c2: b.c }),
  };
}
const refIn = (node, name) => {
  const holder = child(node, name);
  return holder
    ? { found: true, rg: rangeOf(first(holder, "f")?.textContent) }
    : null;
};
const textIn = (node) =>
  all(node, "t")
    .concat(all(node, "v"))
    .map((t) => t.textContent)
    .join("")
    .slice(0, 500);
const isOn = (node) => Boolean(node) && attr(node, "val") !== "0";

function colorIn(shape, theme) {
  const fill =
    child(shape, "solidFill") || child(child(shape, "ln"), "solidFill");
  const rgb = attr(first(fill, "srgbClr"), "val");
  if (rgb) return `#${rgb.toLowerCase()}`;
  const accent = /^accent([1-6])$/.exec(attr(first(fill, "schemeClr"), "val"));
  return accent ? `#${theme[Number(accent[1]) + 3].toLowerCase()}` : null;
}

const sameRange = (a, b) =>
  a === b ||
  (a && b && a.r1 === b.r1 && a.c1 === b.c1 && a.r2 === b.r2 && a.c2 === b.c2);

/** Intervalo único que gera exatamente estas séries, ou null. */
function gather(series, draft) {
  const values = series.map((s) => s.val);
  const [head] = values;
  const last = values[values.length - 1];
  const scatter = draft.type === "scatter";
  const cat = series[0].cat;
  const hasHeader = Boolean(series[0].name);
  for (const byRow of scatter ? [false] : [false, true]) {
    const before = cat || scatter ? 1 : 0;
    const top = hasHeader ? 1 : 0;
    const data = byRow
      ? {
          r1: head.r1 - before,
          c1: head.c1 - top,
          r2: last.r2,
          c2: head.c2,
        }
      : {
          r1: head.r1 - top,
          c1: head.c1 - before,
          r2: head.r2,
          c2: last.c2,
        };
    if (Object.values(data).some((v) => v < 0)) continue;
    const chart = {
      ...draft,
      data,
      byRow,
      hasHeader,
      hasCategories: Boolean(cat) || scatter,
    };
    const made = chartRanges(chart);
    if (
      made.length === series.length &&
      made.every(
        (m, i) =>
          sameRange(m.val, series[i].val) &&
          sameRange(m.cat, series[i].cat) &&
          sameRange(m.name, series[i].name)
      )
    )
      return chart;
  }
  return null;
}

function readChart(text, sheetName, theme) {
  const root = parseXml(text);
  const chart = first(root, "chart");
  const plot = child(chart, "plotArea");
  const groups = Array.from(plot?.childNodes || []).filter((n) =>
    /Chart$/.test(n.localName || "")
  );
  if (!groups.length || groups.some((g) => !KINDS[g.localName])) return null;

  const series = [];
  const mainAxis = attr(child(groups[0], "axId"), "val");
  for (const group of groups) {
    let kind = KINDS[group.localName];
    if (attr(child(group, "barDir"), "val") === "bar") kind = "bar";
    for (const ser of Array.from(group.childNodes).filter(
      (n) => n.localName === "ser"
    )) {
      const val = refIn(ser, "val") || refIn(ser, "yVal");
      const cat = refIn(ser, "cat") || refIn(ser, "xVal");
      const tx = refIn(ser, "tx");
      const named = tx && first(child(ser, "tx"), "strRef");
      const refs = [val, cat, named && tx].filter(Boolean);
      if (
        !val ||
        refs.some(
          (r) => !r.rg || r.rg.sheet.toLowerCase() !== sheetName.toLowerCase()
        )
      )
        return null;
      series.push({
        order: Number(attr(child(ser, "order"), "val") || series.length),
        kind,
        val: val.rg,
        cat: cat?.rg || null,
        name: named ? tx.rg : null,
        color: colorIn(child(ser, "spPr"), theme),
        points: Array.from(ser.childNodes).filter((n) => n.localName === "dPt"),
        smooth: isOn(child(ser, "smooth")),
        secondary: attr(child(group, "axId"), "val") !== mainAxis,
      });
    }
  }
  if (!series.length) return null;
  series.sort((a, b) => a.order - b.order);
  const kinds = new Set(series.map((s) => s.kind));
  const secondary = series.flatMap((s, i) => (s.secondary ? [i] : []));
  const mixed = kinds.size > 1 || secondary.length > 0;
  // No combinado o editor desenha colunas, linhas e áreas
  if (mixed && [...kinds].some((k) => !["column", "line", "area"].includes(k)))
    return null;

  const colors = {};
  const pie = kinds.has("pie") || kinds.has("doughnut");
  if (pie) {
    if (series.length > 1) return null;
    for (const point of series[0].points) {
      const color = colorIn(child(point, "spPr"), theme);
      if (color) colors[attr(child(point, "idx"), "val")] = color;
    }
  } else
    series.forEach((s, i) => {
      if (s.color) colors[i] = s.color;
    });

  const axisTitle = (names, skip = 0) => {
    const axes = Array.from(plot.childNodes).filter((n) =>
      names.includes(n.localName)
    );
    return textIn(child(axes[skip], "title"));
  };
  const scatter = kinds.has("scatter");
  const legend = child(chart, "legend");
  const frame = child(
    first(root, "chartSpace") || root.documentElement,
    "spPr"
  );
  const options = {
    type: mixed ? "combo" : series[0].kind,
    title: textIn(child(chart, "title")),
    xTitle: scatter ? axisTitle(["valAx"]) : axisTitle(["catAx", "dateAx"]),
    yTitle: axisTitle(["valAx"], scatter ? 1 : 0),
    y2Title: mixed ? axisTitle(["valAx"], 1) : "",
    legend: Boolean(legend),
    legendPos: LEGEND[attr(child(legend, "legendPos"), "val")] || "right",
    palette: "office",
    colorOverrides: colors,
    showGrid: all(plot, "majorGridlines").length > 0 || pie,
    showValues: groups.some((g) =>
      all(g, "showVal").some((n) => attr(n, "val") === "1")
    ),
    smooth: series.some((s) => s.smooth),
    stacked: groups.some((g) =>
      /tacked$/.test(attr(child(g, "grouping"), "val") || "")
    ),
    comboTypes: mixed
      ? Object.fromEntries(series.map((s, i) => [i, s.kind]))
      : {},
    secondary,
    bg: colorIn(frame, theme) || "#ffffff",
    border:
      colorIn({ childNodes: child(frame, "ln")?.childNodes }, theme) || "",
  };
  return gather(series, options);
}

/** Posição em pixels de um canto { col, colOff, row, rowOff } na página. */
function pointOf(anchor, sheet) {
  const num = (name) => Number(first(anchor, name)?.textContent || 0);
  const sum = (count, sizes, normal) => {
    let px = count * normal;
    for (const [i, size] of Object.entries(sizes || {}))
      if (Number(i) < count) px += size - normal;
    return px;
  };
  return {
    x: sum(num("col"), sheet.colW, DEFAULT_COL_W) + num("colOff") / EMU,
    y: sum(num("row"), sheet.rowH, DEFAULT_ROW_H) + num("rowOff") / EMU,
  };
}
function boxOf(anchor, sheet) {
  const from = child(anchor, "from");
  const start = from ? pointOf(from, sheet) : { x: 0, y: 0 };
  const ext = child(anchor, "ext");
  const to = child(anchor, "to");
  const end = to && pointOf(to, sheet);
  const w = ext ? Number(attr(ext, "cx")) / EMU : (end?.x ?? 0) - start.x;
  const h = ext ? Number(attr(ext, "cy")) / EMU : (end?.y ?? 0) - start.y;
  return {
    x: Math.round(start.x),
    y: Math.round(start.y),
    w: Math.round(Math.min(20_000, Math.max(120, w || 520))),
    h: Math.round(Math.min(20_000, Math.max(80, h || 340))),
  };
}

/** { charts, skipped }: gráficos lidos e quantos ficaram de fora. */
export async function readXlsxCharts(zip, pages, sheets, theme) {
  const charts = [];
  let skipped = 0;
  for (const page of pages) {
    const sheet = sheets.find((s) => s.name === page.name);
    const rels = await readRels(zip, page.path);
    const drawing = [...rels.values()].find((r) => r.type === "drawing");
    if (!drawing?.path) continue;
    const root = parseXml(await readText(zip, drawing.path));
    const parts = await readRels(zip, drawing.path);
    const anchors = Array.from(root.documentElement?.childNodes || []).filter(
      (n) => /Anchor$/.test(n.localName || "")
    );
    for (const anchor of anchors) {
      const nodes = all(anchor, "chart");
      if (!nodes.length) continue;
      const id = Array.from(nodes[0].attributes).find(
        (a) => a.localName === "id"
      )?.value;
      const path = parts.get(id)?.path;
      let chart = null;
      // Dentro de um grupo a posição é relativa ao grupo
      if (sheet && path && nodes.length === 1 && !all(anchor, "grpSp").length)
        try {
          chart = readChart(await readText(zip, path), sheet.name, theme);
        } catch {
          chart = null;
        }
      if (chart)
        charts.push({
          id: `xlc${charts.length + 1}`,
          sheetId: sheet.id,
          ...chart,
          ...boxOf(anchor, sheet),
        });
      else skipped += nodes.length;
    }
  }
  return { charts, skipped };
}
