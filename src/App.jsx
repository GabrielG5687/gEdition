import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import Home from './Home.jsx';
import Toasts from './escritorio/desktop/Toasts.jsx';
import { appNotify } from './escritorio/desktop/notify.js';
import {
  baseName, chooseOpen, claimFile, claimUntitled, closeWindow, droppedPath, isDesktop, openWindow, readFile, setWindowModule, startup,
} from './escritorio/desktop/bridge.js';
import {
  CONVERTED_EXTENSIONS, OFFICE_KINDS, extensionOf, moduleForName,
} from './escritorio/officeFormats.logic.js';
import { formatAuthorName } from './escritorio/docs/docsDocument.logic.js';

const OfficePage = lazy(() => import('./escritorio/OfficePage.jsx'));
const CsvImportDialog = lazy(() => import('./escritorio/sheets/CsvImportDialog.jsx'));

const START = startup();
const extensionsOf = (kind) => {
  const { extension, formats = [] } = OFFICE_KINDS[kind];
  return [extension, ...formats.map((f) => f.extension), ...CONVERTED_EXTENSIONS[kind]];
};
const ALL_EXTENSIONS = Object.keys(OFFICE_KINDS).flatMap(extensionsOf);

const readAuthor = () => {
  try {
    const saved = localStorage.getItem('gedition-docs:author');
    if (saved && saved !== 'Você') return saved;
  } catch { /* sem armazenamento */ }
  return START.userName ? formatAuthorName(START.userName) : 'Você';
};
const AUTHOR = readAuthor();

export default function App() {
  // source: o documento aberto (useOfficeDocument.js); null mostra o início
  const [source, setSource] = useState(null);
  const [csv, setCsv] = useState(null); // { name, path, read }
  const [starting, setStarting] = useState(Boolean(START.module || START.file));
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('gedition-theme') || 'light'; } catch { return 'light'; }
  });

  useEffect(() => {
    try { localStorage.setItem('gedition-theme', theme); } catch { /* sem armazenamento */ }
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('data-bs-theme', theme);
  }, [theme]);
  // Trocou em outra janela: acompanha
  useEffect(() => {
    const onStorage = (e) => { if (e.key === 'gedition-theme' && e.newValue) setTheme(e.newValue); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  const toggleTheme = useCallback(() => setTheme((t) => (t === 'dark' ? 'light' : 'dark')), []);

  useEffect(() => {
    if (!source && !starting) document.title = 'gEdition';
    setWindowModule(source?.kind || null);
  }, [source, starting]);

  const showNew = useCallback(async (kind) => {
    const { defaultName, extension } = OFFICE_KINDS[kind];
    setSource({ id: await claimUntitled(kind), kind, path: null, name: `${defaultName}.${extension}` });
  }, []);

  /** Abre nesta janela. Devolve false quando não deu. */
  const showFile = useCallback(async (path) => {
    const name = baseName(path);
    const kind = moduleForName(name);
    if (!kind) {
      appNotify.error('Este tipo de arquivo não abre no gEdition', name);
      return false;
    }
    if (!(await claimFile(path))) return false; // outra janela já tem o arquivo e veio para a frente
    if (['csv', 'tsv'].includes(extensionOf(name))) {
      setCsv({ name, path, read: async () => (await readFile(path)).data });
      return true;
    }
    setSource({ id: path, kind, path });
    return true;
  }, []);

  const openFrom = useCallback(async (kind) => {
    const path = kind
      ? await chooseOpen(OFFICE_KINDS[kind].product, extensionsOf(kind))
      : await chooseOpen('Arquivos do gEdition', ALL_EXTENSIONS);
    if (!path) return;
    // Com um documento na tela, o outro arquivo abre em outra janela
    if (kind && openWindow({ file: path })) return;
    await showFile(path);
  }, [showFile]);

  // Primeira tela: o arquivo clicado, o programa escolhido ou o início
  useEffect(() => {
    if (!starting) return;
    (async () => {
      if (START.file) {
        if (!(await showFile(START.file)) && START.module) await showNew(START.module);
      } else await showNew(START.module);
      setStarting(false);
    })();
    // Só ao abrir a janela
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Arquivo solto no início abre no programa dele; nos editores quem cuida é o editor
  const atHome = !source && !starting && !csv;
  useEffect(() => {
    if (!atHome) return undefined;
    const over = (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); };
    const drop = (e) => {
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      e.preventDefault();
      showFile(droppedPath(file));
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); };
  }, [atHome, showFile]);

  // Programa individual não tem início: fechar o documento fecha a janela
  const single = isDesktop && Boolean(START.module || START.file);
  const goHome = useCallback(() => { claimFile(null); setSource(null); }, []);

  return (
    <>
      {source ? (
        <Suspense fallback={null}>
          <OfficePage
            key={source.id}
            source={source}
            theme={theme}
            author={AUTHOR}
            onHome={single ? null : goHome}
            onNew={() => openWindow({ module: source.kind }) || showNew(source.kind)}
            onOpen={() => openFrom(source.kind)}
            onToggleTheme={toggleTheme}
          />
        </Suspense>
      ) : (
        !starting && !(csv && single) && (
          <Home onOpen={showNew} onOpenFile={() => openFrom(null)} theme={theme} onToggleTheme={toggleTheme} />
        )
      )}
      {csv && (
        <Suspense fallback={null}>
          <CsvImportDialog
            item={csv}
            onCreated={(content) => {
              setSource({ id: csv.path, kind: 'sheets', path: null, name: `${csv.name.replace(/\.[^.]*$/, '')}.xlsx`, content, from: csv.name });
              setCsv(null);
            }}
            onHide={() => {
              setCsv(null);
              claimFile(null);
              if (single) closeWindow();
            }}
          />
        </Suspense>
      )}
      <Toasts />
    </>
  );
}
