import React from "react";
import { measureText } from "./imageTools.js";
import { layoutRegion, regionFont } from "./regions.logic.js";

/**
 * Imagem com os textos alterados: original embaixo, remendos do fundo e textos por cima.
 * É o mesmo desenho no quadro, na edição e nas miniaturas. Vai dentro de um <svg> cuja
 * unidade é o pixel da imagem. hide: texto que está sendo digitado num campo por cima.
 */
export default function EditedImage({ src, edit, media, hide = null }) {
  const live = edit.regions.filter((r) => r.changed || r.deleted || r.id === hide);
  return (
    <>
      <image href={src} width={edit.w} height={edit.h} preserveAspectRatio="none" />
      {live.map((r) => {
        const patch = edit.patches[r.id];
        const image = patch && media[patch.media];
        return image && <image key={r.id} href={image} x={patch.x} y={patch.y} width={patch.w} height={patch.h} />;
      })}
      {live.filter((r) => !r.deleted && r.id !== hide).map((r) => (
        <g key={r.id} transform={`translate(${r.x} ${r.y}) rotate(${r.rotation} ${r.w / 2} ${r.h / 2})`} fill={r.color} style={{ font: regionFont(r), letterSpacing: `${r.spacing}px` }} textRendering="geometricPrecision">
          {layoutRegion(r, measureText).lines.map((line, i) => (
            <text key={i} x={line.x} y={line.y} style={{ whiteSpace: "pre" }}>{line.text}</text>
          ))}
        </g>
      ))}
    </>
  );
}
