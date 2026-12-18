import React, { useState, useRef, useEffect } from 'react';
import { Excalidraw, exportToCanvas, exportToSvg } from '@excalidraw/excalidraw';
import '../../node_modules/@excalidraw/excalidraw/dist/dev/index.css';
import { saveAs } from 'file-saver';

export default function DrawEditor({ onStatus, registerDownload, registerSave, initialFile, theme, onHome }) {
  const sceneRef = useRef({ elements: [], appState: {}, files: {} });
  const [filePath, setFilePath] = useState(initialFile || null);
  const apiRef = useRef(null);
  const libsLoadedRef = useRef(false);

  const LIB_NAMES = [
    'Google Icons',
    'Icons',
    'Architecture diagram components',
    'Software Logos',
    'Stick Figures',
    'Data Viz',
    'Basic UX/wireframing elements',
    'Decision flow control',
    'Network topology icons',
    'Sticky Notes',
    'Basic shapes',
    'Bubbles',
    "Artem's icons",
    'Robots',
    'Webpage frames',
    'Charts',
    'Stick people',
    'Some more logos',
    'Mathematical Symbols',
    'Coordinates',
    'Shapes for UML & ER Diagrams',
    'Forms',
  ];

  const loadLibraries = async (api) => {
    if (libsLoadedRef.current) return;
    libsLoadedRef.current = true;
    try {
      const res = await fetch('https://libraries.excalidraw.com/libraries.json');
      const libs = await res.json();
      const selected = libs.filter((l) => LIB_NAMES.includes(l.name));
      const items = [];
      for (const lib of selected) {
        try {
          const r = await fetch(`https://libraries.excalidraw.com/libraries/${lib.source}`);
          const data = await r.json();
          if (data && Array.isArray(data.libraryItems)) {
            for (const it of data.libraryItems) {
              items.push({ ...it, name: it.name ? `${lib.name} — ${it.name}` : lib.name });
            }
          }
        } catch (e) {
          console.warn('lib load failed', lib.name, e);
        }
      }
      if (items.length && api && typeof api.updateLibrary === 'function') {
        await api.updateLibrary({ libraryItems: items, merge: true });
      }
    } catch (e) {
      console.warn('libraries index load failed', e);
    }
  };

  // Carrega arquivo .excalidraw aberto via "Abrir com"/duplo clique.
  useEffect(() => {
    if (!initialFile || !window.gedition || !window.gedition.readFile) return;
    let cancelled = false;
    (async () => {
      try {
        const buf = await window.gedition.readFile(initialFile);
        const text = new TextDecoder().decode(buf);
        const data = JSON.parse(text);
        if (cancelled) return;
        const next = { elements: data.elements || [], appState: data.appState || {}, files: data.files || {} };
        sceneRef.current = next;
        setFilePath(initialFile);
        if (apiRef.current) apiRef.current.updateScene(next);
        onStatus && onStatus('Aberto');
      } catch (e) {
        console.error(e);
        onStatus && onStatus('Erro ao abrir desenho');
      }
    })();
    return () => { cancelled = true; };
  }, [initialFile]);

  const currentScene = () => sceneRef.current || { elements: [], appState: {}, files: {} };

  const payload = () => {
    const s = currentScene();
    return {
      type: 'excalidraw',
      version: 2,
      source: 'https://excalidraw.com',
      elements: s.elements || [],
      appState: s.appState || {},
      files: s.files || {},
    };
  };

  const downloadNative = () => {
    const blob = new Blob([JSON.stringify(payload(), null, 2)], { type: 'application/json' });
    saveAs(blob, 'desenho.excalidraw');
    onStatus && onStatus('Exportado .excalidraw');
  };

  const saveToDisk = async () => {
    if (!window.gedition || !window.gedition.writeFile) {
      downloadNative();
      return;
    }
    let target = filePath;
    if (!target) {
      target = await window.gedition.showSaveDialog({
        defaultPath: 'desenho.excalidraw',
        filters: [{ name: 'Excalidraw', extensions: ['excalidraw'] }],
      });
      if (!target) return;
    }
    try {
      await window.gedition.writeFile(target, JSON.stringify(payload(), null, 2));
      setFilePath(target);
      onStatus && onStatus('Salvo');
    } catch (e) {
      console.error(e);
      onStatus && onStatus('Erro ao salvar');
    }
  };

  useEffect(() => {
    if (registerDownload) registerDownload(downloadNative);
  }, [registerDownload]);

  useEffect(() => {
    if (registerSave) registerSave(saveToDisk);
  }, [registerSave]);

  const exportPng = async () => {
    const s = currentScene();
    const canvas = await exportToCanvas({
      elements: s.elements || [],
      appState: { ...(s.appState || {}), exportWithDarkMode: false },
      files: s.files || {},
    });
    canvas.toBlob((b) => saveAs(b, 'desenho.png'));
    onStatus && onStatus('Exportado PNG');
  };

  return (
    <div className="draw-wrap" style={{ display: 'flex', flexDirection: 'column' }}>
      <div className="draw-toolbar">
        <button onClick={() => onHome && onHome()}>Início</button>
        <button onClick={downloadNative}>Download .excalidraw</button>
        <button onClick={exportPng}>Exportar PNG</button>
        <button onClick={async () => {
          const s = currentScene();
          const svg = await exportToSvg({ elements: s.elements || [], appState: { ...(s.appState || {}), exportWithDarkMode: false }, files: s.files || {} });
          const blob = new Blob([svg.outerHTML], { type: 'image/svg+xml' });
          saveAs(blob, 'desenho.svg');
          onStatus && onStatus('Exportado SVG');
        }}>Exportar SVG</button>
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        <Excalidraw
          theme={theme === 'dark' ? 'dark' : 'light'}
          excalidrawAPI={(api) => {
            apiRef.current = api;
            loadLibraries(api);
          }}
          onChange={(elements, appState, files) => {
            sceneRef.current = { elements, appState, files };
          }}
        />
      </div>
    </div>
  );
}