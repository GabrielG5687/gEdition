import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const GAP = 2;
/**
 * Janela pequena presa a uma célula (opções do menu suspenso, filtro da coluna).
 * box: { left, top, width, height } da célula na janela. Fecha com Esc, clique fora
 * ou rolagem da grade. container: raiz do editor, para seguir o tema.
 * keep(elemento): true mantém aberta com clique fora (há texto digitado).
 */
export default function SheetsFloat({
  box,
  container,
  label,
  onClose,
  keep,
  role = "dialog",
  onPointerEnter,
  onPointerLeave,
  className = "",
  children,
}) {
  const ref = useRef(null);
  const [place, setPlace] = useState({ left: box.left, top: box.top });
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const keepRef = useRef(keep);
  keepRef.current = keep;

  useLayoutEffect(() => {
    const el = ref.current;
    const move = () => {
      const { offsetWidth: w, offsetHeight: h } = el;
      const below = box.top + box.height + GAP;
      const above = box.top - h - GAP;
      const fits = below + h <= window.innerHeight - 8 || above < 8;
      setPlace({
        left: Math.max(8, Math.min(box.left, window.innerWidth - w - 8)),
        top: Math.max(
          8,
          fits ? Math.min(below, window.innerHeight - h - 8) : above
        ),
      });
    };
    move();
    const watch = new ResizeObserver(move);
    watch.observe(el);
    return () => watch.disconnect();
  }, [box]);

  useEffect(() => {
    const down = (e) => {
      if (ref.current?.contains(e.target) || keepRef.current?.(ref.current))
        return;
      closeRef.current(false);
    };
    const wheel = down;
    document.addEventListener("pointerdown", down, true);
    window.addEventListener("wheel", wheel, { passive: true });
    window.addEventListener("resize", wheel);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("resize", wheel);
    };
  }, []);

  return createPortal(
    <div
      ref={ref}
      role={role}
      aria-label={label}
      className={`gsh-float ${className}`}
      style={place}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onClose(true);
          return;
        }
        if (e.key !== "Tab") return;
        // O Tab circula dentro da janela
        const fields = [
          ...ref.current.querySelectorAll(
            "button, input, select, textarea, a[href]"
          ),
        ].filter((el) => !el.disabled && el.tabIndex >= 0);
        const edge = e.shiftKey ? fields[0] : fields[fields.length - 1];
        if (document.activeElement !== edge) return;
        e.preventDefault();
        (e.shiftKey ? fields[fields.length - 1] : fields[0])?.focus();
      }}
    >
      {children}
    </div>,
    container || document.body
  );
}
