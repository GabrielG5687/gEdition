// OpenDocument Presentation (.odp): leitura e gravação próprias (ZIP de XMLs, sem biblioteca externa).
import JSZip from 'jszip';
import { SHAPE_BY_ID, SHAPE_BY_ODP, shapePath } from './shapes.js';
import { uid, fontOf, themeOf, DEFAULT_PAD, isEmptyText } from './model.js';

const NS = {
  office: 'urn:oasis:names:tc:opendocument:xmlns:office:1.0',
  style: 'urn:oasis:names:tc:opendocument:xmlns:style:1.0',
  text: 'urn:oasis:names:tc:opendocument:xmlns:text:1.0',
  draw: 'urn:oasis:names:tc:opendocument:xmlns:drawing:1.0',
  fo: 'urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0',
  svg: 'urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0',
  presentation: 'urn:oasis:names:tc:opendocument:xmlns:presentation:1.0',
  xlink: 'http://www.w3.org/1999/xlink',
  smil: 'urn:oasis:names:tc:opendocument:xmlns:smil-compatible:1.0',
  meta: 'urn:oasis:names:tc:opendocument:xmlns:meta:1.0',
  dc: 'http://purl.org/dc/elements/1.1/',
};
const NS_DECL = Object.entries(NS).map(([k, v]) => `xmlns:${k}="${v}"`).join(' ');
const PX_PER_CM = 96 / 2.54;
const cm = (px) => `${(px / PX_PER_CM).toFixed(4)}cm`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// =====================================================================================
// Gravação
// =====================================================================================
const TRANS_ODP = {
  fade: ['fade', 'crossfade'], slideLeft: ['slideWipe', 'fromRight'], slideRight: ['slideWipe', 'fromLeft'],
  slideUp: ['slideWipe', 'fromBottom'], zoom: ['irisWipe', 'rectangle'], flip: ['barWipe', 'leftToRight'],
};
const DASH_NAME = { dash: 'McDash', dot: 'McDot', dashDot: 'McDashDot' };

// Escreve texto preservando espaços repetidos e tabulações.
function odfText(t) {
  return esc(t).replace(/\t/g, '<text:tab/>').replace(/ {2,}/g, (m) => ` <text:s text:c="${m.length - 1}"/>`);
}

function enhancedPath(id, w, h) {
  // Mesmo caminho do editor (só M/L/C/Z), em coordenadas inteiras do viewBox.
  const d = shapePath(id, w, h);
  return d.replace(/-?\d+(\.\d+)?/g, (n) => String(Math.round(Number(n) * 100))).replace(/Z/g, 'Z N');
}

export async function exportOdp(pres) {
  const zip = new JSZip();
  zip.file('mimetype', 'application/vnd.oasis.opendocument.presentation', { compression: 'STORE' });
  const { w: W, h: H } = pres.size;
  const theme = themeOf(pres.theme);
  const autoStyles = [];
  const styleCache = new Map();
  const pictures = [];
  const fillImages = [];
  let counter = 0;
  const style = (family, prefix, body, extraAttrs = '') => {
    const key = `${family}|${extraAttrs}|${body}`;
    if (!styleCache.has(key)) {
      const name = `${prefix}${++counter}`;
      styleCache.set(key, name);
      autoStyles.push(`<style:style style:name="${name}" style:family="${family}"${extraAttrs}>${body}</style:style>`);
    }
    return styleCache.get(key);
  };
  const addPicture = (src) => {
    const m = /^data:image\/(\w+)(?:\+xml)?;base64,(.*)$/.exec(src || '');
    if (!m) return null;
    const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
    const name = `Pictures/img${pictures.length + 1}.${ext}`;
    pictures.push({ name, data: m[2], mime: `image/${m[1] === 'svg' ? 'svg+xml' : m[1]}` });
    zip.file(name, m[2], { base64: true });
    return name;
  };

  const textProps = (o) => {
    const a = [];
    if (o.size) a.push(`fo:font-size="${o.size}pt"`);
    if (o.color) a.push(`fo:color="${o.color}"`);
    if (o.family) a.push(`fo:font-family="'${esc(o.family)}'"`, `style:font-family-generic="swiss"`);
    if (o.bold) a.push('fo:font-weight="bold"');
    if (o.italic) a.push('fo:font-style="italic"');
    if (o.underline) a.push('style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"');
    if (o.strike) a.push('style:text-line-through-style="solid"');
    if (o.sup) a.push('style:text-position="super 58%"');
    if (o.sub) a.push('style:text-position="sub 58%"');
    if (o.highlight) a.push(`fo:background-color="${o.highlight}"`);
    return a.length ? `<style:text-properties ${a.join(' ')}/>` : '';
  };

  const runXml = (node) => {
    if (node.type === 'hardBreak') return '<text:line-break/>';
    if (node.type !== 'text') return '';
    const o = {};
    let href = null;
    (node.marks || []).forEach((m) => {
      if (m.type === 'bold') o.bold = true;
      if (m.type === 'italic') o.italic = true;
      if (m.type === 'underline') o.underline = true;
      if (m.type === 'strike') o.strike = true;
      if (m.type === 'superscript') o.sup = true;
      if (m.type === 'subscript') o.sub = true;
      if (m.type === 'highlight') o.highlight = m.attrs?.color || '#ffff00';
      if (m.type === 'link') href = m.attrs?.href;
      if (m.type === 'textStyle') {
        if (m.attrs?.fontSize) o.size = m.attrs.fontSize;
        if (m.attrs?.color) o.color = m.attrs.color;
        if (m.attrs?.fontFamily) o.family = m.attrs.fontFamily.split(',')[0].replace(/['"]/g, '').trim();
      }
    });
    const props = textProps(o);
    let xml = odfText(node.text);
    if (props) xml = `<text:span text:style-name="${style('text', 'T', props)}">${xml}</text:span>`;
    if (href) xml = `<text:a xlink:type="simple" xlink:href="${esc(href)}">${xml}</text:a>`;
    return xml;
  };
  const paraXml = (p) => {
    const a = p.attrs || {};
    const pp = [];
    if (a.textAlign && a.textAlign !== 'left') pp.push(`fo:text-align="${a.textAlign === 'right' ? 'end' : a.textAlign}"`);
    if (a.lineHeight) pp.push(`fo:line-height="${Math.round(Number(a.lineHeight) * 100)}%"`);
    if (a.spaceBefore != null) pp.push(`fo:margin-top="${a.spaceBefore}pt"`);
    if (a.spaceAfter != null) pp.push(`fo:margin-bottom="${a.spaceAfter}pt"`);
    if (a.indent) pp.push(`fo:margin-left="${cm(a.indent * 48)}"`);
    const name = pp.length ? style('paragraph', 'P', `<style:paragraph-properties ${pp.join(' ')}/>`) : null;
    return `<text:p${name ? ` text:style-name="${name}"` : ''}>${(p.content || []).map(runXml).join('')}</text:p>`;
  };
  const blocksXml = (nodes) => (nodes || []).map((n) => {
    if (n.type === 'paragraph') return paraXml(n);
    if (n.type === 'bulletList' || n.type === 'orderedList') {
      const ls = n.type === 'orderedList' ? 'McNum' : 'McBullet';
      return `<text:list text:style-name="${ls}">${(n.content || []).map((li) => `<text:list-item>${blocksXml(li.content)}</text:list-item>`).join('')}</text:list>`;
    }
    return '';
  }).join('');

  const geom = (el) => {
    if (!el.rot) return `svg:x="${cm(el.x)}" svg:y="${cm(el.y)}" svg:width="${cm(el.w)}" svg:height="${cm(el.h)}"`;
    // Giro em torno do centro: o ODF gira em torno do canto superior esquerdo e depois translada.
    const r = (el.rot * Math.PI) / 180;
    const cx = el.x + el.w / 2; const cy = el.y + el.h / 2;
    const tx = cx + (-el.w / 2) * Math.cos(r) - (-el.h / 2) * Math.sin(r);
    const ty = cy + (-el.w / 2) * Math.sin(r) + (-el.h / 2) * Math.cos(r);
    return `svg:width="${cm(el.w)}" svg:height="${cm(el.h)}" draw:transform="rotate (${(-r).toFixed(6)}) translate (${cm(tx)} ${cm(ty)})"`;
  };
  const strokeAttrs = (el) => {
    if (!el.stroke) return 'draw:stroke="none"';
    const dash = el.dash && el.dash !== 'solid' ? `draw:stroke="dash" draw:stroke-dash="${DASH_NAME[el.dash]}"` : 'draw:stroke="solid"';
    return `${dash} svg:stroke-color="${el.stroke}" svg:stroke-width="${cm(el.strokeWidth || 1)}"`;
  };

  const elementXml = (el) => {
    if (el.type === 'line') {
      const g = `<style:graphic-properties ${strokeAttrs({ ...el, stroke: el.stroke || '#000000' })} draw:fill="none"${el.arrowEnd ? ' draw:marker-end="McArrow" draw:marker-end-width="0.3cm"' : ''}${el.arrowStart ? ' draw:marker-start="McArrow" draw:marker-start-width="0.3cm"' : ''}/>`;
      return `<draw:line draw:style-name="${style('graphic', 'gr', g)}" svg:x1="${cm(el.x1)}" svg:y1="${cm(el.y1)}" svg:x2="${cm(el.x2)}" svg:y2="${cm(el.y2)}"><text:p/></draw:line>`;
    }
    if (el.type === 'image') {
      const href = addPicture(el.src) || el.src;
      const mirror = [el.flipH && 'horizontal', el.flipV && 'vertical'].filter(Boolean).join(' ');
      const g = `<style:graphic-properties draw:fill="none" ${strokeAttrs(el)}${mirror ? ` style:mirror="${mirror}"` : ''}/>`;
      return `<draw:frame draw:style-name="${style('graphic', 'gr', g)}" ${geom(el)}><draw:image xlink:href="${esc(href)}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"><text:p/></draw:image></draw:frame>`;
    }
    const f = fontOf(el, pres.theme);
    const pad = el.pad || DEFAULT_PAD;
    const va = { top: 'top', middle: 'middle', bottom: 'bottom' }[el.valign || 'top'];
    const g = `<style:graphic-properties ${el.fill ? `draw:fill="solid" draw:fill-color="${el.fill}"` : 'draw:fill="none"'} ${strokeAttrs(el)}`
      + ` draw:textarea-vertical-align="${va}" draw:textarea-horizontal-align="justify" draw:auto-grow-height="${el.autoHeight ? 'true' : 'false'}" draw:auto-grow-width="false"`
      + ` fo:padding-top="${cm(pad[0])}" fo:padding-right="${cm(pad[1])}" fo:padding-bottom="${cm(pad[2])}" fo:padding-left="${cm(pad[3])}" fo:wrap-option="wrap"/>`
      + `<style:paragraph-properties fo:text-align="start"/>`
      + textProps({ size: f.size, color: f.color, family: f.family });
    const gname = style('graphic', 'gr', g);
    const body = el.text ? blocksXml(el.text.content) : '';
    if (!el.fill && !el.stroke && (el.shape === 'rect' || !el.shape)) {
      const pcls = { title: 'title', subtitle: 'subtitle', body: 'outline' }[el.ph];
      const empty = isEmptyText(el.text);
      const phAttr = pcls ? ` presentation:class="${pcls}"${empty ? ' presentation:placeholder="true"' : ''}` : '';
      return `<draw:frame draw:style-name="${gname}"${phAttr} ${geom(el)}><draw:text-box>${(!empty && body) || '<text:p/>'}</draw:text-box></draw:frame>`;
    }
    const s = SHAPE_BY_ID[el.shape] || SHAPE_BY_ID.rect;
    const vw = Math.round(el.w * 100); const vh = Math.round(el.h * 100);
    const mirror = `${el.flipH ? ' draw:mirror-horizontal="true"' : ''}${el.flipV ? ' draw:mirror-vertical="true"' : ''}`;
    return `<draw:custom-shape draw:style-name="${gname}" ${geom(el)}>${body}`
      + `<draw:enhanced-geometry svg:viewBox="0 0 ${vw} ${vh}" draw:type="${s.odp}" draw:enhanced-path="${enhancedPath(s.id, el.w, el.h)}"${mirror}/></draw:custom-shape>`;
  };

  const pagesXml = pres.slides.map((sl, i) => {
    const props = [];
    if (sl.bgImage) {
      const href = addPicture(sl.bgImage);
      if (href) {
        const name = `McBg${fillImages.length + 1}`;
        fillImages.push(`<draw:fill-image draw:name="${name}" xlink:href="${href}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>`);
        props.push(`draw:fill="bitmap" draw:fill-image-name="${name}" style:repeat="stretch"`);
      }
    }
    if (!props.length) props.push(`draw:fill="solid" draw:fill-color="${sl.bg || theme.bg}"`);
    props.push('presentation:background-visible="true" presentation:background-objects-visible="true" draw:background-size="full"');
    if (sl.hidden) props.push('presentation:visibility="hidden"');
    const t = TRANS_ODP[sl.transition?.type];
    if (t) {
      const d = sl.transition.duration || 0.5;
      props.push(`smil:type="${t[0]}" smil:subtype="${t[1]}" presentation:transition-speed="${d < 0.4 ? 'fast' : d > 1.2 ? 'slow' : 'medium'}" smil:dur="${d}s"`);
    }
    const dp = style('drawing-page', 'dp', `<style:drawing-page-properties ${props.join(' ')}/>`);
    const notes = sl.notes
      ? `<presentation:notes><draw:page-thumbnail presentation:class="page" draw:page-number="${i + 1}" svg:x="2cm" svg:y="1.5cm" svg:width="17cm" svg:height="${((17 * H) / W).toFixed(3)}cm"/>`
        + `<draw:frame presentation:class="notes" svg:x="2cm" svg:y="${(2 + (17 * H) / W).toFixed(3)}cm" svg:width="17cm" svg:height="10cm"><draw:text-box>${sl.notes.split('\n').map((l) => `<text:p>${odfText(l)}</text:p>`).join('')}</draw:text-box></draw:frame></presentation:notes>`
      : '';
    return `<draw:page draw:name="page${i + 1}" draw:style-name="${dp}" draw:master-page-name="Default">${sl.elements.map(elementXml).join('')}${notes}</draw:page>`;
  }).join('');

  const listStyle = (name, numbered) => `<text:list-style style:name="${name}">${[1, 2, 3, 4, 5].map((l) => (numbered
    ? `<text:list-level-style-number text:level="${l}" style:num-suffix="." style:num-format="1"><style:list-level-properties text:space-before="${(l - 1) * 0.8}cm" text:min-label-width="0.8cm"/></text:list-level-style-number>`
    : `<text:list-level-style-bullet text:level="${l}" text:bullet-char="${['●', '○', '■', '●', '○'][l - 1]}"><style:list-level-properties text:space-before="${(l - 1) * 0.8}cm" text:min-label-width="0.6cm"/><style:text-properties fo:font-family="OpenSymbol"/></text:list-level-style-bullet>`)).join('')}</text:list-style>`;

  const content = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content ${NS_DECL} office:version="1.3"><office:automatic-styles>${autoStyles.join('')}${listStyle('McBullet', false)}${listStyle('McNum', true)}</office:automatic-styles><office:body><office:presentation>${pagesXml}</office:presentation></office:body></office:document-content>`;

  const styles = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles ${NS_DECL} office:version="1.3"><office:styles>
<draw:marker draw:name="McArrow" svg:viewBox="0 0 20 30" svg:d="M10 0l-10 30h20z"/>
<draw:stroke-dash draw:name="McDash" draw:style="rect" draw:dots1="1" draw:dots1-length="300%" draw:distance="200%"/>
<draw:stroke-dash draw:name="McDot" draw:style="rect" draw:dots1="1" draw:dots1-length="100%" draw:distance="200%"/>
<draw:stroke-dash draw:name="McDashDot" draw:style="rect" draw:dots1="1" draw:dots1-length="300%" draw:dots2="1" draw:dots2-length="100%" draw:distance="150%"/>
${fillImages.join('')}
<style:default-style style:family="graphic"><style:graphic-properties draw:fill="none" draw:stroke="none"/><style:text-properties fo:font-family="Arial" fo:font-size="18pt" fo:color="#000000"/></style:default-style>
</office:styles><office:automatic-styles>
<style:page-layout style:name="McPM"><style:page-layout-properties fo:margin-top="0cm" fo:margin-bottom="0cm" fo:margin-left="0cm" fo:margin-right="0cm" fo:page-width="${cm(W)}" fo:page-height="${cm(H)}" style:print-orientation="${W >= H ? 'landscape' : 'portrait'}"/></style:page-layout>
<style:style style:name="McMdp" style:family="drawing-page"><style:drawing-page-properties draw:fill="solid" draw:fill-color="${theme.bg}"/></style:style>
</office:automatic-styles><office:master-styles><style:master-page style:name="Default" style:page-layout-name="McPM" draw:style-name="McMdp"/></office:master-styles></office:document-styles>`;

  const meta = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta ${NS_DECL} office:version="1.3"><office:meta><dc:title>${esc(pres.title || '')}</dc:title><meta:generator>gEdition</meta:generator></office:meta></office:document-meta>`;

  const manifest = `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3">
<manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="application/vnd.oasis.opendocument.presentation"/>
<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
<manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
<manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>
${pictures.map((p) => `<manifest:file-entry manifest:full-path="${p.name}" manifest:media-type="${p.mime}"/>`).join('\n')}
</manifest:manifest>`;

  zip.file('content.xml', content);
  zip.file('styles.xml', styles);
  zip.file('meta.xml', meta);
  zip.file('META-INF/manifest.xml', manifest);
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.oasis.opendocument.presentation', compression: 'DEFLATE' });
}

// =====================================================================================
// Leitura
// =====================================================================================
const a = (el, ns, name) => (el ? el.getAttributeNS(NS[ns], name) : null);
const ch = (el, ns, name) => (el ? Array.from(el.children).filter((c) => c.namespaceURI === NS[ns] && c.localName === name) : []);

function lengthPx(v) {
  if (!v) return null;
  const m = /^(-?[\d.]+)\s*(cm|mm|in|pt|pc|px)?$/.exec(v.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return { cm: n * PX_PER_CM, mm: (n * PX_PER_CM) / 10, in: n * 96, pt: (n * 96) / 72, pc: n * 16, px: n }[m[2] || 'cm'];
}
const lengthPt = (v) => { const p = lengthPx(v); return p == null ? null : Math.round(p * 0.75 * 10) / 10; };

const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', webp: 'image/webp' };
const TRANS_FROM = { fade: 'fade', slideWipe: 'slideLeft', pushWipe: 'slideLeft', irisWipe: 'zoom', barWipe: 'flip' };

export async function importOdp(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const read = async (n) => { const f = zip.file(n); return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null; };
  const content = await read('content.xml');
  const stylesDoc = await read('styles.xml');
  if (!content) throw new Error('Arquivo não é um ODP válido');

  // Índice de estilos: família|nome → elemento; padrões por família.
  const styles = {};
  const defaults = {};
  const fontFaces = {};
  const fillImages = {};
  [stylesDoc, content].forEach((doc) => {
    if (!doc) return;
    Array.from(doc.getElementsByTagNameNS(NS.style, 'style')).forEach((s) => { styles[`${a(s, 'style', 'family')}|${a(s, 'style', 'name')}`] = s; });
    Array.from(doc.getElementsByTagNameNS(NS.style, 'default-style')).forEach((s) => { defaults[a(s, 'style', 'family')] = s; });
    Array.from(doc.getElementsByTagNameNS(NS.style, 'font-face')).forEach((f) => { fontFaces[a(f, 'style', 'name')] = (a(f, 'svg', 'font-family') || '').replace(/['"]/g, ''); });
    Array.from(doc.getElementsByTagNameNS(NS.draw, 'fill-image')).forEach((f) => { fillImages[a(f, 'draw', 'name')] = a(f, 'xlink', 'href'); });
  });
  const listStyles = {};
  [stylesDoc, content].forEach((doc) => doc && Array.from(doc.getElementsByTagNameNS(NS.text, 'list-style')).forEach((l) => { listStyles[a(l, 'style', 'name')] = l; }));

  // Propriedades efetivas (padrão da família → pais → o próprio estilo).
  const chain = (family, name) => {
    const out = [];
    let s = name && styles[`${family}|${name}`];
    let guard = 0;
    while (s && guard++ < 20) { out.unshift(s); const p = a(s, 'style', 'parent-style-name'); s = p && styles[`${family}|${p}`]; }
    if (defaults[family]) out.unshift(defaults[family]);
    return out;
  };
  const props = (family, name, kind) => {
    const r = {};
    chain(family, name).forEach((s) => {
      const p = ch(s, 'style', kind)[0];
      if (p) Array.from(p.attributes).forEach((at) => { r[at.name] = at.value; });
    });
    return r;
  };
  const textFrom = (t) => {
    const o = {};
    if (t['fo:font-size'] && !t['fo:font-size'].endsWith('%')) o.size = lengthPt(t['fo:font-size']);
    if (t['fo:color']) o.color = t['fo:color'];
    const fam = t['fo:font-family'] || fontFaces[t['style:font-name']];
    if (fam) o.family = fam.replace(/['"]/g, '');
    if (t['fo:font-weight']) o.bold = t['fo:font-weight'] === 'bold' || Number(t['fo:font-weight']) >= 600;
    if (t['fo:font-style']) o.italic = t['fo:font-style'] === 'italic';
    if (t['style:text-underline-style']) o.underline = t['style:text-underline-style'] !== 'none';
    if (t['style:text-line-through-style']) o.strike = t['style:text-line-through-style'] !== 'none';
    if (t['style:text-position']) o.pos = t['style:text-position'].startsWith('super') || /^\d/.test(t['style:text-position']) ? 'sup' : 'sub';
    if (t['fo:background-color'] && t['fo:background-color'] !== 'transparent') o.highlight = t['fo:background-color'];
    return o;
  };

  const imageData = async (href) => {
    if (!href) return null;
    if (/^https?:/.test(href)) return href;
    const file = zip.file(href.replace(/^\.\//, ''));
    const ext = href.split('.').pop().toLowerCase();
    if (!file || !MIME[ext]) return null;
    return `data:${MIME[ext]};base64,${await file.async('base64')}`;
  };

  // Tamanho da página e fundo do mestre.
  const firstPage = content.getElementsByTagNameNS(NS.draw, 'page')[0];
  const masters = {};
  if (stylesDoc) Array.from(stylesDoc.getElementsByTagNameNS(NS.style, 'master-page')).forEach((m) => { masters[a(m, 'style', 'name')] = m; });
  const master0 = masters[a(firstPage, 'draw', 'master-page-name')] || Object.values(masters)[0];
  let size = { w: 960, h: 540 };
  if (master0 && stylesDoc) {
    const pl = Array.from(stylesDoc.getElementsByTagNameNS(NS.style, 'page-layout')).find((p) => a(p, 'style', 'name') === a(master0, 'style', 'page-layout-name'));
    const pp = ch(pl, 'style', 'page-layout-properties')[0];
    const w = lengthPx(a(pp, 'fo', 'page-width')); const h = lengthPx(a(pp, 'fo', 'page-height'));
    if (w && h) size = { w: Math.round(w), h: Math.round(h) };
  }

  const pageFill = async (styleName) => {
    const p = props('drawing-page', styleName, 'drawing-page-properties');
    if (p['draw:fill'] === 'bitmap') {
      const img = await imageData(fillImages[p['draw:fill-image-name']]);
      if (img) return { image: img, p };
    }
    if (p['draw:fill'] === 'solid' || (p['draw:fill-color'] && p['draw:fill'] !== 'none')) return { color: p['draw:fill-color'] || '#ffffff', p };
    return { p };
  };

  // Texto de um elemento (text:p / text:list) → JSON do TipTap.
  const readBlocks = (parent, base) => {
    const blocks = [];
    const inline = (node, inherited, href, out) => {
      Array.from(node.childNodes).forEach((n) => {
        if (n.nodeType === 3) {
          if (!n.nodeValue) return;
          const marks = [];
          const o = inherited;
          if (o.bold) marks.push({ type: 'bold' });
          if (o.italic) marks.push({ type: 'italic' });
          if (o.underline) marks.push({ type: 'underline' });
          if (o.strike) marks.push({ type: 'strike' });
          if (o.pos === 'sup') marks.push({ type: 'superscript' });
          if (o.pos === 'sub') marks.push({ type: 'subscript' });
          if (o.highlight) marks.push({ type: 'highlight', attrs: { color: o.highlight } });
          if (href) marks.push({ type: 'link', attrs: { href } });
          const ts = {};
          if (o.size && o.size !== base.size) ts.fontSize = o.size;
          if (o.color && o.color !== base.color) ts.color = o.color;
          if (o.family && o.family !== base.family) ts.fontFamily = o.family;
          if (Object.keys(ts).length) marks.push({ type: 'textStyle', attrs: ts });
          const last = out[out.length - 1];
          if (last?.type === 'text' && JSON.stringify(last.marks || []) === JSON.stringify(marks)) last.text += n.nodeValue;
          else out.push({ type: 'text', text: n.nodeValue, ...(marks.length ? { marks } : {}) });
          return;
        }
        if (n.nodeType !== 1) return;
        if (n.namespaceURI === NS.text) {
          if (n.localName === 's') { inline({ childNodes: [document.createTextNode(' '.repeat(Number(a(n, 'text', 'c') || 1)))] }, inherited, href, out); return; }
          if (n.localName === 'tab') { inline({ childNodes: [document.createTextNode('\t')] }, inherited, href, out); return; }
          if (n.localName === 'line-break') { out.push({ type: 'hardBreak' }); return; }
          if (n.localName === 'span') { inline(n, { ...inherited, ...textFrom(props('text', a(n, 'text', 'style-name'), 'text-properties')) }, href, out); return; }
          if (n.localName === 'a') { inline(n, inherited, a(n, 'xlink', 'href'), out); return; }
          inline(n, inherited, href, out);
        }
      });
    };
    const para = (p) => {
      const name = a(p, 'text', 'style-name');
      const pp = props('paragraph', name, 'paragraph-properties');
      const tp = { ...base, ...textFrom(props('paragraph', name, 'text-properties')) };
      const attrs = {};
      const al = pp['fo:text-align'];
      if (al && !['start', 'left'].includes(al)) attrs.textAlign = { end: 'right', right: 'right', center: 'center', justify: 'justify' }[al] || undefined;
      if (pp['fo:line-height']?.endsWith('%')) attrs.lineHeight = String(parseFloat(pp['fo:line-height']) / 100);
      const mt = lengthPt(pp['fo:margin-top']); const mb = lengthPt(pp['fo:margin-bottom']);
      if (mt) attrs.spaceBefore = mt;
      if (mb) attrs.spaceAfter = mb;
      const content2 = [];
      inline(p, tp, null, content2);
      return { type: 'paragraph', ...(Object.keys(attrs).length ? { attrs } : {}), ...(content2.length ? { content: content2 } : {}) };
    };
    const list = (l, styleName) => {
      const sname = a(l, 'text', 'style-name') || styleName;
      const ls = listStyles[sname];
      const numbered = ls && ls.firstElementChild?.localName === 'list-level-style-number';
      const items = ch(l, 'text', 'list-item').concat(ch(l, 'text', 'list-header')).map((li) => {
        const inner = [];
        Array.from(li.children).forEach((c) => {
          if (c.localName === 'p' || c.localName === 'h') inner.push(para(c));
          if (c.localName === 'list') inner.push(list(c, sname));
        });
        return { type: 'listItem', content: inner.length ? inner : [{ type: 'paragraph' }] };
      });
      return { type: numbered ? 'orderedList' : 'bulletList', content: items };
    };
    Array.from(parent.children).forEach((c) => {
      if (c.namespaceURI !== NS.text) return;
      if (c.localName === 'p' || c.localName === 'h') blocks.push(para(c));
      if (c.localName === 'list') blocks.push(list(c));
    });
    return blocks.length ? { type: 'doc', content: blocks } : null;
  };

  const geometry = (n) => {
    const w = lengthPx(a(n, 'svg', 'width')) || 0;
    const h = lengthPx(a(n, 'svg', 'height')) || 0;
    let x = lengthPx(a(n, 'svg', 'x')) || 0;
    let y = lengthPx(a(n, 'svg', 'y')) || 0;
    let rot = 0;
    const tf = a(n, 'draw', 'transform');
    if (tf) {
      const r = /rotate\s*\(\s*(-?[\d.e-]+)\s*\)/.exec(tf);
      const t = /translate\s*\(\s*(-?[\d.]+\w*)\s+(-?[\d.]+\w*)\s*\)/.exec(tf);
      const ang = r ? Number(r[1]) : 0;
      rot = Math.round(((-ang * 180) / Math.PI) * 10) / 10;
      if (t) {
        const tx = lengthPx(t[1]); const ty = lengthPx(t[2]);
        const rr = (rot * Math.PI) / 180;
        const cx = tx + (w / 2) * Math.cos(rr) - (h / 2) * Math.sin(rr);
        const cy = ty + (w / 2) * Math.sin(rr) + (h / 2) * Math.cos(rr);
        x = cx - w / 2; y = cy - h / 2;
      }
      rot = ((rot % 360) + 360) % 360;
    }
    return { x, y, w, h, rot };
  };

  const graphicLook = (n) => {
    const sname = a(n, 'draw', 'style-name');
    const pname = a(n, 'presentation', 'style-name');
    const fam = pname ? 'presentation' : 'graphic';
    const g = props(fam, pname || sname, 'graphic-properties');
    if (pname && sname) Object.assign(g, props('graphic', sname, 'graphic-properties'));
    const t = textFrom(props(fam, pname || sname, 'text-properties'));
    const pp = props(fam, pname || sname, 'paragraph-properties');
    const fill = g['draw:fill'] === 'none' ? null : g['draw:fill'] === 'solid' || g['draw:fill'] === 'gradient' ? (g['draw:fill-color'] || g['draw:fill'] === 'gradient' && '#cccccc') || '#729fcf' : null;
    const strokeKind = g['draw:stroke'] || 'none';
    const stroke = strokeKind === 'none' ? null : g['svg:stroke-color'] || '#3465a4';
    const dash = strokeKind === 'dash' ? (/dot/i.test(g['draw:stroke-dash'] || '') ? 'dot' : 'dash') : 'solid';
    return {
      fill, stroke, dash, strokeWidth: Math.max(1, lengthPx(g['svg:stroke-width']) || 1),
      valign: { middle: 'middle', bottom: 'bottom' }[g['draw:textarea-vertical-align']] || 'top',
      pad: ['top', 'right', 'bottom', 'left'].map((s) => lengthPx(g[`fo:padding-${s}`]) ?? DEFAULT_PAD[['top', 'right', 'bottom', 'left'].indexOf(s)]),
      font: { family: t.family || 'Arial', size: t.size || 18, color: t.color || '#000000' },
      align: pp['fo:text-align'], autoHeight: g['draw:auto-grow-height'] === 'true',
      arrowStart: !!g['draw:marker-start'], arrowEnd: !!g['draw:marker-end'],
      mirror: g['style:mirror'] || '',
    };
  };

  const readElements = async (container, out) => {
    for (const n of Array.from(container.children)) {
      if (n.namespaceURI !== NS.draw) continue;
      const cls = a(n, 'presentation', 'class');
      if (n.localName === 'g') { await readElements(n, out); continue; }
      if (n.localName === 'line' || n.localName === 'connector') {
        const L = graphicLook(n);
        out.push({
          id: uid(), type: 'line', x1: lengthPx(a(n, 'svg', 'x1')) || 0, y1: lengthPx(a(n, 'svg', 'y1')) || 0,
          x2: lengthPx(a(n, 'svg', 'x2')) || 0, y2: lengthPx(a(n, 'svg', 'y2')) || 0,
          stroke: L.stroke || '#000000', strokeWidth: L.strokeWidth, dash: L.dash, arrowStart: L.arrowStart, arrowEnd: L.arrowEnd,
        });
        continue;
      }
      const g = geometry(n);
      const L = graphicLook(n);
      if (n.localName === 'frame') {
        const img = ch(n, 'draw', 'image')[0];
        const box = ch(n, 'draw', 'text-box')[0];
        if (img && !box) {
          const src = await imageData(a(img, 'xlink', 'href'));
          if (src) out.push({ id: uid(), type: 'image', src, ...g, stroke: L.stroke, strokeWidth: L.strokeWidth, flipH: L.mirror.includes('horizontal'), flipV: L.mirror.includes('vertical') });
          continue;
        }
        if (!box) continue; // tabelas, gráficos e objetos OLE ficam de fora
        const text = readBlocks(box, L.font);
        const ph = cls === 'title' ? 'title' : cls === 'subtitle' ? 'subtitle' : cls === 'outline' || cls === 'text' ? 'body' : null;
        if (!text && !ph && !L.fill && !L.stroke) continue;
        out.push({
          id: uid(), type: 'shape', shape: 'rect', ...g, fill: L.fill, stroke: L.stroke, strokeWidth: L.strokeWidth, dash: L.dash,
          text: text || { type: 'doc', content: [{ type: 'paragraph' }] }, font: L.font, valign: L.valign, pad: L.pad, autoHeight: L.autoHeight, ...(ph ? { ph } : {}),
        });
        continue;
      }
      if (['custom-shape', 'rect', 'ellipse', 'polygon', 'path', 'circle'].includes(n.localName)) {
        const eg = ch(n, 'draw', 'enhanced-geometry')[0];
        const type = a(eg, 'draw', 'type');
        const shape = n.localName === 'ellipse' || n.localName === 'circle' ? 'ellipse' : SHAPE_BY_ODP[type]?.id
          || (/ellipse/.test(type || '') ? 'ellipse' : /round/.test(type || '') ? 'roundRect' : 'rect');
        const text = readBlocks(n, L.font);
        out.push({
          id: uid(), type: 'shape', shape, ...g, fill: L.fill, stroke: L.stroke, strokeWidth: L.strokeWidth, dash: L.dash,
          flipH: a(eg, 'draw', 'mirror-horizontal') === 'true', flipV: a(eg, 'draw', 'mirror-vertical') === 'true',
          text, font: L.font, valign: L.valign === 'top' && n.localName === 'custom-shape' && !a(n, 'draw', 'style-name') ? 'middle' : L.valign, pad: L.pad,
        });
      }
    }
  };

  // Elementos decorativos do mestre (logotipos, faixas) entram em todos os slides.
  const masterEls = {};
  const masterBg = {};
  for (const [name, m] of Object.entries(masters)) {
    const els = [];
    await readElements({ children: Array.from(m.children).filter((c) => !a(c, 'presentation', 'class')) }, els);
    masterEls[name] = els;
    masterBg[name] = await pageFill(a(m, 'draw', 'style-name'));
  }

  const slides = [];
  for (const page of Array.from(content.getElementsByTagNameNS(NS.draw, 'page'))) {
    const mname = a(page, 'draw', 'master-page-name');
    const own = await pageFill(a(page, 'draw', 'style-name'));
    const mb = masterBg[mname] || {};
    const elements = (masterEls[mname] || []).map((e) => ({ ...e, id: uid() }));
    await readElements(page, elements);
    const notesEl = ch(page, 'presentation', 'notes')[0];
    const notesFrame = notesEl && Array.from(notesEl.getElementsByTagNameNS(NS.draw, 'frame')).find((f) => a(f, 'presentation', 'class') === 'notes');
    const notes = notesFrame ? Array.from(notesFrame.getElementsByTagNameNS(NS.text, 'p')).map((p) => p.textContent).join('\n').trim() : '';
    const p = own.p || {};
    slides.push({
      id: uid('s'), layout: 'blank', notes,
      bg: own.color || mb.color || '#ffffff', bgImage: own.image || (!own.color ? mb.image : null) || null,
      hidden: p['presentation:visibility'] === 'hidden',
      transition: { type: TRANS_FROM[p['smil:type']] || 'none', duration: parseFloat(p['smil:dur']) || 0.5 },
      elements,
    });
  }
  if (!slides.length) throw new Error('Nenhum slide encontrado');
  return { size, slides };
}
