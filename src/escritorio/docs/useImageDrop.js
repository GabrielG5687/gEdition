import { useEffect, useRef } from "react";
import { appNotify } from "../desktop/notify.js";
import { prepareImage } from "./imageFile.js";
import {
  hasFiles,
  insertImagesAt,
  splitImageFiles,
} from "./docsDrop.logic.js";

/** Ponto do texto sob o cursor; na margem da folha vale a linha ao lado. */
function dropPosition(view, x, y) {
  const box = view.dom.getBoundingClientRect();
  const left = Math.min(Math.max(x, box.left + 1), box.right - 1);
  const top = Math.min(Math.max(y, box.top + 1), box.bottom - 1);
  return view.posAtCoords({ left, top })?.pos ?? view.state.doc.content.size;
}

/**
 * Imagens do computador soltas na folha entram no ponto em que foram soltas.
 * Ouve a janela toda: um arquivo solto fora da folha faria o navegador abri-lo no
 * lugar do documento.
 */
export function useImageDrop(editor) {
  const editorRef = useRef(editor);
  editorRef.current = editor;

  useEffect(() => {
    const target = (e) => {
      const ed = editorRef.current;
      const onPage = Boolean(e.target?.closest?.(".gd-canvas"));
      return onPage && ed && !ed.isDestroyed && ed.isEditable ? ed : null;
    };

    const onDragOver = (e) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = target(e) ? "copy" : "none";
    };

    const onDrop = async (e) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault(); // também impede o editor de tratar o mesmo arquivo
      const ed = target(e);
      if (!ed) return;
      const { images, others } = splitImageFiles(e.dataTransfer.files);
      if (others.length) {
        appNotify.warning(
          images.length ? "Só as imagens foram inseridas" : "Arquivo não inserido",
          "No documento só dá para soltar imagens."
        );
      }
      if (!images.length) return;

      // O cursor guarda o lugar enquanto a imagem é preparada, mesmo com outra
      // pessoa editando o documento ao mesmo tempo
      ed.chain()
        .focus()
        .setTextSelection(dropPosition(ed.view, e.clientX, e.clientY))
        .run();
      const results = await Promise.allSettled(images.map(prepareImage));
      const failed = results.find((result) => result.status === "rejected");
      if (failed) {
        appNotify.error("Imagem não inserida", failed.reason?.message || "");
      }
      const sources = results
        .filter((result) => result.status === "fulfilled")
        .map((result) => result.value);
      if (!sources.length || ed.isDestroyed || !ed.isEditable) return;
      const tr = insertImagesAt(ed.state, ed.state.selection.from, sources);
      if (tr) ed.view.dispatch(tr);
    };

    window.addEventListener("dragover", onDragOver, true);
    window.addEventListener("drop", onDrop, true);
    return () => {
      window.removeEventListener("dragover", onDragOver, true);
      window.removeEventListener("drop", onDrop, true);
    };
  }, []);
}
