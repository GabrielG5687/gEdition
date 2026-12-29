import React from "react";
import { Button, Modal } from "react-bootstrap";

const TEXTS = {
  sheets: { program: "Excel", another: "outra planilha" },
  slides: { program: "PowerPoint", another: "outra apresentação" },
};

/** Antes do primeiro salvamento num arquivo do Office: o que o editor não consegue manter nele. */
export default function LossModal({ config, losses, onCopy, onSave, onHide }) {
  const { program, another } = TEXTS[config.kind];
  return (
    <Modal show centered onHide={onHide}>
      <Modal.Header closeButton closeLabel="Fechar">
        <Modal.Title as="h2" className="fs-6 fw-bold">
          Parte deste arquivo do {program} será perdida
        </Modal.Title>
      </Modal.Header>
      <Modal.Body className="small">
        <p>
          O {config.product} não mantém estes recursos. Se você salvar neste
          arquivo, eles saem do arquivo:
        </p>
        <ul className="mb-3">
          {losses.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
        <p className="mb-0">
          “Salvar como cópia” grava {another} e não mexe neste arquivo. Se salvar
          nele, o conteúdo anterior é substituído e não dá para voltar atrás.
        </p>
      </Modal.Body>
      <Modal.Footer>
        <Button variant="outline-secondary" onClick={onHide}>
          Cancelar
        </Button>
        <Button variant="outline-danger" onClick={onSave}>
          Salvar mesmo assim
        </Button>
        <Button variant="primary" autoFocus onClick={onCopy}>
          Salvar como cópia
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
