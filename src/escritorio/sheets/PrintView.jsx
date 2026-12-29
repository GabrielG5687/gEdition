import React from "react";
import { chartSvg, readChartData } from "./charts.js";
import { displayValue, valueKind } from "./format.js";
import { DEFAULT_COL_W, forRange, key, usedRange } from "./model.js";

/** Impressão: a área usada da página atual como tabela, com os gráficos abaixo. */
export default function PrintView({ book, sheet, si, engine }) {
  const charts = book.charts
    .filter((ch) => ch.sheetId === sheet.id)
    .map((ch) => (
      <div
        key={ch.id}
        className="gsh-print-chart"
        // O SVG é montado por charts.js, que escapa os textos
        dangerouslySetInnerHTML={{
          __html: chartSvg(
            ch,
            readChartData(ch, sheet, si, engine),
            ch.w,
            ch.h
          ),
        }}
      />
    ));
  const used = usedRange(sheet);
  if (!used) return <div className="gsh-print">{charts}</div>;
  const covered = new Set();
  const starts = new Map();
  for (const m of sheet.merges) {
    starts.set(key(m.r1, m.c1), m);
    forRange(m, (r, c) => {
      if (r !== m.r1 || c !== m.c1) covered.add(key(r, c));
    });
  }
  const rows = [];
  for (let r = 0; r <= used.r2; r++) {
    if (sheet.rowH[r] === 0) continue;
    const cells = [];
    for (let c = 0; c <= used.c2; c++) {
      const k = key(r, c);
      if (covered.has(k) || sheet.colW[c] === 0) continue;
      const cell = sheet.cells.get(k);
      const m = starts.get(k);
      const v = cell?.f != null ? engine.value(si, r, c) : cell?.v ?? null;
      const s = cell?.s || {};
      cells.push(
        <td
          key={c}
          rowSpan={m ? m.r2 - m.r1 + 1 : undefined}
          colSpan={m ? m.c2 - m.c1 + 1 : undefined}
          style={{
            width: sheet.colW[c] ?? DEFAULT_COL_W,
            background: s.bg,
            color: s.color,
            fontWeight: s.b ? 700 : undefined,
            fontStyle: s.i ? "italic" : undefined,
            textDecoration:
              [s.u && "underline", s.st && "line-through"]
                .filter(Boolean)
                .join(" ") || undefined,
            fontFamily: s.font,
            fontSize: s.size ? `${s.size}pt` : undefined,
            textAlign: s.ha || (valueKind(v) === "number" ? "right" : "left"),
            whiteSpace: s.wrap ? "pre-wrap" : "pre",
          }}
        >
          {cell ? displayValue(v, s.fmt, cell.f) : ""}
        </td>
      );
    }
    rows.push(
      <tr key={r} style={{ height: sheet.rowH[r] ?? 21 }}>
        {cells}
      </tr>
    );
  }
  return (
    <div className="gsh-print">
      <table>
        <tbody>{rows}</tbody>
      </table>
      {charts}
    </div>
  );
}
