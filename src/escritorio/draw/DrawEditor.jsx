import React, { useCallback, useEffect, useMemo, useRef } from "react";
import {
  Excalidraw,
  MainMenu,
  convertToExcalidrawElements,
  exportToBlob,
  exportToSvg,
  restoreElements,
} from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import {
  buildDrawPayload,
  readDrawContent,
  sceneSignature,
} from "./drawScene.logic";
import {
  buildDrawLibrary,
  drawLibraryCss,
  isFixedLibrary,
} from "./drawLibrary.logic";
import "./draw.css";

// As fontes vêm com o programa: sem isto o Excalidraw as busca na internet
window.EXCALIDRAW_ASSET_PATH = new URL("./excalidraw/", window.location.href).href;

const LIBRARY_CSS = drawLibraryCss();

const downloadBlob = (blob, fileName) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/**
 * gEdition Draw: Excalidraw sobre o núcleo do Escritório.
 * Contrato: recebe o conteúdo, registra getSnapshot e avisa mudanças.
 */
export default function DrawEditor({
  content,
  readOnly,
  theme,
  fileName,
  registerSnapshot,
  notifyChange,
  registerCommands,
}) {
  const apiRef = useRef(null);
  const signatureRef = useRef(null);
  const library = useMemo(
    () => buildDrawLibrary(convertToExcalidrawElements),
    []
  );
  // A biblioteca é igual para todos: arquivo solto na tela ou atalho não a altera
  const keepLibrary = useCallback(
    (items) => {
      if (isFixedLibrary(items)) return;
      apiRef.current?.updateLibrary({ libraryItems: library, merge: false });
    },
    [library]
  );

  const initialData = useMemo(() => {
    const scene = readDrawContent(content);
    let elements = [];
    try {
      elements = restoreElements(scene.elements, null);
    } catch {
      elements = scene.elements;
    }
    signatureRef.current = sceneSignature(elements, scene.files);
    return {
      elements,
      appState: { ...scene.appState, theme },
      files: scene.files,
      libraryItems: library,
      scrollToContent: true,
    };
    // O conteúdo inicial só vale na montagem; recarregar remonta o editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content]);

  // Sem a API do Excalidraw não há cena confiável: devolve null para que
  // nada seja salvo (nunca o conteúdo de abertura no lugar do atual).
  const currentScene = useCallback(() => {
    const api = apiRef.current;
    if (!api) return null;
    return {
      elements: api.getSceneElementsIncludingDeleted(),
      appState: api.getAppState(),
      files: api.getFiles(),
    };
  }, []);

  useEffect(() => {
    registerSnapshot(() => {
      const scene = currentScene();
      return scene ? buildDrawPayload(scene) : null;
    });
    return () => registerSnapshot(null);
  }, [currentScene, registerSnapshot]);

  const baseName = String(fileName || "desenho").replace(/\.excalidraw$/i, "");

  const exportPng = useCallback(async () => {
    const current = currentScene();
    if (!current) return;
    const scene = buildDrawPayload(current);
    const blob = await exportToBlob({
      elements: scene.elements,
      appState: {
        ...scene.appState,
        exportWithDarkMode: false,
        exportBackground: true,
      },
      files: scene.files,
      mimeType: "image/png",
    });
    downloadBlob(blob, `${baseName}.png`);
  }, [baseName, currentScene]);

  const exportSvg = useCallback(async () => {
    const current = currentScene();
    if (!current) return;
    const scene = buildDrawPayload(current);
    const svg = await exportToSvg({
      elements: scene.elements,
      appState: {
        ...scene.appState,
        exportWithDarkMode: false,
        exportBackground: true,
      },
      files: scene.files,
    });
    downloadBlob(
      new Blob([svg.outerHTML], { type: "image/svg+xml" }),
      `${baseName}.svg`
    );
  }, [baseName, currentScene]);

  useEffect(() => {
    registerCommands?.({
      exports: [
        { id: "png", label: "Imagem PNG", run: exportPng },
        { id: "svg", label: "Imagem SVG", run: exportSvg },
      ],
    });
    return () => registerCommands?.(null);
  }, [exportPng, exportSvg, registerCommands]);

  const handleChange = useCallback(
    (elements, _appState, files) => {
      if (readOnly) return;
      const signature = sceneSignature(elements, files);
      if (signature === signatureRef.current) return;
      signatureRef.current = signature;
      notifyChange();
    },
    [notifyChange, readOnly]
  );

  return (
    <div className="office-draw" data-testid="office-draw">
      <style>{LIBRARY_CSS}</style>
      <Excalidraw
        excalidrawAPI={(api) => {
          apiRef.current = api;
        }}
        initialData={initialData}
        onChange={handleChange}
        onLibraryChange={keepLibrary}
        viewModeEnabled={readOnly}
        theme={theme === "dark" ? "dark" : "light"}
        langCode="pt-BR"
        UIOptions={{
          canvasActions: {
            loadScene: false,
            saveToActiveFile: false,
            export: false,
            saveAsImage: false,
          },
        }}
      >
        <MainMenu>
          {!readOnly && <MainMenu.DefaultItems.ClearCanvas />}
          <MainMenu.DefaultItems.ChangeCanvasBackground />
          <MainMenu.DefaultItems.Help />
        </MainMenu>
      </Excalidraw>
    </div>
  );
}
