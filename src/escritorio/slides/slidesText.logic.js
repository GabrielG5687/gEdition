/**
 * Texto das caixas do slide: leitura segura do JSON do TipTap.
 * O resultado é sempre o mesmo para o mesmo texto (atributos vazios saem, marcas em
 * ordem fixa), para comparar o que está na tela com o que está na sala.
 */
const COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%/]{3,40}\))$/i;
const FONT = /^[^;{}<>\\]{1,100}$/;
const LINE_HEIGHT = /^\d{1,3}(\.\d{1,4})?(%|px|pt|em)?$/;
const MAX_DEPTH = 12;

export const isColor = (v) => typeof v === "string" && COLOR.test(v);
export const isFontName = (v) => typeof v === "string" && FONT.test(v);
export const isNumber = (v, min, max) =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

/** Só http, https e mailto. O arquivo pode trazer javascript:, file: e outros. */
export function isSafeLink(href) {
  if (typeof href !== "string" || href.length > 2048) return false;
  try {
    return ["http:", "https:", "mailto:"].includes(new URL(href.trim()).protocol);
  } catch {
    return false;
  }
}

const isObject = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);

function cleanMark(mark, issues, links) {
  const attrs = isObject(mark?.attrs) ? mark.attrs : {};
  switch (mark?.type) {
    case "bold":
    case "italic":
    case "underline":
    case "strike":
    case "subscript":
    case "superscript":
      return { type: mark.type };
    case "highlight":
      return isColor(attrs.color)
        ? { type: "highlight", attrs: { color: attrs.color } }
        : { type: "highlight" };
    case "link":
      if (isSafeLink(attrs.href))
        return { type: "link", attrs: { href: attrs.href.trim() } };
      links.push(String(attrs.href));
      return null;
    case "textStyle": {
      const out = {};
      if (isColor(attrs.color)) out.color = attrs.color;
      if (isFontName(attrs.fontFamily)) out.fontFamily = attrs.fontFamily;
      const size = Number(attrs.fontSize);
      if (attrs.fontSize != null && isNumber(size, 0.5, 999)) out.fontSize = size;
      return Object.keys(out).length ? { type: "textStyle", attrs: out } : null;
    }
    default:
      issues.push("formatação de texto desconhecida");
      return null;
  }
}

function cleanInline(nodes, issues, links) {
  const out = [];
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (node?.type === "hardBreak") {
      out.push({ type: "hardBreak" });
      continue;
    }
    if (node?.type !== "text" || typeof node.text !== "string") {
      issues.push("trecho de texto desconhecido");
      continue;
    }
    if (!node.text) continue;
    const byType = new Map();
    for (const raw of Array.isArray(node.marks) ? node.marks : []) {
      const mark = cleanMark(raw, issues, links);
      if (mark) byType.set(mark.type, mark);
    }
    // O editor não aceita os dois juntos
    if (byType.has("subscript")) byType.delete("superscript");
    const marks = [...byType.values()].sort((a, b) => (a.type < b.type ? -1 : 1));
    const last = out[out.length - 1];
    if (
      last?.type === "text" &&
      JSON.stringify(last.marks || []) === JSON.stringify(marks)
    )
      last.text += node.text;
    else
      out.push({ type: "text", text: node.text, ...(marks.length ? { marks } : {}) });
  }
  return out;
}

function cleanParagraph(node, issues, links) {
  const raw = isObject(node.attrs) ? node.attrs : {};
  const attrs = {};
  if (["center", "right", "justify"].includes(raw.textAlign))
    attrs.textAlign = raw.textAlign;
  if (raw.lineHeight != null && LINE_HEIGHT.test(String(raw.lineHeight)))
    attrs.lineHeight = raw.lineHeight;
  if (isNumber(raw.indent, 0.001, 20)) attrs.indent = raw.indent;
  if (isNumber(raw.spaceBefore, 0, 1000)) attrs.spaceBefore = raw.spaceBefore;
  if (isNumber(raw.spaceAfter, 0, 1000)) attrs.spaceAfter = raw.spaceAfter;
  const content = cleanInline(node.content, issues, links);
  return {
    type: "paragraph",
    ...(Object.keys(attrs).length ? { attrs } : {}),
    ...(content.length ? { content } : {}),
  };
}

function cleanBlocks(nodes, depth, issues, links) {
  const out = [];
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (node?.type === "paragraph") {
      out.push(cleanParagraph(node, issues, links));
    } else if (node?.type === "bulletList" || node?.type === "orderedList") {
      if (depth >= MAX_DEPTH) {
        issues.push("lista com níveis demais");
        continue;
      }
      const items = [];
      for (const item of Array.isArray(node.content) ? node.content : []) {
        if (item?.type !== "listItem") {
          issues.push("item de lista desconhecido");
          continue;
        }
        const content = cleanBlocks(item.content, depth + 1, issues, links);
        if (content[0]?.type !== "paragraph") content.unshift({ type: "paragraph" });
        items.push({ type: "listItem", content });
      }
      if (!items.length) continue;
      const start = node.type === "orderedList" ? node.attrs?.start : null;
      out.push({
        type: node.type,
        ...(Number.isInteger(start) && start > 1 && start < 1e6
          ? { attrs: { start } }
          : {}),
        content: items,
      });
    } else issues.push("bloco de texto desconhecido");
  }
  return out;
}

/** Texto pronto para a tela e para a sala, ou null quando não há texto. */
export function cleanText(doc, issues = [], links = []) {
  if (doc == null) return null;
  if (!isObject(doc) || doc.type !== "doc") {
    issues.push("texto inválido");
    return null;
  }
  const content = cleanBlocks(doc.content, 0, issues, links);
  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}
