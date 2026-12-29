import React, { useEffect, useRef, useState } from "react";
import { MessageSquareText, StickyNote } from "lucide-react";
import { CommentCard, formatWhen } from "../docs/Comments.jsx";
import SheetsFloat from "./SheetsFloat.jsx";
import { LIMITS } from "./sheetsSchema.logic.js";

const none = () => {};

/** Escrever ou ler a nota de uma célula. Clicar fora guarda; Esc desiste. */
export function NoteWindow({
  box,
  container,
  cell,
  text: saved,
  readOnly,
  onSave,
  onClose,
}) {
  const [text, setText] = useState(saved);
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const save = (value, refocus) => {
    if (!readOnly && value !== saved) onSave(value);
    onClose(refocus);
  };
  return (
    <SheetsFloat
      box={box}
      container={container}
      label={`Nota da célula ${cell}`}
      className="gsh-note"
      onClose={(refocus) => (refocus ? onClose(true) : save(text, false))}
    >
      <label className="gsh-mark-title" htmlFor="gsh-note-text">
        <StickyNote size={14} aria-hidden="true" /> Nota em {cell}
      </label>
      <textarea
        ref={ref}
        id="gsh-note-text"
        rows={5}
        maxLength={LIMITS.mark}
        readOnly={readOnly}
        placeholder="Escreva uma nota"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey)) return;
          e.preventDefault();
          save(text, true);
        }}
      />
      {!readOnly && (
        <div className="gsh-float-foot">
          <button
            type="button"
            className="gd-btn small"
            disabled={!saved}
            onClick={() => save("", true)}
          >
            Excluir
          </button>
          <span className="gsh-foot-group">
            <button
              type="button"
              className="gd-btn small"
              onClick={() => onClose(true)}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="gd-btn small primary"
              onClick={() => save(text, true)}
            >
              Salvar
            </button>
          </span>
        </div>
      )}
    </SheetsFloat>
  );
}

const hasText = (el) =>
  [...el.querySelectorAll("textarea")].some((field) => field.value.trim());

/** Conversas de uma célula, com os cartões do Documentos. Sem nenhuma, começa uma. */
export function CommentWindow({
  box,
  container,
  cell,
  threads,
  me,
  readOnly,
  actions,
  onClose,
}) {
  const ref = useRef(null);
  useEffect(() => {
    // O campo do comentário novo se foca sozinho; aqui, o "Responder"
    const field = ref.current?.querySelector("textarea, button");
    field?.focus({ preventScroll: true });
  }, []);
  const list = threads.length ? threads : [{ id: "novo", draft: true }];
  return (
    <SheetsFloat
      box={box}
      container={container}
      label={`Comentários da célula ${cell}`}
      className="gsh-comments"
      keep={hasText}
      onClose={onClose}
    >
      <div className="gsh-mark-title">
        <MessageSquareText size={14} aria-hidden="true" /> Comentário em {cell}
      </div>
      <div ref={ref} className="gsh-comments-list">
        {list.map((thread) => (
          <CommentCard
            key={thread.id}
            comment={thread}
            active
            me={me}
            readOnly={readOnly}
            onActivate={none}
            actions={actions}
          />
        ))}
      </div>
    </SheetsFloat>
  );
}

/** Aparece ao passar o mouse numa célula marcada. onOpen(tipo) abre para escrever. */
export function MarkHover({
  box,
  container,
  note,
  threads,
  onOpen,
  onStay,
  onLeave,
  onClose,
}) {
  return (
    <SheetsFloat
      box={box}
      container={container}
      role="tooltip"
      label="Nota e comentários da célula"
      className="gsh-hover"
      onPointerEnter={onStay}
      onPointerLeave={onLeave}
      onClose={onClose}
    >
      {note && (
        <button
          type="button"
          tabIndex={-1}
          className="gsh-hover-item note"
          onClick={() => onOpen("note")}
        >
          {note.text}
        </button>
      )}
      {threads.map((t) => (
        <button
          key={t.id}
          type="button"
          tabIndex={-1}
          className="gsh-hover-item"
          onClick={() => onOpen("comment")}
        >
          <strong>{t.author}</strong> <small>{formatWhen(t.createdAt)}</small>
          <span>{t.text}</span>
          {t.replies.length > 0 && (
            <small>
              {t.replies.length}{" "}
              {t.replies.length === 1 ? "resposta" : "respostas"}
            </small>
          )}
        </button>
      ))}
    </SheetsFloat>
  );
}
