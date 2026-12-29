import React, { useEffect, useMemo, useRef, useState } from "react";
import { CHART_TYPES, readChartData, chartSvg } from "./charts.js";

const HANDLES = [
  ["nw", 0, 0, "nwse-resize"],
  ["n", 1, 0, "ns-resize"],
  ["ne", 2, 0, "nesw-resize"],
  ["e", 2, 1, "ew-resize"],
  ["se", 2, 2, "nwse-resize"],
  ["s", 1, 2, "ns-resize"],
  ["sw", 0, 2, "nesw-resize"],
  ["w", 0, 1, "ew-resize"],
];

const LABELS = Object.fromEntries(CHART_TYPES);

function ChartItem({
  chart,
  sheet,
  si,
  engine,
  z,
  left,
  top,
  selected,
  readOnly,
  onSelect,
  onDouble,
  onContext,
  onCommit,
}) {
  const [drag, setDrag] = useState(null);
  const dragRef = useRef(null);
  const stopRef = useRef(null);
  useEffect(() => () => stopRef.current?.(), []);
  dragRef.current = drag;
  const data = useMemo(
    () => readChartData(chart, sheet, si, engine),
    [chart, sheet, si, engine]
  );
  const svg = useMemo(
    () => chartSvg(chart, data, Math.round(chart.w), Math.round(chart.h)),
    [chart, data]
  );
  const geom = drag?.geom || chart;
  const rect = {
    left: geom.x * z - left,
    top: geom.y * z - top,
    width: geom.w * z,
    height: geom.h * z,
  };

  const startDrag = (e, kind, hx, hy) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    onSelect?.(chart.id);
    if (readOnly) return;
    const sx = e.clientX;
    const sy = e.clientY;
    const orig = { x: chart.x, y: chart.y, w: chart.w, h: chart.h };
    const st = { kind, hx, hy, orig, geom: orig };
    setDrag(st);
    const move = (ev) => {
      const dx = (ev.clientX - sx) / z;
      const dy = (ev.clientY - sy) / z;
      const o = st.orig;
      let g = o;
      if (kind === "move")
        g = {
          ...o,
          x: Math.max(0, Math.round(o.x + dx)),
          y: Math.max(0, Math.round(o.y + dy)),
        };
      else {
        const x0 = hx === 0 ? o.x + dx : o.x;
        const y0 = hy === 0 ? o.y + dy : o.y;
        const x1 = hx === 2 ? o.x + o.w + dx : o.x + o.w;
        const y1 = hy === 2 ? o.y + o.h + dy : o.y + o.h;
        g = {
          x: Math.max(0, Math.round(x0)),
          y: Math.max(0, Math.round(y0)),
          w: Math.max(120, Math.round(x1 - x0)),
          h: Math.max(90, Math.round(y1 - y0)),
        };
      }
      setDrag({ ...st, geom: g });
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      stopRef.current = null;
    };
    function cancel() {
      stop();
      setDrag(null);
    }
    function up() {
      stop();
      const cur = dragRef.current;
      setDrag(null);
      const g = cur?.geom;
      if (
        g &&
        (g.x !== orig.x || g.y !== orig.y || g.w !== orig.w || g.h !== orig.h)
      )
        onCommit({ ...chart, ...g });
    }
    stopRef.current = stop;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
  };

  return (
    <div
      className={`gsh-chart${selected ? " selected" : ""}${
        readOnly ? " readonly" : ""
      }`}
      role="img"
      aria-label={
        chart.title || `Gráfico de ${(LABELS[chart.type] || "").toLowerCase()}`
      }
      style={rect}
      onPointerDown={(e) => startDrag(e, "move")}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDouble?.(chart);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onSelect?.(chart.id);
        onContext?.(e, chart);
      }}
    >
      <div
        className="gsh-chart-svg"
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      {selected &&
        !readOnly &&
        HANDLES.map(([k, hx, hy, cur]) => (
          <div
            key={k}
            className={`gsh-chart-handle ${k}`}
            style={{ cursor: cur }}
            onPointerDown={(e) => startDrag(e, "resize", hx, hy)}
          />
        ))}
    </div>
  );
}

export default function ChartLayer({
  charts,
  selectedChart,
  onSelect,
  onDouble,
  onContext,
  onCommit,
  sheet,
  si,
  engine,
  z,
  left,
  top,
  readOnly,
}) {
  if (!charts?.length) return null;
  return charts.map((ch) => (
    <ChartItem
      key={ch.id}
      chart={ch}
      sheet={sheet}
      si={si}
      engine={engine}
      z={z}
      left={left}
      top={top}
      readOnly={readOnly}
      selected={selectedChart === ch.id}
      onSelect={onSelect}
      onDouble={onDouble}
      onContext={onContext}
      onCommit={onCommit}
    />
  ));
}
