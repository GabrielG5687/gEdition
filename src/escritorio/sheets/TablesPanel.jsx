import React from "react";
import { X } from "lucide-react";
import { TABLES } from "./sheetsTables.logic.js";

/** Galeria das tabelas pré-criadas. onPick(tabela) insere na célula ativa. */
export default function TablesPanel({ cell, onPick, onClose }) {
  return (
    <aside className="gsh-panel" aria-label="Tabelas pré-criadas">
      <header>
        <h2>Tabelas pré-criadas</h2>
        <button
          type="button"
          className="gd-icon-btn"
          title="Fechar"
          aria-label="Fechar tabelas pré-criadas"
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </header>
      <div className="gsh-panel-body">
        <p className="gsh-tables-hint">
          A tabela entra em <strong>{cell}</strong>. Se já houver conteúdo ali,
          ela vai para uma página nova.
        </p>
        {TABLES.map((table) => (
          <button
            key={table.id}
            type="button"
            className="gsh-rule-card gsh-table-card"
            onClick={() => onPick(table)}
          >
            <strong>{table.name}</strong>
            <span className="gsh-table-about">{table.about}</span>
            <span className="gsh-table-columns">
              {table.columns.map((column) => (
                <span key={column.title}>{column.title}</span>
              ))}
            </span>
          </button>
        ))}
      </div>
    </aside>
  );
}
