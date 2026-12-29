import React, { useEffect, useMemo, useRef, useState } from "react";
import { X, ChevronUp, ChevronDown } from "lucide-react";
import { findMatches, searchKey } from "./extensions.js";

export default function FindReplace({ editor, onClose, initialQuery = "" }) {
  const [query, setQuery] = useState(initialQuery);
  const [replacement, setReplacement] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [current, setCurrent] = useState(0);
  const [version, setVersion] = useState(0);
  const inputRef = useRef(null);

  // Recalcula quando o documento muda (ex.: depois de substituir).
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    editor.on("update", bump);
    return () => editor.off("update", bump);
  }, [editor]);

  const matches = useMemo(
    () => findMatches(editor.state.doc, query, matchCase),
    [editor, query, matchCase, version]
  );
  const idx = matches.length ? Math.min(current, matches.length - 1) : -1;

  useEffect(() => {
    editor.view.dispatch(
      editor.state.tr.setMeta(searchKey, { matches, current: idx })
    );
    if (idx >= 0) {
      const dom = editor.view.domAtPos(matches[idx].from).node;
      (dom.nodeType === 3 ? dom.parentElement : dom)?.scrollIntoView({
        block: "center",
        behavior: "smooth",
      });
    }
  }, [matches, idx, editor]);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
    return () => {
      if (!editor.isDestroyed)
        editor.view.dispatch(
          editor.state.tr.setMeta(searchKey, { matches: [], current: -1 })
        );
    };
  }, [editor]);

  const go = (d) =>
    matches.length && setCurrent((idx + d + matches.length) % matches.length);

  const replaceOne = () => {
    if (idx < 0) return;
    const { from, to } = matches[idx];
    editor.chain().insertContentAt({ from, to }, replacement).run();
  };
  const replaceAll = () => {
    if (!matches.length) return;
    const tr = editor.state.tr;
    [...matches].reverse().forEach(({ from, to }) => {
      if (replacement) tr.insertText(replacement, from, to);
      else tr.delete(from, to);
    });
    editor.view.dispatch(tr);
  };

  return (
    <div
      className="gd-dialog gd-find"
      role="dialog"
      aria-label="Localizar e substituir"
    >
      <div className="gd-dialog-head">
        <strong>Localizar e substituir</strong>
        <button className="gd-icon-btn" onClick={onClose} title="Fechar (Esc)">
          <X size={18} />
        </button>
      </div>
      <label className="gd-field">
        <span>Localizar</span>
        <div className="gd-find-row">
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCurrent(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                go(e.shiftKey ? -1 : 1);
              }
              if (e.key === "Escape") onClose();
            }}
          />
          <span className="gd-find-count">
            {query ? `${idx + 1} de ${matches.length}` : ""}
          </span>
          <button
            className="gd-icon-btn"
            onClick={() => go(-1)}
            title="Anterior"
          >
            <ChevronUp size={18} />
          </button>
          <button className="gd-icon-btn" onClick={() => go(1)} title="Próximo">
            <ChevronDown size={18} />
          </button>
        </div>
      </label>
      <label className="gd-field">
        <span>Substituir por</span>
        <input
          value={replacement}
          onChange={(e) => setReplacement(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
          }}
        />
      </label>
      <label className="gd-check">
        <input
          type="checkbox"
          checked={matchCase}
          onChange={(e) => setMatchCase(e.target.checked)}
        />{" "}
        Diferenciar maiúsculas e minúsculas
      </label>
      <div className="gd-dialog-actions">
        <button className="gd-btn" onClick={replaceOne} disabled={idx < 0}>
          Substituir
        </button>
        <button
          className="gd-btn"
          onClick={replaceAll}
          disabled={!matches.length}
        >
          Substituir tudo
        </button>
        <button className="gd-btn primary" onClick={onClose}>
          Concluído
        </button>
      </div>
    </div>
  );
}
