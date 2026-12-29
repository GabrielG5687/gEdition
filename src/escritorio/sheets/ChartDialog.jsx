import React, { useMemo, useState } from "react";
import Modal from "../docs/Modal.jsx";
import { parseRange, rangeAddr } from "./model.js";
import {
  CHART_TYPES,
  PALETTES,
  PALETTE_LABELS,
  LEGEND_POS,
  readChartData,
  chartSvg,
  paletteColor,
  seriesType,
  isSecondary,
} from "./charts.js";

export default function ChartDialog({
  book,
  si,
  engine,
  initial,
  draft,
  onSave,
  onDelete,
  onExport,
  onClose,
}) {
  // initial: gráfico existente; draft: modelo do novo, só gravado ao confirmar
  const [form, setForm] = useState(() => initial || draft);
  const [rangeText, setRangeText] = useState(() =>
    form.data ? rangeAddr(form.data) : ""
  );
  const [rangeErr, setRangeErr] = useState("");
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const sheet =
    book.sheets.find((s) => s.id === form.sheetId) || book.sheets[si];
  const sheetIdx = Math.max(
    0,
    book.sheets.findIndex((s) => s.id === sheet.id)
  );
  const data = useMemo(
    () => readChartData(form, sheet, sheetIdx, engine),
    [form, sheet, sheetIdx, engine]
  );
  const svg = useMemo(() => chartSvg(form, data, 500, 280), [form, data]);

  const applyRange = (txt) => {
    setRangeText(txt);
    const parsed = parseRange(txt.trim().toUpperCase());
    if (!parsed || parsed.r2 >= sheet.rows || parsed.c2 >= sheet.cols) {
      setRangeErr("Intervalo inválido");
      return;
    }
    setRangeErr("");
    set({ data: parsed });
  };

  const isPie = form.type === "pie" || form.type === "doughnut";
  const isScatter = form.type === "scatter";
  const isCombo = form.type === "combo";
  const barLike =
    form.type === "column" || form.type === "bar" || form.type === "area";

  return (
    <Modal
      title={initial ? "Editar gráfico" : "Inserir gráfico"}
      onClose={onClose}
      width={760}
      actions={
        <>
          {initial && onDelete && (
            <button
              type="button"
              className="gd-btn"
              style={{ marginRight: "auto" }}
              onClick={() => onDelete(form.id)}
            >
              Excluir gráfico
            </button>
          )}
          {initial && onExport && (
            <>
              <button
                type="button"
                className="gd-btn"
                onClick={() => onExport(form, "svg")}
              >
                Exportar SVG
              </button>
              <button
                type="button"
                className="gd-btn"
                onClick={() => onExport(form, "png")}
              >
                Exportar PNG
              </button>
            </>
          )}
          <button type="button" className="gd-btn" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="gd-btn primary"
            onClick={() =>
              form.data && !rangeErr
                ? onSave(form)
                : setRangeErr(rangeErr || "Informe um intervalo de dados")
            }
          >
            {initial ? "Aplicar" : "Inserir"}
          </button>
        </>
      }
    >
      <div className="gsh-chart-dialog">
        <div
          className="gsh-chart-preview"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
        <div className="gsh-chart-form">
          <div className="gd-field">
            <span>Tipo de gráfico</span>
            <div className="gsh-chart-types">
              {CHART_TYPES.map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  className={`gsh-chart-type${
                    form.type === k ? " active" : ""
                  }`}
                  aria-pressed={form.type === k}
                  onClick={() => set({ type: k })}
                  title={lbl}
                >
                  <ChartIcon type={k} />
                  <span>{lbl}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="gsh-chart-row">
            <label className="gd-field">
              <span>Intervalo de dados</span>
              <input
                value={rangeText}
                onChange={(e) => applyRange(e.target.value)}
                placeholder="A1:D10"
              />
            </label>
            <label className="gd-field" style={{ flex: 0, width: 150 }}>
              <span>Posição da legenda</span>
              <select
                value={form.legend ? form.legendPos : "none"}
                onChange={(e) =>
                  set(
                    e.target.value === "none"
                      ? { legend: false, legendPos: "bottom" }
                      : { legend: true, legendPos: e.target.value }
                  )
                }
              >
                {LEGEND_POS.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {rangeErr && (
            <p className="gsh-note gsh-note--error" role="alert">
              {rangeErr}
            </p>
          )}
          <div className="gsh-chart-checks">
            {!isScatter && (
              <label className="gsh-check">
                <input
                  type="checkbox"
                  checked={form.byRow}
                  onChange={(e) => set({ byRow: e.target.checked })}
                />{" "}
                Séries em linhas
              </label>
            )}
            <label className="gsh-check">
              <input
                type="checkbox"
                checked={form.hasHeader}
                onChange={(e) => set({ hasHeader: e.target.checked })}
              />{" "}
              Primeira {form.byRow ? "coluna" : "linha"} = nomes das séries
            </label>
            {!isScatter && (
              <label className="gsh-check">
                <input
                  type="checkbox"
                  checked={form.hasCategories}
                  onChange={(e) => set({ hasCategories: e.target.checked })}
                />{" "}
                Primeira {form.byRow ? "linha" : "coluna"} = categorias
              </label>
            )}
            <label className="gsh-check">
              <input
                type="checkbox"
                checked={form.showGrid !== false}
                onChange={(e) => set({ showGrid: e.target.checked })}
              />{" "}
              Linhas de grade
            </label>
            <label className="gsh-check">
              <input
                type="checkbox"
                checked={form.showValues}
                onChange={(e) => set({ showValues: e.target.checked })}
              />{" "}
              Mostrar valores
            </label>
            {barLike && (
              <label className="gsh-check">
                <input
                  type="checkbox"
                  checked={form.stacked}
                  onChange={(e) => set({ stacked: e.target.checked })}
                />{" "}
                Empilhado
              </label>
            )}
            {(form.type === "line" ||
              form.type === "area" ||
              form.type === "combo") && (
              <label className="gsh-check">
                <input
                  type="checkbox"
                  checked={form.smooth}
                  onChange={(e) => set({ smooth: e.target.checked })}
                />{" "}
                Linhas suaves
              </label>
            )}
          </div>
          <div className="gsh-chart-row">
            <label className="gd-field">
              <span>Título</span>
              <input
                value={form.title}
                onChange={(e) => set({ title: e.target.value })}
                maxLength={500}
                placeholder="Título do gráfico"
              />
            </label>
            {!isPie && !isScatter && (
              <>
                <label className="gd-field">
                  <span>Título do eixo X</span>
                  <input
                    value={form.xTitle}
                    onChange={(e) => set({ xTitle: e.target.value })}
                  />
                </label>
                <label className="gd-field">
                  <span>Título do eixo Y</span>
                  <input
                    value={form.yTitle}
                    onChange={(e) => set({ yTitle: e.target.value })}
                  />
                </label>
              </>
            )}
            {isScatter && (
              <>
                <label className="gd-field">
                  <span>Título do eixo X</span>
                  <input
                    value={form.xTitle}
                    onChange={(e) => set({ xTitle: e.target.value })}
                  />
                </label>
                <label className="gd-field">
                  <span>Título do eixo Y</span>
                  <input
                    value={form.yTitle}
                    onChange={(e) => set({ yTitle: e.target.value })}
                  />
                </label>
              </>
            )}
            {isCombo && (
              <label className="gd-field">
                <span>Título do eixo Y2</span>
                <input
                  value={form.y2Title}
                  onChange={(e) => set({ y2Title: e.target.value })}
                />
              </label>
            )}
          </div>
          <div className="gsh-chart-row gsh-chart-palettes">
            <span className="gsh-chart-label">Cores</span>
            {Object.entries(PALETTES).map(([k, colors]) => (
              <button
                key={k}
                type="button"
                className={`gsh-chart-pal${
                  form.palette === k ? " active" : ""
                }`}
                title={PALETTE_LABELS[k]}
                aria-label={`Cores: ${PALETTE_LABELS[k]}`}
                aria-pressed={form.palette === k}
                onClick={() => set({ palette: k, colorOverrides: {} })}
              >
                {colors.slice(0, 5).map((c) => (
                  <span key={c} style={{ background: c }} />
                ))}
              </button>
            ))}
          </div>
          {data.series.length > 0 && (
            <div className="gsh-chart-series">
              {data.series.map((s, i) => (
                <div key={i} className="gsh-chart-series-row">
                  <input
                    type="color"
                    value={paletteColor(form, s.index)}
                    title={`Cor de ${s.name}`}
                    aria-label={`Cor de ${s.name}`}
                    onChange={(e) =>
                      set({
                        colorOverrides: {
                          ...form.colorOverrides,
                          [s.index]: e.target.value,
                        },
                      })
                    }
                  />
                  <span className="gsh-chart-series-name">{s.name}</span>
                  {isCombo && (
                    <>
                      <select
                        aria-label={`Tipo de ${s.name}`}
                        value={seriesType(form, s.index)}
                        onChange={(e) =>
                          set({
                            comboTypes: {
                              ...form.comboTypes,
                              [s.index]: e.target.value,
                            },
                          })
                        }
                      >
                        <option value="column">Colunas</option>
                        <option value="line">Linhas</option>
                        <option value="area">Área</option>
                      </select>
                      <label className="gsh-check" style={{ margin: 0 }}>
                        <input
                          type="checkbox"
                          checked={isSecondary(form, s.index)}
                          onChange={(e) => {
                            const next = new Set(form.secondary || []);
                            if (e.target.checked) next.add(s.index);
                            else next.delete(s.index);
                            set({ secondary: [...next] });
                          }}
                        />{" "}
                        Eixo Y2
                      </label>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
          <div className="gsh-chart-row">
            <label className="gd-field" style={{ width: 110 }}>
              <span>Fundo</span>
              <input
                type="color"
                value={form.bg || "#ffffff"}
                onChange={(e) => set({ bg: e.target.value })}
              />
            </label>
            <label className="gd-field" style={{ width: 110 }}>
              <span>Borda</span>
              <input
                type="color"
                value={form.border || "#dadce0"}
                onChange={(e) => set({ border: e.target.value })}
              />
            </label>
            <label className="gsh-check" style={{ alignSelf: "flex-end" }}>
              <input
                type="checkbox"
                checked={!!form.border}
                onChange={(e) =>
                  set({ border: e.target.checked ? "#dadce0" : null })
                }
              />{" "}
              Exibir borda
            </label>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function ChartIcon({ type }) {
  const stroke = "currentColor";
  const common = {
    width: 24,
    height: 20,
    viewBox: "0 0 24 20",
    fill: "none",
    stroke,
    strokeWidth: 1.6,
  };
  switch (type) {
    case "column":
      return (
        <svg {...common}>
          <path d="M3 18V4M3 18h18" />
          <rect
            x="5"
            y="10"
            width="3"
            height="8"
            fill="currentColor"
            stroke="none"
          />
          <rect
            x="10"
            y="6"
            width="3"
            height="12"
            fill="currentColor"
            stroke="none"
          />
          <rect
            x="15"
            y="12"
            width="3"
            height="6"
            fill="currentColor"
            stroke="none"
          />
        </svg>
      );
    case "bar":
      return (
        <svg {...common}>
          <path d="M3 2v16h18" />
          <rect
            x="5"
            y="4"
            width="8"
            height="3"
            fill="currentColor"
            stroke="none"
          />
          <rect
            x="5"
            y="9"
            width="12"
            height="3"
            fill="currentColor"
            stroke="none"
          />
          <rect
            x="5"
            y="14"
            width="6"
            height="3"
            fill="currentColor"
            stroke="none"
          />
        </svg>
      );
    case "line":
      return (
        <svg {...common}>
          <path d="M3 2v16h18" />
          <path d="M5 14l5-5 4 3 5-7" />
          <circle cx="5" cy="14" r="1.4" fill="currentColor" />
          <circle cx="10" cy="9" r="1.4" fill="currentColor" />
          <circle cx="14" cy="12" r="1.4" fill="currentColor" />
          <circle cx="19" cy="5" r="1.4" fill="currentColor" />
        </svg>
      );
    case "area":
      return (
        <svg {...common}>
          <path d="M3 2v16h18" />
          <path
            d="M5 14l5-5 4 3 5-7v13H5z"
            fill="currentColor"
            fillOpacity=".3"
          />
        </svg>
      );
    case "pie":
      return (
        <svg {...common}>
          <path
            d="M12 10V2a8 8 0 1 1-8 8h8z"
            fill="currentColor"
            fillOpacity=".3"
          />
          <path d="M12 10l5.6-5.6A8 8 0 0 1 20 10z" fill="currentColor" />
        </svg>
      );
    case "doughnut":
      return (
        <svg {...common}>
          <circle cx="12" cy="10" r="8" />
          <circle cx="12" cy="10" r="4" />
          <path
            d="M12 2a8 8 0 0 1 8 8h-4a4 4 0 0 0-4-4z"
            fill="currentColor"
            stroke="none"
          />
        </svg>
      );
    case "scatter":
      return (
        <svg {...common}>
          <path d="M3 2v16h18" />
          <circle cx="6" cy="14" r="1.6" fill="currentColor" />
          <circle cx="10" cy="9" r="1.6" fill="currentColor" />
          <circle cx="14" cy="12" r="1.6" fill="currentColor" />
          <circle cx="18" cy="5" r="1.6" fill="currentColor" />
          <circle cx="19" cy="13" r="1.6" fill="currentColor" />
        </svg>
      );
    case "combo":
      return (
        <svg {...common}>
          <path d="M3 2v16h18" />
          <rect
            x="5"
            y="11"
            width="3"
            height="7"
            fill="currentColor"
            stroke="none"
          />
          <rect
            x="12"
            y="8"
            width="3"
            height="10"
            fill="currentColor"
            stroke="none"
          />
          <path d="M5 9l5-3 5 2 5-5" strokeWidth="2" />
        </svg>
      );
    default:
      return null;
  }
}
