import React from 'react';
import {
  Plus, ChevronDown, Undo2, Redo2, Printer, MousePointer2, Type, ImagePlus, Shapes, Slash, MoveUpRight,
  PaintBucket, Pencil, Bold, Italic, Underline, Strikethrough, Baseline, Highlighter, Link, AlignLeft,
  AlignCenter, AlignRight, AlignJustify, List, ListOrdered, IndentDecrease, IndentIncrease, RemoveFormatting,
  Minus, SlidersHorizontal, Palette, LayoutTemplate, Clapperboard, Image as ImageIcon, Upload, Globe,
  AlignVerticalJustifyStart, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, Replace,
} from 'lucide-react';
import { Popover, ColorButton, Select, B, FONTS, LINE_HEIGHTS } from '../docs/Toolbar.jsx';
import { SHAPES, shapePath, DASHES } from './shapes.js';
import { LAYOUTS } from './model.js';

const ZOOMS = ['fit', 50, 75, 100, 125, 150, 200];
const WEIGHTS = [0, 1, 2, 3, 4, 6, 8, 12, 16, 24];
const SLIDE_FONTS = [...new Set([...FONTS, 'Montserrat', 'Roboto', 'Open Sans', 'Lato', 'Impact', 'Segoe UI'])].sort();

export function LayoutThumb({ layout }) {
  return (
    <svg viewBox="0 0 160 90" className="gs-layout-thumb">
      <rect width="160" height="90" fill="#fff" />
      {layout.items.map((it, i) => (
        <rect
          key={i} x={it.fx * 160} y={it.fy * 90} width={it.fw * 160} height={it.fh * 90} rx="1"
          fill={it.kind === 'title' ? '#c6d4f5' : '#e5e7eb'} stroke="#9aa0a6" strokeWidth=".5" strokeDasharray="2 1.5"
        />
      ))}
    </svg>
  );
}

export function LayoutGrid({ onPick }) {
  return (
    <div className="gs-layout-grid">
      {LAYOUTS.map((l) => (
        <button key={l.id} onClick={() => onPick(l.id)} title={l.name}>
          <LayoutThumb layout={l} />
          <span>{l.name}</span>
        </button>
      ))}
    </div>
  );
}

function Sep() { return <span className="gd-tb-sep" />; }

export default function SlidesToolbar({
  tool, setTool, undo, redo, canUndo, canRedo, print, zoom, setZoom, addSlide, onImage, onImageUrl,
  sel, text, shape, line, image, openPanel, panel, openBg, applyLayout, onLink,
}) {
  const toolBtn = (id, Icon, title) => (
    <B icon={Icon} title={title} active={tool === id} onClick={() => setTool(tool === id ? 'select' : id)} />
  );
  return (
    <div className="gd-toolbar gs-toolbar" onMouseDown={(e) => { if (!['INPUT', 'SELECT'].includes(e.target.tagName)) e.preventDefault(); }}>
      <div className="gs-split">
        <button className="gd-tb-btn" title="Novo slide (Ctrl+M)" onClick={() => addSlide()}><Plus size={18} /></button>
        <Popover button={(t, o) => <button className={`gd-tb-btn gs-split-arrow${o ? ' active' : ''}`} title="Novo slide com layout" onClick={t}><ChevronDown size={14} /></button>}>
          {(close) => <div className="gs-pop-card"><LayoutGrid onPick={(id) => { addSlide(id); close(); }} /></div>}
        </Popover>
      </div>
      <B icon={Undo2} title="Desfazer (Ctrl+Z)" onClick={undo} disabled={!canUndo} />
      <B icon={Redo2} title="Refazer (Ctrl+Y)" onClick={redo} disabled={!canRedo} />
      <B icon={Printer} title="Imprimir (Ctrl+P)" onClick={print} />
      <Select
        value={zoom === 'fit' ? 'Ajustar' : `${zoom}%`} title="Zoom" width={78}
        options={ZOOMS.map((z) => ({ label: z === 'fit' ? 'Ajustar' : `${z}%`, z }))} onChange={(o) => setZoom(o.z)}
      />
      <Sep />
      {toolBtn('select', MousePointer2, 'Selecionar (Esc)')}
      {toolBtn('text', Type, 'Caixa de texto')}
      <Popover button={(t, o) => <button className={`gd-tb-btn${o ? ' active' : ''}`} title="Inserir imagem" onClick={t}><ImagePlus size={18} /></button>}>
        {(close) => (
          <div className="gd-menu gs-menu-static">
            <div className="gd-menu-item" onClick={() => { onImage(); close(); }}><span className="gd-menu-check"><Upload size={16} /></span><span className="gd-menu-label">Fazer upload do computador</span></div>
            <div className="gd-menu-item" onClick={() => { onImageUrl(); close(); }}><span className="gd-menu-check"><Globe size={16} /></span><span className="gd-menu-label">Por URL</span></div>
          </div>
        )}
      </Popover>
      <Popover button={(t, o) => <button className={`gd-tb-btn${o || tool.startsWith('shape:') ? ' active' : ''}`} title="Forma" onClick={t}><Shapes size={18} /></button>}>
        {(close) => (
          <div className="gs-pop-card gs-shape-grid">
            {SHAPES.map((s) => (
              <button key={s.id} title={s.label} onClick={() => { setTool(`shape:${s.id}`); close(); }}>
                <svg viewBox="-2 -2 28 28" width="24" height="24"><path d={shapePath(s.id, 24, 24)} fill="none" stroke="#444746" strokeWidth="1.6" /></svg>
              </button>
            ))}
          </div>
        )}
      </Popover>
      {toolBtn('line', Slash, 'Linha')}
      {toolBtn('arrow', MoveUpRight, 'Seta')}
      <Sep />

      {sel === 'none' && (
        <>
          <button className="gd-tb-select gs-text-btn" onClick={openBg}><ImageIcon size={16} /> Plano de fundo</button>
          <Popover button={(t, o) => <button className={`gd-tb-select gs-text-btn${o ? ' active' : ''}`} onClick={t}><LayoutTemplate size={16} /> Layout <ChevronDown size={14} /></button>}>
            {(close) => <div className="gs-pop-card"><LayoutGrid onPick={(id) => { applyLayout(id); close(); }} /></div>}
          </Popover>
          <button className={`gd-tb-select gs-text-btn${panel === 'theme' ? ' active' : ''}`} onClick={() => openPanel('theme')}><Palette size={16} /> Tema</button>
          <button className={`gd-tb-select gs-text-btn${panel === 'transition' ? ' active' : ''}`} onClick={() => openPanel('transition')}><Clapperboard size={16} /> Transição</button>
        </>
      )}

      {shape && (
        <>
          <ColorButton icon={PaintBucket} title="Cor de preenchimento" current={shape.fill} onPick={(c) => shape.set({ fill: c })} onReset={() => shape.set({ fill: null })} resetLabel="Transparente" />
          <ColorButton icon={Pencil} title="Cor da borda" current={shape.stroke} onPick={(c) => shape.set({ stroke: c })} onReset={() => shape.set({ stroke: null })} resetLabel="Transparente" />
          <Select value={`${shape.strokeWidth ?? 1} px`} title="Espessura da borda" width={64} options={WEIGHTS.map((w) => ({ label: `${w} px`, w }))} onChange={(o) => shape.set(o.w ? { strokeWidth: o.w, stroke: shape.stroke || '#000000' } : { stroke: null })} />
          <Select value={DASHES.find((d) => d.id === (shape.dash || 'solid'))?.label} title="Tracejado da borda" width={96} options={DASHES.map((d) => ({ label: d.label, id: d.id }))} onChange={(o) => shape.set({ dash: o.id })} />
          <Sep />
        </>
      )}
      {image && (
        <>
          <ColorButton icon={Pencil} title="Cor da borda" current={image.stroke} onPick={(c) => image.set({ stroke: c })} onReset={() => image.set({ stroke: null })} resetLabel="Sem borda" />
          <Select value={`${image.strokeWidth ?? 1} px`} title="Espessura da borda" width={64} options={WEIGHTS.slice(1).map((w) => ({ label: `${w} px`, w }))} onChange={(o) => image.set({ strokeWidth: o.w, stroke: image.stroke || '#000000' })} />
          <button className="gd-tb-select gs-text-btn" onClick={image.replace}><Replace size={16} /> Substituir imagem</button>
          <Sep />
        </>
      )}
      {line && (
        <>
          <ColorButton icon={Pencil} title="Cor da linha" current={line.stroke} onPick={(c) => line.set({ stroke: c })} onReset={() => line.set({ stroke: '#000000' })} resetLabel="Preto" />
          <Select value={`${line.strokeWidth ?? 1} px`} title="Espessura da linha" width={64} options={WEIGHTS.slice(1).map((w) => ({ label: `${w} px`, w }))} onChange={(o) => line.set({ strokeWidth: o.w })} />
          <Select value={DASHES.find((d) => d.id === (line.dash || 'solid'))?.label} title="Tracejado" width={96} options={DASHES.map((d) => ({ label: d.label, id: d.id }))} onChange={(o) => line.set({ dash: o.id })} />
          <Select value={line.arrowStart ? 'Início: seta' : 'Início: nada'} title="Início da linha" width={100} options={[{ label: 'Início: nada', v: false }, { label: 'Início: seta', v: true }]} onChange={(o) => line.set({ arrowStart: o.v })} />
          <Select value={line.arrowEnd ? 'Fim: seta' : 'Fim: nada'} title="Fim da linha" width={86} options={[{ label: 'Fim: nada', v: false }, { label: 'Fim: seta', v: true }]} onChange={(o) => line.set({ arrowEnd: o.v })} />
          <Sep />
        </>
      )}

      {text && (
        <>
          <Select
            value={text.state.fontFamily || text.font.family} title="Fonte" width={112}
            options={SLIDE_FONTS.map((f) => ({ label: f, style: { fontFamily: f } }))} onChange={(o) => text.setFont('family', o.label)}
          />
          <Sep />
          <B icon={Minus} title="Diminuir tamanho da fonte (Ctrl+Shift+,)" onClick={() => text.setFont('size', Math.max(1, (text.state.fontSize || text.font.size) - 1))} />
          <input
            className="gd-tb-size" title="Tamanho da fonte" key={text.state.fontSize || text.font.size}
            defaultValue={text.state.fontSize || text.font.size}
            onKeyDown={(e) => { if (e.key === 'Enter') { const n = parseFloat(e.currentTarget.value); if (n > 0) text.setFont('size', Math.min(400, n)); } }}
          />
          <B icon={Plus} title="Aumentar tamanho da fonte (Ctrl+Shift+.)" onClick={() => text.setFont('size', (text.state.fontSize || text.font.size) + 1)} />
          <Sep />
          <B icon={Bold} title="Negrito (Ctrl+B)" active={text.state.bold} onClick={() => text.cmd((c) => c.toggleBold())} />
          <B icon={Italic} title="Itálico (Ctrl+I)" active={text.state.italic} onClick={() => text.cmd((c) => c.toggleItalic())} />
          <B icon={Underline} title="Sublinhado (Ctrl+U)" active={text.state.underline} onClick={() => text.cmd((c) => c.toggleUnderline())} />
          <B icon={Strikethrough} title="Tachado" active={text.state.strike} onClick={() => text.cmd((c) => c.toggleStrike())} />
          <ColorButton icon={Baseline} title="Cor do texto" current={text.state.color || text.font.color} onPick={(c) => text.setFont('color', c)} onReset={() => text.setFont('color', null)} resetLabel="Padrão do tema" />
          <ColorButton icon={Highlighter} title="Cor de destaque" current={text.state.highlight} onPick={(c) => text.cmd((ch) => ch.setHighlight({ color: c }))} onReset={() => text.cmd((c) => c.unsetHighlight())} resetLabel="Nenhuma" />
          <B icon={Link} title="Inserir link (Ctrl+K)" onClick={onLink} disabled={!text.editing} />
          <Sep />
          <Popover button={(t, o) => <button className={`gd-tb-btn${o ? ' active' : ''}`} title="Alinhar" onClick={t}>{{ center: <AlignCenter size={18} />, right: <AlignRight size={18} />, justify: <AlignJustify size={18} /> }[text.state.align] || <AlignLeft size={18} />}</button>}>
            {(close) => (
              <div className="gs-pop-card gs-row">
                {[['left', AlignLeft, 'Esquerda'], ['center', AlignCenter, 'Centro'], ['right', AlignRight, 'Direita'], ['justify', AlignJustify, 'Justificado']].map(([a, I, l]) => (
                  <B key={a} icon={I} title={`Alinhar: ${l}`} active={text.state.align === a} onClick={() => { text.cmd((c) => c.setTextAlign(a)); close(); }} />
                ))}
                <span className="gd-tb-sep" />
                {[['top', AlignVerticalJustifyStart, 'Topo'], ['middle', AlignVerticalJustifyCenter, 'Meio'], ['bottom', AlignVerticalJustifyEnd, 'Base']].map(([v, I, l]) => (
                  <B key={v} icon={I} title={`Alinhamento vertical: ${l}`} active={text.valign === v} onClick={() => { text.setValign(v); close(); }} />
                ))}
              </div>
            )}
          </Popover>
          <Select
            value={LINE_HEIGHTS.find((l) => l.value === String(text.state.lineHeight))?.label || 'Entrelinha'} title="Espaçamento entre linhas" width={92}
            options={LINE_HEIGHTS.map((l) => ({ ...l }))} onChange={(o) => text.cmd((c) => c.setLineHeight(o.value))}
          />
          <B icon={List} title="Lista com marcadores (Ctrl+Shift+8)" active={text.state.list === 'bulletList'} onClick={() => text.cmd((c) => c.toggleBulletList())} />
          <B icon={ListOrdered} title="Lista numerada (Ctrl+Shift+7)" active={text.state.list === 'orderedList'} onClick={() => text.cmd((c) => c.toggleOrderedList())} />
          <B icon={IndentDecrease} title="Diminuir recuo" onClick={() => text.cmd((c) => (text.state.list ? c.liftListItem('listItem') : c.outdent()))} />
          <B icon={IndentIncrease} title="Aumentar recuo" onClick={() => text.cmd((c) => (text.state.list ? c.sinkListItem('listItem') : c.indent()))} />
          <B icon={RemoveFormatting} title="Limpar formatação (Ctrl+\)" onClick={() => text.clear()} />
          <Sep />
        </>
      )}
      {sel !== 'none' && (
        <button className={`gd-tb-select gs-text-btn${panel === 'format' ? ' active' : ''}`} onClick={() => openPanel('format')}><SlidersHorizontal size={16} /> Opções de formatação</button>
      )}
    </div>
  );
}
