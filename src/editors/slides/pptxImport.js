// Leitura de .pptx no navegador (ZIP de XMLs) para o modelo do editor.
// Mantém: tamanho do slide, fundo (cor/imagem), formas com preenchimento/borda/giro, texto rico
// (negrito, itálico, sublinhado, tachado, cor, tamanho, fonte, destaque, links, alinhamento,
// entrelinha, marcadores), estilos herdados do layout/mestre/tema, linhas e setas, imagens,
// grupos, notas do apresentador e slides ocultos.
import JSZip from 'jszip';
import { SHAPE_BY_PRST } from './shapes.js';
import { uid, DEFAULT_PAD } from './model.js';

const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const EMU_PX = 9525;

const parseXml = (s) => new DOMParser().parseFromString(s, 'application/xml');
const kids = (el, name) => (el ? Array.from(el.children).filter((c) => c.localName === name) : []);
const kid = (el, name) => kids(el, name)[0] || null;

// <p:transition> (às vezes dentro de mc:AlternateContent) → { type, duration }.
function readTransition(doc) {
  const all = Array.from(doc.getElementsByTagNameNS('*', 'transition'));
  const tr = all.find((t) => t.parentElement?.localName === 'Choice') || all[0];
  if (!tr) return { type: 'none', duration: 0.5 };
  const durMs = Number(tr.getAttribute('p14:dur') || tr.getAttributeNS('http://schemas.microsoft.com/office/powerpoint/2010/main', 'dur'));
  const spd = tr.getAttribute('spd');
  const duration = durMs ? durMs / 1000 : spd === 'fast' ? 0.5 : spd === 'slow' ? 1 : 0.75;
  const fx = Array.from(tr.children).find((c) => c.localName !== 'sndAc' && c.localName !== 'extLst');
  if (!fx) return { type: 'none', duration };
  const dir = fx.getAttribute('dir');
  const type = {
    fade: 'fade', dissolve: 'fade', push: dir === 'r' ? 'slideRight' : dir === 'u' || dir === 'd' ? 'slideUp' : 'slideLeft',
    cover: dir === 'r' ? 'slideRight' : dir === 'u' || dir === 'd' ? 'slideUp' : 'slideLeft', pull: 'slideLeft', wipe: 'slideLeft',
    zoom: 'zoom', newsflash: 'zoom', split: 'flip', flip: 'flip', cube: 'flip', box: 'flip', gallery: 'slideLeft',
  }[fx.localName] || 'fade';
  return { type, duration };
}
const desc = (el, name) => (el ? el.getElementsByTagNameNS('*', name)[0] || null : null);
const path = (el, ...names) => names.reduce((acc, n) => kid(acc, n), el);
const num = (el, a, d = null) => (el && el.getAttribute(a) != null ? Number(el.getAttribute(a)) : d);

function resolve(base, target) {
  if (target.startsWith('/')) return target.slice(1);
  const parts = base.split('/').slice(0, -1);
  target.split('/').forEach((p) => { if (p === '..') parts.pop(); else if (p !== '.') parts.push(p); });
  return parts.join('/');
}
async function readXml(zip, name) {
  const f = name && zip.file(name);
  return f ? parseXml(await f.async('string')) : null;
}
async function readRels(zip, part) {
  const i = part.lastIndexOf('/');
  const doc = await readXml(zip, `${part.slice(0, i)}/_rels/${part.slice(i + 1)}.rels`);
  const map = {};
  if (!doc) return map;
  Array.from(doc.getElementsByTagNameNS('*', 'Relationship')).forEach((r) => {
    const external = r.getAttribute('TargetMode') === 'External';
    map[r.getAttribute('Id')] = {
      type: r.getAttribute('Type') || '',
      target: external ? null : resolve(part, r.getAttribute('Target')),
      url: external ? r.getAttribute('Target') : null,
    };
  });
  return map;
}
const relOfType = (rels, suffix) => Object.values(rels).find((r) => r.type.endsWith(suffix))?.target;

// ---------- tema: cores e fontes ----------
function readTheme(doc) {
  const colors = {};
  const scheme = desc(doc, 'clrScheme');
  if (scheme) {
    Array.from(scheme.children).forEach((el) => {
      const c = el.firstElementChild;
      if (c) colors[el.localName] = c.getAttribute('val') || c.getAttribute('lastClr');
    });
  }
  const major = desc(desc(doc, 'majorFont'), 'latin')?.getAttribute('typeface') || 'Calibri';
  const minor = desc(desc(doc, 'minorFont'), 'latin')?.getAttribute('typeface') || 'Calibri';
  return { colors, major, minor };
}

function applyMods(hex, el) {
  let [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const v = (n) => Number(kid(el, n)?.getAttribute('val')) / 100000;
  if (kid(el, 'lumMod') || kid(el, 'lumOff')) {
    const m = kid(el, 'lumMod') ? v('lumMod') : 1;
    const o = kid(el, 'lumOff') ? v('lumOff') : 0;
    [r, g, b] = [r, g, b].map((x) => Math.min(255, Math.max(0, x * m + 255 * o)));
  }
  if (kid(el, 'shade')) [r, g, b] = [r, g, b].map((x) => x * v('shade'));
  if (kid(el, 'tint')) [r, g, b] = [r, g, b].map((x) => x + (255 - x) * (1 - v('tint')));
  return `#${[r, g, b].map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;
}

const SCHEME_MAP = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' };
const PRESET = { black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', gray: '808080' };
function colorEl(c, theme) {
  if (!c) return null;
  let hex = null;
  if (c.localName === 'srgbClr') hex = c.getAttribute('val');
  else if (c.localName === 'sysClr') hex = c.getAttribute('lastClr');
  else if (c.localName === 'prstClr') hex = PRESET[c.getAttribute('val')] || '000000';
  else if (c.localName === 'schemeClr') {
    const v = c.getAttribute('val');
    hex = theme.colors[SCHEME_MAP[v] || v];
  }
  return hex ? applyMods(hex, c) : null;
}
// Cor de preenchimento de um elemento que contém solidFill/gradFill/noFill. undefined = não definido.
function fillOf(parent, theme) {
  if (!parent) return undefined;
  if (kid(parent, 'noFill')) return null;
  const solid = kid(parent, 'solidFill');
  if (solid) return colorEl(solid.firstElementChild, theme);
  const grad = kid(parent, 'gradFill');
  if (grad) return colorEl(desc(grad, 'gs')?.firstElementChild, theme);
  return undefined;
}

// ---------- estilos de texto herdados ----------
// Propriedades de um nível de lista (lvlNpPr): alinhamento, marcador e defRPr.
function readLvl(lvl, theme) {
  if (!lvl) return {};
  const out = {};
  const algn = lvl.getAttribute('algn');
  if (algn) out.align = { ctr: 'center', r: 'right', just: 'justify', dist: 'justify' }[algn] || 'left';
  if (kid(lvl, 'buNone')) out.bullet = 'none';
  else if (kid(lvl, 'buAutoNum')) out.bullet = 'number';
  else if (kid(lvl, 'buChar')) out.bullet = 'char';
  const lnPct = num(path(lvl, 'lnSpc', 'spcPct'), 'val');
  if (lnPct != null) out.lineHeight = lnPct / 100000;
  const def = kid(lvl, 'defRPr');
  if (def) Object.assign(out, readRunProps(def, theme));
  return out;
}
function readRunProps(rPr, theme) {
  const o = {};
  if (!rPr) return o;
  if (rPr.getAttribute('sz')) o.size = Number(rPr.getAttribute('sz')) / 100;
  if (rPr.getAttribute('b') != null) o.bold = rPr.getAttribute('b') === '1';
  if (rPr.getAttribute('i') != null) o.italic = rPr.getAttribute('i') === '1';
  if (rPr.getAttribute('u') != null) o.underline = rPr.getAttribute('u') !== 'none';
  if (rPr.getAttribute('strike') != null) o.strike = rPr.getAttribute('strike') !== 'noStrike';
  const base = num(rPr, 'baseline');
  if (base) o.baseline = base;
  const c = fillOf(rPr, theme);
  if (c) o.color = c;
  const latin = kid(rPr, 'latin')?.getAttribute('typeface');
  if (latin) o.family = latin === '+mj-lt' ? theme.major : latin === '+mn-lt' ? theme.minor : latin;
  const hl = kid(rPr, 'highlight');
  if (hl) o.highlight = colorEl(hl.firstElementChild, theme);
  return o;
}
function lstLevels(lst, theme) {
  const out = {};
  if (!lst) return out;
  for (let i = 1; i <= 9; i++) out[i - 1] = readLvl(kid(lst, `lvl${i}pPr`), theme);
  return out;
}
const mergeLvls = (...lists) => {
  const out = {};
  for (let i = 0; i < 9; i++) out[i] = Object.assign({}, ...lists.map((l) => (l && l[i]) || {}));
  return out;
};

function placeholderInfo(sp) {
  const ph = desc(path(sp, 'nvSpPr', 'nvPr') || path(sp, 'nvPicPr', 'nvPr') || path(sp, 'nvGraphicFramePr', 'nvPr'), 'ph');
  if (!ph) return null;
  return { type: ph.getAttribute('type') || 'body', idx: ph.getAttribute('idx') };
}
function xfrmOf(spPr) {
  const x = kid(spPr, 'xfrm');
  const off = kid(x, 'off');
  const ext = kid(x, 'ext');
  if (!off || !ext) return null;
  return {
    x: num(off, 'x'), y: num(off, 'y'), w: num(ext, 'cx'), h: num(ext, 'cy'),
    rot: num(x, 'rot', 0) / 60000, flipH: x.getAttribute('flipH') === '1', flipV: x.getAttribute('flipV') === '1',
  };
}

// Espaços reservados do layout e do mestre: posição, bodyPr e níveis de texto.
function indexPlaceholders(doc, theme) {
  const out = { byIdx: {}, byType: {} };
  if (!doc) return out;
  Array.from(doc.getElementsByTagNameNS('*', 'sp')).forEach((sp) => {
    const ph = placeholderInfo(sp);
    if (!ph) return;
    const body = kid(sp, 'txBody');
    const spPr = kid(sp, 'spPr');
    const info = {
      xfrm: xfrmOf(spPr), bodyPr: kid(body, 'bodyPr'), lvls: lstLevels(kid(body, 'lstStyle'), theme),
      fill: fillOf(spPr, theme), stroke: fillOf(kid(spPr, 'ln'), theme),
    };
    if (ph.idx) out.byIdx[ph.idx] = info;
    if (!out.byType[ph.type]) out.byType[ph.type] = info;
  });
  return out;
}

const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', webp: 'image/webp' };

export async function importPptx(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const presPath = 'ppt/presentation.xml';
  const presDoc = await readXml(zip, presPath);
  if (!presDoc) throw new Error('Arquivo não é um PPTX válido');
  const sz = desc(presDoc, 'sldSz');
  const size = { w: Math.round(num(sz, 'cx', 9144000) / EMU_PX), h: Math.round(num(sz, 'cy', 5143500) / EMU_PX) };
  const px = (emu) => emu / EMU_PX;
  const presRels = await readRels(zip, presPath);
  const cache = {};
  const loadPart = async (p) => {
    if (!p) return { doc: null, rels: {} };
    if (!cache[p]) cache[p] = Promise.all([readXml(zip, p), readRels(zip, p)]).then(([doc, rels]) => ({ doc, rels }));
    return cache[p];
  };
  const imageData = async (target) => {
    const ext = target?.split('.').pop().toLowerCase();
    const file = target && zip.file(target);
    if (!file || !MIME[ext]) return null; // EMF/WMF não são exibíveis no navegador
    return `data:${MIME[ext]};base64,${await file.async('base64')}`;
  };

  const slides = [];
  for (const sid of Array.from(presDoc.getElementsByTagNameNS('*', 'sldId'))) {
    const slidePath = presRels[sid.getAttributeNS(NS_R, 'id')]?.target;
    const slide = await loadPart(slidePath);
    if (!slide.doc) continue;
    const layout = await loadPart(relOfType(slide.rels, '/slideLayout'));
    const master = await loadPart(relOfType(layout.rels, '/slideMaster'));
    const theme = readTheme((await loadPart(relOfType(master.rels, '/theme'))).doc);
    const lph = indexPlaceholders(layout.doc, theme);
    const mph = indexPlaceholders(master.doc, theme);
    const txStyles = desc(master.doc, 'txStyles');
    const masterStyle = {
      title: lstLevels(kid(txStyles, 'titleStyle'), theme),
      body: lstLevels(kid(txStyles, 'bodyStyle'), theme),
      other: lstLevels(kid(txStyles, 'otherStyle'), theme),
    };

    // Fundo: slide → layout → mestre.
    let bg = null;
    let bgImage = null;
    for (const part of [slide, layout, master]) {
      const bgEl = path(part.doc?.documentElement, 'cSld', 'bg');
      if (!bgEl) continue;
      const bgPr = kid(bgEl, 'bgPr');
      const blip = desc(kid(bgPr, 'blipFill'), 'blip');
      if (blip) { bgImage = await imageData(part.rels[blip.getAttributeNS(NS_R, 'embed')]?.target); if (bgImage) break; }
      const c = bgPr ? fillOf(bgPr, theme) : colorEl(kid(bgEl, 'bgRef')?.firstElementChild, theme);
      if (c) { bg = c; break; }
    }

    const elements = [];
    const inherited = (ph) => {
      if (!ph) return {};
      const pick = (idx) => (ph.idx && idx.byIdx[ph.idx]) || idx.byType[ph.type] || {};
      return { l: pick(lph), m: pick(mph) };
    };

    // Texto → JSON do TipTap. `lvls` são os níveis herdados (mestre + layout + caixa).
    const readText = (txBody, lvls, isBodyPh, rels, fontScale) => {
      const blocks = [];
      let list = null; // { type, items }
      kids(txBody, 'p').forEach((p) => {
        const pPr = kid(p, 'pPr');
        const lvl = num(pPr, 'lvl', 0);
        const own = readLvl(pPr, theme);
        const base = lvls[lvl] || {};
        const eff = { ...base, ...own };
        const attrs = {};
        if (eff.align && eff.align !== 'left') attrs.textAlign = eff.align;
        if (eff.lineHeight && Math.abs(eff.lineHeight - 1) > 0.01) attrs.lineHeight = String(Math.round(eff.lineHeight * 100) / 100);
        const bef = num(path(pPr, 'spcBef', 'spcPts'), 'val');
        const aft = num(path(pPr, 'spcAft', 'spcPts'), 'val');
        if (bef) attrs.spaceBefore = bef / 100;
        if (aft) attrs.spaceAfter = aft / 100;
        const content = [];
        Array.from(p.children).forEach((r) => {
          if (r.localName === 'br') { content.push({ type: 'hardBreak' }); return; }
          if (r.localName !== 'r' && r.localName !== 'fld') return;
          const text = kid(r, 't')?.textContent || '';
          if (!text) return;
          const rp = { ...readRunProps(kid(r, 'rPr'), theme) };
          // Só grava nas marcas o que difere do padrão do nível (o resto vem da fonte da caixa).
          const marks = [];
          const val = (k) => (rp[k] != null ? rp[k] : base[k]);
          if (val('bold')) marks.push({ type: 'bold' });
          if (val('italic')) marks.push({ type: 'italic' });
          if (val('underline')) marks.push({ type: 'underline' });
          if (val('strike')) marks.push({ type: 'strike' });
          if (rp.baseline > 0) marks.push({ type: 'superscript' });
          if (rp.baseline < 0) marks.push({ type: 'subscript' });
          if (rp.highlight) marks.push({ type: 'highlight', attrs: { color: rp.highlight } });
          const link = desc(kid(r, 'rPr'), 'hlinkClick')?.getAttributeNS(NS_R, 'id');
          if (link && rels[link]?.url) marks.push({ type: 'link', attrs: { href: rels[link].url } });
          const ts = {};
          const size = val('size');
          if (size) ts.fontSize = Math.round(size * fontScale * 10) / 10;
          if (val('color')) ts.color = val('color');
          if (val('family')) ts.fontFamily = val('family');
          if (Object.keys(ts).length) marks.push({ type: 'textStyle', attrs: ts });
          content.push({ type: 'text', text, ...(marks.length ? { marks } : {}) });
        });
        const node = { type: 'paragraph', ...(Object.keys(attrs).length ? { attrs } : {}), ...(content.length ? { content } : {}) };
        const bullet = eff.bullet === 'none' ? null : eff.bullet || null;
        const wantList = bullet && (own.bullet || isBodyPh) && content.length;
        if (wantList) {
          const type = bullet === 'number' ? 'orderedList' : 'bulletList';
          if (!list || list.type !== type) { list = { type, content: [] }; blocks.push(list); }
          // Níveis: aninha a partir do último item.
          let target = list;
          for (let i = 0; i < lvl; i++) {
            const last = target.content[target.content.length - 1];
            if (!last) break;
            let sub = last.content.find((c) => c.type === type);
            if (!sub) { sub = { type, content: [] }; last.content.push(sub); }
            target = sub;
          }
          target.content.push({ type: 'listItem', content: [node] });
        } else {
          list = null;
          blocks.push(node);
        }
      });
      return { type: 'doc', content: blocks.length ? blocks : [{ type: 'paragraph' }] };
    };

    const addShape = (sp, t) => {
      const spPr = kid(sp, 'spPr');
      const ph = placeholderInfo(sp);
      const inh = inherited(ph);
      const raw = xfrmOf(spPr) || (inh.l?.xfrm || inh.m?.xfrm);
      if (!raw) return;
      const b = t(raw);
      const prst = kid(spPr, 'prstGeom')?.getAttribute('prst') || 'rect';
      const style = kid(sp, 'style');
      const ln = kid(spPr, 'ln');
      let fill = fillOf(spPr, theme);
      if (fill === undefined) fill = num(kid(style, 'fillRef'), 'idx', 0) > 0 ? colorEl(kid(style, 'fillRef')?.firstElementChild, theme) : (inh.l?.fill ?? inh.m?.fill ?? null);
      let stroke = fillOf(ln, theme);
      if (stroke === undefined) stroke = num(kid(style, 'lnRef'), 'idx', 0) > 0 ? colorEl(kid(style, 'lnRef')?.firstElementChild, theme) : (inh.l?.stroke ?? inh.m?.stroke ?? null);
      const strokeWidth = Math.max(0.5, px(num(ln, 'w', 12700)));
      const dashV = kid(ln, 'prstDash')?.getAttribute('val');
      const dash = !dashV || dashV === 'solid' ? 'solid' : /dot/i.test(dashV) && /dash/i.test(dashV) ? 'dashDot' : /dot/i.test(dashV) ? 'dot' : 'dash';

      if (prst === 'line' || prst.startsWith('straightConnector') || prst.startsWith('bentConnector') || sp.localName === 'cxnSp') {
        const x1 = px(b.flipH ? b.x + b.w : b.x); const x2 = px(b.flipH ? b.x : b.x + b.w);
        const y1 = px(b.flipV ? b.y + b.h : b.y); const y2 = px(b.flipV ? b.y : b.y + b.h);
        const arrow = (n) => { const e = kid(ln, n); return !!e && e.getAttribute('type') && e.getAttribute('type') !== 'none'; };
        elements.push({ id: uid(), type: 'line', x1, y1, x2, y2, stroke: stroke || '#000000', strokeWidth, dash, arrowStart: arrow('headEnd'), arrowEnd: arrow('tailEnd') });
        return;
      }

      const el = {
        id: uid(), type: 'shape', shape: SHAPE_BY_PRST[prst]?.id || 'rect',
        x: px(b.x), y: px(b.y), w: Math.max(1, px(b.w)), h: Math.max(1, px(b.h)),
        rot: b.rot || 0, flipH: b.flipH, flipV: b.flipV,
        fill: fill || null, stroke: stroke || null, strokeWidth, dash, text: null, font: null, valign: 'top', pad: DEFAULT_PAD,
      };
      const txBody = kid(sp, 'txBody');
      if (txBody) {
        const bodyPr = kid(txBody, 'bodyPr');
        const pick = (a) => [bodyPr, inh.l?.bodyPr, inh.m?.bodyPr].map((x) => x?.getAttribute(a)).find((v) => v != null);
        el.valign = { ctr: 'middle', b: 'bottom' }[pick('anchor')] || 'top';
        el.pad = [['tIns', 45720], ['rIns', 91440], ['bIns', 45720], ['lIns', 91440]].map(([a, d]) => px(Number(pick(a) ?? d)));
        const fit = kid(bodyPr, 'normAutofit');
        const fontScale = fit?.getAttribute('fontScale') ? Number(fit.getAttribute('fontScale')) / 100000 : 1;
        if (kid(bodyPr, 'spAutoFit')) el.autoHeight = true;
        const isTitle = ph && (ph.type === 'title' || ph.type === 'ctrTitle');
        const isBody = ph && !isTitle && ['body', 'obj', 'subTitle'].includes(ph.type) && ph.type !== 'subTitle';
        const msty = isTitle ? masterStyle.title : ph ? masterStyle.body : masterStyle.other;
        const lvls = mergeLvls(
          { 0: { family: isTitle ? theme.major : theme.minor, color: theme.colors.dk1 ? `#${theme.colors.dk1}` : '#000000', size: 18 } },
          msty, inh.m?.lvls, inh.l?.lvls, lstLevels(kid(txBody, 'lstStyle'), theme),
        );
        for (let i = 1; i < 9; i++) lvls[i] = { ...lvls[0], ...lvls[i] };
        const d = lvls[0];
        el.font = { family: d.family, size: Math.round((d.size || 18) * fontScale * 10) / 10, color: d.color || '#000000' };
        el.text = readText(txBody, lvls, isBody, slide.rels, fontScale);
        if (ph) el.ph = isTitle ? 'title' : ph.type === 'subTitle' ? 'subtitle' : 'body';
      }
      const hasText = el.text && el.text.content.some((n) => n.content);
      if (!hasText) el.text = el.ph ? el.text : null;
      if (!hasText && !el.fill && !el.stroke && !el.ph) return;
      // Espaços reservados vazios só aparecem no editor (como no PowerPoint).
      elements.push(el);
    };

    const addPicture = async (pic, t) => {
      const raw = xfrmOf(kid(pic, 'spPr')) || inherited(placeholderInfo(pic)).l?.xfrm;
      const embed = desc(kid(pic, 'blipFill'), 'blip')?.getAttributeNS(NS_R, 'embed');
      const src = embed && await imageData(slide.rels[embed]?.target);
      if (!raw || !src) return;
      const b = t(raw);
      const ln = kid(kid(pic, 'spPr'), 'ln');
      const stroke = fillOf(ln, theme);
      elements.push({
        id: uid(), type: 'image', src, x: px(b.x), y: px(b.y), w: px(b.w), h: px(b.h), rot: b.rot || 0,
        flipH: b.flipH, flipV: b.flipV, stroke: stroke || null, strokeWidth: Math.max(1, px(num(ln, 'w', 12700))),
      });
    };

    const walk = async (tree, t) => {
      for (const node of Array.from(tree.children)) {
        if (node.localName === 'grpSp') {
          const gx = kid(kid(node, 'grpSpPr'), 'xfrm');
          const [off, ext, chOff, chExt] = ['off', 'ext', 'chOff', 'chExt'].map((n) => kid(gx, n));
          if (off && ext && chOff && chExt) {
            const sx = num(chExt, 'cx') ? num(ext, 'cx') / num(chExt, 'cx') : 1;
            const sy = num(chExt, 'cy') ? num(ext, 'cy') / num(chExt, 'cy') : 1;
            const inner = (b) => ({ ...b, x: num(off, 'x') + (b.x - num(chOff, 'x')) * sx, y: num(off, 'y') + (b.y - num(chOff, 'y')) * sy, w: b.w * sx, h: b.h * sy });
            await walk(node, (b) => t(inner(b)));
          } else await walk(node, t);
        } else if (node.localName === 'sp' || node.localName === 'cxnSp') addShape(node, t);
        else if (node.localName === 'pic') await addPicture(node, t);
        else if (node.localName === 'AlternateContent') await walk(kid(node, 'Fallback') || node, t);
      }
    };
    const spTree = path(slide.doc.documentElement, 'cSld', 'spTree');
    if (spTree) await walk(spTree, (b) => b);

    // Notas do apresentador.
    let notes = '';
    const notesPart = await loadPart(relOfType(slide.rels, '/notesSlide'));
    if (notesPart.doc) {
      const body = Array.from(notesPart.doc.getElementsByTagNameNS('*', 'sp')).find((sp) => placeholderInfo(sp)?.type === 'body');
      notes = kids(kid(body, 'txBody'), 'p').map((p) => Array.from(p.getElementsByTagNameNS('*', 't')).map((t) => t.textContent).join('')).join('\n').trim();
    }

    slides.push({
      id: uid('s'), bg: bg || '#ffffff', bgImage, layout: 'blank', notes,
      hidden: slide.doc.documentElement.getAttribute('show') === '0',
      transition: readTransition(slide.doc),
      elements,
    });
  }
  if (!slides.length) throw new Error('Nenhum slide encontrado');
  return { size, slides };
}
