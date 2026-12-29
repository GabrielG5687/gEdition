/**
 * Apresentação → .pptx. Grava as partes do arquivo diretamente (ZIP com XML), com
 * layouts, tema, espaços de título e transições que o PowerPoint reconhece.
 * Objeto do tipo `locked` não é gravado: a pessoa foi avisada antes (losses).
 */
import JSZip from "jszip";
import { DEFAULT_PAD, LAYOUTS, fontOf } from "./model.js";
import { SHAPE_BY_ID } from "./shapes.js";
import { usedMedia } from "./slidesDocument.logic.js";
import { escapeXml } from "../sheets/xlsxParts.js";
import {
  ALIGN, ANCHOR, HEAD, NAMESPACES, OFFICE_REL, PPTX_CREATOR,
  emu, layoutSize, layoutXml, levelsXml, masterXml, notesMasterXml, padXml, phXml,
  placeholdersOf, themeRun, themeXml, treeXml, xfrmXml,
} from "./pptxMaster.js";

export const PPTX_MIME =
  "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const DASH = { solid: "solid", dash: "dash", dot: "sysDot", dashDot: "dashDot" };
/** Recuo de cada nível de lista (0,25 pol) e de cada passo de recuo do parágrafo (0,5 pol). */
export const LIST_STEP = 228600;
export const INDENT_STEP = 457200;

// ---------------- cores
/** #rgb, #rrggbb, #rrggbbaa ou rgb(…) → { hex, alpha }. */
export function parseColor(color) {
  if (color[0] !== "#") {
    const [r, g, b, a = "1"] = color.match(/[\d.]+%?/g) || ["0", "0", "0"];
    const hex = [r, g, b]
      .map((v) => Math.round(Math.min(255, parseFloat(v) * (v.endsWith("%") ? 2.55 : 1))).toString(16).padStart(2, "0"))
      .join("");
    return { hex: hex.toUpperCase(), alpha: Math.min(1, parseFloat(a) / (a.endsWith("%") ? 100 : 1)) };
  }
  let hex = color.slice(1);
  if (hex.length < 6) hex = [...hex].map((c) => c + c).join("");
  return { hex: hex.slice(0, 6).toUpperCase(), alpha: hex.length === 8 ? parseInt(hex.slice(6), 16) / 255 : 1 };
}
const colorXml = (color) => {
  const { hex, alpha } = parseColor(color);
  return alpha < 1
    ? `<a:srgbClr val="${hex}"><a:alpha val="${Math.round(alpha * 100000)}"/></a:srgbClr>`
    : `<a:srgbClr val="${hex}"/>`;
};
const fillXml = (color) => (color ? `<a:solidFill>${colorXml(color)}</a:solidFill>` : "<a:noFill/>");
const lineXml = (el, color = el.stroke, ends = "") =>
  `<a:ln w="${emu(el.strokeWidth ?? 1)}">${fillXml(color)}<a:prstDash val="${DASH[el.dash] || "solid"}"/>${ends}</a:ln>`;

// ---------------- texto
const face = (family) => escapeXml(family.split(",")[0].replace(/['"]/g, "").trim());
const lineSpacing = (value) => {
  const n = parseFloat(value);
  if (/(px|pt)$/.test(value)) return `<a:spcPts val="${Math.round(n * (value.endsWith("px") ? 75 : 100))}"/>`;
  return `<a:spcPct val="${Math.round(n * (String(value).endsWith("%") ? 1000 : 100000))}"/>`;
};
const spacing = (tag, inner) => `<a:${tag}>${inner}</a:${tag}>`;

function runXml(text, marks, link) {
  const by = Object.fromEntries((marks || []).map((m) => [m.type, m.attrs || {}]));
  const style = by.textStyle || {};
  const attrs = [
    style.fontSize ? `sz="${Math.round(style.fontSize * 100)}"` : "",
    by.bold ? 'b="1"' : "",
    by.italic ? 'i="1"' : "",
    by.underline ? 'u="sng"' : "",
    by.strike ? 'strike="sngStrike"' : "",
    by.superscript ? 'baseline="30000"' : by.subscript ? 'baseline="-25000"' : "",
  ].filter(Boolean);
  const inner =
    (style.color ? fillXml(style.color) : "") +
    (by.highlight ? `<a:highlight>${colorXml(by.highlight.color || "#ffff00")}</a:highlight>` : "") +
    (style.fontFamily ? `<a:latin typeface="${face(style.fontFamily)}"/>` : "") +
    (by.link ? `<a:hlinkClick r:id="${link(by.link.href)}"/>` : "");
  return `<a:rPr lang="pt-BR"${attrs.map((a) => ` ${a}`).join("")}${inner ? `>${inner}</a:rPr>` : "/>"}` + (text == null ? "" : `<a:t>${escapeXml(text)}</a:t>`);
}
/** list: { type, level, first, start } quando o parágrafo é um item de lista. */
function paragraphXml(node, list, link) {
  const a = node.attrs || {};
  const level = list ? Math.min(list.level, 8) : 0;
  const marL = list ? (level + 1) * LIST_STEP : Math.round((a.indent || 0) * INDENT_STEP);
  // Segundo parágrafo do mesmo item: alinhado ao texto, sem marcador
  const hanging = list?.first ? -LIST_STEP : 0;
  const bullet = !list?.first
    ? "<a:buNone/>"
    : list.type === "orderedList"
      ? `<a:buFont typeface="+mj-lt"/><a:buAutoNum type="arabicPeriod"${list.start > 1 ? ` startAt="${list.start}"` : ""}/>`
      : '<a:buFont typeface="Arial"/><a:buChar char="•"/>';
  const props =
    `<a:pPr marL="${marL}"${level ? ` lvl="${level}"` : ""} indent="${hanging}" algn="${ALIGN[a.textAlign] || "l"}">` +
    (a.lineHeight ? spacing("lnSpc", lineSpacing(String(a.lineHeight))) : "") +
    (a.spaceBefore != null ? spacing("spcBef", `<a:spcPts val="${Math.round(a.spaceBefore * 100)}"/>`) : "") +
    (a.spaceAfter != null ? spacing("spcAft", `<a:spcPts val="${Math.round(a.spaceAfter * 100)}"/>`) : "") +
    `${bullet}</a:pPr>`;
  const runs = (node.content || [])
    .map((n) => (n.type === "hardBreak" ? "<a:br><a:rPr lang=\"pt-BR\"/></a:br>" : `<a:r>${runXml(n.text, n.marks, link)}</a:r>`))
    .join("");
  return `<a:p>${props}${runs}</a:p>`;
}
function paragraphsXml(doc, link) {
  const out = [];
  const walk = (nodes, list) =>
    (nodes || []).forEach((node, i) => {
      if (node.type === "paragraph") {
        out.push(paragraphXml(node, list && { ...list, first: i === 0 }, link));
        return;
      }
      const level = list ? list.level + 1 : 0;
      for (const item of node.content || [])
        walk(item.content, { type: node.type, level, start: node.attrs?.start || 1 });
    });
  walk(doc?.content, null);
  return out.join("") || '<a:p><a:endParaRPr lang="pt-BR"/></a:p>';
}

/** Letra da caixa: o que a pessoa escolheu vai fixo; o resto acompanha o tema. */
function boxStyleXml(el, theme, inherited) {
  const own = el.font || {};
  const size = own.size ?? fontOf(el, theme).size;
  if (inherited != null && own.family == null && own.color == null && size === inherited) return "<a:lstStyle/>";
  let run = themeRun(el.ph === "title" ? "title" : "body", size);
  if (own.color) run = run.replace(/<a:solidFill>.*<\/a:solidFill>/, () => fillXml(own.color));
  if (own.family) run = run.replace(/<a:latin [^>]*\/>/, () => `<a:latin typeface="${face(own.family)}"/>`);
  return `<a:lstStyle>${levelsXml(run)}</a:lstStyle>`;
}

// ---------------- objetos
/** Contorno: o modelo pronto do PowerPoint ou os pontos da forma livre. */
function geometryXml(el) {
  if (!el.geom) return `<a:prstGeom prst="${SHAPE_BY_ID[el.shape]?.prst || "rect"}"><a:avLst/></a:prstGeom>`;
  const paths = el.geom.map(({ w, h, d, fill, stroke }) => {
    // O arquivo só aceita inteiros: escala pequena ganha casas, sem crescer a cada gravação
    const factor = Math.max(w, h) < 100_000 ? 100 : 1;
    const whole = (v) => Math.round(v * factor);
    const steps = (d.match(/[MLCZ][^MLCZ]*/g) || []).map((step) => {
      if (step[0] === "Z") return "<a:close/>";
      const n = (step.match(/-?[\d.]+/g) || []).map(Number);
      const points = [];
      for (let i = 0; i + 1 < n.length; i += 2) points.push(`<a:pt x="${whole(n[i])}" y="${whole(n[i + 1])}"/>`);
      const tag = { M: "moveTo", L: "lnTo", C: "cubicBezTo" }[step[0]];
      return `<a:${tag}>${points.join("")}</a:${tag}>`;
    });
    return `<a:path w="${whole(w)}" h="${whole(h)}"${fill ? "" : ' fill="none"'}${stroke ? "" : ' stroke="0"'}>${steps.join("")}</a:path>`;
  });
  return `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst>${paths.join("")}</a:pathLst></a:custGeom>`;
}
const LABEL = { title: "Título", subtitle: "Subtítulo", body: "Texto" };
/** part: { link(url), image(id), linkedImage(url) } → rId da parte em que o objeto está. */
function elementXml(el, id, { theme, part, holder = null }) {
  const named = (name, descr = "") =>
    `<p:cNvPr id="${id}" name="${name} ${id}"${descr ? ` descr="${escapeXml(descr)}"` : ""}/>`;
  if (el.type === "locked") return "";
  if (el.type === "line") {
    const ends =
      (el.arrowStart ? '<a:headEnd type="triangle"/>' : "") + (el.arrowEnd ? '<a:tailEnd type="triangle"/>' : "");
    const box = {
      x: Math.min(el.x1, el.x2), y: Math.min(el.y1, el.y2),
      w: Math.abs(el.x2 - el.x1), h: Math.abs(el.y2 - el.y1),
      flipH: el.x2 < el.x1, flipV: el.y2 < el.y1,
    };
    return (
      `<p:cxnSp><p:nvCxnSpPr>${named("Linha")}<p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${xfrmXml(box)}` +
      `<a:prstGeom prst="line"><a:avLst/></a:prstGeom>${lineXml(el, el.stroke || "#000000", ends)}</p:spPr></p:cxnSp>`
    );
  }
  if (el.type === "image") {
    const embed = part.image(el.media);
    const linked = !embed && el.external ? part.linkedImage(el.external) : null;
    if (!embed && !linked) return "";
    const [t, r, b, l] = (el.crop || [0, 0, 0, 0]).map((v) => Math.round(v * 100000));
    return (
      `<p:pic><p:nvPicPr>${named("Imagem", el.alt)}<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>` +
      `<p:blipFill><a:blip ${embed ? `r:embed="${embed}"` : `r:link="${linked}"`}/>` +
      `${el.crop ? `<a:srcRect l="${l}" t="${t}" r="${r}" b="${b}"/>` : ""}<a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
      `<p:spPr>${xfrmXml(el)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${lineXml(el)}</p:spPr></p:pic>`
    );
  }
  const textBox = !el.ph && !el.fill && !el.stroke && !el.geom && el.shape === "rect";
  const kind = el.ph ? LABEL[el.ph] : textBox ? "Caixa de texto" : "Forma";
  return (
    `<p:sp><p:nvSpPr>${named(kind)}${
      holder ? '<p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>' : `<p:cNvSpPr${textBox ? ' txBox="1"' : ""}/>`
    }<p:nvPr>${holder ? phXml(holder) : ""}</p:nvPr></p:nvSpPr>` +
    `<p:spPr>${xfrmXml(el)}${geometryXml(el)}${fillXml(el.fill)}${lineXml(el)}</p:spPr>` +
    `<p:txBody><a:bodyPr wrap="square" ${padXml(el.pad || DEFAULT_PAD)} rtlCol="0" anchor="${ANCHOR[el.valign] || "t"}">` +
    `${el.autoHeight ? "<a:spAutoFit/>" : "<a:noAutofit/>"}</a:bodyPr>` +
    `${boxStyleXml(el, theme, holder?.size)}${paragraphsXml(el.text, part.link)}</p:txBody></p:sp>`
  );
}

/** Liga cada espaço do slide ao do layout; o que sobra ganha um número próprio. */
function assignHolders(slide, theme) {
  const free = placeholdersOf(slide.layout);
  const out = new Map();
  let extra = 100;
  for (const el of slide.elements) {
    if (!el.ph) continue;
    const at = free.findIndex((ph) => ph.item.kind === el.ph);
    if (at >= 0) {
      const [{ item, type, idx }] = free.splice(at, 1);
      out.set(el.id, { type, idx, size: layoutSize(item, theme) });
    } else {
      extra += 1;
      out.set(el.id, { type: el.ph === "title" ? "title" : el.ph === "subtitle" ? "subTitle" : "body", idx: extra, size: null });
    }
  }
  return out;
}

const EFFECT = {
  fade: "<p:fade/>", slideLeft: '<p:push dir="l"/>', slideRight: '<p:push dir="r"/>', slideUp: '<p:push dir="u"/>',
  zoom: "<p:zoom/>", flip: '<p:split orient="vert" dir="out"/>',
};
function transitionXml({ type, duration }) {
  if (!EFFECT[type]) return "";
  const spd = duration < 0.6 ? "fast" : duration <= 0.9 ? "med" : "slow";
  // O tempo exato só existe na extensão de 2010; quem não a conhece usa o aproximado
  return (
    '<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">' +
    '<mc:Choice xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" Requires="p14">' +
    `<p:transition spd="${spd}" p14:dur="${Math.round(duration * 1000)}">${EFFECT[type]}</p:transition></mc:Choice>` +
    `<mc:Fallback><p:transition spd="${spd}">${EFFECT[type]}</p:transition></mc:Fallback></mc:AlternateContent>`
  );
}

// ---------------- pacote
const EXTENSION = {
  "image/png": "png", "image/jpeg": "jpeg", "image/jpg": "jpeg", "image/gif": "gif",
  "image/bmp": "bmp",
};
const EXTENSION_MIME = Object.fromEntries(Object.entries(EXTENSION).map(([m, e]) => [e, m]).concat([["jpeg", "image/jpeg"]]));
const CONTENT = "application/vnd.openxmlformats-officedocument.presentationml";

/** Ligações de uma parte do arquivo. */
function relations() {
  const list = [];
  const known = new Map();
  const add = (type, target, external = false) => {
    const key = `${type}|${target}`;
    if (!known.has(key)) {
      known.set(key, `rId${list.length + 1}`);
      list.push({ type, target, external });
    }
    return known.get(key);
  };
  const xml = () =>
    `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    list
      .map(({ type, target, external }, i) =>
        `<Relationship Id="rId${i + 1}" Type="${type.includes("/") ? type : `${OFFICE_REL}/${type}`}" Target="${escapeXml(target)}"${external ? ' TargetMode="External"' : ""}/>`)
      .join("") +
    "</Relationships>";
  return { add, xml };
}

const notesXml = (notes) =>
  `${HEAD}<p:notes ${NAMESPACES}><p:cSld>` +
  treeXml(
    '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>' +
      '<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notas"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/>' +
      `<p:txBody><a:bodyPr/><a:lstStyle/>${notes
        .split("\n")
        .map((line) => `<a:p>${line ? `<a:r><a:rPr lang="pt-BR"/><a:t>${escapeXml(line)}</a:t></a:r>` : ""}</a:p>`)
        .join("")}</p:txBody></p:sp>`
  ) +
  "</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>";

function buildZip(pres) {
  const zip = new JSZip();
  // Sem entradas de pasta: há serviço de nuvem que recusa o arquivo com elas
  const write = (path, data, options) => zip.file(path, data, { createFolders: false, ...options });
  const { size, theme } = pres;
  const overrides = [];
  const put = (path, xml, type) => {
    write(path, xml);
    if (type) overrides.push([path, type]);
  };
  const putRels = (path, rels) => {
    const cut = path.lastIndexOf("/");
    write(`${path.slice(0, cut)}/_rels/${path.slice(cut + 1)}.rels`, rels.xml());
  };

  const images = new Map(); // id → nome do arquivo
  const extensions = new Set();
  const imageFile = (id) => {
    if (!images.has(id)) {
      const [, mime, data] = /^data:([^;]+);base64,([\s\S]+)$/.exec(pres.media[id]);
      const ext = EXTENSION[mime];
      extensions.add(ext);
      const name = `image${images.size + 1}.${ext}`;
      write(`ppt/media/${name}`, data.replace(/\s+/g, ""), { base64: true, compression: "STORE" });
      images.set(id, name);
    }
    return images.get(id);
  };
  const partFor = (rels) => ({
    link: (url) => rels.add("hyperlink", url, true),
    image: (id) =>
      id && Object.hasOwn(pres.media, id) ? rels.add("image", `../media/${imageFile(id)}`) : null,
    linkedImage: (url) => rels.add("image", url, true),
  });
  const drawAll = (elements, part, holders = new Map()) =>
    elements.map((el, i) => elementXml(el, i + 2, { theme, part, holder: holders.get(el.id) })).join("");

  // Os 10 layouts do editor e, para cada modelo de origem, os que estão em uso com ele
  const layouts = LAYOUTS.map(({ id }) => ({ id, backdrop: null }));
  const layoutIndex = new Map(layouts.map(({ id }, i) => [`${id}|`, i]));
  const copies = [];
  for (const slide of pres.slides) {
    const backdrop = Object.hasOwn(pres.backdrops, slide.backdrop ?? "") ? slide.backdrop : null;
    const key = `${slide.layout}|${backdrop ?? ""}`;
    if (layoutIndex.has(key)) continue;
    if (!copies.includes(backdrop)) copies.push(backdrop);
    layoutIndex.set(key, layouts.push({ id: slide.layout, backdrop }) - 1);
  }
  const masterRels = relations();
  layouts.forEach(({ id, backdrop }, i) => {
    const path = `ppt/slideLayouts/slideLayout${i + 1}.xml`;
    const rels = relations();
    rels.add("slideMaster", "../slideMasters/slideMaster1.xml");
    const drawings = backdrop ? drawAll(pres.backdrops[backdrop], partFor(rels)) : "";
    const copy = backdrop ? copies.indexOf(backdrop) + 1 : null;
    put(path, layoutXml({ id, size, theme, drawings, copy }), `${CONTENT}.slideLayout+xml`);
    putRels(path, rels);
    masterRels.add("slideLayout", `../slideLayouts/slideLayout${i + 1}.xml`);
  });
  masterRels.add("theme", "../theme/theme1.xml");
  const masterPath = "ppt/slideMasters/slideMaster1.xml";
  put(masterPath, masterXml({ size, theme, layoutCount: layouts.length }), `${CONTENT}.slideMaster+xml`);
  putRels(masterPath, masterRels);
  const themeType = "application/vnd.openxmlformats-officedocument.theme+xml";
  put("ppt/theme/theme1.xml", themeXml(theme), themeType);

  const presRels = relations();
  const masterId = presRels.add("slideMaster", "slideMasters/slideMaster1.xml");
  let notesMasterId = null;
  if (pres.slides.some((s) => s.notes)) {
    notesMasterId = presRels.add("notesMaster", "notesMasters/notesMaster1.xml");
    const rels = relations();
    rels.add("theme", "../theme/theme2.xml");
    put("ppt/notesMasters/notesMaster1.xml", notesMasterXml(), `${CONTENT}.notesMaster+xml`);
    putRels("ppt/notesMasters/notesMaster1.xml", rels);
    put("ppt/theme/theme2.xml", themeXml("simples"), themeType);
  }

  const slideIds = pres.slides.map((slide, i) => {
    const path = `ppt/slides/slide${i + 1}.xml`;
    const rels = relations();
    const backdrop = Object.hasOwn(pres.backdrops, slide.backdrop ?? "") ? slide.backdrop : "";
    rels.add("slideLayout", `../slideLayouts/slideLayout${layoutIndex.get(`${slide.layout}|${backdrop}`) + 1}.xml`);
    const part = partFor(rels);
    const image = part.image(slide.bgMedia);
    const paint = image
      ? `<a:blipFill dpi="0" rotWithShape="1"><a:blip r:embed="${image}"/><a:srcRect/><a:stretch><a:fillRect/></a:stretch></a:blipFill>`
      : slide.bg && fillXml(slide.bg);
    const bg = paint ? `<p:bg><p:bgPr>${paint}<a:effectLst/></p:bgPr></p:bg>` : "";
    const shapes = drawAll(slide.elements, part, assignHolders(slide, theme));
    if (slide.notes) {
      const notesPath = `ppt/notesSlides/notesSlide${i + 1}.xml`;
      rels.add("notesSlide", `../notesSlides/notesSlide${i + 1}.xml`);
      const notesRels = relations();
      notesRels.add("notesMaster", "../notesMasters/notesMaster1.xml");
      notesRels.add("slide", `../slides/slide${i + 1}.xml`);
      put(notesPath, notesXml(slide.notes), `${CONTENT}.notesSlide+xml`);
      putRels(notesPath, notesRels);
    }
    put(
      path,
      `${HEAD}<p:sld ${NAMESPACES}${slide.hidden ? ' show="0"' : ""}><p:cSld>${bg}${treeXml(shapes)}</p:cSld>` +
        `<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${transitionXml(slide.transition)}</p:sld>`,
      `${CONTENT}.slide+xml`
    );
    putRels(path, rels);
    return `<p:sldId id="${256 + i}" r:id="${presRels.add("slide", `slides/slide${i + 1}.xml`)}"/>`;
  });

  presRels.add("presProps", "presProps.xml");
  presRels.add("viewProps", "viewProps.xml");
  presRels.add("theme", "theme/theme1.xml");
  presRels.add("tableStyles", "tableStyles.xml");
  put("ppt/presProps.xml", `${HEAD}<p:presentationPr ${NAMESPACES}/>`, `${CONTENT}.presProps+xml`);
  put("ppt/viewProps.xml", `${HEAD}<p:viewPr ${NAMESPACES}/>`, `${CONTENT}.viewProps+xml`);
  put(
    "ppt/tableStyles.xml",
    `${HEAD}<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`,
    `${CONTENT}.tableStyles+xml`
  );
  put(
    "ppt/presentation.xml",
    `${HEAD}<p:presentation ${NAMESPACES} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="${masterId}"/></p:sldMasterIdLst>` +
      (notesMasterId ? `<p:notesMasterIdLst><p:notesMasterId r:id="${notesMasterId}"/></p:notesMasterIdLst>` : "") +
      `<p:sldIdLst>${slideIds.join("")}</p:sldIdLst><p:sldSz cx="${emu(size.w)}" cy="${emu(size.h)}"/><p:notesSz cx="6858000" cy="9144000"/>` +
      `<p:defaultTextStyle>${levelsXml(themeRun("body", 16))}</p:defaultTextStyle></p:presentation>`,
    `${CONTENT}.presentation.main+xml`
  );
  write("ppt/_rels/presentation.xml.rels", presRels.xml());

  // Sem nome nem e-mail de quem editou
  const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  put(
    "docProps/core.xml",
    `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
      `<dc:creator>${PPTX_CREATOR}</dc:creator><cp:lastModifiedBy>${PPTX_CREATOR}</cp:lastModifiedBy>` +
      `<dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`,
    "application/vnd.openxmlformats-package.core-properties+xml"
  );
  put(
    "docProps/app.xml",
    `${HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>${PPTX_CREATOR}</Application><Slides>${pres.slides.length}</Slides></Properties>`,
    "application/vnd.openxmlformats-officedocument.extended-properties+xml"
  );
  const rootRels = relations();
  rootRels.add("officeDocument", "ppt/presentation.xml");
  rootRels.add("http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties", "docProps/core.xml");
  rootRels.add("extended-properties", "docProps/app.xml");
  write("_rels/.rels", rootRels.xml());
  write(
    "[Content_Types].xml",
    `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      [...extensions].map((ext) => `<Default Extension="${ext}" ContentType="${EXTENSION_MIME[ext]}"/>`).join("") +
      overrides.map(([path, type]) => `<Override PartName="/${path}" ContentType="${type}"/>`).join("") +
      "</Types>"
  );
  return zip;
}

/** Desenha a imagem num PNG: SVG e WebP não abrem em todo PowerPoint. */
async function drawPng(data) {
  const image = new Image();
  image.src = data;
  await image.decode();
  // SVG pequeno ganha resolução para não ficar borrado na projeção
  const [w, h] = [image.naturalWidth || 1000, image.naturalHeight || 1000];
  const scale = data.startsWith("data:image/svg") ? Math.max(1, 2000 / Math.max(w, h)) : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}

/** pres: o que o editor tem aberto (openSlides). type: "blob" no navegador. */
export async function exportPptx(pres, { type = "blob", toPng = drawPng } = {}) {
  const media = {};
  for (const id of usedMedia(pres)) {
    if (!Object.hasOwn(pres.media, id)) continue;
    const data = pres.media[id];
    const mime = /^data:([^;]+)/.exec(data)[1];
    media[id] = Object.hasOwn(EXTENSION, mime) ? data : await toPng(data);
  }
  return buildZip({ ...pres, media }).generateAsync({ type, mimeType: PPTX_MIME, compression: "DEFLATE" });
}
