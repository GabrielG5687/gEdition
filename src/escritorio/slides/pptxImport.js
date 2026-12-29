/**
 * .pptx → conteúdo do editor (slidesDocument.logic.js), mais `losses`: o que sai do
 * arquivo se ele for salvo pelo editor. Nada fica de fora sem aviso.
 *
 * - Textos trazem os estilos herdados do layout, do mestre e do tema.
 * - Desenhos do mestre e do layout viram o fundo (backdrop), visível e travado.
 * - Tabela, gráfico e SmartArt viram uma moldura (locked) no lugar.
 * - Sem identificadores: openSlides dá os mesmos para todos, pela posição.
 */
import { all, attr, child, first, parseXml, readText } from "../sheets/xlsxParts.js";
import { DEFAULT_PAD, fontOf } from "./model.js";
import { SHAPE_BY_PRST } from "./shapes.js";
import { INDENT_STEP } from "./pptxExport.js";
import { EMU_PX, PPTX_CREATOR, layoutFromFile, themeFromScheme } from "./pptxMaster.js";
import {
  children, colorMap, flag, groupTransform, kids, lineEnds, lossList, num, openPptxZip,
  path, readBox, readColor, readFill, readGeometry, readPart, readTheme, readTransition, relId, relOfType,
} from "./pptxParts.js";

// + 0 tira o zero negativo, que não sobrevive ao JSON
const px = (value) => Math.round((value / EMU_PX) * 1000) / 1000 + 0;
const round = (value) => Math.round(value * 100) / 100;
const MIME = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
  bmp: "image/bmp", svg: "image/svg+xml", webp: "image/webp",
};

// ---------------- estilos de texto
/** Letra de um trecho ou nível: só o que está escrito ali. */
function readRun(node, context) {
  const out = {};
  if (!node) return out;
  const size = num(node, "sz");
  if (size) out.size = size / 100;
  if (attr(node, "b") != null) out.bold = flag(node, "b");
  if (attr(node, "i") != null) out.italic = flag(node, "i");
  if (attr(node, "u") != null) out.underline = attr(node, "u") !== "none";
  if (attr(node, "strike") != null) out.strike = attr(node, "strike") !== "noStrike";
  if (attr(node, "baseline") != null) out.baseline = num(node, "baseline", 0);
  if (attr(node, "cap") != null) out.caps = attr(node, "cap") !== "none";
  const fill = readFill(node, context);
  if (fill?.color) {
    out.color = fill.color;
    out.colorLinked = fill.linked;
  }
  const face = attr(child(node, "latin"), "typeface");
  if (face) {
    const { major, minor } = context.theme;
    out.family = face.startsWith("+mj") ? major : face.startsWith("+mn") ? minor : face;
    out.familyLinked = face.startsWith("+");
  }
  const mark = child(node, "highlight");
  if (mark) out.highlight = readColor(children(mark)[0], context)?.color;
  return out;
}
const ALIGN = { l: "left", ctr: "center", r: "right", just: "justify", dist: "justify" };
/** Parágrafo ou nível de lista. */
function readLevel(node, context) {
  if (!node) return {};
  const out = {};
  const align = attr(node, "algn");
  if (align) out.align = ALIGN[align] || "left";
  if (attr(node, "marL") != null) out.left = num(node, "marL", 0);
  if (attr(node, "indent") != null) out.hang = num(node, "indent", 0);
  if (child(node, "buNone")) out.bullet = "none";
  const auto = child(node, "buAutoNum");
  if (auto) {
    out.bullet = "orderedList";
    out.start = num(auto, "startAt", 1);
    out.custom = (attr(auto, "type") || "arabicPeriod") !== "arabicPeriod";
  }
  const char = child(node, "buChar");
  if (char || child(node, "buBlip")) {
    out.bullet = "bulletList";
    out.custom = attr(char, "char") !== "•";
  }
  const space = (name) => {
    const holder = child(node, name);
    if (!holder) return undefined;
    const points = num(child(holder, "spcPts"), "val");
    const percent = num(child(holder, "spcPct"), "val");
    return points != null ? { points: points / 100 } : { percent: (percent ?? 100000) / 100000 };
  };
  const [line, before, after] = [space("lnSpc"), space("spcBef"), space("spcAft")];
  if (line) out.line = line;
  if (before) out.before = before;
  if (after) out.after = after;
  Object.assign(out, readRun(child(node, "defRPr"), context));
  return out;
}
const readLevels = (list, context) =>
  Array.from({ length: 9 }, (_, i) => readLevel(child(list, `lvl${i + 1}pPr`), context));
const mergeLevels = (...lists) =>
  Array.from({ length: 9 }, (_, i) => Object.assign({}, ...lists.map((l) => l?.[i])));

const placeholderOf = (node) => {
  const holder = children(node).find((n) => /^nv.+Pr$/.test(n.localName));
  const ph = child(child(holder, "nvPr"), "ph");
  return ph ? { type: attr(ph, "type") || "obj", idx: attr(ph, "idx") } : null;
};
const TITLES = new Set(["title", "ctrTitle"]);
const BODIES = new Set(["body", "obj", "subTitle"]);
const familyOf = (type) => (TITLES.has(type) ? "title" : BODIES.has(type) ? "body" : type);

/** Espaços reservados de um layout ou mestre. */
function readHolders(part, context) {
  const list = [];
  for (const sp of all(child(part.root, "cSld"), "sp")) {
    const ph = placeholderOf(sp);
    if (!ph) continue;
    const spPr = child(sp, "spPr");
    const body = child(sp, "txBody");
    list.push({
      ...ph,
      box: readBox(spPr),
      bodyPr: child(body, "bodyPr"),
      levels: readLevels(child(body, "lstStyle"), context),
      fill: readFill(spPr, context),
      line: child(spPr, "ln"),
    });
  }
  return ({ type, idx }) =>
    (idx != null && list.find((h) => h.idx === idx && familyOf(h.type) === familyOf(type))) ||
    list.find((h) => h.type === type) ||
    list.find((h) => familyOf(h.type) === familyOf(type));
}

const LOST = {
  table: "Tabelas",
  chart: "Gráficos",
  smartArt: "SmartArt",
  embedded: "Objetos incorporados (planilhas, documentos)",
  freeform: "Formas livres com medidas calculadas",
  picture: "Imagens em formato que o gEdition não abre (EMF, WMF ou TIFF)",
};
const LABEL = {
  table: "Tabela", chart: "Gráfico", smartArt: "SmartArt", embedded: "Objeto incorporado",
  freeform: "Forma livre", picture: "Imagem não suportada",
};
const frameKind = (node) => {
  const uri = attr(first(node, "graphicData"), "uri") || "";
  if (uri.endsWith("/table")) return "table";
  if (/chart/.test(uri)) return "chart";
  if (/diagram/.test(uri)) return "smartArt";
  return "embedded";
};

export async function importPptx(buffer) {
  const zip = await openPptxZip(buffer);
  const deck = await readPart(zip, "ppt/presentation.xml");
  if (!deck.root) throw new Error("não é um .pptx");
  const losses = lossList();
  const core = await readText(zip, "docProps/core.xml");
  const own = Boolean(core) && first(parseXml(core), "lastModifiedBy")?.textContent === PPTX_CREATOR;

  const loaded = new Map();
  const load = (at) => {
    if (!loaded.has(at)) loaded.set(at, readPart(zip, at));
    return loaded.get(at);
  };

  // Cada arquivo de imagem entra uma vez, com um nome que sai da ordem de leitura
  const media = {};
  const pictures = new Map();
  const loadPicture = async (at) => {
    if (!at) return null;
    if (!pictures.has(at)) {
      const mime = MIME[at.split(".").pop().toLowerCase()];
      const file = mime && zip.file(at);
      let id = null;
      if (file) {
        id = `m${Object.keys(media).length + 1}`;
        media[id] = `data:${mime};base64,${await file.async("base64")}`;
      }
      pictures.set(at, id);
    }
    return pictures.get(at);
  };

  // ---------------- leitura de uma lista de objetos (slide, layout ou mestre)
  async function readTree(part, scene, lose, { drawingsOnly = false } = {}) {
    const { context, holders, styles, themeId } = scene;
    const elements = [];

    const readText_ = (body, levels, font) => {
      const blocks = [];
      let stack = []; // listas abertas: [{ node, left }], da mais externa para a mais interna
      for (const p of kids(body, "p")) {
        const pPr = child(p, "pPr");
        const lvl = Math.min(8, Math.max(0, num(pPr, "lvl", 0)));
        const mine = readLevel(pPr, context);
        const base = levels[lvl];
        const now = { ...base, ...mine };
        if (flag(pPr, "rtl")) lose("Texto da direita para a esquerda");

        const content = [];
        for (const r of children(p)) {
          if (r.localName === "br") content.push({ type: "hardBreak" });
          else if (r.localName === "AlternateContent" || r.localName === "m") lose("Equações");
          if (r.localName !== "r" && r.localName !== "fld") continue;
          if (r.localName === "fld") lose("Número de slide e data automáticos (viram texto fixo)");
          const text = child(r, "t")?.textContent || "";
          if (!text) continue;
          const rPr = child(r, "rPr");
          const run = readRun(rPr, context);
          const of = (k) => run[k] ?? base[k];
          const marks = [];
          for (const [k, type] of [["bold", "bold"], ["italic", "italic"], ["underline", "underline"], ["strike", "strike"]])
            if (of(k)) marks.push({ type });
          if (run.baseline > 0) marks.push({ type: "superscript" });
          if (run.baseline < 0) marks.push({ type: "subscript" });
          if (run.highlight) marks.push({ type: "highlight", attrs: { color: run.highlight } });
          const click = child(rPr, "hlinkClick");
          if (click) {
            const url = part.rels.get(relId(click, "id"))?.url;
            if (url && !attr(click, "action")) marks.push({ type: "link", attrs: { href: url } });
            else lose("Links para outros slides ou arquivos");
          }
          if (of("caps")) lose("Texto exibido em maiúsculas pela formatação");
          if (num(rPr, "spc", 0)) lose("Espaço entre letras");
          if (child(rPr, "effectLst") || child(rPr, "ln")) lose("Sombras, brilhos e efeitos");
          // O que está escrito no trecho fica; o herdado só quando difere da letra da caixa
          const style = {};
          const size = of("size") && round(of("size") * font.scale);
          if (size && (run.size != null || size !== font.size)) style.fontSize = size;
          if (of("color") && (run.color != null || of("color") !== font.color)) style.color = of("color");
          if (of("family") && (run.family != null || of("family") !== font.family)) style.fontFamily = of("family");
          if (Object.keys(style).length) marks.push({ type: "textStyle", attrs: style });
          content.push({ type: "text", text, ...(marks.length ? { marks } : {}) });
        }

        const attrs = {};
        if (now.align && now.align !== "left") attrs.textAlign = now.align;
        if (now.line?.points) attrs.lineHeight = `${round(now.line.points)}pt`;
        else if (now.line && Math.abs(now.line.percent - 1) > 0.001) attrs.lineHeight = String(round(now.line.percent));
        const points = (space) =>
          space.points ?? round(space.percent * (now.size || font.size));
        if (now.before && (mine.before || points(now.before))) attrs.spaceBefore = points(now.before);
        if (now.after && (mine.after || points(now.after))) attrs.spaceAfter = points(now.after);

        // Parágrafo vazio não mostra marcador no PowerPoint, a menos que ele esteja escrito ali
        const type = now.bullet && now.bullet !== "none" && (content.length || mine.bullet) ? now.bullet : null;
        const node = { type: "paragraph", ...(content.length ? { content } : {}) };
        const settled = () => (Object.keys(attrs).length ? { ...node, attrs } : node);
        if (type) {
          if (now.custom) lose("Marcadores e numeração personalizados");
          stack = stack.slice(0, lvl + 1);
          const start = type === "orderedList" ? now.start || 1 : 1;
          const last = stack[lvl];
          if (last && (last.node.type !== type || last.start !== start)) stack = stack.slice(0, lvl);
          while (stack.length <= lvl) {
            const at = stack.length;
            const list = {
              type,
              ...(at === lvl && start > 1 ? { attrs: { start } } : {}),
              content: [],
            };
            const parent = stack[at - 1]?.node;
            if (!parent) blocks.push(list);
            else {
              if (!parent.content.length)
                parent.content.push({ type: "listItem", content: [{ type: "paragraph" }] });
              parent.content.at(-1).content.push(list);
            }
            stack.push({ node: list, start: at === lvl ? start : 1 });
          }
          stack[lvl].left = now.left ?? 0;
          stack[lvl].node.content.push({ type: "listItem", content: [settled()] });
        } else if (
          // Continuação do item anterior: sem marcador e alinhada ao texto dele
          mine.bullet === "none" && mine.left > 0 && mine.left === stack[lvl]?.left
        ) {
          stack = stack.slice(0, lvl + 1);
          stack[lvl].node.content.at(-1).content.push(settled());
        } else {
          stack = [];
          const left = (mine.left ?? 0) + Math.min(0, mine.hang ?? 0);
          if (left > 0) attrs.indent = Math.min(20, round(left / INDENT_STEP));
          blocks.push(settled());
        }
      }
      return { type: "doc", content: blocks.length ? blocks : [{ type: "paragraph" }] };
    };

    const effects = (node) => {
      if (children(child(node, "effectLst")).length || child(node, "effectDag") || child(node, "scene3d") || child(node, "sp3d"))
        lose("Sombras, brilhos e efeitos");
    };
    const clickOf = (node) => {
      if (first(children(node).find((n) => /^nv.+Pr$/.test(n.localName)), "hlinkClick"))
        lose("Links e ações em objetos");
    };
    const paint = (fill) => {
      if (fill?.kind === "gradFill") lose("Degradês (fica a primeira cor)");
      if (fill?.kind === "pattFill") lose("Preenchimento com textura (fica uma cor só)");
      return fill?.color ?? null;
    };
    const readLine = (ln, fallback) => {
      const fill = readFill(ln, context);
      const dash = attr(child(ln, "prstDash"), "val") || "solid";
      if (fill && [null, "flat"].indexOf(attr(ln, "cap")) < 0) lose("Pontas arredondadas de linhas");
      if (child(ln, "custDash")) lose("Tracejado personalizado");
      return {
        stroke: fill === undefined ? fallback : paint(fill),
        strokeWidth: px(num(ln, "w", EMU_PX)),
        dash: /dash/i.test(dash) ? (/dot/i.test(dash) ? "dashDot" : "dash") : /dot/i.test(dash) ? "dot" : "solid",
      };
    };
    const styleColor = (style, name) => {
      const ref = child(style, name);
      return num(ref, "idx", 0) > 0 ? readColor(children(ref)[0], context)?.color ?? null : undefined;
    };
    const place = (b) => ({
      x: px(b.x), y: px(b.y), w: px(b.w), h: px(b.h),
      rot: round(((b.rot % 360) + 360) % 360), flipH: Boolean(b.flipH), flipV: Boolean(b.flipV),
    });
    const lock = (kind, b, label = LABEL[kind]) => {
      lose(LOST[kind]);
      const { x, y, w, h, rot } = place(b);
      elements.push({ type: "locked", kind, label, x, y, w, h, rot });
    };

    const pictureOf = async (blipFill, b, extra) => {
      const blip = child(blipFill, "blip");
      const embedded = part.rels.get(relId(blip, "embed"));
      const linked = part.rels.get(relId(blip, "link"))?.url;
      if (children(blip).some((n) => n.localName !== "extLst")) lose("Ajustes de cor e transparência de imagens");
      if (first(blip, "svgBlip")) lose("Imagens vetoriais SVG (ficam em PNG)");
      const id = await loadPicture(embedded?.path);
      const external = !id && /^https?:\/\//i.test(linked || "") ? linked : null;
      if (!id && !external) {
        lock("picture", b);
        return;
      }
      const rect = child(blipFill, "srcRect");
      const crop = ["t", "r", "b", "l"].map((k) => num(rect, k, 0) / 100000);
      if (crop.some((v) => v < 0)) lose("Margem em volta de imagens");
      const kept = crop.map((v) => Math.min(0.999, Math.max(0, v)));
      const fits = kept.some(Boolean) && kept[0] + kept[2] < 1 && kept[1] + kept[3] < 1;
      elements.push({ type: "image", media: id, external, ...place(b), crop: fits ? kept : null, ...extra });
    };

    const addShape = async (sp, move) => {
      const spPr = child(sp, "spPr");
      const ph = placeholderOf(sp);
      if (ph && drawingsOnly) return;
      const [fromLayout, fromMaster] = ph ? holders.map((find) => find(ph)) : [];
      const source = readBox(spPr) || fromLayout?.box || fromMaster?.box;
      if (!source) return;
      const b = move(source);
      const style = child(sp, "style");
      const custom = child(spPr, "custGeom");
      const preset = attr(child(spPr, "prstGeom"), "prst") || "rect";
      effects(spPr);
      clickOf(sp);

      const line = readLine(
        child(spPr, "ln") || fromLayout?.line || fromMaster?.line,
        styleColor(style, "lnRef") ?? null
      );
      if (sp.localName === "cxnSp" || preset === "line" || preset === "lineInv" || /Connector\d/.test(preset)) {
        if (/^(bent|curved)/.test(preset)) lose("Conectores com curva ou dobra (viram linha reta)");
        const ln = child(spPr, "ln");
        const end = (name) => {
          const type = attr(child(ln, name), "type") || "none";
          if (!["none", "triangle", "arrow"].includes(type)) lose("Pontas de seta diferentes");
          return type !== "none";
        };
        const [[x1, y1], [x2, y2]] = lineEnds(b);
        elements.push({
          type: "line", x1: px(x1), y1: px(y1), x2: px(x2), y2: px(y2),
          ...line, stroke: line.stroke || "#000000", arrowStart: end("headEnd"), arrowEnd: end("tailEnd"),
        });
        return;
      }

      let fill = readFill(spPr, context);
      if (fill === undefined) {
        const styled = styleColor(style, "fillRef");
        fill = styled !== undefined ? { color: styled } : fromLayout?.fill ?? fromMaster?.fill;
      }
      const body = child(sp, "txBody");
      const words = kids(body, "p").some((p) => all(p, "t").some((t) => t.textContent));
      if (fill?.kind === "blipFill") {
        if (preset !== "rect" || custom) lose("Imagens dentro de formas (ficam retangulares)");
        await pictureOf(fill.node, b, words ? {} : { stroke: line.stroke, strokeWidth: line.strokeWidth });
        if (!words) return;
        fill = null;
      }
      const geom = custom ? readGeometry(custom, source) : null;
      if (custom && !geom && !words) {
        lock("freeform", b, attr(first(sp, "cNvPr"), "name") || LABEL.freeform);
        return;
      }
      const known = !custom && SHAPE_BY_PRST[preset];
      if (!known && !geom) lose("Formas que o editor não tem (viram retângulo)");
      if (known && kids(child(child(spPr, "prstGeom"), "avLst"), "gd").length) lose("Ajustes no contorno de formas");

      const el = { type: "shape", shape: known?.id || "rect", geom, ...place(b), ...line, fill: paint(fill) };
      const holder = ph && familyOf(ph.type);
      if (holder === "title" || holder === "body")
        el.ph = holder === "title" ? "title" : ph.type === "subTitle" ? "subtitle" : "body";
      if (body) {
        const bodyPr = child(body, "bodyPr");
        const sources = [bodyPr, fromLayout?.bodyPr, fromMaster?.bodyPr];
        const inherit = (name) => sources.map((n) => attr(n, name)).find((v) => v != null);
        el.valign = { ctr: "middle", b: "bottom" }[inherit("anchor")] || "top";
        el.pad = [["tIns", 45720], ["rIns", 91440], ["bIns", 45720], ["lIns", 91440]].map(([name, usual]) =>
          Math.max(0, px(Number(inherit(name) ?? usual)))
        );
        if (child(bodyPr, "spAutoFit")) el.autoHeight = true;
        if (!["horz", undefined].includes(inherit("vert"))) lose("Texto na vertical");
        if (num(bodyPr, "numCol", 1) > 1) lose("Texto em colunas");
        const warp = attr(child(bodyPr, "prstTxWarp"), "prst");
        if (warp && warp !== "textNoShape") lose("WordArt (o texto fica reto)");

        const title = holder === "title";
        const styleFont = child(style, "fontRef");
        const refColor = readColor(children(styleFont)[0], context);
        const levels = mergeLevels(
          Array(9).fill({
            size: 18, family: title ? context.theme.major : context.theme.minor, familyLinked: true,
            color: `#${(context.theme.colors[context.map.tx1] || "000000").toLowerCase()}`, colorLinked: true,
          }),
          ph ? null : styles.usual,
          ph ? (title ? styles.title : holder === "body" ? styles.body : styles.other) : styles.other,
          fromMaster?.levels,
          fromLayout?.levels,
          refColor ? Array(9).fill({ color: refColor.color, colorLinked: refColor.linked }) : null,
          readLevels(child(body, "lstStyle"), context)
        );
        // "Centralizar na forma": o bloco de texto fica no meio, mesmo alinhado à esquerda
        if (["1", "true"].includes(inherit("anchorCtr")))
          for (const level of levels) if ((level.align || "left") === "left") level.align = "center";
        // Texto que não quebra linha: folga para a letra do navegador não quebrar por 1 px
        if (inherit("wrap") === "none" && words) {
          if (el.fill || el.stroke) lose("Texto que passa da borda da forma sem quebrar linha");
          else if (!el.rot) {
            const more = round(el.w * 0.04 + 2);
            const share = { center: 0.5, right: 1 }[levels[0].align] || 0;
            el.x = round(el.x - more * share);
            el.w = round(el.w + more);
          }
        }
        const shrink = child(bodyPr, "normAutofit");
        const scale = num(shrink, "fontScale", 100000) / 100000;
        const { size, family, color, colorLinked, familyLinked } = levels[0];
        const font = { size: round(size * scale), family, color, scale };
        el.text = readText_(body, levels, font);
        const own = fontOf({ ph: el.ph }, themeId);
        // No tema do editor, só fica fixo o que a pessoa escolheu
        el.font = {
          ...(themeId && familyLinked && family === own.family ? {} : { family }),
          ...(themeId && font.size === own.size ? {} : { size: font.size }),
          ...(themeId && colorLinked && color === own.color.toLowerCase() ? {} : { color }),
        };
      }
      if (!words && !el.ph) {
        el.text = null;
        if (!el.fill && !el.stroke) return;
      }
      elements.push(el);
    };

    const addPicture = async (pic, move) => {
      const spPr = child(pic, "spPr");
      const ph = placeholderOf(pic);
      const source = readBox(spPr) || (ph && holders.map((find) => find(ph)?.box).find(Boolean));
      if (!source) return;
      const about = first(children(pic).find((n) => n.localName === "nvPicPr"), "cNvPr");
      if (first(pic, "videoFile") || first(pic, "audioFile") || first(pic, "media")) lose("Vídeos e áudios (fica a imagem parada)");
      const preset = attr(child(spPr, "prstGeom"), "prst");
      if (child(spPr, "custGeom") || (preset && preset !== "rect")) lose("Imagens dentro de formas (ficam retangulares)");
      effects(spPr);
      clickOf(pic);
      const { stroke, strokeWidth, dash } = readLine(child(spPr, "ln"), null);
      if (stroke && dash !== "solid") lose("Tracejado na borda de imagens");
      await pictureOf(child(pic, "blipFill"), move(source), {
        stroke, strokeWidth, alt: (attr(about, "descr") || "").slice(0, 2000),
      });
    };

    const walk = async (tree, move) => {
      for (const node of children(tree)) {
        const holder = children(node).find((n) => /^nv.+Pr$/.test(n.localName));
        if (flag(child(holder, "cNvPr"), "hidden")) {
          lose("Objetos ocultos");
          continue;
        }
        if (node.localName === "grpSp") {
          lose("Grupos (os objetos ficam soltos)");
          const inner = groupTransform(child(node, "grpSpPr"));
          await walk(node, (b) => move(inner(b)));
        } else if (node.localName === "sp" || node.localName === "cxnSp") await addShape(node, move);
        else if (node.localName === "pic") await addPicture(node, move);
        else if (node.localName === "graphicFrame") {
          const box = readBox(node);
          if (box) lock(frameKind(node), move(box));
        } else if (node.localName === "contentPart") lose("Desenhos à mão");
        else if (node.localName === "AlternateContent") {
          const choice = child(node, "Choice");
          const frame = first(choice, "graphicFrame");
          if (frame && readBox(frame)) lock(frameKind(frame), move(readBox(frame)));
          else {
            lose("Recursos novos do PowerPoint (fica a versão simples)");
            await walk(child(node, "Fallback") || choice, move);
          }
        }
      }
    };
    await walk(path(part.root, "cSld", "spTree"), (b) => b);
    return elements;
  }

  // ---------------- slides
  const size = first(deck.root, "sldSz");
  const usual = child(deck.root, "defaultTextStyle");
  const backdrops = {};
  const backdropIds = new Map();
  const slides = [];
  let themeId = null;
  const ids = kids(child(deck.root, "sldIdLst"), "sldId");
  for (const [index, entry] of ids.entries()) {
    const slide = await load(deck.rels.get(relId(entry, "id"))?.path);
    const lose = losses.at(index + 1);
    if (!slide.root) {
      lose("Slides que não puderam ser lidos");
      continue;
    }
    const layout = await load(relOfType(slide, "slideLayout"));
    const master = await load(relOfType(layout, "slideMaster"));
    const theme = readTheme((await load(relOfType(master, "theme"))).root);
    const linked = themeFromScheme(theme.scheme, theme.colors);
    themeId ??= linked;
    const sceneFor = (...parts) => {
      const context = { theme, map: colorMap(master.root, ...parts) };
      const txStyles = child(master.root, "txStyles");
      const levels = (name) => readLevels(child(txStyles, name), context);
      return {
        context,
        themeId: linked && linked === themeId ? linked : null,
        holders: [readHolders(layout, context), readHolders(master, context)],
        styles: {
          title: levels("titleStyle"), body: levels("bodyStyle"), other: levels("otherStyle"),
          usual: readLevels(usual, context),
        },
      };
    };
    const scene = sceneFor(layout.root, slide.root);

    // Fundo: slide → layout → mestre
    let bg = null;
    let bgMedia = null;
    for (const part of [slide, layout, master]) {
      const node = path(part.root, "cSld", "bg");
      if (!node) continue;
      const bgPr = child(node, "bgPr");
      if (!bgPr) {
        const ref = child(node, "bgRef");
        bg = readColor(children(ref)[0], scene.context)?.color ?? null;
        const kind = theme.backgrounds[num(ref, "idx", 1001) - 1001];
        if (kind && kind !== "solidFill") lose("Fundo com degradê ou textura (fica uma cor só)");
      } else {
        const fill = readFill(bgPr, scene.context);
        if (fill?.kind === "blipFill") {
          bgMedia = await loadPicture(part.rels.get(relId(child(fill.node, "blip"), "embed"))?.path);
          if (!bgMedia) lose("Imagem de fundo em formato que o gEdition não abre");
        } else if (fill && fill.kind !== "solidFill") lose("Fundo com degradê ou textura (fica uma cor só)");
        bg = fill?.color ?? null;
      }
      // Fundo do próprio tema do editor: continua acompanhando o tema
      if (part !== slide && scene.themeId && !bgMedia) bg = null;
      break;
    }
    if (!bg && !scene.themeId) bg = "#ffffff";

    // Desenhos do mestre e do layout, na ordem em que aparecem
    const showLayout = attr(slide.root, "showMasterSp") !== "0";
    const showMaster = showLayout && attr(layout.root, "showMasterSp") !== "0";
    let backdrop = null;
    if (showLayout && layout.root) {
      const key = `${layout.path}|${showMaster}`;
      if (!backdropIds.has(key)) {
        const drawn = [];
        const quiet = losses.at(null);
        const base = sceneFor(layout.root);
        if (showMaster && master.root) drawn.push(...(await readTree(master, sceneFor(), quiet, { drawingsOnly: true })));
        drawn.push(...(await readTree(layout, base, quiet, { drawingsOnly: true })));
        const text = JSON.stringify(drawn);
        let id = null;
        if (drawn.length) {
          id = Object.keys(backdrops).find((k) => JSON.stringify(backdrops[k]) === text);
          if (!id) {
            id = `b${Object.keys(backdrops).length + 1}`;
            backdrops[id] = drawn;
          }
        }
        backdropIds.set(key, id);
      }
      backdrop = backdropIds.get(key);
    }

    const elements = await readTree(slide, scene, lose);
    if (first(child(slide.root, "timing"), "bldLst") || all(child(slide.root, "timing"), "cTn").some((n) => attr(n, "presetClass")))
      lose("Animações de objetos");
    if ([...slide.rels.values()].some((rel) => /^comments/.test(rel.type))) lose("Comentários");

    let notes = "";
    const notesPart = await load(relOfType(slide, "notesSlide"));
    const notesBody = all(notesPart.root, "sp").find((sp) => placeholderOf(sp)?.type === "body");
    if (notesBody) {
      const lines = kids(child(notesBody, "txBody"), "p").map((p) =>
        children(p)
          .map((n) => (n.localName === "br" ? "\n" : all(n, "t").map((t) => t.textContent).join("")))
          .join("")
      );
      notes = lines.join("\n").trimEnd();
      if (all(notesBody, "rPr").some((n) => ["b", "i"].some((k) => flag(n, k)))) lose("Formatação das notas (fica só o texto)");
    }

    slides.push({
      layout: layoutFromFile(attr(child(layout.root, "cSld"), "name"), attr(layout.root, "type")),
      bg, bgMedia, backdrop, notes,
      hidden: attr(slide.root, "show") === "0",
      transition: readTransition(slide.root, lose),
      elements,
    });
  }
  if (!slides.length) throw new Error("nenhum slide encontrado");

  const general = losses.at(null);
  if (!own) general("Modelo de slides original: layouts e tema passam a ser os do gEdition (a aparência dos slides fica)");
  if (all(deck.root, "sectionLst").length) general("Seções");
  if (all(deck.root, "custShow").length) general("Apresentações personalizadas");
  if (all(deck.root, "embeddedFont").length) general("Fontes incorporadas ao arquivo");
  return {
    type: "mslide",
    schemaVersion: 4,
    size: { w: px(num(size, "cx", 9144000)), h: px(num(size, "cy", 5143500)) },
    theme: themeId || "simples",
    media,
    backdrops,
    slides,
    losses: losses.toList(),
  };
}
