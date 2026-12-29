import { useEffect, useState } from "react";
import { isDesktop } from "./desktop/bridge.js";

export const COMPACT = "(max-width: 1023px)";

/** No celular os editores abrem para consulta; no programa instalado dá para editar em qualquer tamanho. */
export default function useCompact() {
  const [compact, setCompact] = useState(
    () => !isDesktop && window.matchMedia(COMPACT).matches
  );
  useEffect(() => {
    if (isDesktop) return undefined;
    const query = window.matchMedia(COMPACT);
    const onChange = () => setCompact(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return compact;
}
