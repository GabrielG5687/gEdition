import React, { useEffect } from 'react';
import { PenTool, Sparkles } from 'lucide-react';

export default function DrawEditor({ onStatus, registerDownload }) {
  useEffect(() => {
    if (registerDownload) registerDownload(() => {});
    if (onStatus) onStatus('Em desenvolvimento');
  }, [registerDownload, onStatus]);

  return (
    <div className="draw-dev">
      <div className="draw-dev-card">
        <div className="draw-dev-icon">
          <PenTool size={44} strokeWidth={1.6} />
        </div>
        <div className="draw-dev-badge">
          <Sparkles size={14} />
          <span>Em breve</span>
        </div>
        <h2 className="draw-dev-title">gEdition Draw</h2>
        <p className="draw-dev-text">
          Este editor está em desenvolvimento. Em breve você poderá desenhar,
          esboçar e criar diagramas diretamente aqui.
        </p>
        <div className="draw-dev-bar">
          <div className="draw-dev-bar-fill" />
        </div>
        <span className="draw-dev-hint">Aguarde novidades ✨</span>
      </div>
    </div>
  );
}