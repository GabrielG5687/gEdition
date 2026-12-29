import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  ChevronLeft,
  ChevronRight,
  Maximize,
  MonitorOff,
  RotateCcw,
  StickyNote,
  X,
} from "lucide-react";
import SlideView, { MediaContext } from "./SlideView.jsx";
import { createMediaUrls } from "./mediaUrls.js";
import { slideName } from "./slidesCanvas.logic.js";
import {
  formatClock,
  showKey,
  shownSlides,
  startShow,
  stepShow,
} from "./slidesShow.logic.js";
import "./present.css";

const BAR_MS = 2500;
const NOTICE_MS = 9000;
export const ONE_SCREEN =
  "Só há uma tela ligada, por isso a janela do apresentador não foi aberta: a sala veria as notas.";
export const BLOCKED =
  "Não foi possível abrir a janela do apresentador. A apresentação continua sem as notas.";

/**
 * Janela com as notas, só para quem apresenta. Precisa ser aberta no próprio clique
 * da pessoa, senão o navegador bloqueia. Devolve null quando foi bloqueada.
 */
export function openPresenterWindow(name = "") {
  const win = window.open("", "", "popup=yes,width=1120,height=720");
  if (!win) return null;
  const doc = win.document;
  doc.title = `Apresentador${name ? `: ${name}` : ""}`;
  doc.documentElement.lang = "pt-BR";
  doc.documentElement.setAttribute("data-bs-theme", "dark");
  document.querySelectorAll('link[rel="stylesheet"], style').forEach((node) => {
    const copy = doc.importNode(node, true);
    if (node.href) copy.href = node.href;
    doc.head.append(copy);
  });
  doc.body.className = "gs-presenter-body";
  return win;
}

/** Tamanho de um elemento, também quando ele está na outra janela. */
function useBox() {
  const ref = useRef(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const node = ref.current;
    const measure = () => setBox({ w: node.clientWidth, h: node.clientHeight });
    measure();
    const observer = new node.ownerDocument.defaultView.ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, box];
}

const fitIn = (box, size) =>
  Math.max(0.01, Math.min(box.w / size.w, box.h / size.h));

function Fitted({ deck, slide, empty, className }) {
  const [ref, box] = useBox();
  return (
    <div ref={ref} className={className}>
      {slide ? (
        <SlideView slide={slide} deck={deck} scale={fitIn(box, deck.size)} />
      ) : (
        <p>{empty}</p>
      )}
    </div>
  );
}

function PresenterView({ deck, slides, show, step, onClose, view }) {
  const [started, setStarted] = useState(Date.now);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = view.setInterval(() => setNow(Date.now()), 500);
    return () => view.clearInterval(timer);
  }, [view]);
  const slide = slides[show.at];
  return (
    <div className="gs-presenter">
      <section className="gs-presenter-now" aria-label="Slide atual">
        <Fitted
          className="gs-presenter-slide"
          deck={deck}
          slide={show.ended ? null : slide}
          empty="Fim da apresentação"
        />
        {show.blank && (
          <p className="gs-presenter-dark" role="status">
            A sala está vendo a tela preta
          </p>
        )}
        <div className="gs-presenter-buttons">
          <button type="button" onClick={() => step("prev")}>
            <ChevronLeft size={18} aria-hidden="true" /> Anterior
          </button>
          <span aria-live="polite">
            {show.ended ? "Fim" : `${show.at + 1} / ${show.total}`}
          </span>
          <button type="button" onClick={() => step("next")}>
            Próximo <ChevronRight size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-pressed={show.blank}
            onClick={() => step("blank")}
          >
            <MonitorOff size={18} aria-hidden="true" /> Tela preta
          </button>
          <button type="button" onClick={onClose}>
            <X size={18} aria-hidden="true" /> Encerrar
          </button>
        </div>
      </section>
      <aside className="gs-presenter-side">
        <h2>Próximo</h2>
        <Fitted
          className="gs-presenter-next"
          deck={deck}
          slide={show.ended ? null : slides[show.at + 1]}
          empty="Fim da apresentação"
        />
        <div className="gs-presenter-clock">
          <span role="timer" aria-label="Tempo de apresentação">
            {formatClock(now - started)}
          </span>
          <button
            type="button"
            onClick={() => {
              setStarted(Date.now());
              setNow(Date.now());
            }}
          >
            <RotateCcw size={16} aria-hidden="true" /> Zerar
          </button>
        </div>
        <h2>Notas</h2>
        <div className="gs-presenter-notes" tabIndex={0}>
          {(!show.ended && slide.notes.trim()) || "Este slide não tem notas."}
        </div>
      </aside>
    </div>
  );
}

/**
 * Apresentação: o que a sala vê nesta janela e, se houver, a do apresentador em outra.
 * deck é o conteúdo do momento em que começou: o que os colegas mudarem não aparece aqui.
 */
export default function Present({
  deck,
  slideId,
  name,
  presenterWindow = null,
  notice: firstNotice = "",
  onClose,
}) {
  const slides = useMemo(() => shownSlides(deck), [deck]);
  const [show, step] = useReducer(stepShow, null, () =>
    startShow(deck, slideId)
  );
  const [win, setWin] = useState(presenterWindow);
  const [notice, setNotice] = useState(firstNotice);
  const [full, setFull] = useState(false);
  const [bar, setBar] = useState(true);
  const [urls] = useState(createMediaUrls);
  const [stageRef, box] = useBox();
  const rootRef = useRef(null);
  const barTimer = useRef(0);
  // Um link ou a janela do apresentador tira a tela cheia: isso não encerra a apresentação
  const staysRef = useRef(false);
  const slide = slides[show.at];

  const goFull = () => {
    const wanted = rootRef.current?.requestFullscreen?.();
    wanted?.catch(() => {});
  };
  const showBar = () => {
    setBar(true);
    clearTimeout(barTimer.current);
    barTimer.current = setTimeout(() => setBar(false), BAR_MS);
  };
  const close = () => onClose(slide.id);
  const togglePresenter = () => {
    if (win) {
      win.close();
      setWin(null);
      return;
    }
    if (window.screen.isExtended === false) {
      setNotice(ONE_SCREEN);
      return;
    }
    staysRef.current = true;
    const opened = openPresenterWindow(name);
    if (opened) setWin(opened);
    else setNotice(BLOCKED);
  };
  const next = () => (show.ended && !show.blank ? close() : step("next"));

  const now = useRef({});
  now.current = {
    close,
    fullscreen: () => {
      const inFull = document.fullscreenElement === rootRef.current;
      setFull(inFull);
      if (inFull) staysRef.current = false;
      else if (!staysRef.current) close();
    },
    key: (e) => {
      // O editor continua montado atrás: nenhuma tecla pode chegar nele
      e.stopImmediatePropagation();
      if (e.ctrlKey || e.metaKey || e.altKey) {
        if (["s", "p"].includes(e.key.toLowerCase())) e.preventDefault();
        return;
      }
      if (e.key === "Tab") {
        const root = rootRef.current;
        if (e.view !== window) return;
        const stops = [...root.querySelectorAll("button, a[href]")].filter(
          (node) => !node.closest("[inert]")
        );
        const at = stops.indexOf(document.activeElement);
        const to = e.shiftKey ? at - 1 : at + 1;
        e.preventDefault();
        showBar();
        stops[(to + stops.length) % stops.length]?.focus();
        return;
      }
      // Recarregar a página no meio da apresentação encerraria tudo
      if (e.key === "F5") e.preventDefault();
      if (["Enter", " "].includes(e.key) && e.target.closest?.("button, a"))
        return;
      const does = showKey(e.key);
      if (!does) return;
      e.preventDefault();
      if (does === "close") close();
      else if (does === "full") {
        if (document.fullscreenElement) document.exitFullscreen();
        else goFull();
      } else if (does === "presenter") {
        if (!e.repeat) togglePresenter();
      } else if (does === "next") next();
      else step(does);
    },
  };

  useEffect(() => {
    const before = document.activeElement;
    rootRef.current.focus({ preventScroll: true });
    // Com a janela do apresentador, a pessoa leva esta para a tela da sala antes
    if (!presenterWindow) goFull();
    showBar();
    const onFull = () => now.current.fullscreen();
    document.addEventListener("fullscreenchange", onFull);
    return () => {
      document.removeEventListener("fullscreenchange", onFull);
      clearTimeout(barTimer.current);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      if (before?.isConnected) before.focus?.({ preventScroll: true });
      urls.dispose();
    };
    // Só ao abrir e ao fechar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e) => now.current.key(e);
    const stop = (e) => e.stopImmediatePropagation();
    const views = [window, win].filter(Boolean);
    views.forEach((view) => view.addEventListener("keydown", onKey, true));
    ["copy", "cut", "paste"].forEach((type) =>
      window.addEventListener(type, stop, true)
    );
    return () => {
      views.forEach((view) => view.removeEventListener("keydown", onKey, true));
      ["copy", "cut", "paste"].forEach((type) =>
        window.removeEventListener(type, stop, true)
      );
    };
  }, [win]);

  // A pessoa fechou a janela das notas: a sala continua vendo a apresentação
  useEffect(() => {
    if (!win) return undefined;
    const gone = () => setWin((open) => (open === win ? null : open));
    const shut = () => win.close();
    const timer = setInterval(() => win.closed && gone(), 700);
    win.addEventListener("pagehide", gone);
    window.addEventListener("pagehide", shut);
    return () => {
      clearInterval(timer);
      win.removeEventListener("pagehide", gone);
      window.removeEventListener("pagehide", shut);
      win.close();
    };
  }, [win]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(""), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  // As fotos do próximo slide já ficam prontas: ele não aparece com um espaço em branco
  useEffect(() => {
    stageRef.current
      .querySelectorAll("img")
      .forEach((img) => img.decode?.().catch(() => {}));
  }, [show.at, stageRef]);

  const layers = [
    show.from != null && ["before", slides[show.from]],
    ["now", slide],
    slides[show.at + 1] && ["after", slides[show.at + 1]],
  ].filter(Boolean);
  const title = slideName(slide);
  const said = show.ended
    ? "Fim da apresentação"
    : `Slide ${show.at + 1} de ${show.total}${title ? `: ${title}` : ""}`;

  const screen = (
    <div
      ref={rootRef}
      className={`gs-present${bar ? "" : " gs-present--still"}`}
      role="dialog"
      aria-modal="true"
      aria-label="Apresentação"
      tabIndex={-1}
      onPointerMove={showBar}
      data-testid="slides-present"
    >
      <div
        ref={stageRef}
        className="gs-present-stage"
        onClick={(e) => {
          if (e.target.closest("a")) staysRef.current = true;
          else next();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          step("prev");
        }}
      >
        {layers.map(([place, page]) => (
          <div
            key={page.id}
            className={`gs-layer gs-layer--${place}${
              place === "now" && show.animate
                ? ` gs-t-${page.transition.type}`
                : ""
            }`}
            style={{ animationDuration: `${page.transition.duration}s` }}
            aria-hidden={place !== "now" || undefined}
            inert={place === "now" ? undefined : ""}
          >
            <SlideView
              slide={page}
              deck={deck}
              scale={fitIn(box, deck.size)}
              alts
            />
          </div>
        ))}
        {show.ended && (
          <div className="gs-present-end">
            Fim da apresentação. Clique para sair.
          </div>
        )}
        {show.blank && <div className="gs-present-end" />}
      </div>
      <div className="visually-hidden" aria-live="polite">
        {said}
      </div>
      {(notice || (win && !full)) && (
        <div className="gs-present-tip">
          <span role="status">
            {notice ||
              "Leve esta janela para a tela que a sala vê e abra em tela cheia."}
          </span>
          {!full && (
            <button type="button" onClick={goFull}>
              <Maximize size={18} aria-hidden="true" /> Tela cheia
            </button>
          )}
        </div>
      )}
      <div className="gs-present-bar">
        <button
          type="button"
          title="Anterior (←)"
          aria-label="Slide anterior"
          onClick={() => step("prev")}
        >
          <ChevronLeft size={20} />
        </button>
        <span>{show.ended ? "Fim" : `${show.at + 1} / ${show.total}`}</span>
        <button
          type="button"
          title="Próximo (→)"
          aria-label="Próximo slide"
          onClick={next}
        >
          <ChevronRight size={20} />
        </button>
        <button
          type="button"
          title="Tela preta (B)"
          aria-label="Tela preta"
          aria-pressed={show.blank}
          onClick={() => step("blank")}
        >
          <MonitorOff size={18} />
        </button>
        <button
          type="button"
          title="Visão do apresentador (S)"
          aria-label="Visão do apresentador"
          aria-pressed={Boolean(win)}
          onClick={togglePresenter}
        >
          <StickyNote size={18} />
        </button>
        {!full && (
          <button
            type="button"
            title="Tela cheia (F)"
            aria-label="Tela cheia"
            onClick={goFull}
          >
            <Maximize size={18} />
          </button>
        )}
        <button
          type="button"
          title="Sair (Esc)"
          aria-label="Sair da apresentação"
          onClick={close}
        >
          <X size={18} />
        </button>
      </div>
    </div>
  );
  return (
    <MediaContext.Provider value={urls.get}>
      {createPortal(screen, document.body)}
      {win &&
        createPortal(
          <PresenterView
            deck={deck}
            slides={slides}
            show={show}
            step={(go) => (go === "next" ? next() : step(go))}
            onClose={close}
            view={win}
          />,
          win.document.body
        )}
    </MediaContext.Provider>
  );
}
