import { pageFromTwips } from "./pageSizes.js";
import {
  changeBorder,
  joinCommentIds,
  normLayout,
  normRotation,
  splitCommentIds,
  isFloating,
  layoutMode,
} from "./docsImage.logic.js";
// Leitor de .docx próprio: converte o WordprocessingML no JSON do TipTap preservando a
// formatação que o editor suporta — estilos (com herança basedOn), fontes, tamanhos, cores,
// realce, alinhamento, recuo, espaçamento, listas (numbering.xml), tabelas (mesclagem,
// larguras, fundo de célula), links, imagens, quebras de página, comentários,
// cabeçalho/rodapé e tamanho/margens da página.
import JSZip from "jszip";

const NS_R =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const EMU_PER_PX = 9525;
const TWIP_PER_PT = 20;

const parseXml = (s) => new DOMParser().parseFromString(s, "application/xml");
const kids = (el, name) =>
  el
    ? Array.from(el.children).filter((c) => !name || c.localName === name)
    : [];
const kid = (el, name) =>
  el ? Array.from(el.children).find((c) => c.localName === name) || null : null;
const val = (el, name = "val") => (el ? el.getAttribute(`w:${name}`) : null);
const on = (el) => !!el && !["0", "false", "off"].includes(val(el));

// Cores nomeadas de <w:highlight>.
const HIGHLIGHT = {
  yellow: "#ffff00",
  green: "#00ff00",
  cyan: "#00ffff",
  magenta: "#ff00ff",
  blue: "#0000ff",
  red: "#ff0000",
  darkBlue: "#000080",
  darkCyan: "#008080",
  darkGreen: "#008000",
  darkMagenta: "#800080",
  darkRed: "#800000",
  darkYellow: "#808000",
  darkGray: "#808080",
  lightGray: "#c0c0c0",
  black: "#000000",
  white: "#ffffff",
};
const hexColor = (v) =>
  v && v !== "auto" && /^[0-9a-f]{6}$/i.test(v) ? `#${v.toLowerCase()}` : null;

// ---------- propriedades ----------
function readRPr(rPr, theme) {
  const o = {};
  if (!rPr) return o;
  const set = (k, el) => {
    if (el) o[k] = on(el);
  };
  set("bold", kid(rPr, "b"));
  set("italic", kid(rPr, "i"));
  set("strike", kid(rPr, "strike") || kid(rPr, "dstrike"));
  const u = kid(rPr, "u");
  if (u) o.underline = val(u) !== "none";
  const va = val(kid(rPr, "vertAlign"));
  if (va) o.vert = va === "baseline" ? null : va;
  const color = kid(rPr, "color");
  if (color) o.color = hexColor(val(color));
  const sz = val(kid(rPr, "sz"));
  if (sz) o.size = Number(sz) / 2;
  const fonts = kid(rPr, "rFonts");
  if (fonts) {
    const f = fonts.getAttribute("w:ascii") || fonts.getAttribute("w:hAnsi");
    const t =
      fonts.getAttribute("w:asciiTheme") || fonts.getAttribute("w:hAnsiTheme");
    if (f) o.font = f;
    else if (t)
      o.font = (t.startsWith("major") ? theme.major : theme.minor) || o.font;
  }
  const hl = val(kid(rPr, "highlight"));
  if (hl) o.highlight = HIGHLIGHT[hl] || null;
  const shd = kid(rPr, "shd");
  if (shd && !o.highlight) {
    const fill = hexColor(shd.getAttribute("w:fill"));
    if (fill) o.highlight = fill;
  }
  const caps = kid(rPr, "caps");
  if (caps) o.caps = on(caps);
  return o;
}

function readPPr(pPr) {
  const o = {};
  if (!pPr) return o;
  const jc = val(kid(pPr, "jc"));
  if (jc)
    o.align =
      {
        both: "justify",
        distribute: "justify",
        center: "center",
        right: "right",
        end: "right",
      }[jc] || "left";
  const ind = kid(pPr, "ind");
  if (ind) {
    const left = ind.getAttribute("w:left") ?? ind.getAttribute("w:start");
    if (left != null) o.indLeft = Number(left);
    const hanging = ind.getAttribute("w:hanging");
    if (hanging != null) o.hanging = Number(hanging);
  }
  const sp = kid(pPr, "spacing");
  if (sp) {
    if (sp.getAttribute("w:before") != null)
      o.before = Number(sp.getAttribute("w:before"));
    if (sp.getAttribute("w:after") != null)
      o.after = Number(sp.getAttribute("w:after"));
    if (sp.getAttribute("w:line") != null) {
      o.line = Number(sp.getAttribute("w:line"));
      o.lineRule = sp.getAttribute("w:lineRule") || "auto";
    }
  }
  const numPr = kid(pPr, "numPr");
  if (numPr) {
    const numId = val(kid(numPr, "numId"));
    if (numId != null) o.numId = numId;
    const ilvl = val(kid(numPr, "ilvl"));
    if (ilvl != null) o.ilvl = Number(ilvl);
  }
  const ol = val(kid(pPr, "outlineLvl"));
  if (ol != null) o.outline = Number(ol);
  if (kid(pPr, "contextualSpacing"))
    o.contextual = on(kid(pPr, "contextualSpacing"));
  if (kid(pPr, "pageBreakBefore"))
    o.pageBreakBefore = on(kid(pPr, "pageBreakBefore"));
  return o;
}

function readStyles(doc, theme) {
  const styles = {};
  let defaultPara = null;
  const defaults = { r: {}, p: {} };
  if (!doc) return { styles, defaultPara, defaults };
  const dd = doc.getElementsByTagNameNS("*", "docDefaults")[0];
  if (dd) {
    defaults.r = readRPr(kid(kid(dd, "rPrDefault"), "rPr"), theme);
    defaults.p = readPPr(kid(kid(dd, "pPrDefault"), "pPr"));
  }
  Array.from(doc.getElementsByTagNameNS("*", "style")).forEach((s) => {
    const id = s.getAttribute("w:styleId");
    const type = s.getAttribute("w:type");
    styles[id] = {
      id,
      type,
      name: (val(kid(s, "name")) || "").toLowerCase(),
      basedOn: val(kid(s, "basedOn")),
      p: readPPr(kid(s, "pPr")),
      r: readRPr(kid(s, "rPr"), theme),
      tblBorders: !!kid(kid(s, "tblPr"), "tblBorders"),
    };
    if (type === "paragraph" && s.getAttribute("w:default") === "1")
      defaultPara = id;
  });
  return { styles, defaultPara, defaults };
}

function styleChain(styles, id) {
  const chain = [];
  const seen = new Set();
  for (let s = styles[id]; s && !seen.has(s.id); s = styles[s.basedOn]) {
    seen.add(s.id);
    chain.unshift(s);
  }
  return chain;
}

function readTheme(doc) {
  const t = {};
  if (!doc) return t;
  const latin = (n) =>
    doc
      .getElementsByTagNameNS("*", n)[0]
      ?.getElementsByTagNameNS("*", "latin")[0]
      ?.getAttribute("typeface");
  t.major = latin("majorFont");
  t.minor = latin("minorFont");
  return t;
}

function readNumbering(doc) {
  const abstract = {};
  const nums = {};
  if (!doc) return { fmt: () => null };
  Array.from(doc.getElementsByTagNameNS("*", "abstractNum")).forEach((a) => {
    const levels = {};
    kids(a, "lvl").forEach((l) => {
      levels[Number(l.getAttribute("w:ilvl"))] = {
        fmt: val(kid(l, "numFmt")) || "decimal",
        start: Number(val(kid(l, "start")) || 1),
      };
    });
    abstract[a.getAttribute("w:abstractNumId")] = levels;
  });
  Array.from(doc.getElementsByTagNameNS("*", "num")).forEach((n) => {
    nums[n.getAttribute("w:numId")] =
      abstract[val(kid(n, "abstractNumId"))] || {};
  });
  return {
    fmt: (numId, ilvl) => nums[numId]?.[ilvl] || nums[numId]?.[0] || null,
  };
}

async function readRels(zip, part) {
  const i = part.lastIndexOf("/");
  const f = zip.file(`${part.slice(0, i)}/_rels/${part.slice(i + 1)}.rels`);
  const map = {};
  if (!f) return map;
  const doc = parseXml(await f.async("string"));
  Array.from(doc.getElementsByTagNameNS("*", "Relationship")).forEach((r) => {
    const target = r.getAttribute("Target");
    const external = r.getAttribute("TargetMode") === "External";
    map[r.getAttribute("Id")] = {
      type: r.getAttribute("Type") || "",
      target: external
        ? target
        : target.startsWith("/")
        ? target.slice(1)
        : `${part.slice(0, i)}/${target}`.replace(/[^/]+\/\.\.\//g, ""),
      external,
    };
  });
  return map;
}

const MIME = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  bmp: "image/bmp",
  svg: "image/svg+xml",
  webp: "image/webp",
};

// ---------- leitura principal ----------
// Contorno da imagem (<a:ln>): cor, espessura em pontos e estilo.
function borderAttrs(spPr) {
  const ln = kid(spPr, "ln");
  const fill = kid(ln, "solidFill");
  if (!fill) return {};
  const rgb = kid(fill, "srgbClr")?.getAttribute("val");
  const dash = kid(ln, "prstDash")?.getAttribute("val") || "solid";
  return changeBorder(null, {
    width: Math.round((Number(ln.getAttribute("w")) || 9525) / 127) / 100,
    color: /^[0-9a-f]{6}$/i.test(rgb || "")
      ? `#${rgb.toLowerCase()}`
      : "#000000",
    style:
      dash === "solid"
        ? "solid"
        : ["dot", "sysDot"].includes(dash)
        ? "dotted"
        : "dashed",
  });
}

export async function importDocx(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const xml = async (name) => {
    const f = zip.file(name);
    return f ? parseXml(await f.async("string")) : null;
  };
  const mainPart = "word/document.xml";
  const docXml = await xml(mainPart);
  if (!docXml) throw new Error("Arquivo não é um DOCX válido");
  const mainRels = await readRels(zip, mainPart);
  const relTarget = (type) =>
    Object.values(mainRels).find((r) => r.type.endsWith(`/${type}`))?.target;
  const theme = readTheme(
    await xml(relTarget("theme") || "word/theme/theme1.xml")
  );
  const { styles, defaultPara, defaults } = readStyles(
    await xml(relTarget("styles") || "word/styles.xml"),
    theme
  );
  const numbering = readNumbering(
    await xml(relTarget("numbering") || "word/numbering.xml")
  );

  // Comentários
  const comments = [];
  const commentsDoc = await xml(relTarget("comments") || "word/comments.xml");
  if (commentsDoc) {
    Array.from(commentsDoc.getElementsByTagNameNS("*", "comment")).forEach(
      (c) => {
        const text = Array.from(c.getElementsByTagNameNS("*", "p"))
          .map((p) =>
            Array.from(p.getElementsByTagNameNS("*", "t"))
              .map((t) => t.textContent)
              .join("")
          )
          .join("\n")
          .trim();
        const date = Date.parse(c.getAttribute("w:date") || "");
        comments.push({
          id: `w${c.getAttribute("w:id")}`,
          author: c.getAttribute("w:author") || "Autor desconhecido",
          createdAt: isNaN(date) ? Date.now() : date,
          text,
          quote: "",
          resolved: false,
          replies: [],
        });
      }
    );
  }

  const paraStyleOf = (pPr) => val(kid(pPr, "pStyle")) || defaultPara;
  const mergedPara = (styleId) =>
    Object.assign(
      {},
      defaults.p,
      ...styleChain(styles, styleId).map((s) => s.p)
    );
  const mergedParaRun = (styleId) =>
    Object.assign(
      {},
      defaults.r,
      ...styleChain(styles, styleId).map((s) => s.r)
    );
  const headingLevel = (styleId, p) => {
    const chain = styleChain(styles, styleId);
    for (let i = chain.length - 1; i >= 0; i--) {
      const s = chain[i];
      const m = s.name.match(/^heading (\d)$/) || s.id.match(/^Heading(\d)$/);
      if (m) return Math.min(6, Number(m[1]));
      if (s.name === "title" || s.id === "Title") return 1;
      if (s.name === "subtitle" || s.id === "Subtitle") return 2;
    }
    return p.outline != null && p.outline < 6 ? p.outline + 1 : 0;
  };

  // Converte um trecho de um "part" (corpo, cabeçalho ou rodapé) em blocos.
  const makeReader = (rels, { inHeaderFooter = false } = {}) => {
    const openComments = new Set();

    const imageNode = async (drawing, align) => {
      const blip = drawing.getElementsByTagNameNS("*", "blip")[0];
      const rid = blip?.getAttributeNS(NS_R, "embed");
      const rel = rid && rels[rid];
      const ext = rel?.target.split(".").pop().toLowerCase();
      if (!rel || rel.external || !MIME[ext] || !zip.file(rel.target))
        return null;
      const extent = drawing.getElementsByTagNameNS("*", "extent")[0];
      const cx = Number(extent?.getAttribute("cx") || 0);
      const cy = Number(extent?.getAttribute("cy") || 0);
      const px = (emu) => (emu ? `${Math.round(emu / EMU_PER_PX)}px` : null);
      const xfrm = drawing.getElementsByTagNameNS("*", "xfrm")[0];
      const docPr = drawing.getElementsByTagNameNS("*", "docPr")[0];
      // Ancorada com texto ao redor: o lado vem da posição horizontal
      const wraps = ["wrapSquare", "wrapTight", "wrapThrough"].some(
        (name) => drawing.getElementsByTagNameNS("*", name).length
      );
      const posH = drawing.getElementsByTagNameNS("*", "positionH")[0];
      const side = posH?.getElementsByTagNameNS("*", "align")[0]?.textContent;
      const first = (name) => drawing.getElementsByTagNameNS("*", name)[0];
      // Posição solta: só quando o Word a mede a partir do parágrafo e da área de texto.
      // Medida pela página, não há como saber a distância até o parágrafo.
      const posV = first("positionV");
      const offset = (pos) =>
        Math.round(
          Number(
            pos?.getElementsByTagNameNS("*", "posOffset")[0]?.textContent || 0
          ) / EMU_PER_PX
        );
      const fromText =
        !side &&
        ["column", "margin"].includes(posH?.getAttribute("relativeFrom")) &&
        posV?.getAttribute("relativeFrom") === "paragraph" &&
        posV.getElementsByTagNameNS("*", "posOffset").length > 0;
      const free =
        fromText && first("wrapTopAndBottom")
          ? "break"
          : fromText && first("wrapNone")
          ? ["1", "true"].includes(first("anchor")?.getAttribute("behindDoc"))
            ? "behind"
            : "front"
          : null;
      const layout = free
        ? free
        : wraps
        ? side === "right"
          ? "wrap-right"
          : fromText && !inHeaderFooter && offset(posH) > 2
          ? "wrap"
          : "wrap-left"
        : normLayout(side || align);
      const b64 = await zip.file(rel.target).async("base64");
      return {
        type: "image",
        attrs: {
          src: `data:${MIME[ext]};base64,${b64}`,
          width: px(cx),
          height: px(cy),
          rotation:
            normRotation(Number(xfrm?.getAttribute("rot") || 0) / 60000) ||
            null,
          layout,
          ...borderAttrs(first("spPr")),
          x:
            free || layout === "wrap"
              ? Math.max(0, offset(posH)) || null
              : null,
          y: isFloating(free)
            ? offset(posV) || null
            : layoutMode(layout) === "wrap" &&
              posV?.getAttribute("relativeFrom") === "paragraph"
            ? Math.max(0, offset(posV)) || null
            : null,
          alt: docPr?.getAttribute("descr") || null,
          commentIds: joinCommentIds([...openComments]),
        },
      };
    };

    const marksFor = (r, link) => {
      const marks = [];
      if (r.bold) marks.push({ type: "bold" });
      if (r.italic) marks.push({ type: "italic" });
      if (r.underline && !link) marks.push({ type: "underline" });
      if (r.strike) marks.push({ type: "strike" });
      if (r.vert === "subscript") marks.push({ type: "subscript" });
      if (r.vert === "superscript") marks.push({ type: "superscript" });
      if (r.highlight)
        marks.push({ type: "highlight", attrs: { color: r.highlight } });
      const ts = {};
      if (r.color && !link) ts.color = r.color;
      if (r.size) ts.fontSize = r.size;
      if (r.font) ts.fontFamily = r.font;
      if (Object.keys(ts).length)
        marks.push({
          type: "textStyle",
          attrs: { color: null, fontSize: null, fontFamily: null, ...ts },
        });
      if (link) marks.push({ type: "link", attrs: { href: link } });
      openComments.forEach((id) =>
        marks.push({ type: "comment", attrs: { commentId: id } })
      );
      return marks;
    };

    // Lê os filhos inline de um parágrafo. Retorna blocos (o parágrafo pode ser dividido por
    // quebras de página e imagens).
    const readParagraph = async (p) => {
      const pPr = kid(p, "pPr");
      const styleId = paraStyleOf(pPr);
      const direct = readPPr(pPr);
      const pp = { ...mergedPara(styleId), ...direct };
      const baseRun = {
        ...mergedParaRun(styleId),
        ...readRPr(kid(pPr, "rPr"), theme),
      };
      delete baseRun.highlight; // a marca de parágrafo não destaca o texto
      const level = inHeaderFooter ? 0 : headingLevel(styleId, pp);
      const list =
        !inHeaderFooter && pp.numId && pp.numId !== "0"
          ? numbering.fmt(pp.numId, pp.ilvl || 0)
          : null;

      const attrs = {};
      if (pp.align && pp.align !== "left") attrs.textAlign = pp.align;
      if (pp.line && pp.lineRule === "auto")
        attrs.lineHeight = String(Math.round((pp.line / 240) * 100) / 100);
      if (!list && pp.indLeft)
        attrs.indent = Math.round((pp.indLeft / 720) * 100) / 100;
      const inList = !!list;
      const contextual = pp.contextual && inList;
      attrs.spaceBefore = contextual ? 0 : (pp.before || 0) / TWIP_PER_PT;
      attrs.spaceAfter = contextual ? 0 : (pp.after ?? 0) / TWIP_PER_PT;

      const blocks = [];
      if (pp.pageBreakBefore) blocks.push({ type: "pageBreak" });
      let inline = [];
      const before = []; // imagens soltas: ancoradas no topo do parágrafo
      const after = [];
      const flush = (force) => {
        if (!inline.length && !force) return;
        blocks.push(
          level
            ? {
                type: "heading",
                attrs: { ...attrs, level },
                content: inline.length ? inline : undefined,
              }
            : {
                type: "paragraph",
                attrs,
                content: inline.length ? inline : undefined,
              }
        );
        inline = [];
      };
      const pushText = (text, r, link) => {
        if (!text) return;
        const t = r.caps ? text.toUpperCase() : text;
        inline.push({ type: "text", text: t, marks: marksFor(r, link) });
      };

      let field = null; // { instr, phase: 'instr' | 'result' }
      const readRun = async (run, link) => {
        const rStyle = val(kid(kid(run, "rPr"), "rStyle"));
        const r = {
          ...baseRun,
          ...(rStyle
            ? Object.assign({}, ...styleChain(styles, rStyle).map((s) => s.r))
            : {}),
          ...readRPr(kid(run, "rPr"), theme),
        };
        for (const c of kids(run)) {
          switch (c.localName) {
            case "t":
              if (field?.phase === "instr") break;
              if (field?.skipResult) break;
              pushText(c.textContent, r, link || field?.link);
              break;
            case "tab":
              pushText("\t", r, link);
              break;
            case "noBreakHyphen":
              pushText("‑", r, link);
              break;
            case "sym":
              pushText(
                String.fromCharCode(
                  parseInt(c.getAttribute("w:char"), 16) || 63
                ),
                r,
                link
              );
              break;
            case "br":
            case "cr":
              if (val(c, "type") === "page" && !inHeaderFooter) {
                flush(false);
                blocks.push({ type: "pageBreak" });
              } else inline.push({ type: "hardBreak" });
              break;
            case "drawing":
            case "pict": {
              const img =
                c.localName === "drawing" ? await imageNode(c, pp.align) : null;
              if (img)
                (layoutMode(img.attrs.layout) === "inline"
                  ? after
                  : before
                ).push(img);
              break;
            }
            case "fldChar": {
              const t = val(c, "fldCharType");
              if (t === "begin") field = { instr: "", phase: "instr" };
              else if (t === "separate" && field) {
                field.phase = "result";
                const instr = field.instr.trim();
                if (/^PAGE\b/i.test(instr)) {
                  inline.push({ type: "pageNumber" });
                  field.skipResult = true;
                }
                const hl = instr.match(/^HYPERLINK\s+"([^"]+)"/i);
                if (hl) field.link = hl[1];
              } else if (t === "end") field = null;
              break;
            }
            case "instrText":
              if (field) field.instr += c.textContent;
              break;
            default:
          }
        }
      };

      const readInline = async (nodes, link) => {
        for (const c of nodes) {
          switch (c.localName) {
            case "r":
              await readRun(c, link);
              break;
            case "hyperlink": {
              const rid = c.getAttributeNS(NS_R, "id");
              const href =
                (rid && rels[rid]?.target) ||
                (c.getAttribute("w:anchor")
                  ? `#${c.getAttribute("w:anchor")}`
                  : null);
              await readInline(kids(c), href || link);
              break;
            }
            case "fldSimple": {
              const instr = (c.getAttribute("w:instr") || "").trim();
              if (/^PAGE\b/i.test(instr)) inline.push({ type: "pageNumber" });
              else {
                const hl = instr.match(/^HYPERLINK\s+"([^"]+)"/i);
                await readInline(kids(c), hl ? hl[1] : link);
              }
              break;
            }
            case "ins":
            case "smartTag":
            case "customXml":
            case "dir":
            case "bdo":
              await readInline(kids(c), link);
              break;
            case "sdt":
              await readInline(kids(kid(c, "sdtContent")), link);
              break;
            case "commentRangeStart":
              if (!inHeaderFooter)
                openComments.add(`w${c.getAttribute("w:id")}`);
              break;
            case "commentRangeEnd":
              openComments.delete(`w${c.getAttribute("w:id")}`);
              break;
            default: // del, bookmarks, proofErr…
          }
        }
      };

      await readInline(kids(p).filter((c) => c.localName !== "pPr"));
      // Parágrafo só com imagem: não sobra um parágrafo vazio a cada vez que o arquivo é salvo
      if (
        inline.length ||
        (!blocks.length && (list || !(before.length || after.length)))
      )
        flush(true);
      const start = blocks[0]?.type === "pageBreak" ? 1 : 0;
      blocks.splice(start, 0, ...before);
      blocks.push(...after);
      return {
        blocks,
        list: list
          ? {
              numId: pp.numId,
              ilvl: pp.ilvl || 0,
              fmt: list.fmt,
              start: list.start,
            }
          : null,
      };
    };

    const readTable = async (tbl) => {
      const rows = [];
      const vOrigin = {}; // coluna da grade -> célula que iniciou a mesclagem vertical
      for (const tr of kids(tbl, "tr")) {
        const header = !!kid(kid(tr, "trPr"), "tblHeader");
        const cells = [];
        let col = 0;
        for (const tc of kids(tr, "tc")) {
          const tcPr = kid(tc, "tcPr");
          const span = Number(val(kid(tcPr, "gridSpan")) || 1);
          const vMerge = kid(tcPr, "vMerge");
          if (vMerge && val(vMerge) !== "restart") {
            if (vOrigin[col]) vOrigin[col].attrs.rowspan += 1;
            col += span;
            continue;
          }
          const w = Number(kid(tcPr, "tcW")?.getAttribute("w:w") || 0);
          const wType = kid(tcPr, "tcW")?.getAttribute("w:type");
          const fill = hexColor(kid(tcPr, "shd")?.getAttribute("w:fill"));
          const content = await readBlocks(kids(tc));
          const cell = {
            type: header ? "tableHeader" : "tableCell",
            attrs: {
              colspan: span,
              rowspan: 1,
              colwidth:
                w && wType !== "pct"
                  ? Array(span).fill(Math.round(w / 15 / span))
                  : null,
              backgroundColor: fill,
            },
            content: content.length ? content : [{ type: "paragraph" }],
          };
          if (vMerge) for (let k = 0; k < span; k++) vOrigin[col + k] = cell;
          else for (let k = 0; k < span; k++) delete vOrigin[col + k];
          cells.push(cell);
          col += span;
        }
        if (cells.length) rows.push({ type: "tableRow", content: cells });
      }
      return rows.length ? { type: "table", content: rows } : null;
    };

    // Lê uma sequência de elementos de bloco (p, tbl, sdt) e monta as listas.
    const readBlocks = async (elements) => {
      const out = [];
      let stack = []; // [{ level, type, node }]
      const closeLists = () => {
        stack = [];
      };
      for (const el of elements) {
        if (el.localName === "p") {
          const { blocks, list } = await readParagraph(el);
          if (!list) {
            closeLists();
            out.push(...blocks);
            continue;
          }
          const type = list.fmt === "bullet" ? "bulletList" : "orderedList";
          while (stack.length && stack[stack.length - 1].level > list.ilvl)
            stack.pop();
          if (
            stack.length &&
            stack[stack.length - 1].level === list.ilvl &&
            stack[stack.length - 1].type !== type
          )
            stack.pop();
          if (!stack.length || stack[stack.length - 1].level < list.ilvl) {
            const node = { type, content: [] };
            if (type === "orderedList" && list.start !== 1)
              node.attrs = { start: list.start };
            const parent = stack[stack.length - 1];
            if (parent) {
              const lastItem =
                parent.node.content[parent.node.content.length - 1];
              if (lastItem) lastItem.content.push(node);
              else
                parent.node.content.push({
                  type: "listItem",
                  content: [{ type: "paragraph" }, node],
                });
            } else {
              out.push(node);
            }
            stack.push({ level: list.ilvl, type, node });
          }
          const paras = blocks
            .filter((b) => b.type === "paragraph" || b.type === "heading")
            .map((b) => {
              const { level: _ignored, ...rest } = b.attrs || {};
              return { ...b, type: "paragraph", attrs: rest };
            });
          stack[stack.length - 1].node.content.push({
            type: "listItem",
            content: paras.length ? paras : [{ type: "paragraph" }],
          });
          out.push(
            ...blocks.filter(
              (b) => b.type === "image" || b.type === "pageBreak"
            )
          );
        } else if (el.localName === "tbl") {
          closeLists();
          const t = await readTable(el);
          if (t) out.push(t);
        } else if (el.localName === "sdt") {
          out.push(...(await readBlocks(kids(kid(el, "sdtContent")))));
        }
      }
      return out;
    };

    return readBlocks;
  };

  const body = docXml.getElementsByTagNameNS("*", "body")[0];
  const content = await makeReader(mainRels)(kids(body));

  // Seção (a última vale para o documento todo): papel, margens, cabeçalho e rodapé.
  const sectPr =
    kids(body, "sectPr").pop() || body.getElementsByTagNameNS("*", "sectPr")[0];
  const page = {
    size: "a4",
    orientation: "portrait",
    margins: { top: 2.54, right: 2.54, bottom: 2.54, left: 2.54 },
  };
  if (sectPr) {
    const pgSz = kid(sectPr, "pgSz");
    if (pgSz && pgSz.getAttribute("w:w"))
      Object.assign(
        page,
        pageFromTwips(
          Number(pgSz.getAttribute("w:w")),
          Number(pgSz.getAttribute("w:h")),
          pgSz.getAttribute("w:orient")
        )
      );
    const pgMar = kid(sectPr, "pgMar");
    if (pgMar) {
      const cm = (n) =>
        Math.round(
          (Number(pgMar.getAttribute(`w:${n}`) || 1440) / 1440) * 2.54 * 1000
        ) / 1000;
      page.margins = {
        top: cm("top"),
        right: cm("right"),
        bottom: cm("bottom"),
        left: cm("left"),
      };
    }
  }
  const readHF = async (refName) => {
    const refs = sectPr ? kids(sectPr, refName) : [];
    const ref =
      refs.find((r) => r.getAttribute("w:type") === "default") || refs[0];
    const rel = ref && mainRels[ref.getAttributeNS(NS_R, "id")];
    if (!rel) return null;
    const part = await xml(rel.target);
    if (!part) return null;
    const blocks = await makeReader(await readRels(zip, rel.target), {
      inHeaderFooter: true,
    })(kids(part.documentElement));
    const hasText = JSON.stringify(blocks).match(
      /"text":"[^"]*\S|pageNumber|"image"/
    );
    return hasText ? { type: "doc", content: blocks } : null;
  };
  const header = await readHF("headerReference");
  const footer = await readHF("footerReference");

  // Trecho citado de cada comentário (para o histórico).
  const quotes = {};
  const walk = (n) => {
    if (n.type === "text")
      (n.marks || []).forEach((m) => {
        if (m.type === "comment")
          quotes[m.attrs.commentId] =
            (quotes[m.attrs.commentId] || "") + n.text;
      });
    if (n.type === "image")
      splitCommentIds(n.attrs?.commentIds).forEach((id) => {
        quotes[id] = quotes[id] || "Imagem";
      });
    (n.content || []).forEach(walk);
  };
  content.forEach(walk);
  comments.forEach((c) => {
    c.quote = (quotes[c.id] || "").slice(0, 200);
  });

  return {
    content: {
      type: "doc",
      content: content.length ? content : [{ type: "paragraph" }],
    },
    comments,
    header,
    footer,
    page,
  };
}
