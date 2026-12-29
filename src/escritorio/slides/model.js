// Modelo do gEdition Slides (vindo do gEdition Slides).
// Coordenadas em px de 96 px/pol; tamanhos de fonte em pt.
//
// pres = { size: { w, h }, theme, media: { id: 'data:image/…' }, slides: [slide],
//          backdrops: { id: [el] } }   desenhos do modelo de slides do arquivo, só para mostrar
// slide = { id, layout, backdrop: id | null, bg: '#hex' | null (cor do tema), bgMedia: id | null, notes, hidden,
//           transition: { type, duration }, elements: [el] }
// el (tipos):
//   shape:  { id, type, shape, geom: [{ w, h, d, fill, stroke }] | null (contorno de forma livre), x, y, w, h, rot, flipH, flipV, fill, stroke, strokeWidth, dash,
//             text: TipTap JSON | null, font: { family, size, color } | null, valign, pad:[t,r,b,l], ph, autoHeight }
//   image:  { id, type, media: id | null, external: 'https://…' | null, alt, crop: [t,r,b,l] em frações | null, x, y, w, h, rot, flipH, flipV, stroke, strokeWidth }
//   line:   { id, type, x1, y1, x2, y2, stroke, strokeWidth, dash, arrowStart, arrowEnd }
//   locked: { id, type, kind, label, x, y, w, h, rot }   objeto que o editor mostra, mas não edita

const ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';
// Sorteado, e não pela hora: duas pessoas podem criar objetos no mesmo instante.
export const uid = (p = 'e') => p + Array.from(globalThis.crypto.getRandomValues(new Uint8Array(12)), (n) => ID_CHARS[n % 36]).join('');

export const SLIDE_SIZES = [
  { id: '16:9', label: 'Widescreen 16:9 (25,4 × 14,29 cm)', w: 960, h: 540 },
  { id: '16:10', label: 'Widescreen 16:10 (25,4 × 15,88 cm)', w: 960, h: 600 },
  { id: '4:3', label: 'Padrão 4:3 (25,4 × 19,05 cm)', w: 960, h: 720 },
  { id: 'wide', label: 'Tela ampla do PowerPoint (33,87 × 19,05 cm)', w: 1280, h: 720 },
  { id: 'a4', label: 'A4 paisagem (29,7 × 21 cm)', w: 1123, h: 794 },
];

// Temas: fundo, fontes e cores do título e do corpo, cores de destaque.
export const THEMES = [
  { id: 'simples', name: 'Simples claro', bg: '#ffffff', titleFont: 'Arial', bodyFont: 'Arial', title: '#000000', body: '#595959', accent: ['#3f80ea', '#e8710a', '#34a853', '#9334e6'] },
  { id: 'escuro', name: 'Simples escuro', bg: '#202124', titleFont: 'Arial', bodyFont: 'Arial', title: '#ffffff', body: '#bdc1c6', accent: ['#8ab4f8', '#fdd663', '#81c995', '#f28b82'] },
  { id: 'oceano', name: 'Oceano', bg: '#0b3954', titleFont: 'Trebuchet MS', bodyFont: 'Trebuchet MS', title: '#ffffff', body: '#bfd7ea', accent: ['#ff5a5f', '#ffe066', '#087e8b', '#c81d25'] },
  { id: 'papel', name: 'Papel', bg: '#f5f0e6', titleFont: 'Georgia', bodyFont: 'Georgia', title: '#3e2f1c', body: '#5c4a33', accent: ['#b5651d', '#6b8f71', '#a23e48', '#33658a'] },
  { id: 'coral', name: 'Coral', bg: '#fff5f0', titleFont: 'Verdana', bodyFont: 'Verdana', title: '#d1495b', body: '#30343f', accent: ['#d1495b', '#edae49', '#00798c', '#30638e'] },
  { id: 'floresta', name: 'Floresta', bg: '#1b4332', titleFont: 'Georgia', bodyFont: 'Arial', title: '#d8f3dc', body: '#b7e4c7', accent: ['#95d5b2', '#ffd166', '#ef476f', '#74c69d'] },
  { id: 'ardosia', name: 'Ardósia', bg: '#2b2d42', titleFont: 'Tahoma', bodyFont: 'Tahoma', title: '#edf2f4', body: '#c9ced6', accent: ['#ef233c', '#8d99ae', '#ffb703', '#219ebc'] },
  { id: 'ceu', name: 'Céu', bg: '#eef4ff', titleFont: 'Calibri', bodyFont: 'Calibri', title: '#1d3557', body: '#457b9d', accent: ['#e63946', '#1d3557', '#a8dadc', '#f4a261'] },
];
export const DEFAULT_TRANSITION = { type: 'none', duration: 0.5 };
export const themeOf = (id) => THEMES.find((t) => t.id === id) || THEMES[0];

const PLACEHOLDER_HINT = {
  title: 'Clique para adicionar um título',
  subtitle: 'Clique para adicionar um subtítulo',
  body: 'Clique para adicionar texto',
};
export const placeholderHint = (ph) => PLACEHOLDER_HINT[ph] || '';

// Fonte efetiva do elemento: a sua própria ou a do tema conforme o tipo de espaço reservado.
export function fontOf(el, theme) {
  const t = themeOf(theme);
  const isTitle = el.ph === 'title';
  const base = isTitle
    ? { family: t.titleFont, size: 32, color: t.title }
    : el.ph === 'subtitle' ? { family: t.bodyFont, size: 18, color: t.body } : { family: t.bodyFont, size: 16, color: t.body };
  return { ...base, ...(el.font || {}) };
}

export const emptyText = () => ({ type: 'doc', content: [{ type: 'paragraph' }] });
export const textDoc = (lines, attrs = {}) => ({
  type: 'doc',
  content: (Array.isArray(lines) ? lines : [lines]).map((l) => ({
    type: 'paragraph', attrs, ...(l ? { content: [{ type: 'text', text: l }] } : {}),
  })),
});
export function plainText(doc) {
  const out = [];
  const walk = (n) => {
    if (n.type === 'text') out.push(n.text);
    if (n.type === 'hardBreak') out.push('\n');
    (n.content || []).forEach(walk);
    if (['paragraph', 'heading'].includes(n.type)) out.push('\n');
  };
  if (doc) walk(doc);
  return out.join('').replace(/\n+$/, '');
}
export const isEmptyText = (doc) => !plainText(doc).trim();

export const DEFAULT_PAD = [4.8, 9.6, 4.8, 9.6];

export function shapeEl(props) {
  return {
    id: uid(), type: 'shape', shape: 'rect', x: 0, y: 0, w: 100, h: 100, rot: 0, flipH: false, flipV: false,
    fill: null, stroke: null, strokeWidth: 1, dash: 'solid', text: null, font: null,
    valign: 'top', pad: DEFAULT_PAD, ph: null, autoHeight: false, ...props,
  };
}

// ---------- Layouts (frações do tamanho do slide) ----------
const ph = (kind, fx, fy, fw, fh, extra = {}) => ({ kind, fx, fy, fw, fh, ...extra });
export const LAYOUTS = [
  { id: 'title', name: 'Slide de título', items: [ph('title', 0.07, 0.25, 0.86, 0.3, { size: 52, align: 'center', valign: 'bottom' }), ph('subtitle', 0.07, 0.58, 0.86, 0.15, { align: 'center' })] },
  { id: 'section', name: 'Cabeçalho da seção', items: [ph('title', 0.07, 0.35, 0.86, 0.3, { size: 36, valign: 'middle' })] },
  { id: 'titleBody', name: 'Título e corpo', items: [ph('title', 0.07, 0.08, 0.86, 0.15, { valign: 'middle' }), ph('body', 0.07, 0.26, 0.86, 0.64, { bullets: true })] },
  { id: 'twoCol', name: 'Título e duas colunas', items: [ph('title', 0.07, 0.08, 0.86, 0.15, { valign: 'middle' }), ph('body', 0.07, 0.26, 0.41, 0.64, { bullets: true }), ph('body', 0.52, 0.26, 0.41, 0.64, { bullets: true })] },
  { id: 'titleOnly', name: 'Somente título', items: [ph('title', 0.07, 0.08, 0.86, 0.15, { valign: 'middle' })] },
  { id: 'oneCol', name: 'Uma coluna de texto', items: [ph('title', 0.07, 0.1, 0.36, 0.2, { size: 24, valign: 'bottom' }), ph('body', 0.07, 0.33, 0.36, 0.55, { size: 14 })] },
  { id: 'mainPoint', name: 'Ponto principal', items: [ph('title', 0.07, 0.15, 0.7, 0.68, { size: 40, valign: 'middle' })] },
  { id: 'caption', name: 'Legenda', items: [ph('body', 0.07, 0.8, 0.86, 0.12, { valign: 'middle' })] },
  { id: 'bigNumber', name: 'Número grande', items: [ph('title', 0.07, 0.2, 0.86, 0.4, { size: 96, align: 'center', valign: 'bottom' }), ph('body', 0.07, 0.62, 0.86, 0.2, { align: 'center' })] },
  { id: 'blank', name: 'Em branco', items: [] },
];

function placeholderEl(item, size) {
  const attrs = item.align ? { textAlign: item.align } : {};
  const text = item.bullets
    ? { type: 'doc', content: [{ type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph' }] }] }] }
    : { type: 'doc', content: [{ type: 'paragraph', attrs }] };
  return shapeEl({
    ph: item.kind, x: item.fx * size.w, y: item.fy * size.h, w: item.fw * size.w, h: item.fh * size.h,
    text, valign: item.valign || 'top', font: item.size ? { size: item.size } : null,
  });
}

export function newSlide(layoutId, size) {
  const layout = LAYOUTS.find((l) => l.id === layoutId) || LAYOUTS[2];
  return {
    id: uid('s'), bg: null, bgMedia: null, backdrop: null, layout: layout.id, notes: '', hidden: false, transition: DEFAULT_TRANSITION,
    elements: layout.items.map((it) => placeholderEl(it, size)),
  };
}

// Troca o layout de um slide: reaproveita o conteúdo dos espaços reservados do mesmo tipo.
export function applyLayout(slide, layoutId, size) {
  const layout = LAYOUTS.find((l) => l.id === layoutId);
  if (!layout) return slide;
  const pool = slide.elements.filter((e) => e.ph);
  const others = slide.elements.filter((e) => !e.ph);
  const placed = layout.items.map((it) => {
    const fresh = placeholderEl(it, size);
    const i = pool.findIndex((p) => (p.ph === it.kind) || (p.ph !== 'title' && it.kind !== 'title'));
    if (i < 0) return fresh;
    const [old] = pool.splice(i, 1);
    return { ...fresh, text: old.text, font: old.font || fresh.font, id: old.id };
  });
  // Espaços reservados que sobraram e têm conteúdo continuam no slide.
  const leftovers = pool.filter((p) => !isEmptyText(p.text));
  return { ...slide, layout: layoutId, elements: [...placed, ...leftovers, ...others] };
}

export function newPresentation() {
  const size = { w: 960, h: 540 };
  return { size, theme: 'simples', media: {}, backdrops: {}, slides: [newSlide('title', size)] };
}

// Caixa delimitadora (sem rotação) de qualquer elemento.
export function bbox(el) {
  if (el.type === 'line') {
    return { x: Math.min(el.x1, el.x2), y: Math.min(el.y1, el.y2), w: Math.abs(el.x2 - el.x1), h: Math.abs(el.y2 - el.y1) };
  }
  return { x: el.x, y: el.y, w: el.w, h: el.h };
}

export function moveEl(el, dx, dy) {
  if (el.type === 'line') return { ...el, x1: el.x1 + dx, y1: el.y1 + dy, x2: el.x2 + dx, y2: el.y2 + dy };
  return { ...el, x: el.x + dx, y: el.y + dy };
}

// Atualiza a caixa (usado por alinhar/distribuir e pelo painel de formatação).
export function setBox(el, box) {
  if (el.type !== 'line') return { ...el, ...box };
  const b = bbox(el);
  const sx = b.w ? (box.w ?? b.w) / b.w : 1;
  const sy = b.h ? (box.h ?? b.h) / b.h : 1;
  const nx = box.x ?? b.x;
  const ny = box.y ?? b.y;
  return {
    ...el,
    x1: nx + (el.x1 - b.x) * sx, x2: nx + (el.x2 - b.x) * sx,
    y1: ny + (el.y1 - b.y) * sy, y2: ny + (el.y2 - b.y) * sy,
  };
}

export function cloneEl(el, offset = 0) {
  const c = JSON.parse(JSON.stringify(el));
  c.id = uid();
  return offset ? moveEl(c, offset, offset) : c;
}
