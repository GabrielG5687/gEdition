/**
 * Leitura das partes de um .pptx (ZIP com XML): cores, tema, posições e a lista do que
 * o editor não consegue manter.
 */
import JSZip from "jszip";
import { all, attr, child, first, parseXml, readText } from "../sheets/xlsxParts.js";
import { OFFICE_REL } from "./pptxMaster.js";

/** Arquivo que cresce demais ao abrir travaria o navegador. */
const MAX_UNPACKED = 400 * 1024 * 1024;

export class PptxTooBigError extends Error {
  constructor(message) {
    super(message);
    this.name = "PptxTooBigError";
  }
}

export async function openPptxZip(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  let total = 0;
  zip.forEach((_, entry) => {
    total += entry._data?.uncompressedSize || 0;
  });
  if (total > MAX_UNPACKED)
    throw new PptxTooBigError(
      "Esta apresentação é grande demais para abrir no gEdition. Abra no PowerPoint."
    );
  return zip;
}

export const children = (node) => Array.from(node?.childNodes || []).filter((n) => n.nodeType === 1);
export const kids = (node, name) => children(node).filter((n) => n.localName === name);
export const path = (node, ...names) => names.reduce((at, name) => child(at, name), node);
export const num = (node, name, fallback = null) => {
  const raw = node?.getAttribute(name);
  const value = raw == null || raw === "" ? NaN : Number(raw);
  return Number.isFinite(value) ? value : fallback;
};
export const flag = (node, name) => ["1", "true", "on"].includes(attr(node, name));
export const relId = (node, name) => node?.getAttributeNS(OFFICE_REL, name) || null;

function resolvePath(from, target) {
  if (target.startsWith("/")) return target.slice(1);
  const parts = from.split("/").slice(0, -1);
  for (const step of target.split("/"))
    if (step === "..") parts.pop();
    else if (step !== ".") parts.push(step);
  return parts.join("/");
}
/** Parte do arquivo com as ligações: { path, root, rels: Map(id → { type, path, url }) }. */
export async function readPart(zip, at) {
  const text = at ? await readText(zip, at) : "";
  if (!text) return { path: at, root: null, rels: new Map() };
  const cut = at.lastIndexOf("/");
  const list = await readText(zip, `${at.slice(0, cut)}/_rels/${at.slice(cut + 1)}.rels`);
  const rels = new Map();
  for (const rel of list ? all(parseXml(list), "Relationship") : []) {
    const target = attr(rel, "Target") || "";
    const external = attr(rel, "TargetMode") === "External";
    rels.set(attr(rel, "Id"), {
      type: (attr(rel, "Type") || "").split("/").pop(),
      path: external ? null : resolvePath(at, target),
      url: external ? target : null,
    });
  }
  return { path: at, root: parseXml(text).documentElement, rels };
}
export const relOfType = (part, type) =>
  [...part.rels.values()].find((rel) => rel.type === type)?.path || null;

// ---------------- cores
const PRESET = {
  black: "000000", white: "FFFFFF", red: "FF0000", green: "008000", blue: "0000FF", yellow: "FFFF00",
  gray: "808080", grey: "808080", ltGray: "D3D3D3", dkGray: "A9A9A9", orange: "FFA500", purple: "800080",
  cyan: "00FFFF", magenta: "FF00FF", navy: "000080", teal: "008080", maroon: "800000", silver: "C0C0C0",
  lime: "00FF00", brown: "A52A2A", pink: "FFC0CB", gold: "FFD700",
};
/** Cor do Windows sem o valor gravado: usa o que ela é numa instalação comum. */
const SYSTEM = { windowText: "000000", window: "FFFFFF" };
const isHex = (v) => typeof v === "string" && /^[0-9a-f]{6}$/i.test(v);
const plainHex = (node) => {
  const value = attr(node, "val");
  if (node?.localName === "srgbClr") return isHex(value) ? value : null;
  if (node?.localName === "sysClr") {
    const last = attr(node, "lastClr");
    return isHex(last) ? last : SYSTEM[value] || "000000";
  }
  if (node?.localName === "prstClr") return PRESET[value] || "000000";
  if (node?.localName === "scrgbClr")
    return ["r", "g", "b"].map((k) => byte(((num(node, k, 0) / 100000) ** (1 / 2.2)) * 255)).join("");
  if (node?.localName === "hslClr")
    return fromHsl([num(node, "hue", 0) / 21600000, num(node, "sat", 0) / 100000, num(node, "lum", 0) / 100000]);
  return null;
};

export function readTheme(root) {
  const colors = {};
  const scheme = first(root, "clrScheme");
  for (const node of children(scheme)) {
    const hex = plainHex(children(node)[0]);
    if (hex) colors[node.localName] = hex;
  }
  const face = (name) => attr(child(first(root, name), "latin"), "typeface") || "Calibri";
  return {
    scheme: attr(scheme, "name"),
    colors,
    major: face("majorFont"),
    minor: face("minorFont"),
    backgrounds: children(first(root, "bgFillStyleLst")).map((n) => n.localName),
  };
}

const byte = (v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0");
const unit = (v) => Math.min(1, Math.max(0, v));
function toHsl(hex) {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function fromHsl([h, s, l]) {
  const a = s * Math.min(l, 1 - l);
  const at = (n) => {
    const k = (n + h * 12) % 12;
    return byte((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255);
  };
  return at(0) + at(8) + at(4);
}
/** Clarear, escurecer e transparência, na ordem em que estão no arquivo. */
function applyChanges(hex, node) {
  let out = hex;
  let alpha = 1;
  for (const change of children(node)) {
    const v = num(change, "val", 0) / 100000;
    const mix = (fn) => [0, 2, 4].map((i) => byte(fn(parseInt(out.slice(i, i + 2), 16)))).join("");
    const hsl = (fn) => fromHsl(fn(toHsl(out)));
    switch (change.localName) {
      case "alpha": alpha = unit(v); break;
      case "lumMod": out = hsl(([h, s, l]) => [h, s, unit(l * v)]); break;
      case "lumOff": out = hsl(([h, s, l]) => [h, s, unit(l + v)]); break;
      case "satMod": out = hsl(([h, s, l]) => [h, unit(s * v), l]); break;
      case "shade": out = mix((x) => x * v); break;
      case "tint": out = mix((x) => x * v + 255 * (1 - v)); break;
      default:
    }
  }
  return `#${out.toLowerCase()}${alpha < 1 ? byte(alpha * 255) : ""}`;
}
const DEFAULT_MAP = { bg1: "lt1", tx1: "dk1", bg2: "lt2", tx2: "dk2" };
/** Mapa de cores do mestre, com a troca que o slide ou o layout pode ter. */
export function colorMap(master, ...parts) {
  const map = { ...DEFAULT_MAP };
  const read = (node) => {
    for (const { name, value } of Array.from(node?.attributes || [])) map[name] = value;
  };
  read(child(master, "clrMap"));
  for (const part of parts) read(path(part, "clrMapOvr", "overrideClrMapping"));
  return map;
}
/** { color, linked }: linked quando a cor vem do tema. */
export function readColor(node, { theme, map }) {
  if (!node) return null;
  const linked = node.localName === "schemeClr";
  const name = attr(node, "val");
  const hex = linked ? theme.colors[map[name] || name] : plainHex(node);
  return hex ? { color: applyChanges(hex, node), linked } : null;
}
/** undefined = não diz nada; null = sem preenchimento; ou { color, linked, kind }. */
export function readFill(parent, context) {
  const node = children(parent).find((n) =>
    ["noFill", "solidFill", "gradFill", "pattFill", "blipFill"].includes(n.localName)
  );
  if (!node) return undefined;
  if (node.localName === "noFill") return null;
  if (node.localName === "blipFill") return { color: null, kind: "blipFill", node };
  const source =
    node.localName === "solidFill"
      ? children(node)[0]
      : children(first(node, node.localName === "gradFill" ? "gs" : "fgClr"))[0];
  return { ...(readColor(source, context) || { color: null }), kind: node.localName };
}

// ---------------- posições (em EMU)
export function readBox(spPr) {
  const node = child(spPr, "xfrm");
  const off = child(node, "off");
  const ext = child(node, "ext");
  if (!off || !ext) return null;
  return {
    x: num(off, "x", 0), y: num(off, "y", 0), w: num(ext, "cx", 0), h: num(ext, "cy", 0),
    rot: num(node, "rot", 0) / 60000, flipH: flag(node, "flipH"), flipV: flag(node, "flipV"),
  };
}
const turn = ([x, y], [cx, cy], degrees) => {
  const a = (degrees * Math.PI) / 180;
  const [dx, dy] = [x - cx, y - cy];
  return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)];
};
/** Pontas de uma linha que pode estar invertida ou girada. */
export function lineEnds(b) {
  const center = [b.x + b.w / 2, b.y + b.h / 2];
  const ends = [
    [b.flipH ? b.x + b.w : b.x, b.flipV ? b.y + b.h : b.y],
    [b.flipH ? b.x : b.x + b.w, b.flipV ? b.y : b.y + b.h],
  ];
  return b.rot ? ends.map((p) => turn(p, center, b.rot)) : ends;
}
/** Leva um objeto de dentro de um grupo para o lugar dele no slide. */
export function groupTransform(grpSpPr) {
  const group = readBox(grpSpPr);
  const node = child(grpSpPr, "xfrm");
  const inner = { off: child(node, "chOff"), ext: child(node, "chExt") };
  if (!group || !inner.off || !inner.ext) return (b) => b;
  const [cw, ch] = [num(inner.ext, "cx", 0), num(inner.ext, "cy", 0)];
  const sx = cw ? group.w / cw : 1;
  const sy = ch ? group.h / ch : 1;
  const [ox, oy] = [num(inner.off, "x", 0), num(inner.off, "y", 0)];
  const middle = [group.x + group.w / 2, group.y + group.h / 2];
  return (b) => {
    // Objeto deitado: a largura dele acompanha a altura do grupo
    const quarter = Math.abs(b.rot % 180);
    const lying = quarter >= 45 && quarter < 135;
    const w = b.w * (lying ? sy : sx);
    const h = b.h * (lying ? sx : sy);
    let cx = group.x + (b.x + b.w / 2 - ox) * sx;
    let cy = group.y + (b.y + b.h / 2 - oy) * sy;
    let { rot, flipH, flipV } = b;
    if (group.flipH) {
      cx = 2 * middle[0] - cx;
      rot = -rot;
      flipH = !flipH;
    }
    if (group.flipV) {
      cy = 2 * middle[1] - cy;
      rot = -rot;
      flipV = !flipV;
    }
    [cx, cy] = turn([cx, cy], middle, group.rot);
    return { x: cx - w / 2, y: cy - h / 2, w, h, rot: rot + group.rot, flipH, flipV };
  };
}

// ---------------- forma livre
const short = (v) => String(Math.round(v * 100) / 100);
/** Arco do PowerPoint → curvas. from é o ponto atual; devolve também onde o arco termina. */
function arcCurves([x, y], node) {
  const [rx, ry] = [num(node, "wR"), num(node, "hR")];
  const [start, sweep] = ["stAng", "swAng"].map((k) => num(node, k));
  if ([rx, ry, start, sweep].includes(null)) return null;
  const rad = (v) => (v / 60000 / 180) * Math.PI;
  const real = (a) => {
    const turns = Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
    return turns + Math.atan2(rx * Math.sin(a - turns), ry * Math.cos(a - turns));
  };
  const t0 = real(rad(start));
  const full = Math.abs(sweep) >= 21600000;
  const t1 = full ? t0 + Math.sign(sweep) * 2 * Math.PI : real(rad(start + sweep));
  const [cx, cy] = [x - rx * Math.cos(t0), y - ry * Math.sin(t0)];
  const steps = Math.max(1, Math.ceil(Math.abs(t1 - t0) / (Math.PI / 2) - 1e-9));
  const d = (t1 - t0) / steps;
  const k = (4 / 3) * Math.tan(d / 4);
  let out = "";
  let end = [x, y];
  for (let i = 0; i < steps; i += 1) {
    const [a, b] = [t0 + i * d, t0 + (i + 1) * d];
    end = [cx + rx * Math.cos(b), cy + ry * Math.sin(b)];
    const points = [
      cx + rx * (Math.cos(a) - k * Math.sin(a)), cy + ry * (Math.sin(a) + k * Math.cos(a)),
      end[0] + k * rx * Math.sin(b), end[1] - k * ry * Math.cos(b),
      ...end,
    ];
    out += `C${points.map(short).join(" ")} `;
  }
  return { out, end };
}
/** Contorno de <a:custGeom>, ou null quando depende de fórmulas que não lemos. */
export function readGeometry(custGeom, box) {
  const list = [];
  for (const node of kids(child(custGeom, "pathLst"), "path")) {
    const w = num(node, "w") || box.w;
    const h = num(node, "h") || box.h;
    const named = { l: 0, t: 0, r: w, b: h, w, h, hc: w / 2, vc: h / 2 };
    let at = [0, 0];
    let d = "";
    for (const step of children(node)) {
      const points = kids(step, "pt").map((pt) =>
        ["x", "y"].map((k) => num(pt, k) ?? named[attr(pt, k)] ?? NaN)
      );
      if (points.flat().some(Number.isNaN)) return null;
      const write = (letter, pts) => {
        d += `${letter}${pts.flat().map(short).join(" ")} `;
        at = pts.at(-1);
      };
      if (step.localName === "close") d += "Z ";
      else if (step.localName === "arcTo") {
        const arc = arcCurves(at, step);
        if (!arc) return null;
        d += arc.out;
        at = arc.end;
      } else if (!points.length) return null;
      else if (step.localName === "moveTo") write("M", points);
      else if (step.localName === "lnTo") write("L", points);
      else if (step.localName === "cubicBezTo" && points.length === 3) write("C", points);
      else if (step.localName === "quadBezTo" && points.length === 2) {
        const [q, end] = points;
        const pull = (p) => p.map((v, i) => v + (2 / 3) * (q[i] - v));
        write("C", [pull(at), pull(end), end]);
      } else return null;
    }
    if (!d.startsWith("M")) return null;
    list.push({ w, h, d: d.trim(), fill: attr(node, "fill") !== "none", stroke: attr(node, "stroke") !== "0" });
  }
  return list.length ? list : null;
}

// ---------------- transição
const PLAIN = { fade: () => "fade", zoom: () => "zoom", split: () => "flip",
  push: (dir) => ({ r: "slideRight", u: "slideUp" })[dir] || "slideLeft" };
const NEAREST = { cover: "slideLeft", pull: "slideLeft", wipe: "slideLeft", gallery: "slideLeft",
  newsflash: "zoom", warp: "zoom", flip: "flip", prism: "flip", doors: "flip", window: "flip" };
export function readTransition(root, lose) {
  const list = all(root, "transition");
  const node = list.find((n) => n.parentNode?.localName === "Choice") || list[0];
  if (!node) return { type: "none", duration: 0.5 };
  if (attr(node, "advTm") != null) lose("Avanço automático dos slides");
  if (child(node, "sndAc")) lose("Som na troca de slides");
  const effect = children(node).find((n) => !["sndAc", "extLst"].includes(n.localName));
  if (!effect) return { type: "none", duration: 0.5 };
  const exact = Array.from(node.attributes).find((a) => a.localName === "dur" || a.name === "p14:dur");
  const ms = Number(exact?.value);
  const duration = ms > 0 ? Math.min(60, ms / 1000) : { fast: 0.5, med: 0.75 }[attr(node, "spd")] || 1;
  const dir = attr(effect, "dir");
  if (Object.hasOwn(PLAIN, effect.localName)) {
    if (effect.localName === "push" && dir === "d") lose("Efeito de transição (trocado pelo mais parecido)");
    return { type: PLAIN[effect.localName](dir), duration };
  }
  lose("Efeito de transição (trocado pelo mais parecido)");
  return { type: NEAREST[effect.localName] || "fade", duration };
}

// ---------------- o que se perde
/** Junta as perdas com os slides em que aparecem: "Tabelas (slides 2 e 5)". */
export function lossList() {
  const found = new Map();
  return {
    at: (slide) => (text) => {
      if (!found.has(text)) found.set(text, new Set());
      if (slide) found.get(text).add(slide);
    },
    toList: () =>
      [...found].map(([text, slides]) => {
        const list = [...slides];
        if (!list.length) return text;
        const shown = list.slice(0, 8);
        const more = list.length - shown.length;
        const last = more ? `mais ${more}` : shown.length > 1 ? String(shown.pop()) : null;
        return `${text} (slide${list.length > 1 ? "s" : ""} ${shown.join(", ")}${last ? ` e ${last}` : ""})`;
      }),
  };
}
