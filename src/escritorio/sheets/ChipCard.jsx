import React, { useEffect, useRef, useState } from "react";
import { ExternalLink, RefreshCw, Star } from "lucide-react";
import ChipIcon, { sized } from "./ChipIcon.jsx";
import SheetsFloat from "./SheetsFloat.jsx";
import { currentMoney, moneyText } from "./chipSources.js";
import { RATING_MAX, dayText } from "./sheetsChips.logic.js";

/** O que o cartão mostra. O endereço é montado aqui, sem confiar no link da célula. */
function describe(chip, link) {
  switch (chip.type) {
    case "lugar":
      // Conferido em readLink: só o Google Maps e o Banco Central passam
      return {
        title: chip.text,
        detail: chip.address === chip.text ? "" : chip.address,
        open: [link, "Abrir no Google Maps"],
      };
    case "moeda":
      return {
        title: `1 ${chip.code} = ${moneyText(chip.value)}`,
        detail: `Fechamento de ${dayText(chip.day)} no Banco Central (venda)`,
        open: [link, "Ver no Banco Central"],
      };
    default:
      return { title: chip.text, detail: "" };
  }
}

/** Detalhes do ícone de uma célula, com o que dá para fazer com ele. */
export default function ChipCard({
  box,
  container,
  cell,
  chip,
  link,
  readOnly,
  onRate,
  onUpdate,
  onSwap,
  onRemove,
  onClose,
}) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => {
    const el = ref.current;
    // Nunca em "Remover ícone": um Enter repetido apagaria
    (
      el.querySelector("button[aria-pressed=true]") ||
      el.querySelector(".gsh-stars button:not(:disabled), a") ||
      el
    ).focus({ preventScroll: true });
  }, []);

  const { title, detail: about, open: target } = describe(chip, link);

  const update = async () => {
    setBusy(true);
    setNote("");
    try {
      const next = await currentMoney(chip.code);
      if (!next) setNote("O Banco Central não informou esta moeda.");
      else if (next.link === link) setNote("Esta já é a cotação mais recente.");
      else if (onUpdate(next)) setNote("Cotação atualizada.");
    } catch (err) {
      setNote(
        err?.message || "Não foi possível buscar a cotação agora."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <SheetsFloat
      box={box}
      container={container}
      label={`Ícone da célula ${cell}`}
      className="gsh-chip-card"
      onClose={onClose}
    >
      <div ref={ref} tabIndex={-1} className="gsh-chip-body">
        {chip.type === "classificacao" ? (
          <div className="gsh-stars" role="group" aria-label="Classificação">
            {Array.from({ length: RATING_MAX }, (_, i) => {
              const n = i + 1;
              return (
                <button
                  key={n}
                  type="button"
                  disabled={readOnly}
                  aria-pressed={Math.round(chip.value) === n}
                  aria-label={`${n} de ${RATING_MAX}`}
                  title={`${n} de ${RATING_MAX}`}
                  onClick={() => onRate(n)}
                >
                  <Star
                    style={sized(26)}
                    aria-hidden="true"
                    className={n <= Math.round(chip.value) ? "on" : ""}
                  />
                </button>
              );
            })}
          </div>
        ) : (
          <div className="gsh-chip-head">
            <span className="gsh-chip-face">
              <ChipIcon type={chip.type} name={title} size={22} />
            </span>
            <span className="gsh-chip-about">
              <strong>{title}</strong>
              {about && <small>{about}</small>}
            </span>
          </div>
        )}
        <p className="gsh-float-note" role="status">
          {note}
        </p>
        {(target || chip.type === "moeda") && (
          <div className="gsh-chip-actions">
            {target && (
              <a
                className="gd-btn small"
                href={target[0]}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={14} aria-hidden="true" /> {target[1]}
              </a>
            )}
            {chip.type === "moeda" && !readOnly && (
              <button
                type="button"
                className="gd-btn small"
                aria-disabled={busy}
                onClick={() => !busy && update()}
              >
                <RefreshCw size={14} aria-hidden="true" />{" "}
                {busy ? "Buscando…" : "Atualizar cotação"}
              </button>
            )}
          </div>
        )}
        {!readOnly && (
          <div className="gsh-float-foot">
            <button type="button" className="gd-btn small" onClick={onRemove}>
              Remover ícone
            </button>
            {chip.type === "classificacao" ? (
              <button
                type="button"
                className="gd-btn small"
                disabled={!chip.value}
                onClick={() => onRate(null)}
              >
                Limpar
              </button>
            ) : (
              <button type="button" className="gd-btn small" onClick={onSwap}>
                Trocar
              </button>
            )}
          </div>
        )}
      </div>
    </SheetsFloat>
  );
}
