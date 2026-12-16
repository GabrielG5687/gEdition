// Gravação de .pptx com a biblioteca pptxgenjs, a partir do modelo do editor.
import pptxgen from 'pptxgenjs';
import JSZip from 'jszip';
import { SHAPE_BY_ID } from './shapes.js';
import { fontOf, themeOf, DEFAULT_PAD } from './model.js';

const IN = (px) => px / 96;
const PT = (px) => px * 0.75;
const hex = (c) => (c || '').replace('#', '').toUpperCase();
const DASH = { solid: 'solid', dash: 'dash', dot: 'sysDot', dashDot: 'dashDot' };

// Texto do TipTap → lista de trechos do pptxgenjs (um parágrafo termina com breakLine).
export function textRuns(doc) {
  const paras = [];
  const para = (node, extra) => {
    const runs = [];
    const a = node.attrs || {};
    const popts = {
      align: a.textAlign && a.textAlign !== 'left' ? a.textAlign : undefined,
      lineSpacingMultiple: a.lineHeight ? Number(a.lineHeight) : undefined,
      paraSpaceBefore: a.spaceBefore ?? undefined,
      paraSpaceAfter: a.spaceAfter ?? undefined,
      ...extra,
    };
    (node.content || []).forEach((c) => {
      if (c.type === 'hardBreak') { runs.push({ text: '', options: { ...popts, softBreakBefore: true } }); return; }
      if (c.type !== 'text') return;
      const o = { ...popts };
      (c.marks || []).forEach((m) => {
        if (m.type === 'bold') o.bold = true;
        if (m.type === 'italic') o.italic = true;
        if (m.type === 'underline') o.underline = { style: 'sng' };
        if (m.type === 'strike') o.strike = 'sngStrike';
        if (m.type === 'subscript') o.subscript = true;
        if (m.type === 'superscript') o.superscript = true;
        if (m.type === 'link' && m.attrs?.href) o.hyperlink = { url: m.attrs.href };
        if (m.type === 'highlight') o.highlight = hex(m.attrs?.color || '#ffff00');
        if (m.type === 'textStyle') {
          if (m.attrs?.color) o.color = hex(m.attrs.color);
          if (m.attrs?.fontSize) o.fontSize = Number(m.attrs.fontSize);
          if (m.attrs?.fontFamily) o.fontFace = m.attrs.fontFamily.split(',')[0].replace(/['"]/g, '').trim();
        }
      });
      runs.push({ text: c.text, options: o });
    });
    if (!runs.length) runs.push({ text: '', options: { ...popts } });
    paras.push(runs);
  };
  const walk = (nodes, level, list) => (nodes || []).forEach((n) => {
    if (n.type === 'paragraph') para(n, list ? { bullet: list === 'orderedList' ? { type: 'number' } : true, indentLevel: level } : {});
    else if (n.type === 'bulletList' || n.type === 'orderedList') {
      (n.content || []).forEach((li) => walk(li.content, list ? level + 1 : level, n.type));
    }
  });
  walk(doc?.content, 0, null);
  // Quebra de linha ao fim de cada parágrafo, exceto o último.
  return paras.flatMap((runs, i) => {
    if (i < paras.length - 1) runs[runs.length - 1].options.breakLine = true;
    return runs;
  });
}

export async function exportPptx(pres) {
  const pptx = new pptxgen();
  const { w: W, h: H } = pres.size;
  pptx.defineLayout({ name: 'GEDITION', width: IN(W), height: IN(H) });
  pptx.layout = 'GEDITION';
  pptx.title = pres.title;
  const theme = themeOf(pres.theme);
  for (const sl of pres.slides) {
    const s = pptx.addSlide();
    if (sl.bgImage) s.background = { data: sl.bgImage };
    else s.background = { color: hex(sl.bg || theme.bg) };
    if (sl.hidden) s.hidden = true;
    if (sl.notes) s.addNotes(sl.notes);
    for (const el of sl.elements) {
      if (el.type === 'line') {
        s.addShape('line', {
          x: IN(Math.min(el.x1, el.x2)), y: IN(Math.min(el.y1, el.y2)),
          w: IN(Math.abs(el.x2 - el.x1)), h: IN(Math.abs(el.y2 - el.y1)),
          flipH: el.x2 < el.x1, flipV: el.y2 < el.y1,
          line: {
            color: hex(el.stroke || '#000000'), width: PT(el.strokeWidth || 1), dashType: DASH[el.dash] || 'solid',
            beginArrowType: el.arrowStart ? 'triangle' : undefined, endArrowType: el.arrowEnd ? 'triangle' : undefined,
          },
        });
        continue;
      }
      const box = { x: IN(el.x), y: IN(el.y), w: IN(el.w), h: IN(el.h), rotate: el.rot || 0, flipH: !!el.flipH, flipV: !!el.flipV };
      if (el.type === 'image') {
        const img = el.src.startsWith('data:') ? { data: el.src } : { path: el.src };
        s.addImage({ ...box, ...img });
        continue;
      }
      const shape = SHAPE_BY_ID[el.shape]?.prst || 'rect';
      const look = {
        ...(el.fill ? { fill: { color: hex(el.fill) } } : {}),
        ...(el.stroke ? { line: { color: hex(el.stroke), width: PT(el.strokeWidth || 1), dashType: DASH[el.dash] || 'solid' } } : {}),
      };
      const runs = el.text ? textRuns(el.text) : [];
      if (runs.some((r) => r.text)) {
        const f = fontOf(el, pres.theme);
        const pad = el.pad || DEFAULT_PAD;
        s.addText(runs, {
          ...box, ...look, shape,
          fontFace: f.family, fontSize: f.size, color: hex(f.color),
          valign: el.valign || 'top', margin: [PT(pad[3]), PT(pad[1]), PT(pad[2]), PT(pad[0])],
          fit: el.autoHeight ? 'resize' : 'none', wrap: true,
        });
      } else if (el.fill || el.stroke) {
        s.addShape(shape, { ...box, ...look });
      }
    }
  }
  const blob = await pptx.write({ outputType: 'blob' });
  if (!pres.slides.some((sl) => sl.transition && sl.transition.type !== 'none')) return blob;
  // O pptxgenjs não grava transições: acrescenta <p:transition> em cada slide.
  const zip = await JSZip.loadAsync(blob);
  await Promise.all(pres.slides.map(async (sl, i) => {
    const xml = transitionXml(sl.transition);
    const path = `ppt/slides/slide${i + 1}.xml`;
    const file = zip.file(path);
    if (!xml || !file) return;
    let src = await file.async('string');
    src = src.replace(/<p:transition[\s\S]*?<\/p:transition>|<p:transition[^>]*\/>/g, '');
    src = src.includes('</p:clrMapOvr>') ? src.replace('</p:clrMapOvr>', `</p:clrMapOvr>${xml}`) : src.replace('</p:cSld>', `</p:cSld>${xml}`);
    zip.file(path, src);
  }));
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', compression: 'DEFLATE' });
}

// Tipo de transição do editor → elemento OOXML (velocidade aproximada por spd).
function transitionXml(t) {
  if (!t || t.type === 'none') return '';
  const d = t.duration ?? 0.5;
  const spd = d < 0.6 ? 'fast' : d <= 0.9 ? 'med' : 'slow';
  const inner = {
    fade: '<p:fade/>', slideLeft: '<p:push dir="l"/>', slideRight: '<p:push dir="r"/>', slideUp: '<p:push dir="u"/>',
    zoom: '<p:zoom/>', flip: '<p:split orient="vert" dir="out"/>',
  }[t.type];
  return inner ? `<p:transition spd="${spd}">${inner}</p:transition>` : '';
}
