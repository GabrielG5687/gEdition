/**
 * Gráficos do editor → gráficos de verdade dentro do .xlsx (portado do gEdition Sheets).
 * A biblioteca de planilhas não grava gráficos: as partes entram no ZIP depois.
 */
import JSZip from "jszip";
import { isSecondary, paletteColor, seriesType } from "./charts.js";
import { DEFAULT_COL_W, DEFAULT_ROW_H, colName } from "./model.js";

const NS = "http://schemas.openxmlformats.org";
const C = `${NS}/drawingml/2006/chart`;
const A = `${NS}/drawingml/2006/main`;
const R = `${NS}/officeDocument/2006/relationships`;
const XDR = `${NS}/drawingml/2006/spreadsheetDrawing`;
const REL = `${NS}/package/2006/relationships`;
const TYPE = "application/vnd.openxmlformats-officedocument";
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const EMU = 9525;

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (ch) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      }[ch])
  );
const val = (tag, v) => `<c:${tag} val="${v}"/>`;
const hex = (color, fallback) => {
  const m = /^#([0-9a-f]{6}|[0-9a-f]{3})/i.exec(color || "");
  if (!m) return fallback;
  return (
    m[1].length === 3 ? [...m[1]].map((x) => x + x).join("") : m[1]
  ).toUpperCase();
};
const fillXml = (color) =>
  `<a:solidFill><a:srgbClr val="${hex(color, "4472C4")}"/></a:solidFill>`;

/**
 * Intervalos de cada série: [{ index, name, cat, val }]; name e cat podem ser null.
 * Mesma regra de readChartData: títulos na primeira linha, categorias na primeira coluna
 * (trocados quando as séries estão em linhas); na dispersão a primeira coluna é o eixo X.
 */
export function chartRanges(chart) {
  const d = chart.data;
  if (!d) return [];
  const scatter = chart.type === "scatter";
  const byRow = Boolean(chart.byRow) && !scatter;
  const head = chart.hasHeader !== false ? 1 : 0;
  const cats = scatter || chart.hasCategories !== false ? 1 : 0;
  const cell = (r, c) => ({ r1: r, c1: c, r2: r, c2: c });
  const out = [];
  if (byRow) {
    const c1 = d.c1 + head;
    if (c1 > d.c2) return [];
    for (let r = d.r1 + cats; r <= d.r2; r++)
      out.push({
        index: out.length,
        name: head ? cell(r, d.c1) : null,
        cat: cats ? { r1: d.r1, c1, r2: d.r1, c2: d.c2 } : null,
        val: { r1: r, c1, r2: r, c2: d.c2 },
      });
    return out;
  }
  const r1 = d.r1 + head;
  if (r1 > d.r2) return [];
  for (let c = d.c1 + cats; c <= d.c2; c++)
    out.push({
      index: out.length,
      name: head ? cell(d.r1, c) : null,
      cat: cats ? { r1, c1: d.c1, r2: d.r2, c2: d.c1 } : null,
      val: { r1, c1: c, r2: d.r2, c2: c },
    });
  return out;
}

const refXml = (sheet, rg) => {
  const at = (r, c) => `$${colName(c)}$${r + 1}`;
  const one = rg.r1 === rg.r2 && rg.c1 === rg.c2;
  const text = `'${sheet.name.replace(/'/g, "''")}'!${at(rg.r1, rg.c1)}${
    one ? "" : `:${at(rg.r2, rg.c2)}`
  }`;
  return `<c:f>${esc(text)}</c:f>`;
};
const titleXml = (text) =>
  text
    ? `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr/></a:pPr><a:r><a:rPr lang="pt-BR"/><a:t>${esc(
        text
      )}</a:t></a:r></a:p></c:rich></c:tx>${val("overlay", 0)}</c:title>`
    : "";

function seriesXml(s, kind, chart, sheet) {
  const line = kind === "line";
  const scatter = kind === "scatter";
  const pie = kind === "pie" || kind === "doughnut";
  const color = paletteColor(chart, s.index);
  let shape = fillXml(color);
  if (line) shape = `<a:ln w="28575" cap="rnd">${shape}<a:round/></a:ln>`;
  if (scatter) shape = `<a:ln w="19050"><a:noFill/></a:ln>`;
  const points = pie
    ? Array.from(
        {
          length: Math.min(
            200,
            Math.max(s.val.r2 - s.val.r1, s.val.c2 - s.val.c1) + 1
          ),
        },
        (_, i) =>
          `<c:dPt>${val("idx", i)}${val("bubble3D", 0)}<c:spPr>${fillXml(
            paletteColor(chart, i)
          )}</c:spPr></c:dPt>`
      ).join("")
    : "";
  const marker = scatter
    ? `<c:marker>${val("symbol", "circle")}${val("size", 7)}<c:spPr>${fillXml(
        color
      )}</c:spPr></c:marker>`
    : "";
  const labels = chart.showValues
    ? `<c:dLbls>${val("showLegendKey", 0)}${val("showVal", 1)}${val(
        "showCatName",
        0
      )}${val("showSerName", 0)}${val("showPercent", 0)}${val(
        "showBubbleSize",
        0
      )}</c:dLbls>`
    : "";
  const tx = s.name
    ? `<c:tx><c:strRef>${refXml(sheet, s.name)}</c:strRef></c:tx>`
    : `<c:tx><c:v>Série ${s.index + 1}</c:v></c:tx>`;
  let cat = "";
  if (s.cat)
    cat = scatter
      ? `<c:xVal><c:numRef>${refXml(sheet, s.cat)}</c:numRef></c:xVal>`
      : `<c:cat><c:strRef>${refXml(sheet, s.cat)}</c:strRef></c:cat>`;
  const tag = scatter ? "yVal" : "val";
  return [
    "<c:ser>",
    val("idx", s.index),
    val("order", s.index),
    tx,
    pie ? "" : `<c:spPr>${shape}</c:spPr>`,
    kind === "column" || kind === "bar" ? val("invertIfNegative", 0) : "",
    line ? `<c:marker>${val("symbol", "none")}</c:marker>` : marker,
    points,
    labels,
    cat,
    `<c:${tag}><c:numRef>${refXml(sheet, s.val)}</c:numRef></c:${tag}>`,
    line || scatter ? val("smooth", chart.smooth ? 1 : 0) : "",
    "</c:ser>",
  ].join("");
}

function groupXml({ kind, series, secondary }, chart, sheet) {
  const list = series.map((s) => seriesXml(s, kind, chart, sheet)).join("");
  const ids = (secondary ? [102, 103] : [100, 101])
    .map((id) => val("axId", id))
    .join("");
  const stacked = chart.stacked ? "stacked" : null;
  const vary = (on) => val("varyColors", on);
  switch (kind) {
    case "pie":
      return `<c:pieChart>${vary(1)}${list}${val(
        "firstSliceAng",
        0
      )}</c:pieChart>`;
    case "doughnut":
      return `<c:doughnutChart>${vary(1)}${list}${val("firstSliceAng", 0)}${val(
        "holeSize",
        55
      )}</c:doughnutChart>`;
    case "scatter":
      return `<c:scatterChart>${val("scatterStyle", "lineMarker")}${vary(
        0
      )}${list}${ids}</c:scatterChart>`;
    case "line":
      return `<c:lineChart>${val("grouping", stacked || "standard")}${vary(
        0
      )}${list}${val("marker", 1)}${ids}</c:lineChart>`;
    case "area":
      return `<c:areaChart>${val("grouping", stacked || "standard")}${vary(
        0
      )}${list}${ids}</c:areaChart>`;
    default:
      return `<c:barChart>${val("barDir", kind === "bar" ? "bar" : "col")}${val(
        "grouping",
        stacked || "clustered"
      )}${vary(0)}${list}${val("gapWidth", 80)}${
        stacked ? val("overlap", 100) : ""
      }${ids}</c:barChart>`;
  }
}

function axisXml({ tag, id, cross, pos, title, grid, hidden, crosses }) {
  const isCat = tag === "catAx";
  return [
    `<c:${tag}>`,
    val("axId", id),
    `<c:scaling>${val("orientation", "minMax")}</c:scaling>`,
    val("delete", hidden ? 1 : 0),
    val("axPos", pos),
    grid ? "<c:majorGridlines/>" : "",
    titleXml(title),
    '<c:numFmt formatCode="General" sourceLinked="1"/>',
    val("majorTickMark", "out"),
    val("minorTickMark", "none"),
    val("tickLblPos", "nextTo"),
    val("crossAx", cross),
    val("crosses", crosses || "autoZero"),
    isCat
      ? val("auto", 1) + val("lblAlgn", "ctr") + val("lblOffset", 100)
      : val("crossBetween", "between"),
    `</c:${tag}>`,
  ].join("");
}
function axesXml(chart, groups) {
  if (chart.type === "pie" || chart.type === "doughnut") return "";
  const grid = chart.showGrid !== false;
  const flat = chart.type === "bar";
  const scatter = chart.type === "scatter";
  const main =
    axisXml({
      tag: scatter ? "valAx" : "catAx",
      id: 100,
      cross: 101,
      pos: flat ? "l" : "b",
      title: chart.xTitle,
      grid: scatter && grid,
    }) +
    axisXml({
      tag: "valAx",
      id: 101,
      cross: 100,
      pos: flat ? "b" : "l",
      title: chart.yTitle,
      grid,
    });
  if (!groups.some((g) => g.secondary)) return main;
  return (
    main +
    axisXml({
      tag: "valAx",
      id: 103,
      cross: 102,
      pos: "r",
      title: chart.y2Title,
      crosses: "max",
    }) +
    axisXml({ tag: "catAx", id: 102, cross: 103, pos: "b", hidden: true })
  );
}

function chartXml(chart, sheet) {
  let series = chartRanges(chart);
  const pie = chart.type === "pie" || chart.type === "doughnut";
  if (pie) series = series.slice(0, 1);
  if (!series.length) return null;
  const groups = [];
  for (const s of series) {
    const kind = pie ? chart.type : seriesType(chart, s.index);
    const secondary = isSecondary(chart, s.index);
    let group = groups.find(
      (g) => g.kind === kind && g.secondary === secondary
    );
    if (!group) groups.push((group = { kind, secondary, series: [] }));
    group.series.push(s);
  }
  // O primeiro grupo é o do eixo principal
  groups.sort((a, b) => a.secondary - b.secondary);
  if (groups[0].secondary) groups.forEach((g) => (g.secondary = false));
  const legend =
    chart.legend === false
      ? ""
      : `<c:legend>${val(
          "legendPos",
          { top: "t", left: "l", right: "r" }[chart.legendPos] || "b"
        )}${val("overlay", 0)}</c:legend>`;
  const border = hex(chart.border, null);
  return `${HEAD}<c:chartSpace xmlns:c="${C}" xmlns:a="${A}" xmlns:r="${R}">${val(
    "roundedCorners",
    0
  )}<c:chart>${titleXml(chart.title)}${val(
    "autoTitleDeleted",
    chart.title ? 0 : 1
  )}<c:plotArea><c:layout/>${groups
    .map((g) => groupXml(g, chart, sheet))
    .join("")}${axesXml(chart, groups)}</c:plotArea>${legend}${val(
    "plotVisOnly",
    1
  )}</c:chart><c:spPr>${fillXml(
    hex(chart.bg, null) ? chart.bg : "#ffffff"
  )}<a:ln>${
    border ? fillXml(chart.border) : "<a:noFill/>"
  }</a:ln></c:spPr></c:chartSpace>`;
}

function anchorXml(chart, sheet, i) {
  const place = (px, sizes, normal, max) => {
    let left = Math.max(0, px);
    let at = 0;
    while (at < max && left >= (sizes[at] ?? normal)) {
      left -= sizes[at] ?? normal;
      at += 1;
    }
    return [at, Math.round(left * EMU)];
  };
  const [col, colOff] = place(chart.x, sheet.colW, DEFAULT_COL_W, 16_383);
  const [row, rowOff] = place(chart.y, sheet.rowH, DEFAULT_ROW_H, 1_048_575);
  const size = `cx="${Math.round(chart.w * EMU)}" cy="${Math.round(
    chart.h * EMU
  )}"`;
  return `<xdr:oneCellAnchor><xdr:from><xdr:col>${col}</xdr:col><xdr:colOff>${colOff}</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>${rowOff}</xdr:rowOff></xdr:from><xdr:ext ${size}/><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${
    i + 2
  }" name="Gráfico ${
    i + 1
  }"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${C}"><c:chart xmlns:c="${C}" r:id="rId${
    i + 1
  }"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>`;
}

const relXml = (id, type, target) =>
  `<Relationship Id="${id}" Type="${R}/${type}" Target="${target}"/>`;
const relsXml = (items) =>
  `${HEAD}<Relationships xmlns="${REL}">${items}</Relationships>`;

/** buffer: .xlsx pronto, com as páginas de `book` na mesma ordem. */
export async function addChartsToXlsx(buffer, book) {
  if (!book.charts.length) return buffer;
  const zip = await JSZip.loadAsync(buffer);
  const types = [];
  let count = 0;
  for (let si = 0; si < book.sheets.length; si++) {
    const sheet = book.sheets[si];
    const drawn = book.charts
      .filter((c) => c.sheetId === sheet.id)
      .map((chart) => ({ chart, xml: chartXml(chart, sheet) }))
      .filter(({ xml }) => xml);
    if (!drawn.length) continue;
    const drawing = `drawing${si + 1}.xml`;
    const rels = drawn.map(({ xml }, i) => {
      count += 1;
      zip.file(`xl/charts/chart${count}.xml`, xml);
      types.push([`/xl/charts/chart${count}.xml`, "drawingml.chart"]);
      return relXml(`rId${i + 1}`, "chart", `../charts/chart${count}.xml`);
    });
    const anchors = drawn.map(({ chart }, i) => anchorXml(chart, sheet, i));
    zip.file(
      `xl/drawings/${drawing}`,
      `${HEAD}<xdr:wsDr xmlns:xdr="${XDR}" xmlns:a="${A}" xmlns:r="${R}">${anchors.join(
        ""
      )}</xdr:wsDr>`
    );
    zip.file(`xl/drawings/_rels/${drawing}.rels`, relsXml(rels.join("")));
    types.push([`/xl/drawings/${drawing}`, "drawing"]);

    const page = `xl/worksheets/sheet${si + 1}.xml`;
    const pageRels = `xl/worksheets/_rels/sheet${si + 1}.xml.rels`;
    const old = (await zip.file(pageRels)?.async("string")) || relsXml("");
    zip.file(
      pageRels,
      old
        .replace(
          /<Relationships([^>]*)\/>/,
          "<Relationships$1></Relationships>"
        )
        .replace(
          "</Relationships>",
          `${relXml(
            "rIdGraficos",
            "drawing",
            `../drawings/${drawing}`
          )}</Relationships>`
        )
    );
    const xml = await zip.file(page).async("string");
    zip.file(
      page,
      xml.replace(
        "</worksheet>",
        `<drawing xmlns:r="${R}" r:id="rIdGraficos"/></worksheet>`
      )
    );
  }
  const ct = await zip.file("[Content_Types].xml").async("string");
  zip.file(
    "[Content_Types].xml",
    ct.replace(
      "</Types>",
      `${types
        .map(
          ([part, kind]) =>
            `<Override PartName="${part}" ContentType="${TYPE}.${kind}+xml"/>`
        )
        .join("")}</Types>`
    )
  );
  return zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
}
