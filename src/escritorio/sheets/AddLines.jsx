import React, { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import SheetsFloat from "./SheetsFloat.jsx";

const WORDS = {
  row: { many: "linhas", where: "no fim da página", start: "1000" },
  col: { many: "colunas", where: "à direita", start: "10" },
};

/** "Adicionar [1000] linhas no fim da página". onAdd(quantidade). */
export function AddLinesForm({ dim, focus = false, onAdd, onCancel }) {
  const { many, where, start } = WORDS[dim];
  const [text, setText] = useState(start);
  const ref = useRef(null);
  useEffect(() => {
    if (!focus) return;
    ref.current.focus({ preventScroll: true });
    ref.current.select();
  }, [focus]);
  const count = Number(text);
  const add = () => count > 0 && onAdd(count);
  return (
    <div className="gsh-add-lines">
      <button
        type="button"
        className="gd-btn small"
        aria-label={`Adicionar ${text || 0} ${many} ${where}`}
        disabled={!(count > 0)}
        onClick={add}
      >
        <Plus size={14} aria-hidden="true" /> Adicionar
      </button>
      <input
        ref={ref}
        type="text"
        inputMode="numeric"
        aria-label={`Quantidade de ${many}`}
        value={text}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setText(e.target.value.replace(/\D/g, "").slice(0, 7))}
        onKeyDown={(e) => {
          if (e.key === "Enter") add();
          else if (e.key === "Escape" && onCancel) onCancel();
          else return;
          e.preventDefault();
        }}
      />
      <span>
        {many} {where}
      </span>
    </div>
  );
}

/** A mesma pergunta numa janela, para o botão "+" e o menu Inserir. */
export function AddLinesPop({ box, container, dim, onAdd, onClose }) {
  return (
    <SheetsFloat
      box={box}
      container={container}
      label={`Adicionar ${WORDS[dim].many}`}
      className="gsh-add-pop"
      onClose={onClose}
    >
      <AddLinesForm dim={dim} focus onAdd={onAdd} />
    </SheetsFloat>
  );
}
