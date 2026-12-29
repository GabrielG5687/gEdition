import { filteredRows } from "./sheetsHiddenRows.logic.js";
import { uid, key } from "./model.js";
import { Err } from "./formulas.js";

export const CHART_TYPES = [
  ["column", "Colunas"],
  ["bar", "Barras"],
  ["line", "Linhas"],
  ["area", "Área"],
  ["pie", "Pizza"],
  ["doughnut", "Rosca"],
  ["scatter", "Dispersão"],
  ["combo", "Combinado"],
];

export const PALETTES = {
  google: [
    "#4285f4",
    "#ea4335",
    "#fbbc04",
    "#34a853",
    "#a142f4",
    "#24c1e0",
    "#f97b22",
    "#5f6368",
  ],
  office: [
    "#4472c4",
    "#ed7d31",
    "#a5a5a5",
    "#ffc000",
    "#5b9bd5",
    "#70ad47",
    "#264478",
    "#9e480e",
  ],
  pastel: [
    "#9fc5e8",
    "#f4cccc",
    "#ffe599",
    "#b6d7a8",
    "#d9d2e9",
    "#cfe2f3",
    "#f9cb9c",
    "#d5a6bd",
  ],
  vivid: [
    "#e06666",
    "#f1c232",
    "#6aa84f",
    "#3c78d8",
    "#8e7cc3",
    "#e69138",
    "#45818e",
    "#c27ba0",
  ],
  mono: [
    "#202124",
    "#5f6368",
    "#80868b",
    "#9aa0a6",
    "#bdc1c6",
    "#dadce0",
    "#3c4043",
    "#70757a",
  ],
};
export const PALETTE_LABELS = {
  google: "Padrão",
  office: "Office",
  pastel: "Pastel",
  vivid: "Vivo",
  mono: "Cinza",
};

export const LEGEND_POS = [
  ["bottom", "Inferior"],
  ["top", "Superior"],
  ["right", "Direita"],
  ["left", "Esquerda"],
  ["none", "Sem legenda"],
];

export function newChart(sheetId, type = "column", data = null, extra = {}) {
  return {
    id: uid("ch"),
    sheetId,
    type,
    title: "",
    legend: true,
    legendPos: "bottom",
    xTitle: "",
    yTitle: "",
    y2Title: "",
    data,
    hasHeader: true,
    hasCategories: true,
    byRow: false,
    palette: "google",
    colorOverrides: {},
    showGrid: true,
    showValues: false,
    smooth: false,
    stacked: false,
    comboTypes: {},
    secondary: [],
    bg: "#ffffff",
    border: "#dadce0",
    x: 80,
    y: 60,
    w: 520,
    h: 340,
    ...extra,
  };
}

const HEX_COLOR = /^#[0-9a-f]{3,8}$/i;
export const paletteColor = (chart, i) => {
  const p = PALETTES[chart.palette] || PALETTES.google;
  const own = chart.colorOverrides?.[i];
  // A cor entra direto no SVG: só aceita hexadecimal.
  return HEX_COLOR.test(own || "") ? own : p[i % p.length];
};

const num = (v) => {
  if (v == null || v === "") return null;
  if (typeof v === "number") return isFinite(v) ? v : null;
  if (v instanceof Err) return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  const s = String(v)
    .trim()
    .replace(/\s/g, "")
    .replace(/\./g, "")
    .replace(",", ".");
  const n = Number(s);
  return isFinite(n) ? n : null;
};

export function readChartData(chart, sheet, si, engine) {
  const d = chart.data;
  if (!d || !sheet) return { categories: [], series: [], xValues: [] };
  const scatter = chart.type === "scatter";
  const rows = d.r2 - d.r1 + 1;
  const cols = d.c2 - d.c1 + 1;
  const hasHeader = chart.hasHeader !== false;
  const hasCategories = chart.hasCategories !== false;
  const byRow = !!chart.byRow && !scatter;
  const val = (r, c) => {
    const cell = sheet.cells.get(key(r, c));
    if (!cell) return engine.value(si, r, c);
    return cell.f != null ? engine.value(si, r, c) : cell.v;
  };
  const text = (v, fallback) => {
    if (v == null || v === "") return fallback;
    if (v instanceof Err) return v.code;
    return String(v);
  };
  const series = [];
  let categories = [];
  let xValues = [];
  // Linha que o filtro escondeu fica fora do gráfico
  const hidden = filteredRows(sheet);
  const shows = (r) => !hidden?.has(r);

  if (byRow) {
    // hasHeader: primeira coluna = nomes das séries; hasCategories: primeira linha = categorias
    const c0 = hasHeader ? d.c1 + 1 : d.c1;
    const r0 = hasCategories ? d.r1 + 1 : d.r1;
    for (let c = c0; c <= d.c2; c++)
      categories.push(
        hasCategories
          ? text(val(d.r1, c), String(c - c0 + 1))
          : String(c - c0 + 1)
      );
    if (!categories.length)
      categories = Array.from({ length: cols }, (_, i) => String(i + 1));
    let idx = 0;
    for (let r = r0; r <= d.r2; r++) {
      if (!shows(r)) continue;
      const name = hasHeader
        ? text(val(r, d.c1), `Série ${idx + 1}`)
        : `Série ${idx + 1}`;
      const values = [];
      for (let c = c0; c <= d.c2; c++) values.push(num(val(r, c)));
      series.push({ name, values, index: idx++ });
    }
  } else {
    // hasHeader: primeira linha = nomes das séries; hasCategories: primeira coluna = categorias
    const r0 = hasHeader ? d.r1 + 1 : d.r1;
    const c0 = hasCategories ? d.c1 + 1 : d.c1;
    const firstDataCol = d.c1; // na dispersão, a primeira coluna é o eixo X
    const lines = [];
    for (let r = r0; r <= d.r2; r++) if (shows(r)) lines.push(r);
    lines.forEach((r, i) =>
      categories.push(
        hasCategories ? text(val(r, d.c1), String(i + 1)) : String(i + 1)
      )
    );
    if (!categories.length)
      categories = Array.from({ length: rows }, (_, i) => String(i + 1));
    if (scatter && firstDataCol <= d.c2) {
      for (const r of lines) xValues.push(num(val(r, firstDataCol)));
    }
    let idx = 0;
    for (let c = scatter ? firstDataCol + 1 : c0; c <= d.c2; c++) {
      const name = hasHeader
        ? text(val(d.r1, c), `Série ${idx + 1}`)
        : `Série ${idx + 1}`;
      const values = lines.map((r) => num(val(r, c)));
      series.push({ name, values, index: idx++ });
    }
  }
  if (scatter && !xValues.length) xValues = categories.map(num);
  return { categories, series, xValues };
}

export function seriesType(chart, i) {
  if (chart.type === "combo")
    return chart.comboTypes?.[i] || (i % 2 === 0 ? "column" : "line");
  if (chart.type === "bar") return "bar";
  if (chart.type === "line") return "line";
  if (chart.type === "area") return "area";
  if (chart.type === "scatter") return "scatter";
  return "column";
}

export function isSecondary(chart, i) {
  if (chart.type !== "combo") return false;
  return Array.isArray(chart.secondary)
    ? chart.secondary.includes(i)
    : i % 2 === 1;
}

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
const fmtNum = (v) => {
  const a = Math.abs(v);
  if (a >= 1e9)
    return `${Number((v / 1e9).toPrecision(3)).toLocaleString("pt-BR")} bi`;
  if (a >= 1e6)
    return `${Number((v / 1e6).toPrecision(3)).toLocaleString("pt-BR")} mi`;
  if (a >= 1e4)
    return `${Number((v / 1e3).toPrecision(3)).toLocaleString("pt-BR")} mil`;
  return Number(v.toPrecision(12)).toLocaleString("pt-BR", {
    maximumFractionDigits: 2,
  });
};

function niceScale(min, max, ticks = 5) {
  if (min === max) {
    min = min === 0 ? 0 : Math.min(0, min);
    max = max === 0 ? 1 : Math.max(0, max);
  }
  const raw = (max - min) / ticks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || 10 * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const vals = [];
  for (let v = lo; v <= hi + step * 0.001; v += step)
    vals.push(Number(v.toPrecision(12)));
  return { lo, hi, step, vals };
}

function smoothPath(pts) {
  if (pts.length < 2) return "";
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2[0]} ${p2[1]}`;
  }
  return d;
}

function arcPath(cx, cy, ro, ri, a0, a1) {
  const pt = (r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = pt(ro, a0);
  const [x1, y1] = pt(ro, a1);
  if (ri <= 0)
    return `M ${cx} ${cy} L ${x0} ${y0} A ${ro} ${ro} 0 ${large} 1 ${x1} ${y1} Z`;
  const [x2, y2] = pt(ri, a1);
  const [x3, y3] = pt(ri, a0);
  return `M ${x0} ${y0} A ${ro} ${ro} 0 ${large} 1 ${x1} ${y1} L ${x2} ${y2} A ${ri} ${ri} 0 ${large} 0 ${x3} ${y3} Z`;
}

export function chartSvg(
  chart,
  data,
  width = chart.w || 520,
  height = chart.h || 340
) {
  const W = Math.max(120, Math.round(width));
  const H = Math.max(100, Math.round(height));
  const fs = 11;
  const font = "'Segoe UI', Roboto, Arial, sans-serif";
  const parts = [];
  const add = (s) => parts.push(s);
  const text = (x, y, s, opt = {}) =>
    add(
      `<text x="${x}" y="${y}" font-family="${font}" font-size="${
        opt.size || fs
      }" fill="${opt.fill || "#444746"}" text-anchor="${
        opt.anchor || "start"
      }"${opt.weight ? ` font-weight="${opt.weight}"` : ""}${
        opt.rotate ? ` transform="rotate(${opt.rotate} ${x} ${y})"` : ""
      }>${esc(s)}</text>`
    );
  const bg = chart.bg || "#ffffff";
  add(`<rect x="0" y="0" width="${W}" height="${H}" fill="${esc(bg)}"/>`);
  if (chart.border)
    add(
      `<rect x="0.5" y="0.5" width="${W - 1}" height="${
        H - 1
      }" fill="none" stroke="${esc(chart.border)}"/>`
    );

  const title = chart.title || "";
  const legendPos =
    chart.legend === false ? "none" : chart.legendPos || "bottom";
  const hasLegend = legendPos !== "none";
  let top = title ? 30 : 10;
  let bottom = H - 12;
  let left = 12;
  let right = W - 12;
  if (chart.xTitle) bottom -= 20;
  if (chart.yTitle) left += 20;
  if (chart.y2Title && (chart.type === "combo" || chart.type === "line"))
    right -= 20;
  const legendSize = hasLegend
    ? legendPos === "bottom" || legendPos === "top"
      ? 26
      : 110
    : 0;
  if (legendPos === "top") top += legendSize;
  if (legendPos === "bottom") bottom -= legendSize;
  if (legendPos === "left") left += legendSize;
  if (legendPos === "right") right -= legendSize;

  const cats = data.categories || [];
  const ser = (data.series || []).filter((s) => s.values && s.values.length);
  if (title)
    text(W / 2, 19, title, {
      anchor: "middle",
      size: 14,
      weight: 600,
      fill: "#202124",
    });
  if (!ser.length || !cats.length) {
    text(W / 2, H / 2, "Selecione dados com cabeçalho para criar o gráfico", {
      anchor: "middle",
      fill: "#80868b",
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join(
      ""
    )}</svg>`;
  }

  // ---------------- pizza / rosca
  if (chart.type === "pie" || chart.type === "doughnut") {
    const vals = ser[0].values
      .map((v, i) => ({ v: v ?? 0, label: cats[i] || `Item ${i + 1}` }))
      .filter((x) => x.v > 0);
    const total = vals.reduce((a, x) => a + x.v, 0);
    const cx = (left + right) / 2;
    const cy = (top + bottom) / 2;
    const r = Math.max(
      20,
      Math.min((right - left) / 2, (bottom - top) / 2) - 6
    );
    const ri = chart.type === "doughnut" ? r * 0.56 : 0;
    let a = -Math.PI / 2;
    vals.forEach((x, i) => {
      let span = total > 0 ? (x.v / total) * Math.PI * 2 : 0;
      if (span > Math.PI * 2 - 1e-4) span = Math.PI - 1e-4;
      add(
        `<path d="${arcPath(cx, cy, r, ri, a, a + span)}" fill="${paletteColor(
          chart,
          i
        )}" stroke="#fff" stroke-width="1.5"/>`
      );
      if (chart.showValues && span > 0.35) {
        const mid = a + span / 2;
        const lr = ri ? (r + ri) / 2 : r * 0.68;
        const pct = total ? Math.round((x.v / total) * 100) : 0;
        text(cx + lr * Math.cos(mid), cy + lr * Math.sin(mid) + 4, `${pct}%`, {
          anchor: "middle",
          size: 10,
          weight: 600,
          fill: "#fff",
        });
      }
      a += span;
    });
    if (chart.type === "doughnut" && !chart.showValues) {
      text(cx, cy - 2, fmtNum(total), {
        anchor: "middle",
        size: 15,
        weight: 600,
        fill: "#202124",
      });
      text(cx, cy + 14, "Total", {
        anchor: "middle",
        size: 10,
        fill: "#80868b",
      });
    }
    if (hasLegend) {
      const lx =
        legendPos === "right"
          ? right - 105
          : legendPos === "left"
          ? left
          : left + 8;
      const ly =
        legendPos === "right" || legendPos === "left"
          ? top + 8
          : legendPos === "top"
          ? 32
          : H - 12;
      const step =
        legendPos === "bottom" || legendPos === "top"
          ? Math.min(90, (right - left) / Math.max(1, Math.min(vals.length, 8)))
          : 20;
      vals.forEach((x, i) => {
        const px =
          legendPos === "bottom" || legendPos === "top"
            ? lx +
              (i %
                Math.max(1, Math.floor((right - left) / Math.max(70, step)))) *
                Math.max(70, step)
            : lx;
        const py =
          legendPos === "bottom" || legendPos === "top"
            ? ly +
              Math.floor(
                i / Math.max(1, Math.floor((right - left) / Math.max(70, step)))
              ) *
                16
            : ly + i * 18;
        if (py > H - 4) return;
        add(
          `<rect x="${px}" y="${
            py - 9
          }" width="10" height="10" rx="2" fill="${paletteColor(chart, i)}"/>`
        );
        const lbl = x.label.length > 18 ? `${x.label.slice(0, 17)}…` : x.label;
        text(px + 14, py, lbl, { size: 10 });
      });
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join(
      ""
    )}</svg>`;
  }

  const scatter = chart.type === "scatter";
  const bar = chart.type === "bar";
  let plot = {
    x: left + (scatter ? 46 : 8),
    y: top + 8,
    w: Math.max(20, right - left - (scatter ? 56 : 16)),
    h: Math.max(20, bottom - top - 26),
  };
  if (cats.length > 12 && !scatter) {
    // Rótulos longos no eixo de categorias: mais margem
  }
  const allVals = [];
  const secVals = [];
  ser.forEach((s) => {
    const target = isSecondary(chart, s.index) ? secVals : allVals;
    s.values.forEach((v) => {
      if (v != null) target.push(v);
    });
  });
  let ySc = niceScale(
    allVals.length ? Math.min(...allVals, 0) : 0,
    allVals.length ? Math.max(...allVals, 0) : 1
  );
  if (allVals.length && Math.min(...allVals) > 0 && !chart.stacked)
    ySc = niceScale(0, Math.max(...allVals));
  let y2Sc = null;
  if (secVals.length)
    y2Sc = niceScale(Math.min(...secVals, 0), Math.max(...secVals, 0));
  if (
    chart.stacked &&
    (chart.type === "column" || chart.type === "bar" || chart.type === "area")
  ) {
    const sums = cats.map((_, i) =>
      ser.reduce((a, s) => a + (s.values[i] || 0), 0)
    );
    ySc = niceScale(0, sums.length ? Math.max(...sums, 0) : 1);
  }
  const scaleY = (v, sc = ySc) =>
    bar
      ? plot.x + ((v - sc.lo) / (sc.hi - sc.lo)) * plot.w
      : plot.y + plot.h - ((v - sc.lo) / (sc.hi - sc.lo)) * plot.h;
  const axisColor = "#dadce0";

  if (chart.showGrid !== false) {
    ySc.vals.forEach((v) => {
      const p = scaleY(v);
      if (bar)
        add(
          `<line x1="${p}" y1="${plot.y}" x2="${p}" y2="${
            plot.y + plot.h
          }" stroke="${axisColor}" stroke-width="1"/>`
        );
      else
        add(
          `<line x1="${plot.x}" y1="${p}" x2="${
            plot.x + plot.w
          }" y2="${p}" stroke="${axisColor}" stroke-width="1"/>`
        );
    });
  }
  add(
    `<line x1="${plot.x}" y1="${plot.y}" x2="${plot.x}" y2="${
      plot.y + plot.h
    }" stroke="#9aa0a6"/>`
  );
  add(
    `<line x1="${plot.x}" y1="${plot.y + plot.h}" x2="${plot.x + plot.w}" y2="${
      plot.y + plot.h
    }" stroke="#9aa0a6"/>`
  );
  if (y2Sc) {
    add(
      `<line x1="${plot.x + plot.w}" y1="${plot.y}" x2="${
        plot.x + plot.w
      }" y2="${plot.y + plot.h}" stroke="#9aa0a6"/>`
    );
    y2Sc.vals.forEach((v) =>
      text(plot.x + plot.w + 5, scaleY(v, y2Sc) + 3, fmtNum(v), {
        size: 9,
        fill: "#80868b",
      })
    );
  }
  ySc.vals.forEach((v) => {
    const p = scaleY(v);
    if (bar)
      text(p, plot.y + plot.h + 15, fmtNum(v), {
        anchor: "middle",
        size: 9,
        fill: "#80868b",
      });
    else
      text(plot.x - 6, p + 3, fmtNum(v), {
        anchor: "end",
        size: 9,
        fill: "#80868b",
      });
  });

  const catAt = (i) => {
    const n = cats.length;
    if (scatter) return plot.x + plot.w / 2;
    return bar
      ? plot.y + ((i + 0.5) / n) * plot.h
      : plot.x + ((i + 0.5) / n) * plot.w;
  };

  if (!scatter) {
    const maxLabels = Math.max(2, Math.floor((bar ? plot.h : plot.w) / 42));
    const skip = Math.ceil(cats.length / maxLabels);
    cats.forEach((c, i) => {
      if (i % skip !== 0) return;
      const p = catAt(i);
      const lbl = c.length > 12 ? `${c.slice(0, 11)}…` : c;
      if (bar)
        text(plot.x - 6, p + 3, lbl, {
          anchor: "end",
          size: 9,
          fill: "#444746",
        });
      else
        text(p, plot.y + plot.h + 15, lbl, {
          anchor: "middle",
          size: 9,
          fill: "#444746",
        });
    });
  } else {
    const xVals = (data.xValues || []).filter((v) => v != null);
    if (xVals.length) {
      const xs = niceScale(Math.min(...xVals), Math.max(...xVals));
      const sx = (v) => plot.x + ((v - xs.lo) / (xs.hi - xs.lo || 1)) * plot.w;
      xs.vals.forEach((v) =>
        text(sx(v), plot.y + plot.h + 15, fmtNum(v), {
          anchor: "middle",
          size: 9,
          fill: "#80868b",
        })
      );
    }
  }

  // ---------------- séries
  const cum = cats.map(() => 0);
  ser.forEach((s) => {
    const color = paletteColor(chart, s.index);
    const sc = isSecondary(chart, s.index) && y2Sc ? y2Sc : ySc;
    const t = seriesType(chart, s.index);
    if (t === "column" || t === "bar") {
      const w = Math.max(
        2,
        (bar ? plot.h : plot.w) /
          cats.length /
          (chart.stacked ? 1 : Math.max(1, ser.length)) -
          2
      );
      cats.forEach((_, i) => {
        const v = s.values[i];
        if (v == null) return;
        const c0 = chart.stacked ? cum[i] : 0;
        const c1 = chart.stacked ? cum[i] + (v > 0 ? v : 0) : v;
        if (chart.stacked) cum[i] += v > 0 ? v : 0;
        const p0 = scaleY(Math.max(0, c0), sc);
        const p1 = scaleY(c1, sc);
        const start = chart.stacked
          ? Math.min(p0, p1)
          : Math.min(scaleY(0, sc), p1);
        const len = Math.abs(p1 - (chart.stacked ? p0 : scaleY(0, sc)));
        const x = bar
          ? start
          : catAt(i) - w / 2 + (chart.stacked ? 0 : s.index * w);
        const y = bar
          ? catAt(i) - w / 2 + (chart.stacked ? 0 : s.index * w)
          : start;
        add(
          `<rect x="${bar ? x : x}" y="${y}" width="${bar ? len : w}" height="${
            bar ? w : len
          }" fill="${color}" rx="1"/>`
        );
        if (chart.showValues) {
          text(
            bar ? x + len + 4 : x + w / 2,
            bar ? y + w / 2 + 3 : y - 4,
            fmtNum(v),
            { anchor: bar ? "start" : "middle", size: 9, fill: "#444746" }
          );
        }
      });
    } else if (t === "line" || t === "area") {
      const pts = [];
      s.values.forEach((v, i) => {
        if (v != null) pts.push([catAt(i), scaleY(v, sc)]);
      });
      if (pts.length) {
        const base = scaleY(sc.lo, sc);
        const d = chart.smooth
          ? smoothPath(pts)
          : `M ${pts.map((p) => p.join(" ")).join(" L ")}`;
        if (t === "area")
          add(
            `<path d="${d} L ${pts[pts.length - 1][0]} ${base} L ${
              pts[0][0]
            } ${base} Z" fill="${color}" fill-opacity="0.28"/>`
          );
        add(
          `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`
        );
        pts.forEach(([x, y]) =>
          add(
            `<circle cx="${x}" cy="${y}" r="2.8" fill="${color}" stroke="#fff" stroke-width="1"/>`
          )
        );
        if (chart.showValues)
          pts.forEach(([x, y], i) =>
            text(x, y - 7, fmtNum(s.values.filter((v) => v != null)[i]), {
              anchor: "middle",
              size: 9,
            })
          );
      }
    } else if (t === "scatter") {
      const xVals = data.xValues || [];
      const validX = xVals.filter((n) => n != null);
      const xSc = niceScale(
        validX.length ? Math.min(...validX) : 0,
        validX.length ? Math.max(...validX) : 1
      );
      s.values.forEach((v, i) => {
        const xv = xVals[i] ?? s.values[i];
        if (v == null || xv == null) return;
        const px = plot.x + ((xv - xSc.lo) / (xSc.hi - xSc.lo || 1)) * plot.w;
        const py = scaleY(v, sc);
        add(
          `<circle cx="${px}" cy="${py}" r="4" fill="${color}" fill-opacity="0.85" stroke="#fff" stroke-width="1"/>`
        );
      });
    }
  });

  if (chart.xTitle)
    text(plot.x + plot.w / 2, H - 4, chart.xTitle, {
      anchor: "middle",
      size: 10,
      weight: 500,
    });
  if (chart.yTitle)
    text(13, plot.y + plot.h / 2, chart.yTitle, {
      anchor: "middle",
      size: 10,
      weight: 500,
      rotate: -90,
    });
  if (chart.y2Title && y2Sc)
    text(W - 10, plot.y + plot.h / 2, chart.y2Title, {
      anchor: "middle",
      size: 10,
      weight: 500,
      rotate: 90,
    });

  if (hasLegend) {
    const lx =
      legendPos === "right"
        ? right - 104
        : legendPos === "left"
        ? left
        : left + 8;
    const ly =
      legendPos === "right" || legendPos === "left"
        ? top + 8
        : legendPos === "top"
        ? 32
        : H - 10;
    const step = 100;
    ser.forEach((s, i) => {
      const px =
        legendPos === "bottom" || legendPos === "top"
          ? lx + (i % Math.max(1, Math.floor((right - left) / step))) * step
          : lx;
      const py =
        legendPos === "bottom" || legendPos === "top"
          ? ly +
            Math.floor(i / Math.max(1, Math.floor((right - left) / step))) * 16
          : ly + i * 18;
      if (py > H - 2) return;
      add(
        `<rect x="${px}" y="${
          py - 9
        }" width="10" height="10" rx="2" fill="${paletteColor(
          chart,
          s.index
        )}"/>`
      );
      const lbl = s.name.length > 14 ? `${s.name.slice(0, 13)}…` : s.name;
      text(px + 14, py, lbl, { size: 10 });
    });
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join(
    ""
  )}</svg>`;
}

export const chartSvgBlob = (svg) =>
  new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
export async function chartPngBlob(svg, w, h, scale = 2) {
  const img = new Image();
  const url = URL.createObjectURL(chartSvgBlob(svg));
  try {
    await new Promise((res, rej) => {
      img.onload = res;
      img.onerror = rej;
      img.src = url;
    });
    const cv = document.createElement("canvas");
    cv.width = Math.round(w * scale);
    cv.height = Math.round(h * scale);
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    return await new Promise((res) => cv.toBlob(res, "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}
