import React from "react";
import {
  CircleDollarSign,
  MapPin,
  Star,
} from "lucide-react";
import { RATING_MAX } from "./sheetsChips.logic.js";

const ICONS = {
  lugar: MapPin,
  moeda: CircleDollarSign,
  classificacao: Star,
};
/** O CSS geral do gEdition põe 18 px em todo ícone; aqui vale o tamanho pedido. */
export const sized = (size) => ({ width: size, height: size });
export const chipIcon = (type) => ICONS[type];

export default function ChipIcon({ type, size = 14 }) {
  const Icon = ICONS[type];
  return <Icon style={sized(size)} aria-hidden="true" />;
}

/** Estrelas de uma nota; médias arredondam para a estrela mais próxima. */
export function Stars({ value, size = 14 }) {
  return Array.from({ length: RATING_MAX }, (_, i) => (
    <Star
      key={i}
      style={sized(size)}
      aria-hidden="true"
      className={i < Math.round(value) ? "on" : ""}
    />
  ));
}
