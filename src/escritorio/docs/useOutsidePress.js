import { useEffect, useRef } from "react";

/**
 * Clique fora fecha o menu. Usa pointerdown na captura: a grade do Planilhas, a régua
 * e as imagens cancelam esse evento, e aí o navegador nem chega a enviar o mousedown.
 */
export default function useOutsidePress(ref, active, onOutside) {
  const outsideRef = useRef(onOutside);
  outsideRef.current = onOutside;
  useEffect(() => {
    if (!active) return undefined;
    const down = (e) => {
      if (!ref.current?.contains(e.target)) outsideRef.current();
    };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, [ref, active]);
}
