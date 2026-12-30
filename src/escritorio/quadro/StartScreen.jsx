import React, { useRef, useState } from "react";
import { FilePlus2, FolderOpen, Image as ImageIcon, Infinity as NoLimit } from "lucide-react";
import { Templates } from "./QuadroPanels.jsx";
import { FORMATS, UNITS, makePage } from "./pages.logic.js";

const ALL = FORMATS.flatMap((group) => group.items);

/** Folha em miniatura, na proporção do formato. */
function Sheet({ page }) {
  const k = 64 / Math.max(page.w, page.h);
  return <span className="gq-start__sheet" style={{ width: page.w * k, height: page.h * k }} />;
}

function CustomSize({ onCreate }) {
  const [size, setSize] = useState({ w: "1080", h: "1080", unit: "px" });
  const page = makePage(size.w, size.h, size.unit);
  const set = (key) => (e) => setSize({ ...size, [key]: e.target.value });
  return (
    <form
      className="gq-start__custom"
      onSubmit={(e) => {
        e.preventDefault();
        if (page) onCreate(page);
      }}
    >
      <label>Largura <input type="number" min="0" step="any" value={size.w} onChange={set("w")} /></label>
      <label>Altura <input type="number" min="0" step="any" value={size.h} onChange={set("h")} /></label>
      <label>
        Unidade
        <select value={size.unit} onChange={set("unit")}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select>
      </label>
      <button type="submit" className="gq-main-btn" disabled={!page}>Criar</button>
      {!page && <span role="status">Use de 16 a 20.000 px em cada lado.</span>}
    </form>
  );
}

/**
 * Primeira tela de um trabalho novo: um formato com tamanho certo, um quadro sem limite
 * ou direto o editor de foto.
 */
export default function StartScreen({ onPage, onBoard, onOpenPhoto, onBlankPhoto }) {
  const fileRef = useRef(null);
  const [blank, setBlank] = useState(ALL[0].id);
  const [over, setOver] = useState(false);
  return (
    <div
      className="gq gq-start"
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (e.dataTransfer.files[0]) onOpenPhoto(e.dataTransfer.files[0]);
      }}
    >
      <div className="gq-start__inner">
        <h1>O que você vai criar?</h1>
        <div className="gq-start__columns">
          <div>
            {FORMATS.map((group) => (
              <section key={group.label}>
                <h2>{group.label}</h2>
                <div className="gq-start__grid">
                  {group.items.map(({ id, label, size, page }) => (
                    <button key={id} type="button" className="gq-start__card" onClick={() => onPage(page)}>
                      <span className="gq-start__view"><Sheet page={page} /></span>
                      <strong>{label}</strong>
                      <small>{size}</small>
                    </button>
                  ))}
                </div>
              </section>
            ))}
            <section>
              <h2>Outro tamanho</h2>
              <CustomSize onCreate={onPage} />
            </section>
            <section>
              <h2>Quadro sem limite de tamanho</h2>
              <button type="button" className="gq-start__free" onClick={() => onBoard([])}>
                <NoLimit size={20} aria-hidden="true" /> Quadro em branco
              </button>
              <Templates onTemplate={onBoard} />
            </section>
          </div>

          <aside className={`gq-start__photo ${over ? "over" : ""}`} aria-label="Editor de foto">
            <ImageIcon size={32} aria-hidden="true" />
            <h2>Criar ou editar uma imagem</h2>
            <p>Abre direto no editor de foto, com camadas, seleções, pincéis e filtros.</p>
            <button type="button" className="gq-main-btn" onClick={() => fileRef.current.click()}>
              <FolderOpen size={18} aria-hidden="true" /> Abrir uma imagem
            </button>
            <small>ou solte a imagem aqui</small>
            <hr />
            <label>
              Tamanho da imagem nova
              <select value={blank} onChange={(e) => setBlank(e.target.value)}>
                {ALL.map(({ id, label, size }) => <option key={id} value={id}>{label} ({size})</option>)}
              </select>
            </label>
            <button type="button" className="gq-main-btn gq-main-btn--second" onClick={() => onBlankPhoto(ALL.find((f) => f.id === blank).page)}>
              <FilePlus2 size={18} aria-hidden="true" /> Criar imagem em branco
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const [file] = e.target.files;
                e.target.value = "";
                if (file) onOpenPhoto(file);
              }}
            />
          </aside>
        </div>
      </div>
    </div>
  );
}
