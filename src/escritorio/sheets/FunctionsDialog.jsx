import React, { useMemo, useState } from "react";
import Modal from "../docs/Modal.jsx";
import { FUNCTION_TOTAL, searchFunctions } from "./functionCatalog.logic.js";

/** Todas as fórmulas que o Planilhas calcula. Sem `onPick` (somente leitura), só consulta. */
export default function FunctionsDialog({ onPick, onClose }) {
  const [query, setQuery] = useState("");
  const groups = useMemo(() => searchFunctions(query), [query]);
  const found = groups.reduce((n, g) => n + g.items.length, 0);
  const Row = onPick ? "button" : "div";
  return (
    <Modal title="Fórmulas disponíveis" onClose={onClose} width={640}>
      <label className="gd-field gsh-fn-search">
        {onPick
          ? "Busque pelo nome ou pelo que precisa fazer e clique para usar na célula"
          : "Busque pelo nome ou pelo que a fórmula faz"}
        <input
          type="search"
          autoFocus
          value={query}
          placeholder="Ex.: soma, procurar, dias entre datas"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            // Um resultado só: Enter já usa
            if (e.key !== "Enter" || !onPick || found !== 1) return;
            e.preventDefault(); // o Enter não pode chegar à célula
            onPick(groups[0].items[0]);
          }}
        />
      </label>
      <p className="gsh-note" role="status">
        {found
          ? `${found} de ${FUNCTION_TOTAL} fórmulas`
          : "Nenhuma fórmula encontrada. Tente outra palavra."}
      </p>
      <div
        className="gsh-fn-list"
        role="region"
        aria-label="Lista de fórmulas"
        tabIndex={onPick ? undefined : 0}
      >
        {groups.map((group) => (
          <section key={group.title} aria-label={group.title}>
            <h3>{group.title}</h3>
            {group.note && <p className="gsh-fn-note">{group.note}</p>}
            {group.items.map((f) => (
              <Row
                key={f.id}
                className="gsh-fn"
                {...(onPick && { type: "button", onClick: () => onPick(f) })}
              >
                <span className="gsh-fn-name">
                  <strong>{f.name}</strong>({f.args})
                </span>
                <span>{f.text}</span>
                <span className="gsh-fn-example">Exemplo: {f.example}</span>
              </Row>
            ))}
          </section>
        ))}
      </div>
    </Modal>
  );
}
