import { useEffect, useRef, useState } from "react";
import * as Y from "yjs";
import { Awareness } from "y-protocols/awareness";
import { openSlides } from "./slidesDocument.logic.js";
import { slideTextSchema } from "./textkit.js";
import { createSharedDeck } from "./slidesCollab.logic.js";

/**
 * A apresentação aberta, no modelo que guarda o texto das caixas e o desfazer
 * (slidesCollab.logic.js). O conteúdo só vale na montagem.
 */
export default function useSlidesModel(content, onDeck) {
  const contentRef = useRef(content);
  const onDeckRef = useRef(onDeck);
  onDeckRef.current = onDeck;
  const [model, setModel] = useState({ shared: null, awareness: null });
  useEffect(() => {
    const ydoc = new Y.Doc();
    const awareness = new Awareness(ydoc);
    const shared = createSharedDeck({
      ydoc,
      base: openSlides(contentRef.current).pres,
      schema: slideTextSchema(),
      onDeck: (deck) => onDeckRef.current(deck),
      maxMessage: Infinity,
    });
    shared.seed();
    onDeckRef.current(shared.open());
    setModel({ shared, awareness });
    return () => {
      shared.destroy();
      awareness.destroy();
      ydoc.destroy();
    };
  }, []);
  return model;
}
