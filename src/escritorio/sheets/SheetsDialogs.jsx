import React, { useState } from "react";
import Modal from "../docs/Modal.jsx";
import { normalizeLink } from "./sheetsLinks.logic.js";

const SHORTCUTS = [
  ["Editar célula", "F2 ou Enter"],
  ["Confirmar e descer / subir", "Enter / Shift+Enter"],
  ["Confirmar e ir para a direita / esquerda", "Tab / Shift+Tab"],
  ["Cancelar edição", "Esc"],
  ["Nova linha dentro da célula", "Alt+Enter"],
  ["Ir até o fim dos dados", "Ctrl+Setas"],
  ["Estender seleção", "Shift+Setas"],
  ["Selecionar coluna / linha", "Ctrl+Espaço / Shift+Espaço"],
  ["Selecionar tudo", "Ctrl+A"],
  ["Copiar / Recortar / Colar", "Ctrl+C / Ctrl+X / Ctrl+V"],
  ["Colar somente valores", "Ctrl+Shift+V"],
  ["Excluir valores", "Delete"],
  ["Desfazer / Refazer", "Ctrl+Z / Ctrl+Y"],
  ["Negrito / Itálico / Sublinhado", "Ctrl+B / Ctrl+I / Ctrl+U"],
  ["Inserir data de hoje", "Ctrl+;"],
  ["Copiar para baixo", "Ctrl+D"],
  ["Localizar e substituir", "Ctrl+H ou Ctrl+F"],
  ["Inserir link", "Ctrl+K"],
  ["Comentar a célula ou abrir o comentário", "Ctrl+Alt+M"],
  ["Inserir ou editar a nota da célula", "Shift+F2"],
  ["Mostrar fórmulas", "Ctrl+`"],
  ["Página anterior / seguinte", "Alt+↑ / Alt+↓"],
  ["Abrir o menu suspenso, o filtro ou o ícone da célula", "Alt+↓"],
  ["Criar ou remover o filtro", "Ctrl+Shift+L"],
  ["Imprimir", "Ctrl+P"],
  ["Salvar", "Ctrl+S"],
  ["Ir da grade para os menus e voltar", "F6"],
  ["Abrir o menu da célula", "Shift+F10"],
];

export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  onConfirm,
  onClose,
}) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="gd-btn" autoFocus onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="gd-btn primary danger"
            onClick={() => {
              onClose();
              onConfirm();
            }}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="gd-confirm-text">{message}</p>
    </Modal>
  );
}

export function FindDialog({ readOnly, onClose, find, replace, replaceAll }) {
  const [query, setQuery] = useState("");
  const [text, setText] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [all, setAll] = useState(false);
  const [message, setMessage] = useState("");
  const options = { matchCase, all };
  const none = "Nenhum resultado encontrado.";
  const search = () => setMessage(find(query, options) ? "" : none);
  return (
    <Modal
      title={readOnly ? "Localizar" : "Localizar e substituir"}
      onClose={onClose}
      width={460}
      actions={
        <>
          <button
            type="button"
            className="gd-btn"
            disabled={!query}
            onClick={search}
          >
            Localizar
          </button>
          {!readOnly && (
            <>
              <button
                type="button"
                className="gd-btn"
                disabled={!query}
                onClick={() =>
                  setMessage(replace(query, text, options) ? "" : none)
                }
              >
                Substituir
              </button>
              <button
                type="button"
                className="gd-btn primary"
                disabled={!query}
                onClick={() => {
                  const n = replaceAll(query, text, options);
                  setMessage(
                    n
                      ? `${n} ${
                          n === 1 ? "célula alterada" : "células alteradas"
                        }.`
                      : none
                  );
                }}
              >
                Substituir tudo
              </button>
            </>
          )}
        </>
      }
    >
      <label className="gd-field">
        <span>Localizar</span>
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && query) search();
          }}
        />
      </label>
      {!readOnly && (
        <label className="gd-field">
          <span>Substituir por</span>
          <input value={text} onChange={(e) => setText(e.target.value)} />
        </label>
      )}
      <label className="gsh-check">
        <input
          type="checkbox"
          checked={matchCase}
          onChange={(e) => setMatchCase(e.target.checked)}
        />
        Diferenciar maiúsculas de minúsculas
      </label>
      <label className="gsh-check">
        <input
          type="checkbox"
          checked={all}
          onChange={(e) => setAll(e.target.checked)}
        />
        Pesquisar em todas as páginas
      </label>
      <p className="gsh-note" role="status">
        {message}
      </p>
    </Modal>
  );
}

export function LinkDialog({ initial, onClose, apply }) {
  const [url, setUrl] = useState(initial || "");
  const [error, setError] = useState("");
  const submit = () => {
    const link = normalizeLink(url);
    if (!link) {
      setError(
        "Endereço não permitido. Use um site (http ou https) ou um e-mail."
      );
      return;
    }
    apply(link);
    onClose();
  };
  return (
    <Modal
      title="Link"
      onClose={onClose}
      actions={
        <>
          {initial && (
            <button
              type="button"
              className="gd-btn"
              onClick={() => {
                apply(null);
                onClose();
              }}
            >
              Remover
            </button>
          )}
          <button type="button" className="gd-btn primary" onClick={submit}>
            Aplicar
          </button>
        </>
      }
    >
      <label className="gd-field">
        <span>Endereço</span>
        <input
          autoFocus
          value={url}
          placeholder="https://…"
          aria-invalid={Boolean(error)}
          onChange={(e) => {
            setUrl(e.target.value);
            setError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
        />
      </label>
      {error && (
        <p className="gsh-note gsh-note--error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}

export function ShortcutsDialog({ onClose }) {
  return (
    <Modal title="Atalhos do teclado" onClose={onClose} width={560}>
      <div
        className="gsh-shortcuts"
        tabIndex={0}
        role="region"
        aria-label="Lista de atalhos"
      >
        <table className="gd-stats">
          <tbody>
            {SHORTCUTS.map(([action, keys]) => (
              <tr key={action}>
                <td>{action}</td>
                <td>
                  <kbd>{keys}</kbd>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}
