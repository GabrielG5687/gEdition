/** Regras de apresentar e exportar: ordem, passagem dos slides, cronômetro e texto. */
import { plainText } from "./model.js";
import { slideName } from "./slidesCanvas.logic.js";

/** Slides que aparecem: os pulados ficam de fora. */
export const shownSlides = (deck) => deck.slides.filter((s) => !s.hidden);

/** Começa no slide pedido; se ele é pulado, no próximo que aparece (ou no último). */
export function startShow(deck, slideId = null) {
  const slides = shownSlides(deck);
  const from = deck.slides.findIndex((s) => s.id === slideId);
  const at = slides.findIndex((s) => deck.slides.indexOf(s) >= from);
  return {
    total: slides.length,
    at: at < 0 ? Math.max(0, slides.length - 1) : at,
    from: null, // slide que estava na tela: fica atrás durante a transição
    animate: true,
    ended: false,
    blank: false,
  };
}

/** go: "next" | "prev" | "first" | "last" | "blank" */
export function stepShow(state, go) {
  if (go === "blank") return { ...state, blank: !state.blank };
  // Com a tela preta, avançar ou voltar só traz o slide de volta
  if (state.blank) return { ...state, blank: false };
  const last = state.total - 1;
  const to = (at, animate = false) => ({
    ...state,
    at,
    from: animate ? state.at : null,
    animate,
    ended: false,
  });
  if (go === "first") return to(0);
  if (go === "last") return to(last);
  if (go === "prev") {
    if (state.ended) return to(last);
    return state.at > 0 ? to(state.at - 1) : state;
  }
  if (go !== "next" || state.ended) return state;
  return state.at < last ? to(state.at + 1, true) : { ...state, ended: true };
}

const KEYS = {
  arrowright: "next",
  arrowdown: "next",
  pagedown: "next",
  " ": "next",
  enter: "next",
  n: "next",
  arrowleft: "prev",
  arrowup: "prev",
  pageup: "prev",
  backspace: "prev",
  p: "prev",
  home: "first",
  end: "last",
  b: "blank",
  ".": "blank",
  escape: "close",
  s: "presenter",
  f: "full",
  f11: "full",
};
/** O que a tecla faz na apresentação, ou null. */
export const showKey = (key) => {
  const name = String(key).toLowerCase();
  return Object.hasOwn(KEYS, name) ? KEYS[name] : null;
};

export function formatClock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const pad = (n) => String(n).padStart(2, "0");
  const hours = Math.floor(total / 3600);
  const rest = `${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
  return hours ? `${hours}:${rest}` : rest;
}

/** Roteiro em texto: o que está escrito em cada slide e as notas. */
export function deckText(deck) {
  return shownSlides(deck)
    .map((slide, i) => {
      const name = slideName(slide);
      const body = slide.elements
        .map((el) =>
          el.type === "locked"
            ? `[${el.label || "Objeto do PowerPoint"}]`
            : plainText(el.text).trim()
        )
        .filter(Boolean);
      const notes = slide.notes.trim();
      return [
        `Slide ${i + 1}${name ? `: ${name}` : ""}`,
        ...body,
        ...(notes ? ["Notas do apresentador:", notes] : []),
      ].join("\n\n");
    })
    .join("\n\n----------------------------------------\n\n")
    .replace(/\r?\n/g, "\r\n");
}
