import React from 'react';
import {
  Undo2, Redo2, Printer, PaintRoller, Bold, Italic, Strikethrough, Baseline, PaintBucket, Grid3x3, TableCellsMerge,
  AlignLeft, AlignCenter, AlignRight, ArrowUpToLine, AlignVerticalJustifyCenter, ArrowDownToLine, WrapText, Link, Sigma,
  ChevronDown, Minus, Plus, RemoveFormatting, ListFilter, BarChart3,
} from 'lucide-react';
import { Popover, ColorButton, Select, B, FONTS } from '../docs/Toolbar.jsx';
import { FMT, fmtLabel } from './format.js';
import { CHART_TYPES } from './charts.js';
import { DEFAULT_FONT, DEFAULT_SIZE } from './model.js';

const ZOOMS = [50, 75, 90, 100, 125, 150, 200];
const SIZES = [6, 7, 8, 9, 10, 11, 12, 14, 18, 24, 36];
const FORMATS = [
  ['general', 'Automático', ''], ['text', 'Texto simples', ''], '-',
  ['number', 'Número', '1.000,12'], ['percent', 'Porcentagem', '10,12%'], ['scientific', 'Científico', '1,01E+03'], '-',
  ['financial', 'Financeiro', '(1.000,12)'], ['currency', 'Moeda', 'R$ 1.000,12'], ['currencyInt', 'Moeda arredondada', 'R$ 1.000'], '-',
  ['date', 'Data', '26/09/2008'], ['time', 'Hora', '15:59:00'], ['datetime', 'Data e hora', '26/09/2008 15:59:00'], ['duration', 'Duração', '24:01:00'],
];
const FUNCS = [['SOMA', 'SUM'], ['MÉDIA', 'AVERAGE'], ['CONT.NÚM', 'COUNT'], ['MÁXIMO', 'MAX'], ['MÍNIMO', 'MIN']];
const BORDERS = [
  ['all', 'Todas'], ['inner', 'Internas'], ['horizontal', 'Horizontais'], ['vertical', 'Verticais'], ['outer', 'Externas'],
  ['left', 'Esquerda'], ['top', 'Superior'], ['right', 'Direita'], ['bottom', 'Inferior'], ['none', 'Limpar'],
];

function Txt({ title, onClick, children, active }) {
  return <button className={`gd-tb-btn gsh-txt-btn${active ? ' active' : ''}`} title={title} onClick={onClick}>{children}</button>;
}
function Drop({ icon: Icon, title, children, label }) {
  return (
    <Popover button={(toggle, open) => (
      <button className={`gd-tb-btn gsh-drop${open ? ' active' : ''}`} title={title} onClick={toggle}>
        {Icon ? <Icon size={18} /> : <span className="gsh-drop-label">{label}</span>}<ChevronDown size={12} />
      </button>
    )}>
      {(close) => <div className="gd-menu gsh-pop-menu">{children(close)}</div>}
    </Popover>
  );
}
const Item = ({ onClick, children, right, active }) => (
  <div className={`gd-menu-item${active ? ' selected' : ''}`} onClick={onClick}>
    <span className="gd-menu-label">{children}</span>{right && <span className="gd-menu-shortcut">{right}</span>}
  </div>
);

export default function SheetsToolbar({ s, st, undo, redo, canUndo, canRedo, print, zoom, setZoom, paint, painting, decimals, insertFn, merge, mergeState, borders, link, filterSort, insertChart }) {
  const size = s.size || DEFAULT_SIZE;
  return (
    <div className="gd-toolbar gsh-toolbar">
      <B icon={Undo2} title="Desfazer (Ctrl+Z)" onClick={undo} disabled={!canUndo} />
      <B icon={Redo2} title="Refazer (Ctrl+Y)" onClick={redo} disabled={!canRedo} />
      <B icon={Printer} title="Imprimir (Ctrl+P)" onClick={print} />
      <B icon={PaintRoller} title="Pintar formatação" active={painting} onClick={paint} />
      <Select value={`${zoom}%`} width={66} title="Zoom" options={ZOOMS.map((z) => ({ label: `${z}%`, z }))} onChange={(o) => setZoom(o.z)} />
      <span className="gd-tb-sep" />
      <Txt title="Formatar como moeda" onClick={() => st({ fmt: FMT.currency })}>R$</Txt>
      <Txt title="Formatar como porcentagem" onClick={() => st({ fmt: FMT.percent })}>%</Txt>
      <Txt title="Diminuir casas decimais" onClick={() => decimals(-1)}>.0<span className="gsh-arrow">←</span></Txt>
      <Txt title="Aumentar casas decimais" onClick={() => decimals(1)}>.00<span className="gsh-arrow">→</span></Txt>
      <Drop label="123" title={`Mais formatos (${fmtLabel(s.fmt)})`}>
        {(close) => FORMATS.map((f, i) => (f === '-' ? <div key={i} className="gd-menu-divider" /> : (
          <Item key={f[0]} active={(s.fmt || 'General') === FMT[f[0]]} right={f[2]} onClick={() => { st({ fmt: f[0] === 'general' ? null : FMT[f[0]] }); close(); }}>{f[1]}</Item>
        )))}
      </Drop>
      <span className="gd-tb-sep" />
      <Select value={s.font || DEFAULT_FONT} width={104} title="Fonte" options={FONTS.map((f) => ({ label: f.label ?? f, style: { fontFamily: f.value ?? f } }))} onChange={(o) => st({ font: o.label === DEFAULT_FONT ? null : o.label })} />
      <span className="gd-tb-sep" />
      <B icon={Minus} title="Diminuir tamanho da fonte" onClick={() => st({ size: Math.max(1, size - 1) === DEFAULT_SIZE ? null : Math.max(1, size - 1) })} />
      <Popover className="gsh-size" button={(toggle) => <button className="gsh-size-btn" title="Tamanho da fonte" onClick={toggle}>{size}</button>}>
        {(close) => <div className="gd-menu gd-select-menu">{SIZES.map((n) => <Item key={n} active={n === size} onClick={() => { st({ size: n === DEFAULT_SIZE ? null : n }); close(); }}>{n}</Item>)}</div>}
      </Popover>
      <B icon={Plus} title="Aumentar tamanho da fonte" onClick={() => st({ size: size + 1 === DEFAULT_SIZE ? null : size + 1 })} />
      <span className="gd-tb-sep" />
      <B icon={Bold} title="Negrito (Ctrl+B)" active={s.b} onClick={() => st({ b: !s.b })} />
      <B icon={Italic} title="Itálico (Ctrl+I)" active={s.i} onClick={() => st({ i: !s.i })} />
      <B icon={Strikethrough} title="Tachado (Alt+Shift+5)" active={s.st} onClick={() => st({ st: !s.st })} />
      <ColorButton icon={Baseline} title="Cor do texto" current={s.color || '#000000'} onPick={(c) => st({ color: c })} onReset={() => st({ color: null })} resetLabel="Redefinir" />
      <span className="gd-tb-sep" />
      <ColorButton icon={PaintBucket} title="Cor de preenchimento" current={s.bg} onPick={(c) => st({ bg: c })} onReset={() => st({ bg: null })} resetLabel="Redefinir" />
      <Drop icon={Grid3x3} title="Bordas">
        {(close) => BORDERS.map(([k, l]) => <Item key={k} onClick={() => { borders(k); close(); }}>{l}</Item>)}
      </Drop>
      <Drop icon={TableCellsMerge} title="Mesclar células">
        {(close) => <>
          <Item onClick={() => { merge('all'); close(); }}>Mesclar tudo</Item>
          <Item onClick={() => { merge('h'); close(); }}>Mesclar horizontalmente</Item>
          <Item onClick={() => { merge('v'); close(); }}>Mesclar verticalmente</Item>
          <Item onClick={() => { merge('none'); close(); }}>{mergeState ? 'Desfazer mesclagem' : 'Desfazer mesclagem'}</Item>
        </>}
      </Drop>
      <span className="gd-tb-sep" />
      <Drop icon={s.ha === 'center' ? AlignCenter : s.ha === 'right' ? AlignRight : AlignLeft} title="Alinhamento horizontal">
        {(close) => [['left', 'À esquerda', AlignLeft], ['center', 'Centralizar', AlignCenter], ['right', 'À direita', AlignRight]].map(([k, l]) => <Item key={k} active={s.ha === k} onClick={() => { st({ ha: k }); close(); }}>{l}</Item>)}
      </Drop>
      <Drop icon={s.va === 'top' ? ArrowUpToLine : s.va === 'middle' ? AlignVerticalJustifyCenter : ArrowDownToLine} title="Alinhamento vertical">
        {(close) => [['top', 'Superior'], ['middle', 'Meio'], ['bottom', 'Inferior']].map(([k, l]) => <Item key={k} active={(s.va || 'bottom') === k} onClick={() => { st({ va: k === 'bottom' ? null : k }); close(); }}>{l}</Item>)}
      </Drop>
      <B icon={WrapText} title="Quebra de texto" active={s.wrap} onClick={() => st({ wrap: !s.wrap })} />
      <span className="gd-tb-sep" />
      <Drop icon={BarChart3} title="Inserir gráfico">
        {(close) => CHART_TYPES.map((t) => <Item key={t} onClick={() => { insertChart(t); close(); }}>{t === 'column' ? 'Colunas' : t === 'bar' ? 'Barras' : t === 'line' ? 'Linhas' : t === 'area' ? 'Área' : t === 'pie' ? 'Pizza' : t === 'doughnut' ? 'Rosca' : t === 'scatter' ? 'Dispersão' : 'Combinado'}</Item>)}
      </Drop>
      <B icon={Link} title="Inserir link (Ctrl+K)" onClick={link} />
      <B icon={RemoveFormatting} title="Limpar formatação (Ctrl+\)" onClick={() => st(null)} />
      <Drop icon={ListFilter} title="Classificar intervalo">
        {(close) => <>
          <Item onClick={() => { filterSort(true); close(); }}>Classificar A → Z</Item>
          <Item onClick={() => { filterSort(false); close(); }}>Classificar Z → A</Item>
        </>}
      </Drop>
      <Drop icon={Sigma} title="Funções">
        {(close) => FUNCS.map(([pt]) => <Item key={pt} onClick={() => { insertFn(pt); close(); }}>{pt}</Item>)}
      </Drop>
    </div>
  );
}
