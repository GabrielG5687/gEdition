import React, { useEffect, useMemo, useState } from "react";
import { Alert, Button, Form, Modal, Spinner } from "react-bootstrap";
import {
  COLUMN_TYPES,
  CSV_MAX_BYTES,
  ENCODINGS,
  SEPARATORS,
  convertField,
  convertRows,
  csvProblem,
  csvToPayload,
  decodeCsv,
  detectEncoding,
  detectSeparator,
  parseCsv,
  suggestOptions,
} from "./csvImport.logic.js";
import { displayValue } from "./format.js";
import { colName } from "./model.js";
import "./csvImport.css";

const PREVIEW_ROWS = 50;
const PREVIEW_COLS = 50;
const br = (n) => n.toLocaleString("pt-BR");

/** Os bytes como texto, com o separador e as sugestões para ele. */
function readAs(bytes, encoding, separator = null) {
  const text = decodeCsv(bytes, encoding);
  const sep = separator ?? detectSeparator(text);
  const rows = parseCsv(text, sep);
  return { encoding, sep, rows, options: suggestOptions(rows) };
}

/**
 * Prévia do CSV antes de abrir como planilha. O CSV não é alterado: a planilha
 * é um documento novo. item: { name, read() → bytes }; onCreated recebe o conteúdo.
 */
export default function CsvImportDialog({
  item,
  onCreated,
  onHide,
}) {
  const [bytes, setBytes] = useState(null);
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState(null);

  useEffect(() => {
    let active = true;
    setError(null);
    (async () => {
      try {
        const data = await item.read();
        if (!active) return;
        if (data.length > CSV_MAX_BYTES) {
          setError({
            message: "O arquivo tem mais de 20 MB e não abre como planilha.",
          });
          return;
        }
        setBytes(data);
        setState(readAs(data, detectEncoding(data)));
      } catch (err) {
        if (active)
          setError({
            message:
              err?.message || "Não foi possível ler o arquivo.",
            retry: true,
          });
      }
    })();
    return () => {
      active = false;
    };
  }, [item, attempt]);

  const reread = (encoding, sep) => {
    setCreateError(null);
    setState(readAs(bytes, encoding, sep));
  };
  const change = (patch) => {
    setCreateError(null);
    setState((cur) => ({ ...cur, options: { ...cur.options, ...patch } }));
  };

  const result = useMemo(() => {
    if (!state) return null;
    const { kept, count } = convertRows(state.rows, state.options);
    return { kept, problem: csvProblem(state.rows, count) };
  }, [state]);

  const create = () => {
    setCreating(true);
    try {
      onCreated(csvToPayload(state.rows, state.options, item.name));
    } catch (err) {
      setCreateError(err?.message || "Não foi possível montar a planilha.");
      setCreating(false);
    }
  };

  const options = state?.options;
  const shownCols = options ? options.types.slice(0, PREVIEW_COLS) : [];
  const keptText = (result?.kept || [])
    .map((n, c) => (n ? `coluna ${colName(c)}: ${br(n)}` : null))
    .filter(Boolean);

  return (
    <Modal
      show
      centered
      scrollable
      size="xl"
      backdrop={creating ? "static" : true}
      keyboard={!creating}
      onHide={creating ? undefined : onHide}
    >
      <Modal.Header closeButton={!creating} closeLabel="Fechar">
        <Modal.Title as="h2" className="fs-6 fw-bold">
          Abrir “{item.name}” como planilha
        </Modal.Title>
      </Modal.Header>
      <Modal.Body className="small">
        {error && (
          <div role="alert">
            <p>{error.message}</p>
            {error.retry && (
              <Button size="sm" onClick={() => setAttempt((n) => n + 1)}>
                Tentar de novo
              </Button>
            )}
          </div>
        )}
        {!error && !state && (
          <div role="status">
            <Spinner animation="border" size="sm" aria-hidden="true" /> Lendo o
            arquivo…
          </div>
        )}
        {state && (
          <>
            <div className="csv-import__options">
              <Form.Group controlId="csv-separator">
                <Form.Label>Separador</Form.Label>
                <Form.Select
                  size="sm"
                  value={state.sep}
                  disabled={creating}
                  onChange={(e) => reread(state.encoding, e.target.value)}
                >
                  {SEPARATORS.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Form.Select>
              </Form.Group>
              <Form.Group controlId="csv-encoding">
                <Form.Label>Acentos</Form.Label>
                <Form.Select
                  size="sm"
                  value={state.encoding}
                  disabled={creating}
                  onChange={(e) => reread(e.target.value, state.sep)}
                >
                  {ENCODINGS.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Form.Select>
              </Form.Group>
              <Form.Group controlId="csv-decimal">
                <Form.Label>Números</Form.Label>
                <Form.Select
                  size="sm"
                  value={options.decimal}
                  disabled={creating}
                  onChange={(e) => change({ decimal: e.target.value })}
                >
                  <option value=",">1.234,56</option>
                  <option value=".">1,234.56</option>
                </Form.Select>
              </Form.Group>
              <Form.Check
                id="csv-header"
                type="checkbox"
                label="A primeira linha é o título das colunas"
                checked={options.header}
                disabled={creating}
                onChange={(e) => change({ header: e.target.checked })}
              />
            </div>

            <div aria-live="polite">
              {result.problem && (
                <Alert variant="warning" className="mb-2 py-2">
                  {result.problem}
                </Alert>
              )}
            </div>
            <div
              className="csv-import__table"
              role="region"
              aria-label="Prévia da planilha"
              tabIndex={0}
            >
              <table className="table table-sm mb-0">
                <thead>
                  <tr>
                    <td aria-hidden="true" />
                    {shownCols.map((type, c) => (
                      <th key={c} scope="col">
                        <Form.Select
                          size="sm"
                          aria-label={`Tipo da coluna ${colName(c)}`}
                          value={type}
                          disabled={creating}
                          onChange={(e) =>
                            change({
                              types: options.types.map((t, i) =>
                                i === c ? e.target.value : t
                              ),
                            })
                          }
                        >
                          {COLUMN_TYPES.map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </Form.Select>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {state.rows.slice(0, PREVIEW_ROWS).map((row, r) => (
                    <tr key={r}>
                      <th scope="row">{r + 1}</th>
                      {shownCols.map((type, c) => {
                        const title = options.header && r === 0;
                        const cell = convertField(
                          row[c] ?? "",
                          title ? "text" : type,
                          options.decimal
                        );
                        // Número alinhado à direita mostra que foi reconhecido
                        const isNumber = typeof cell?.v === "number";
                        return (
                          <td
                            key={c}
                            className={
                              [title && "fw-bold", isNumber && "text-end"]
                                .filter(Boolean)
                                .join(" ") || undefined
                            }
                          >
                            {cell && isNumber && !cell.fmt
                              ? row[c].trim()
                              : displayValue(cell?.v, cell?.fmt).slice(0, 200)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-body-secondary mt-2 mb-0">
              {br(state.rows.length)}{" "}
              {state.rows.length === 1 ? "linha" : "linhas"} e{" "}
              {br(options.types.length)}{" "}
              {options.types.length === 1 ? "coluna" : "colunas"}.
              {(state.rows.length > PREVIEW_ROWS ||
                options.types.length > PREVIEW_COLS) &&
                ` A prévia mostra até ${PREVIEW_ROWS} linhas e ${PREVIEW_COLS} colunas; todas entram na planilha.`}{" "}
              Números e datas reconhecidos ficam à direita.
            </p>
            <div aria-live="polite">
              {keptText.length > 0 && (
                <p className="mt-2 mb-0">
                  Valores que não servem para o tipo escolhido e continuam como
                  texto: {keptText.slice(0, 5).join("; ")}
                  {keptText.length > 5 && ` e mais ${keptText.length - 5}`}.
                </p>
              )}
            </div>
          </>
        )}
        {createError && (
          <Alert variant="danger" className="mt-2 mb-0 py-2">
            {createError}
          </Alert>
        )}
      </Modal.Body>
      <Modal.Footer className="justify-content-between">
        <span className="small text-body-secondary">
          Cria uma planilha nova. O arquivo original não muda.
        </span>
        <div className="d-flex gap-2">
          <Button
            size="sm"
            variant="outline-secondary"
            disabled={creating}
            onClick={onHide}
          >
            Cancelar
          </Button>
          <Button
            size="sm"
            disabled={creating || !state || Boolean(result?.problem)}
            onClick={create}
          >
            {creating ? "Criando…" : "Criar planilha"}
          </Button>
        </div>
      </Modal.Footer>
    </Modal>
  );
}
