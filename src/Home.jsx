import React from 'react';
import { FileText, Table, Presentation, PenTool, Shapes, ShieldCheck, Settings, Sun, Moon, User, FolderOpen } from 'lucide-react';
import logo from './assets/logo.png';

const MODULES = [
  { id: 'docs', label: 'Documentos', icon: FileText, color: '#3F80EA', desc: 'Crie e edite documentos com total praticidade.' },
  { id: 'sheets', label: 'Planilhas', icon: Table, color: '#15803d', desc: 'Organize seus dados com poder e flexibilidade.' },
  { id: 'slides', label: 'Apresentações', icon: Presentation, color: '#b45309', desc: 'Crie apresentações incríveis em poucos cliques.' },
  { id: 'draw', label: 'Draw', icon: PenTool, color: '#7c3aed', desc: 'Desenhe, crie diagramas e fluxogramas facilmente.' },
  { id: 'quadro', label: 'gQuadro', icon: Shapes, color: '#be185d', desc: 'Monte quadros com notas, formas, imagens e modelos.' },
];

export default function Home({ onOpen, onOpenFile, theme, onToggleTheme }) {
  return (
    <div className="home">
      <header className="home-topbar">
        <div className="home-brand">
          <img className="home-logo" src={logo} alt="" />
          <strong>gEdition</strong>
        </div>
        <div className="home-tagline">Crie. Edite. Colabore.</div>
        <div className="home-top-actions">
          <button className="home-icon-btn" onClick={onToggleTheme} title="Alternar tema">
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button className="home-icon-btn" title="Configurações">
            <Settings size={16} />
          </button>
          <div className="home-profile">
            <User size={16} />
            <span>Usuário</span>
          </div>
        </div>
      </header>

      <main className="home-main">
        <section className="home-hero">
          <img className="home-mark" src={logo} alt="" />
          <h1 className="home-title">Selecione um módulo</h1>
          <p className="home-subtitle">Escolha o aplicativo que deseja utilizar para começar a trabalhar.</p>
          <button type="button" className="home-open" onClick={onOpenFile}>
            <FolderOpen size={18} aria-hidden="true" /> Abrir arquivo
          </button>
        </section>

        <section className="home-modules">
          {MODULES.map((m) => {
            const Icon = m.icon;
            return (
              <button
                key={m.id}
                className="module-card"
                style={{ '--mod-color': m.color }}
                onClick={() => onOpen(m.id)}
              >
                <div className="module-icon">
                  <Icon size={28} strokeWidth={1.8} />
                </div>
                <h3 className="module-name">{m.label}</h3>
                <p className="module-desc">{m.desc}</p>
                <span className="module-btn">Novo</span>
              </button>
            );
          })}
        </section>
      </main>

      <footer className="home-footer">
        <span className="home-footer-item"><ShieldCheck size={14} /> Ambiente seguro</span>
        <span className="home-footer-item home-footer-brand">gEdition</span>
        <span className="home-footer-item">Tecnologia que conecta</span>
      </footer>
    </div>
  );
}
