import React, { useState, useRef, useEffect } from 'react';
import { ArrowLeft, FileText, Table, Presentation, PenTool, Save, Download, Undo2, Redo2, Sun, Moon } from 'lucide-react';
import DocsEditor from './editors/docs/DocsEditor.jsx';
import SheetsEditor from './editors/sheets/SheetsEditor.jsx';
import SlidesEditor from './editors/slides/SlidesEditor.jsx';
import DrawEditor from './editors/DrawEditor.jsx';
import Home from './Home.jsx';

// Migra os dados salvos com o nome antigo do projeto (Mcorp) para as chaves novas.
for (const k of ['docs:current', 'docs:author', 'slides:current']) {
  try {
    const old = localStorage.getItem(`mcorp-${k}`);
    if (old != null && localStorage.getItem(`gedition-${k}`) == null) localStorage.setItem(`gedition-${k}`, old);
    localStorage.removeItem(`mcorp-${k}`);
  } catch { /* armazenamento indisponível */ }
}

const MODULES = [
  { id: 'docs', label: 'gEdition Docs', icon: FileText, color: '#3F80EA' },
  { id: 'sheets', label: 'gEdition Sheets', icon: Table, color: '#15803d' },
  { id: 'slides', label: 'gEdition Slides', icon: Presentation, color: '#b45309' },
  { id: 'draw', label: 'gEdition Draw', icon: PenTool, color: '#7c3aed' },
];

export default function App() {
  const [active, setActive] = useState(() => (window.gedition && window.gedition.initialModule) || null); // null = home
  const [initialFile] = useState(() => (window.gedition && window.gedition.initialFile) || null);
  const [status, setStatus] = useState('Salvo');
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('gedition-theme') || 'light'; } catch { return 'light'; }
  });
  const downloadRef = useRef(null);
  const saveRef = useRef(null);

  useEffect(() => {
    try { localStorage.setItem('gedition-theme', theme); } catch { /* */ }
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const activeMod = MODULES.find((m) => m.id === active);

  if (active === null) {
    return (
      <Home
        onOpen={setActive}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
      />
    );
  }

  const Icon = activeMod.icon;
  return (
    <div className="office">
      <header className="office-topbar module-topbar" style={{ '--tab-color': activeMod.color }}>
        <button className="office-btn home-back" onClick={() => setActive(null)} title="Voltar à tela inicial">
          <ArrowLeft size={16} /> Início
        </button>
        <div className="office-brand">
          <span className="office-logo" style={{ background: activeMod.color }}>g</span>
          <strong>{activeMod.label}</strong>
        </div>
        <div className="office-tabs" />
        <div className="office-actions">
          <span className="office-status">{status}</span>
          <button className="office-btn" title="Salvar" onClick={() => saveRef.current && saveRef.current()}><Save size={16} /> Salvar</button>
          <button className="office-btn" title="Desfazer"><Undo2 size={16} /></button>
          <button className="office-btn" title="Refazer"><Redo2 size={16} /></button>
          <button className="office-btn" title="Exportar" onClick={() => downloadRef.current && downloadRef.current()}><Download size={16} /> Exportar</button>
          <button className="office-btn" title="Alternar tema" onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}>
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </header>
      <main className="office-body">
        {active === 'docs' && <DocsEditor onStatus={setStatus} registerDownload={(fn) => { downloadRef.current = fn; }} registerSave={(fn) => { saveRef.current = fn; }} initialFile={initialFile} />}
        {active === 'sheets' && <SheetsEditor onStatus={setStatus} registerDownload={(fn) => { downloadRef.current = fn; }} registerSave={(fn) => { saveRef.current = fn; }} initialFile={initialFile} />}
        {active === 'slides' && <SlidesEditor onStatus={setStatus} registerDownload={(fn) => { downloadRef.current = fn; }} registerSave={(fn) => { saveRef.current = fn; }} initialFile={initialFile} />}
        {active === 'draw' && <DrawEditor onStatus={setStatus} registerDownload={(fn) => { downloadRef.current = fn; }} registerSave={(fn) => { saveRef.current = fn; }} initialFile={initialFile} />}
      </main>
      <footer className="office-footer">
        <span>Editor ativo: {activeMod.label}</span>
        <span>Formatos próprios: .mdoc · .msheet · .mslide · .excalidraw</span>
      </footer>
    </div>
  );
}