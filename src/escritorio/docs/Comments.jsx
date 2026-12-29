import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Check,
  MoreVertical,
  MessageSquarePlus,
  X,
  RotateCcw,
} from "lucide-react";
import { commentAnchors } from "./extensions.js";
import useOutsidePress from "./useOutsidePress.js";

// Comentário: { id, author, authorId?, createdAt, text, resolved, draft?, quote, replies: [{ id, author, authorId?, createdAt, text }] }
// gEdition: authorId é o id do usuário logado; o nome fica só para exibição.

// Autor do comentário: compara pelo id do usuário quando existir (nome pode repetir).
const isOwnEntry = (entry, me) =>
  entry.authorId != null && me?.id != null
    ? String(entry.authorId) === String(me.id)
    : entry.author === me?.name;

export const newCommentId = () =>
  `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const COLORS = [
  "#1a73e8",
  "#d93025",
  "#188038",
  "#e37400",
  "#9334e6",
  "#007b83",
  "#c5221f",
  "#3f51b5",
];
const colorFor = (name = "") =>
  COLORS[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % COLORS.length];

export function formatWhen(ts) {
  const d = new Date(ts);
  const now = new Date();
  const time = d.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
  if (d.toDateString() === now.toDateString()) return `${time} Hoje`;
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `${time} Ontem`;
  return `${time} ${d.toLocaleDateString("pt-BR", {
    day: "numeric",
    month: "short",
    year: d.getFullYear() === now.getFullYear() ? undefined : "numeric",
  })}`;
}

function Avatar({ name }) {
  return (
    <span className="gd-avatar" style={{ background: colorFor(name) }}>
      {(name || "?").trim().charAt(0).toUpperCase()}
    </span>
  );
}

// Caixa de texto que cresce com o conteúdo; Ctrl+Enter envia, Esc cancela.
function Composer({
  initial = "",
  placeholder,
  submitLabel,
  onSubmit,
  onCancel,
  autoFocus,
  showButtonsAlways,
}) {
  const [text, setText] = useState(initial);
  const [focused, setFocused] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!autoFocus) return undefined;
    // Depois do próximo quadro, para vencer um foco pendente do editor.
    const t = setTimeout(() => ref.current?.focus(), 30);
    return () => clearTimeout(t);
  }, [autoFocus]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    }
  }, [text]);
  const submit = () => {
    if (text.trim()) {
      onSubmit(text.trim());
      setText("");
    }
  };
  const show = showButtonsAlways || focused || text;
  return (
    <div className="gd-composer" onClick={(e) => e.stopPropagation()}>
      <textarea
        ref={ref}
        rows={1}
        value={text}
        placeholder={placeholder}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            submit();
          }
          if (e.key === "Escape") {
            e.preventDefault();
            setText("");
            onCancel?.();
          }
        }}
      />
      {show && (
        <div className="gd-composer-actions">
          <button
            className="gd-btn small"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setText("");
              onCancel?.();
            }}
          >
            Cancelar
          </button>
          <button
            className="gd-btn small primary"
            onMouseDown={(e) => e.preventDefault()}
            onClick={submit}
            disabled={!text.trim()}
          >
            {submitLabel}
          </button>
        </div>
      )}
    </div>
  );
}

function MoreMenu({ items }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useOutsidePress(ref, open, () => setOpen(false));
  return (
    <div className="gd-more" ref={ref}>
      <button
        className="gd-icon-btn sm"
        title="Mais opções"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(!open);
        }}
      >
        <MoreVertical size={16} />
      </button>
      {open && (
        <div className="gd-menu gd-more-menu">
          {items.map((it) => (
            <div
              key={it.label}
              className="gd-menu-item"
              role="menuitem"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                e.stopPropagation();
                e.currentTarget.click();
              }}
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
                it.onClick();
              }}
            >
              <span className="gd-menu-label">{it.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Entry({
  entry,
  isAuthor,
  onEdit,
  onDelete,
  extraActions,
  deleteLabel,
}) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="gd-comment-entry">
      <div className="gd-comment-head">
        <Avatar name={entry.author} />
        <div className="gd-comment-meta">
          <strong>{entry.author}</strong>
          <span>
            {formatWhen(entry.createdAt)}
            {entry.editedAt ? " (editado)" : ""}
          </span>
        </div>
        {extraActions}
        {isAuthor && (
          <MoreMenu
            items={[
              { label: "Editar", onClick: () => setEditing(true) },
              { label: deleteLabel, onClick: onDelete },
            ]}
          />
        )}
      </div>
      {editing ? (
        <Composer
          initial={entry.text}
          submitLabel="Salvar"
          autoFocus
          showButtonsAlways
          onSubmit={(t) => {
            onEdit(t);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <div className="gd-comment-text">{entry.text}</div>
      )}
    </div>
  );
}

export function CommentCard({
  comment,
  active,
  me,
  readOnly,
  onActivate,
  actions,
  cardRef,
  style,
}) {
  const isDraft = comment.draft;
  const author = me?.name;
  return (
    <div
      ref={cardRef}
      className={`gd-comment-card${active ? " active" : ""}${
        comment.resolved ? " resolved" : ""
      }`}
      style={style}
      onClick={() => onActivate(comment.id)}
    >
      {isDraft ? (
        <>
          <div className="gd-comment-head">
            <Avatar name={author} />
            <div className="gd-comment-meta">
              <strong>{author}</strong>
            </div>
          </div>
          <Composer
            placeholder="Escreva um comentário"
            submitLabel="Comentar"
            autoFocus
            showButtonsAlways
            onSubmit={(t) => actions.submitDraft(comment.id, t)}
            onCancel={() => actions.cancelDraft(comment.id)}
          />
        </>
      ) : (
        <>
          {comment.resolved && (
            <div className="gd-comment-resolved-tag">Resolvido</div>
          )}
          <Entry
            entry={comment}
            isAuthor={!readOnly && isOwnEntry(comment, me)}
            deleteLabel="Excluir"
            onEdit={(t) => actions.edit(comment.id, t)}
            onDelete={() => actions.remove(comment.id)}
            extraActions={
              readOnly ? null : comment.resolved ? (
                <button
                  className="gd-icon-btn sm"
                  title="Reabrir"
                  onClick={(e) => {
                    e.stopPropagation();
                    actions.resolve(comment.id, false);
                  }}
                >
                  <RotateCcw size={16} />
                </button>
              ) : (
                <button
                  className="gd-icon-btn sm accent"
                  title="Marcar como resolvido e ocultar a discussão"
                  onClick={(e) => {
                    e.stopPropagation();
                    actions.resolve(comment.id, true);
                  }}
                >
                  <Check size={18} />
                </button>
              )
            }
          />
          {comment.replies.map((r) => (
            <Entry
              key={r.id}
              entry={r}
              isAuthor={!readOnly && isOwnEntry(r, me)}
              deleteLabel="Excluir resposta"
              onEdit={(t) => actions.editReply(comment.id, r.id, t)}
              onDelete={() => actions.removeReply(comment.id, r.id)}
            />
          ))}
          {active && !comment.resolved && !readOnly && (
            <Composer
              placeholder="Responder"
              submitLabel="Responder"
              onSubmit={(t) => actions.reply(comment.id, t)}
            />
          )}
        </>
      )}
    </div>
  );
}

// Coluna de comentários à direita da página. Cada cartão fica na altura do texto comentado;
// quando se sobrepõem, são empurrados (o ativo fica exatamente alinhado, os outros se ajustam).
export function CommentsColumn({
  editor,
  comments,
  activeId,
  setActiveId,
  me,
  readOnly,
  actions,
  tick,
  showResolved,
}) {
  const colRef = useRef(null);
  const cardRefs = useRef({});
  const [tops, setTops] = useState({});

  const anchors = commentAnchors(editor.state.doc);
  const visible = comments
    .filter((c) => anchors[c.id] && (!c.resolved || showResolved))
    .sort((a, b) => anchors[a.id].from - anchors[b.id].from);

  useLayoutEffect(() => {
    const col = colRef.current;
    if (!col) return;
    const base = col.getBoundingClientRect().top;
    const GAP = 8;
    const desired = visible.map((c) => {
      try {
        return editor.view.coordsAtPos(anchors[c.id].from).top - base;
      } catch {
        return 0;
      }
    });
    const heights = visible.map(
      (c) => cardRefs.current[c.id]?.offsetHeight || 80
    );
    const next = new Array(visible.length);
    let ai = visible.findIndex((c) => c.id === activeId);
    if (ai < 0) ai = 0;
    if (visible.length) next[ai] = Math.max(0, desired[ai]);
    for (let i = ai + 1; i < visible.length; i++)
      next[i] = Math.max(desired[i], next[i - 1] + heights[i - 1] + GAP);
    for (let i = ai - 1; i >= 0; i--)
      next[i] = Math.min(desired[i], next[i + 1] - heights[i] - GAP);
    // Se empurrou algum cartão para cima do topo, desce todos.
    const shift = visible.length ? Math.min(0, next[0]) : 0;
    const map = {};
    visible.forEach((c, i) => {
      map[c.id] = Math.round(next[i] - shift);
    });
    if (JSON.stringify(map) !== JSON.stringify(tops)) setTops(map);
  });

  if (!visible.length) return null;
  const bottom = Math.max(
    ...visible.map(
      (c) => (tops[c.id] || 0) + (cardRefs.current[c.id]?.offsetHeight || 80)
    )
  );

  return (
    <div
      className="gd-comments"
      ref={colRef}
      style={{ minHeight: bottom + 24 }}
      data-tick={tick}
    >
      {visible.map((c) => (
        <CommentCard
          key={c.id}
          comment={c}
          active={c.id === activeId}
          me={me}
          readOnly={readOnly}
          onActivate={(id) => {
            setActiveId(id);
            const a = anchors[id];
            if (a)
              editor.commands.setTextSelection({ from: a.from, to: a.from });
          }}
          actions={actions}
          cardRef={(el) => {
            cardRefs.current[c.id] = el;
          }}
          style={{ top: tops[c.id] ?? 0 }}
        />
      ))}
    </div>
  );
}

// Botão "+ comentário" que aparece na margem direita da página quando há texto selecionado.
export function AddCommentFloat({ editor, wrapRef, onAdd }) {
  const { from, empty } = editor.state.selection;
  const [top, setTop] = useState(null);
  useLayoutEffect(() => {
    if (empty || !wrapRef.current || !editor.isEditable) {
      setTop(null);
      return;
    }
    try {
      const t =
        editor.view.coordsAtPos(from).top -
        wrapRef.current.getBoundingClientRect().top;
      setTop(Math.round(t));
    } catch {
      setTop(null);
    }
  });
  if (top == null) return null;
  return (
    <button
      className="gd-add-comment-float"
      style={{ top }}
      title="Adicionar comentário (Ctrl+Alt+M)"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onAdd}
    >
      <MessageSquarePlus size={18} />
    </button>
  );
}

// Histórico de comentários (abertos e resolvidos), como o painel do ícone de comentários no topo.
// places: { [id]: { from } } quando o comentário não está num texto (células do Planilhas).
export function CommentsHistory({
  comments,
  editor,
  places,
  onClose,
  onOpen,
  actions,
  readOnly,
}) {
  const [filter, setFilter] = useState("all");
  const anchors = places || commentAnchors(editor.state.doc);
  const list = comments
    .filter((c) => !c.draft)
    .filter((c) =>
      filter === "open"
        ? !c.resolved
        : filter === "resolved"
        ? c.resolved
        : true
    )
    .sort(
      (a, b) => (anchors[a.id]?.from ?? 1e9) - (anchors[b.id]?.from ?? 1e9)
    );
  return (
    <aside className="gd-history">
      <div className="gd-dialog-head">
        <strong>Comentários</strong>
        <button className="gd-icon-btn" onClick={onClose} title="Fechar">
          <X size={18} />
        </button>
      </div>
      <div className="gd-history-filter">
        {[
          ["all", "Todos"],
          ["open", "Abertos"],
          ["resolved", "Resolvidos"],
        ].map(([k, l]) => (
          <button
            key={k}
            className={filter === k ? "active" : ""}
            onClick={() => setFilter(k)}
          >
            {l}
          </button>
        ))}
      </div>
      {list.length === 0 && (
        <p className="gd-outline-empty">
          Nenhum comentário
          {filter === "resolved"
            ? " resolvido"
            : filter === "open"
            ? " aberto"
            : ""}
          .
        </p>
      )}
      {list.map((c) => (
        <div
          key={c.id}
          className="gd-history-item"
          role="button"
          tabIndex={0}
          onClick={() => anchors[c.id] && onOpen(c.id)}
          onKeyDown={(e) => {
            if (e.target !== e.currentTarget || e.key !== "Enter") return;
            e.preventDefault();
            if (anchors[c.id]) onOpen(c.id);
          }}
        >
          <div className="gd-comment-head">
            <Avatar name={c.author} />
            <div className="gd-comment-meta">
              <strong>{c.author}</strong>
              <span>{formatWhen(c.createdAt)}</span>
            </div>
            {c.resolved && !readOnly && (
              <button
                className="gd-icon-btn sm"
                title="Reabrir"
                onClick={(e) => {
                  e.stopPropagation();
                  actions.resolve(c.id, false);
                }}
              >
                <RotateCcw size={16} />
              </button>
            )}
          </div>
          {c.quote && (
            <div className={`gd-history-quote${anchors[c.id] ? "" : " gone"}`}>
              {anchors[c.id] ? c.quote : `${c.quote} (texto excluído)`}
            </div>
          )}
          <div className="gd-comment-text">{c.text}</div>
          {c.replies.length > 0 && (
            <div className="gd-comment-replies-count">
              {c.replies.length}{" "}
              {c.replies.length === 1 ? "resposta" : "respostas"}
            </div>
          )}
          {c.resolved && (
            <div className="gd-comment-resolved-tag">Resolvido</div>
          )}
        </div>
      ))}
    </aside>
  );
}
