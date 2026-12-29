import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import SlideView from "./SlideView.jsx";
import { shownSlides } from "./slidesShow.logic.js";
import "./present.css";

const WAIT_MS = 20000;
const IMAGE_SCALE = 2;
const NOTHING =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

/** Foto que mora em outro site aparece na tela, mas nem sempre o site deixa copiar. */
const canCopy = (src) =>
  fetch(src).then(
    (answer) => answer.ok,
    () => false
  );

/** Espera as fotos ficarem prontas. Devolve quantas não carregaram. */
async function waitImages(root) {
  const inBackground = [...root.querySelectorAll(".gs-slide")]
    .map((el) => el.style.backgroundImage.match(/^url\("(.+)"\)$/)?.[1])
    .filter(Boolean)
    .map((src) => Object.assign(new Image(), { src }));
  let ready = 0;
  const all = [...root.querySelectorAll("img"), ...inBackground];
  const loads = all.map((img) =>
    img.decode().then(
      () => (ready += 1),
      () => {}
    )
  );
  let timer;
  await Promise.race([
    Promise.all([...loads, document.fonts?.ready]),
    new Promise((resolve) => {
      timer = setTimeout(resolve, WAIT_MS);
    }),
  ]);
  clearTimeout(timer);
  return all.length - ready;
}

/** Abre a impressão do navegador com um slide por página, sem os pulados. */
export function PrintSlides({ deck, title, onDone }) {
  const ref = useRef(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const { w, h } = deck.size;
  useEffect(() => {
    let alive = true;
    const before = document.title;
    const style = document.createElement("style");
    style.textContent = `@page { size: ${w}px ${h}px; margin: 0; }`;
    let missing = 0;
    const finish = () => alive && doneRef.current(missing);
    waitImages(ref.current).then((count) => {
      if (!alive) return;
      missing = count;
      document.head.append(style);
      document.title = title; // nome sugerido para o PDF
      window.addEventListener("afterprint", finish, { once: true });
      window.print();
    });
    return () => {
      alive = false;
      window.removeEventListener("afterprint", finish);
      style.remove();
      document.title = before;
    };
  }, [h, title, w]);
  return createPortal(
    <div ref={ref} className="gs-print">
      {shownSlides(deck).map((slide) => (
        <div key={slide.id} className="gs-print-page" style={{ height: h }}>
          <SlideView slide={slide} deck={deck} alts />
        </div>
      ))}
    </div>,
    document.body
  );
}

/** Desenha o slide fora da tela e devolve a imagem (PNG). */
export function SlidePicture({ deck, slide, onDone, onError }) {
  const ref = useRef(null);
  const now = useRef({});
  now.current = { onDone, onError };
  useEffect(() => {
    let alive = true;
    (async () => {
      const { toBlob } = await import("html-to-image");
      const missing = await waitImages(ref.current);
      const blob = await toBlob(ref.current.firstElementChild, {
        width: Math.round(deck.size.w),
        height: Math.round(deck.size.h),
        pixelRatio: IMAGE_SCALE,
        imagePlaceholder: NOTHING,
      });
      if (!blob) throw new Error("Não foi possível gerar a imagem.");
      const copied = await Promise.all(
        slide.elements
          .filter((el) => el.external)
          .map((el) => canCopy(el.external))
      );
      const outside = copied.filter((ok) => !ok).length;
      if (alive) now.current.onDone(blob, Math.max(missing, outside));
    })().catch((err) => alive && now.current.onError(err));
    return () => {
      alive = false;
    };
  }, [deck, slide]);
  return createPortal(
    <div ref={ref} className="gs-shot" aria-hidden="true">
      <SlideView slide={slide} deck={deck} />
    </div>,
    document.body
  );
}
