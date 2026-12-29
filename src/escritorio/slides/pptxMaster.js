/**
 * Tema, slide mestre e layouts gravados no .pptx. São os do editor, de verdade: no
 * PowerPoint dá para trocar o layout, criar slides e mudar as cores do tema.
 */
import { DEFAULT_PAD, LAYOUTS, fontOf, themeOf } from "./model.js";
import { escapeXml } from "../sheets/xlsxParts.js";

export const PPTX_CREATOR = "gEdition Slides";
export const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
export const OFFICE_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
export const NAMESPACES =
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  `xmlns:r="${OFFICE_REL}" ` +
  'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
export const EMU_PX = 9525;
export const emu = (px) => Math.round(px * EMU_PX);

/** Nome da paleta no arquivo: é por ele que a leitura reconhece o tema do editor. */
const SCHEME_PREFIX = "gedition-";
const six = (color) => color.replace("#", "").toUpperCase();
/** Cor do tema em cada posição da paleta do PowerPoint. */
const slots = (t) => ({
  dk1: t.title, lt1: t.bg, dk2: t.body, lt2: t.bg,
  accent1: t.accent[0], accent2: t.accent[1], accent3: t.accent[2], accent4: t.accent[3],
  accent5: t.accent[0], accent6: t.accent[1],
  hlink: t.accent[0], folHlink: t.accent[0],
});

/** Tema do editor correspondente, ou null se o arquivo é de fora ou mudou de cores. */
export function themeFromScheme(name, colors) {
  if (!name?.startsWith(SCHEME_PREFIX)) return null;
  const id = name.slice(SCHEME_PREFIX.length);
  const theme = themeOf(id);
  if (theme.id !== id) return null;
  const same = Object.entries(slots(theme)).every(([k, v]) => six(v) === colors[k]?.toUpperCase());
  return same ? id : null;
}

const font = (tag, face) =>
  `<a:${tag}><a:latin typeface="${escapeXml(face)}"/><a:ea typeface=""/><a:cs typeface=""/></a:${tag}>`;
export function themeXml(id) {
  const t = themeOf(id);
  const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const line = (w) => `<a:ln w="${w}">${fill}<a:prstDash val="solid"/></a:ln>`;
  const plain = "<a:effectStyle><a:effectLst/></a:effectStyle>";
  return (
    `${HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${escapeXml(t.name)}">` +
    `<a:themeElements><a:clrScheme name="${SCHEME_PREFIX}${t.id}">` +
    Object.entries(slots(t))
      .map(([k, v]) => `<a:${k}><a:srgbClr val="${six(v)}"/></a:${k}>`)
      .join("") +
    `</a:clrScheme><a:fontScheme name="${escapeXml(t.name)}">` +
    font("majorFont", t.titleFont) + font("minorFont", t.bodyFont) +
    `</a:fontScheme><a:fmtScheme name="gEdition"><a:fillStyleLst>${fill.repeat(3)}</a:fillStyleLst>` +
    `<a:lnStyleLst>${line(9525)}${line(19050)}${line(28575)}</a:lnStyleLst>` +
    `<a:effectStyleLst>${plain.repeat(3)}</a:effectStyleLst>` +
    `<a:bgFillStyleLst>${fill.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`
  );
}

// ---------------- espaços reservados
/** Tipo e número de cada espaço do layout, na ordem do editor: [{ kind, type, idx }]. */
export function placeholdersOf(layoutId) {
  const layout = LAYOUTS.find((l) => l.id === layoutId) || LAYOUTS.at(-1);
  let idx = 0;
  return layout.items.map((item) =>
    item.kind === "title"
      ? { item, type: "title", idx: null }
      : { item, type: item.kind === "subtitle" ? "subTitle" : "body", idx: (idx += 1) }
  );
}
export const phXml = ({ type, idx }) => `<p:ph type="${type}"${idx == null ? "" : ` idx="${idx}"`}/>`;

const TREE =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm>' +
  '<a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
export const treeXml = (shapes) => `<p:spTree>${TREE}${shapes}</p:spTree>`;
export const xfrmXml = ({ x, y, w, h, rot = 0, flipH, flipV }, tag = "a:xfrm") => {
  const turn = Math.round((((rot % 360) + 360) % 360) * 60000);
  return (
    `<${tag}${turn ? ` rot="${turn}"` : ""}${flipH ? ' flipH="1"' : ""}${flipV ? ' flipV="1"' : ""}>` +
    `<a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></${tag}>`
  );
};
export const padXml = ([t, r, b, l]) =>
  `lIns="${emu(l)}" tIns="${emu(t)}" rIns="${emu(r)}" bIns="${emu(b)}"`;
export const ANCHOR = { top: "t", middle: "ctr", bottom: "b" };
export const ALIGN = { left: "l", center: "ctr", right: "r", justify: "just" };

const HINT = { title: "Clique para editar o título", body: "Clique para editar o texto" };
function placeholderXml(id, name, { type, idx }, box, { valign = "top", size = null, align = "left" } = {}) {
  const level = `<a:lvl1pPr algn="${ALIGN[align]}">${size ? `<a:defRPr sz="${Math.round(size * 100)}"/>` : ""}</a:lvl1pPr>`;
  return (
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>` +
    `<p:nvPr>${phXml({ type, idx })}</p:nvPr></p:nvSpPr><p:spPr>${xfrmXml(box)}` +
    '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>' +
    `<p:txBody><a:bodyPr vert="horz" wrap="square" ${padXml(DEFAULT_PAD)} anchor="${ANCHOR[valign]}"><a:noAutofit/></a:bodyPr>` +
    `<a:lstStyle>${level}</a:lstStyle><a:p><a:r><a:rPr lang="pt-BR"/><a:t>${HINT[type] || HINT.body}</a:t></a:r></a:p></p:txBody></p:sp>`
  );
}

const COLOR_MAP =
  'bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" ' +
  'accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"';
/** Nove níveis de texto com a mesma letra; o recuo cresce a cada nível. */
export const levelsXml = (run) =>
  Array.from({ length: 9 }, (_, i) =>
    `<a:lvl${i + 1}pPr marL="0" indent="0" algn="l" defTabSz="914400" rtl="0"><a:spcBef><a:spcPts val="0"/></a:spcBef><a:buNone/>${run}</a:lvl${i + 1}pPr>`
  ).join("");
/** Letra que acompanha o tema: muda sozinha quando o tema muda. */
export const themeRun = (kind, size) =>
  `<a:defRPr sz="${Math.round(size * 100)}" kern="1200"><a:solidFill><a:schemeClr val="${kind === "title" ? "tx1" : "tx2"}"/></a:solidFill>` +
  `<a:latin typeface="${kind === "title" ? "+mj-lt" : "+mn-lt"}"/></a:defRPr>`;

export function masterXml({ size, theme, layoutCount }) {
  const base = (ph) => fontOf({ ph }, theme).size;
  const box = (fx, fy, fw, fh) => ({ x: fx * size.w, y: fy * size.h, w: fw * size.w, h: fh * size.h });
  const ids = Array.from(
    { length: layoutCount },
    (_, i) => `<p:sldLayoutId id="${2147483649 + i}" r:id="rId${i + 1}"/>`
  ).join("");
  return (
    `${HEAD}<p:sldMaster ${NAMESPACES}><p:cSld><p:bg><p:bgPr><a:solidFill><a:schemeClr val="bg1"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>` +
    treeXml(
      placeholderXml(2, "Título", { type: "title", idx: null }, box(0.07, 0.08, 0.86, 0.15), { valign: "middle" }) +
        placeholderXml(3, "Texto", { type: "body", idx: 1 }, box(0.07, 0.26, 0.86, 0.64))
    ) +
    `</p:cSld><p:clrMap ${COLOR_MAP}/><p:sldLayoutIdLst>${ids}</p:sldLayoutIdLst><p:txStyles>` +
    `<p:titleStyle>${levelsXml(themeRun("title", base("title")))}</p:titleStyle>` +
    `<p:bodyStyle>${levelsXml(themeRun("body", base("body")))}</p:bodyStyle>` +
    `<p:otherStyle>${levelsXml(themeRun("body", base(null)))}</p:otherStyle></p:txStyles></p:sldMaster>`
  );
}

const LAYOUT_TYPE = {
  title: "title", section: "secHead", titleBody: "obj", twoCol: "twoObj", titleOnly: "titleOnly", blank: "blank",
};
const BACKDROP_NAME = " (modelo ";
/** Tamanho da letra no layout: o do espaço ou o comum do tipo (subtítulo é maior que o corpo). */
export const layoutSize = (item, theme) => item.size || fontOf({ ph: item.kind }, theme).size;
/** drawings: desenhos do modelo de origem, atrás do conteúdo. */
export function layoutXml({ id, size, theme, drawings = "", copy = null }) {
  const layout = LAYOUTS.find((l) => l.id === id);
  const name = copy == null ? layout.name : `${layout.name}${BACKDROP_NAME}${copy})`;
  const holders = placeholdersOf(id).map((ph, i) =>
    placeholderXml(
      9001 + i,
      ph.type === "title" ? "Título" : `Texto ${ph.idx}`,
      ph,
      { x: ph.item.fx * size.w, y: ph.item.fy * size.h, w: ph.item.fw * size.w, h: ph.item.fh * size.h },
      { ...ph.item, size: layoutSize(ph.item, theme) }
    )
  );
  const type = LAYOUT_TYPE[id];
  return (
    `${HEAD}<p:sldLayout ${NAMESPACES}${type ? ` type="${type}"` : ""} preserve="1"${type ? "" : ' userDrawn="1"'}>` +
    `<p:cSld name="${escapeXml(name)}">${treeXml(drawings + holders.join(""))}</p:cSld>` +
    "<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>"
  );
}
/** Layout do editor a partir do que está no arquivo, nosso ou de fora. */
export function layoutFromFile(name, type) {
  const plain = (name || "").split(BACKDROP_NAME)[0];
  const own = LAYOUTS.find((l) => l.name === plain);
  if (own) return own.id;
  return Object.keys(LAYOUT_TYPE).find((id) => LAYOUT_TYPE[id] === type) || "blank";
}

export const notesMasterXml = () =>
  `${HEAD}<p:notesMaster ${NAMESPACES}><p:cSld><p:bg><p:bgPr><a:solidFill><a:schemeClr val="bg1"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>` +
  treeXml(
    '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr>' +
      '<p:spPr><a:xfrm><a:off x="685800" y="1143000"/><a:ext cx="5486400" cy="3086100"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln w="12700"><a:solidFill><a:prstClr val="black"/></a:solidFill></a:ln></p:spPr></p:sp>' +
      '<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notas"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" sz="quarter" idx="3"/></p:nvPr></p:nvSpPr>' +
      '<p:spPr><a:xfrm><a:off x="685800" y="4400550"/><a:ext cx="5486400" cy="3600450"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>' +
      `<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="pt-BR"/><a:t>${HINT.body}</a:t></a:r></a:p></p:txBody></p:sp>`
  ) +
  `</p:cSld><p:clrMap ${COLOR_MAP}/></p:notesMaster>`;
