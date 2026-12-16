import React, { useState, useRef } from 'react';
import { FileText, Table, Presentation, PenTool, Save, Download, Undo2, Redo2 } from 'lucide-react';
import DocsEditor from './editors/docs/DocsEditor.jsx';
import SheetsEditor from './editors/sheets/SheetsEditor.jsx';
import SlidesEditor from './editors/slides/SlidesEditor.jsx';
import DrawEditor from './editors/DrawEditor.jsx';

// Migra os dados salvos com o nome antigo do projeto (Mcorp) para as chaves novas.
for (const k of ['docs:current', 'docs:author', 'slides:current']) {
  try {
    const old = localStorage.getItem(`mcorp-${k}`);
    if (old != null && localStorage.getItem(`gedition-${k}`) == null) localStorage.setItem(`gedition-${k}`, old);
    localStorage.removeItem(`mcorp-${k}`);
  } catch { /* armazenamento indisponível */ }
}

const TABS = [
  { id: 'docs', label: 'gEdition Docs', icon: FileText, color: '#3F80EA' },
  { id: 'sheets', label: 'gEdition Sheets', icon: Table, color: '#15803d' },
  { id: 'slides', label: 'gEdition Slides', icon: Presentation, color: '#b45309' },
  { id: 'draw', label: 'gEdition Draw', icon: PenTool, color: '#7c3aed' },
];

export default function App() {
  const [tab, setTab] = useState('docs');
  const [status, setStatus] = useState('Salvo');
  const downloadRef = useRef(null);

  const active = TABS.find((t) => t.id === tab);

  return (
    <div className="office">
      <header className="office-topbar">
        <div className="office-brand">
          <span className="office-logo">g</span>
          <strong>gEdition</strong>
          <span className="office-sub">Protótipo — editor semelhante ao Office</span>
        </div>
        <nav className="office-tabs">
          {TABS.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                className={tab === t.id ? 'office-tab active' : 'office-tab'}
                style={{ '--tab-color': t.color }}
                onClick={() => setTab(t.id)}
              >
                <Icon size={16} />
                {t.label}
              </button>
            );
          })}
        </nav>
        <div className="office-actions">
          <span className="office-status">{status}</span>
          <button className="office-btn" title="Salvar versão"><Save size={16} /> Salvar</button>
          <button className="office-btn" title="Desfazer"><Undo2 size={16} /></button>
          <button className="office-btn" title="Refazer"><Redo2 size={16} /></button>
          <button className="office-btn" title="Exportar" onClick={() => downloadRef.current && downloadRef.current()}><Download size={16} /> Exportar</button>
        </div>
      </header>
      <main className="office-body">
        {tab === 'docs' && <DocsEditor onStatus={setStatus} registerDownload={(fn) => { downloadRef.current = fn; }} />}
        {tab === 'sheets' && <SheetsEditor onStatus={setStatus} registerDownload={(fn) => { downloadRef.current = fn; }} />}
        {tab === 'slides' && <SlidesEditor onStatus={setStatus} registerDownload={(fn) => { downloadRef.current = fn; }} />}
        {tab === 'draw' && <DrawEditor onStatus={setStatus} registerDownload={(fn) => { downloadRef.current = fn; }} />}
      </main>
      <footer className="office-footer">
        <span>Editor ativo: {active.label}</span>
        <span>Formatos próprios: .mdoc · .msheet · .mslide · .excalidraw</span>
      </footer>
    </div>
  );
}