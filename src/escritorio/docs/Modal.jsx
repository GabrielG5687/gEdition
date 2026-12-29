import React, { useEffect } from "react";
import { X } from "lucide-react";

// Janela padrão do gEdition Docs.
export default function Modal({
  title,
  onClose,
  children,
  actions,
  width = 420,
}) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      className="gd-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="gd-dialog gd-modal"
        style={{ width }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="gd-dialog-head">
          <strong>{title}</strong>
          <button
            type="button"
            className="gd-icon-btn"
            onClick={onClose}
            title="Fechar"
            aria-label="Fechar"
          >
            <X size={18} />
          </button>
        </div>
        {children}
        {actions && <div className="gd-dialog-actions">{actions}</div>}
      </div>
    </div>
  );
}
