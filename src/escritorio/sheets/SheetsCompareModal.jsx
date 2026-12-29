import React, { useEffect, useState } from "react";
import { Button, Modal, Spinner } from "react-bootstrap";
import { compareBooks } from "./sheetsCompare.logic.js";
import { openSheets } from "./sheetsDocument.logic.js";

/** Conflito de versão: mostra o que muda entre a minha planilha e a que está no arquivo. */
export default function SheetsCompareModal({ readBoth, savedByName, onHide }) {
  const [diff, setDiff] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setError(null);
    readBoth()
      .then((both) => {
        if (!active) return;
        if (!both) onHide();
        else
          setDiff(
            compareBooks(
              openSheets(both.mine).book,
              openSheets(both.current).book
            )
          );
      })
      .catch(() => {
        if (active) setError("Não foi possível ler a versão que está no arquivo.");
      });
    return () => {
      active = false;
    };
    // Só ao abrir e em "Tentar de novo"
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const other = savedByName ? `Versão atual (${savedByName})` : "Versão atual";
  const equal = diff && !diff.total && !diff.formatOnly && !diff.notes.length;

  return (
    <Modal show centered scrollable size="lg" onHide={onHide}>
      <Modal.Header closeButton closeLabel="Fechar">
        <Modal.Title as="h2" className="fs-6 fw-bold">
          Comparar versões
        </Modal.Title>
      </Modal.Header>
      <Modal.Body className="small">
        {error && (
          <div role="alert">
            <p>{error}</p>
            <Button size="sm" onClick={() => setAttempt((n) => n + 1)}>
              Tentar de novo
            </Button>
          </div>
        )}
        {!error && !diff && (
          <div role="status">
            <Spinner animation="border" size="sm" aria-hidden="true" />{" "}
            Comparando…
          </div>
        )}
        {equal && <p className="mb-0">As duas versões são iguais.</p>}
        {diff && !equal && (
          <>
            <p>
              {diff.total === 1
                ? "1 célula com conteúdo diferente."
                : `${diff.total} células com conteúdo diferente.`}
              {diff.formatOnly > 0 &&
                ` ${diff.formatOnly} só com formatação diferente.`}
            </p>
            {diff.notes.length > 0 && (
              <ul>
                {diff.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            )}
            {diff.cells.length > 0 && (
              <div className="table-responsive">
                <table className="table table-sm align-middle">
                  <thead>
                    <tr>
                      <th scope="col">Página</th>
                      <th scope="col">Célula</th>
                      <th scope="col">Sua versão</th>
                      <th scope="col">{other}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {diff.cells.map((cell) => (
                      <tr key={`${cell.sheetId}:${cell.addr}`}>
                        <td>{cell.sheet}</td>
                        <th scope="row">{cell.addr}</th>
                        <td className="text-break">
                          {cell.mine || <em>vazia</em>}
                        </td>
                        <td className="text-break">
                          {cell.current || <em>vazia</em>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {diff.total > diff.cells.length && (
              <p className="mb-0">
                Mostrando as primeiras {diff.cells.length} de {diff.total}.
              </p>
            )}
          </>
        )}
      </Modal.Body>
      <Modal.Footer>
        <Button variant="secondary" onClick={onHide}>
          Voltar
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
