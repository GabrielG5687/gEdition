/** Camada de texto do motor ↔ campos do painel. Tamanhos do painel em pixels da imagem. */
import { paraHex } from "./tela.logic.js";

export const textoNovo = (tamanho, cor) => ({
  texto: "", fonte: "Inter", tamanho, cor, negrito: false, italico: false, sublinhado: false, riscado: false,
  alinhar: "left", espaco: 0, entrelinha: 120, arco: "none", curvatura: 50,
});

/** info: resposta de type.info. */
export function textoDaCamada(info) {
  const s = info.runs[0]?.style || {};
  const p = info.paragraphs[0]?.style || {};
  const k = info.pxPerPt || 1;
  const arco = info.warp?.style?.replace(/^warp/, "").replace(/^./, (l) => l.toLowerCase());
  return {
    texto: info.text.replace(/\r/g, "\n"),
    fonte: s.font_family || "Inter",
    tamanho: Math.round((s.size_pt || 12) * k),
    cor: s.color?.mode === "Rgb" ? paraHex(s.color.c) : "#000000",
    negrito: s.weight >= 600 || Boolean(s.faux_bold),
    italico: Boolean(s.italic || s.faux_italic),
    sublinhado: Boolean(s.underline),
    riscado: Boolean(s.strikethrough),
    alinhar: ["center", "right"].includes(String(p.align).toLowerCase()) ? p.align.toLowerCase() : /^justify/i.test(p.align) ? "justify" : "left",
    espaco: s.tracking || 0,
    entrelinha: Math.round(s.leading_pt ? (s.leading_pt / s.size_pt) * 100 : (p.auto_leading || 1.2) * 100),
    arco: arco || "none",
    curvatura: info.warp?.value ?? 50,
  };
}

/** lugar: { camada } para mudar um texto, ou { x, y } para criar. */
export function textoEmPassos(v, lugar, pxPorPt) {
  const size = Math.max(0.1, v.tamanho / pxPorPt);
  const layer = lugar.camada === undefined ? {} : { layer: lugar.camada };
  const estilo = {
    ...layer, font: v.fonte, size, color: v.cor, weight: v.negrito ? 700 : 400, italic: v.italico,
    underline: v.sublinhado, strikethrough: v.riscado, tracking: v.espaco, leading: (size * v.entrelinha) / 100, align: v.alinhar,
  };
  return [
    lugar.camada === undefined ? ["type.create", { x: lugar.x, y: lugar.y, text: v.texto, size, color: v.cor, font: v.fonte }] : ["type.edit", { ...layer, text: v.texto }],
    ["type.setStyle", estilo],
    ...(v.arco !== "none" || lugar.camada !== undefined ? [["type.warpText", { ...layer, style: v.arco, bend: v.curvatura }]] : []),
  ];
}
