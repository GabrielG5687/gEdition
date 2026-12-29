import React from "react";
// Barra do gEdition Sheets. Em somente leitura ficam só impressão e zoom.
import {
  Undo2,
  Redo2,
  Printer,
  PaintRoller,
  Bold,
  Italic,
  Strikethrough,
  Baseline,
  PaintBucket,
  Grid3x3,
  TableCellsMerge,
  AlignLeft,
  AlignCenter,
  AlignRight,
  ArrowUpToLine,
  AlignVerticalJustifyCenter,
  ArrowDownToLine,
  WrapText,
  Link,
  Sigma,
  ChevronDown,
  Minus,
  Plus,
  RemoveFormatting,
  ArrowDownAZ,
  Funnel,
  BarChart3,
  Eye,
  SquareFunction,
} from "lucide-react";
import { Popover, ColorButton, B, FONTS } from "../docs/Toolbar.jsx";
import { FMT, fmtLabel } from "./format.js";
import { CHART_TYPES } from "./charts.js";
import { DEFAULT_FONT, DEFAULT_SIZE } from "./model.js";

const ZOOMS = [50, 75, 90, 100, 125, 150, 200];
const SIZES = [6, 7, 8, 9, 10, 11, 12, 14, 18, 24, 36];
const FORMATS = [
  ["general", "Automático", ""],
  ["text", "Texto simples", ""],
  "-",
  ["number", "Número", "1.000,12"],
  ["percent", "Porcentagem", "10,12%"],
  ["scientific", "Científico", "1,01E+03"],
  "-",
  ["financial", "Financeiro", "(1.000,12)"],
  ["currency", "Moeda", "R$ 1.000,12"],
  ["currencyInt", "Moeda arredondada", "R$ 1.000"],
  "-",
  ["date", "Data", "26/09/2008"],
  ["time", "Hora", "15:59:00"],
  ["datetime", "Data e hora", "26/09/2008 15:59:00"],
  ["duration", "Duração", "24:01:00"],
];
const FUNCS = ["SOMA", "MÉDIA", "CONT.NÚM", "MÁXIMO", "MÍNIMO"];
const BORDERS = [
  ["all", "Todas"],
  ["inner", "Internas"],
  ["horizontal", "Horizontais"],
  ["vertical", "Verticais"],
  ["outer", "Externas"],
  ["left", "Esquerda"],
  ["top", "Superior"],
  ["right", "Direita"],
  ["bottom", "Inferior"],
  ["none", "Limpar"],
];

function Txt({ title, onClick, children, active }) {
  return (
    <button
      className={`gd-tb-btn gsh-txt-btn${active ? " active" : ""}`}
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
function Drop({ icon: Icon, title, children, label, width }) {
  return (
    <Popover
      button={(toggle, open) => (
        <button
          type="button"
          className={`gd-tb-btn gsh-drop${open ? " active" : ""}`}
          style={width ? { width } : undefined}
          title={title}
          aria-label={title}
          aria-expanded={open}
          onClick={toggle}
        >
          {Icon ? (
            <Icon size={18} />
          ) : (
            <span className="gsh-drop-label">{label}</span>
          )}
          <ChevronDown size={12} />
        </button>
      )}
    >
      {(close) => <div className="gd-menu gsh-pop-menu">{children(close)}</div>}
    </Popover>
  );
}
const Item = ({ onClick, children, right, active, style }) => (
  <button
    type="button"
    className={`gd-menu-item gsh-item${active ? " selected" : ""}`}
    style={style}
    aria-pressed={active == null ? undefined : Boolean(active)}
    onClick={onClick}
  >
    <span className="gd-menu-label">{children}</span>
    {right && <span className="gd-menu-shortcut">{right}</span>}
  </button>
);

// O clique na barra não tira o foco da grade (os campos continuam funcionando)
const keepFocus = (e) => {
  if (!/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) e.preventDefault();
};

export default function SheetsToolbar({
  s,
  st,
  undo,
  redo,
  canUndo,
  canRedo,
  print,
  zoom,
  setZoom,
  paint,
  painting,
  decimals,
  insertFn,
  merge,
  borders,
  link,
  sort,
  filter,
  filtering,
  insertChart,
  openFunctions,
  readOnly,
}) {
  const size = s.size || DEFAULT_SIZE;
  const zoomMenu = (
    <Drop label={`${zoom}%`} title={`Zoom (${zoom}%)`}>
      {(close) =>
        ZOOMS.map((z) => (
          <Item
            key={z}
            active={z === zoom}
            onClick={() => {
              setZoom(z);
              close();
            }}
          >
            {z}%
          </Item>
        ))
      }
    </Drop>
  );
  const functionsButton = (
    <B
      icon={SquareFunction}
      title="Fórmulas disponíveis"
      onClick={openFunctions}
    />
  );
  if (readOnly)
    return (
      <div
        className="gd-toolbar gsh-toolbar"
        role="toolbar"
        aria-label="Ferramentas"
        onMouseDown={keepFocus}
      >
        <B icon={Printer} title="Imprimir (Ctrl+P)" onClick={print} />
        {zoomMenu}
        {functionsButton}
        <span className="gsh-readonly">
          <Eye size={14} aria-hidden="true" /> Somente leitura: dá para
          selecionar, copiar e ver as fórmulas
        </span>
      </div>
    );
  return (
    <div
      className="gd-toolbar gsh-toolbar"
      role="toolbar"
      aria-label="Ferramentas"
      onMouseDown={keepFocus}
    >
      <B
        icon={Undo2}
        title="Desfazer (Ctrl+Z)"
        onClick={undo}
        disabled={!canUndo}
      />
      <B
        icon={Redo2}
        title="Refazer (Ctrl+Y)"
        onClick={redo}
        disabled={!canRedo}
      />
      <B icon={Printer} title="Imprimir (Ctrl+P)" onClick={print} />
      <B
        icon={PaintRoller}
        title="Pintar formatação"
        active={painting}
        onClick={paint}
      />
      {zoomMenu}
      <span className="gd-tb-sep" />
      <span className="gd-tb-group">
        <Txt
          title="Formatar como moeda"
          onClick={() => st({ fmt: FMT.currency })}
        >
          R$
        </Txt>
        <Txt
          title="Formatar como porcentagem"
          onClick={() => st({ fmt: FMT.percent })}
        >
          %
        </Txt>
        <Txt title="Diminuir casas decimais" onClick={() => decimals(-1)}>
          .0<span className="gsh-arrow">←</span>
        </Txt>
        <Txt title="Aumentar casas decimais" onClick={() => decimals(1)}>
          .00<span className="gsh-arrow">→</span>
        </Txt>
        <Drop label="123" title={`Mais formatos (${fmtLabel(s.fmt)})`}>
          {(close) =>
            FORMATS.map((f, i) =>
              f === "-" ? (
                <div key={i} className="gd-menu-divider" />
              ) : (
                <Item
                  key={f[0]}
                  active={(s.fmt || "General") === FMT[f[0]]}
                  right={f[2]}
                  onClick={() => {
                    st({ fmt: f[0] === "general" ? null : FMT[f[0]] });
                    close();
                  }}
                >
                  {f[1]}
                </Item>
              )
            )
          }
        </Drop>
      </span>
      <span className="gd-tb-sep" />
      <Drop
        label={s.font || DEFAULT_FONT}
        width={116}
        title={`Fonte (${s.font || DEFAULT_FONT})`}
      >
        {(close) =>
          FONTS.map((f) => (
            <Item
              key={f}
              active={f === (s.font || DEFAULT_FONT)}
              style={{ fontFamily: f }}
              onClick={() => {
                st({ font: f === DEFAULT_FONT ? null : f });
                close();
              }}
            >
              {f}
            </Item>
          ))
        }
      </Drop>
      <span className="gd-tb-sep" />
      <span className="gd-tb-group">
        <B
          icon={Minus}
          title="Diminuir tamanho da fonte"
          onClick={() =>
            st({
              size:
                Math.max(1, size - 1) === DEFAULT_SIZE
                  ? null
                  : Math.max(1, size - 1),
            })
          }
        />
        <Popover
          className="gsh-size"
          button={(toggle) => (
            <button
              type="button"
              className="gsh-size-btn"
              title="Tamanho da fonte"
              aria-label={`Tamanho da fonte: ${size}`}
              onClick={toggle}
            >
              {size}
            </button>
          )}
        >
          {(close) => (
            <div className="gd-menu gd-select-menu">
              {SIZES.map((n) => (
                <Item
                  key={n}
                  active={n === size}
                  onClick={() => {
                    st({ size: n === DEFAULT_SIZE ? null : n });
                    close();
                  }}
                >
                  {n}
                </Item>
              ))}
            </div>
          )}
        </Popover>
        <B
          icon={Plus}
          title="Aumentar tamanho da fonte"
          onClick={() =>
            st({
              size: size + 1 === DEFAULT_SIZE ? null : Math.min(400, size + 1),
            })
          }
        />
      </span>
      <span className="gd-tb-sep" />
      <B
        icon={Bold}
        title="Negrito (Ctrl+B)"
        active={s.b}
        onClick={() => st({ b: !s.b })}
      />
      <B
        icon={Italic}
        title="Itálico (Ctrl+I)"
        active={s.i}
        onClick={() => st({ i: !s.i })}
      />
      <B
        icon={Strikethrough}
        title="Tachado"
        active={s.st}
        onClick={() => st({ st: !s.st })}
      />
      <ColorButton
        icon={Baseline}
        title="Cor do texto"
        current={s.color || "#000000"}
        onPick={(c) => st({ color: c })}
        onReset={() => st({ color: null })}
        resetLabel="Redefinir"
      />
      <span className="gd-tb-sep" />
      <ColorButton
        icon={PaintBucket}
        title="Cor de preenchimento"
        current={s.bg}
        onPick={(c) => st({ bg: c })}
        onReset={() => st({ bg: null })}
        resetLabel="Redefinir"
      />
      <Drop icon={Grid3x3} title="Bordas">
        {(close) =>
          BORDERS.map(([k, l]) => (
            <Item
              key={k}
              onClick={() => {
                borders(k);
                close();
              }}
            >
              {l}
            </Item>
          ))
        }
      </Drop>
      <Drop icon={TableCellsMerge} title="Mesclar células">
        {(close) => (
          <>
            <Item
              onClick={() => {
                merge("all");
                close();
              }}
            >
              Mesclar tudo
            </Item>
            <Item
              onClick={() => {
                merge("h");
                close();
              }}
            >
              Mesclar horizontalmente
            </Item>
            <Item
              onClick={() => {
                merge("v");
                close();
              }}
            >
              Mesclar verticalmente
            </Item>
            <Item
              onClick={() => {
                merge("none");
                close();
              }}
            >
              Desfazer mesclagem
            </Item>
          </>
        )}
      </Drop>
      <span className="gd-tb-sep" />
      <Drop
        icon={
          s.ha === "center"
            ? AlignCenter
            : s.ha === "right"
            ? AlignRight
            : AlignLeft
        }
        title="Alinhamento horizontal"
      >
        {(close) =>
          [
            ["left", "À esquerda", AlignLeft],
            ["center", "Centralizar", AlignCenter],
            ["right", "À direita", AlignRight],
          ].map(([k, l]) => (
            <Item
              key={k}
              active={s.ha === k}
              onClick={() => {
                st({ ha: k });
                close();
              }}
            >
              {l}
            </Item>
          ))
        }
      </Drop>
      <Drop
        icon={
          s.va === "top"
            ? ArrowUpToLine
            : s.va === "middle"
            ? AlignVerticalJustifyCenter
            : ArrowDownToLine
        }
        title="Alinhamento vertical"
      >
        {(close) =>
          [
            ["top", "Superior"],
            ["middle", "Meio"],
            ["bottom", "Inferior"],
          ].map(([k, l]) => (
            <Item
              key={k}
              active={(s.va || "bottom") === k}
              onClick={() => {
                st({ va: k === "bottom" ? null : k });
                close();
              }}
            >
              {l}
            </Item>
          ))
        }
      </Drop>
      <B
        icon={WrapText}
        title="Quebra de texto"
        active={s.wrap}
        onClick={() => st({ wrap: !s.wrap })}
      />
      <span className="gd-tb-sep" />
      <Drop icon={BarChart3} title="Inserir gráfico">
        {(close) =>
          CHART_TYPES.map(([t, name]) => (
            <Item
              key={t}
              onClick={() => {
                insertChart(t);
                close();
              }}
            >
              {name}
            </Item>
          ))
        }
      </Drop>
      <B icon={Link} title="Inserir link (Ctrl+K)" onClick={link} />
      <B
        icon={RemoveFormatting}
        title="Limpar formatação (Ctrl+\)"
        onClick={() => st(null)}
      />
      <Drop icon={ArrowDownAZ} title="Classificar intervalo">
        {(close) => (
          <>
            <Item
              onClick={() => {
                sort(true);
                close();
              }}
            >
              Classificar A → Z
            </Item>
            <Item
              onClick={() => {
                sort(false);
                close();
              }}
            >
              Classificar Z → A
            </Item>
          </>
        )}
      </Drop>
      <B
        icon={Funnel}
        title={`${
          filtering ? "Remover filtro" : "Criar um filtro"
        } (Ctrl+Shift+L)`}
        active={filtering}
        onClick={filter}
      />
      <Drop icon={Sigma} title="Funções">
        {(close) =>
          FUNCS.map((pt) => (
            <Item
              key={pt}
              onClick={() => {
                insertFn(pt);
                close();
              }}
            >
              {pt}
            </Item>
          ))
        }
      </Drop>
      {functionsButton}
    </div>
  );
}
