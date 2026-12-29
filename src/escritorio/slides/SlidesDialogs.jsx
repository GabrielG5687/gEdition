import React, { useRef, useState } from "react";
import { appNotify } from "../desktop/notify.js";
import Modal from "../docs/Modal.jsx";
import { PALETTE } from "../docs/Toolbar.jsx";
import { cleanImageUrl, prepareImage } from "../docs/imageFile.js";
import { SLIDE_SIZES, themeOf, uid } from "./model.js";
import { LIMITS } from "./slidesDocument.logic.js";
import { isSafeLink } from "./slidesText.logic.js";

export function ImageUrlDialog({ onClose, onInsert }) {
  const [value, setValue] = useState("");
  const url = cleanImageUrl(value);
  const submit = () => {
    if (!url) return;
    onClose();
    onInsert(url);
  };
  return (
    <Modal
      title="Inserir imagem por URL"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="gd-btn" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="gd-btn primary"
            disabled={!url}
            onClick={submit}
          >
            Inserir
          </button>
        </>
      }
    >
      <label className="gd-field">
        <span>Endereço da imagem</span>
        <input
          autoFocus
          type="url"
          value={value}
          placeholder="https://"
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
        />
      </label>
    </Modal>
  );
}

/** "exemplo.com" vira https; só http, https e mailto são aceitos. */
export function cleanLink(value) {
  const text = value.trim();
  if (!text) return "";
  const url = /^[a-z][a-z\d+.-]*:/i.test(text)
    ? text
    : text.includes("@") && !text.includes("/")
    ? `mailto:${text}`
    : `https://${text}`;
  return isSafeLink(url) ? url : null;
}

export function LinkDialog({ editor, onClose }) {
  const [value, setValue] = useState(editor.getAttributes("link").href || "");
  const href = cleanLink(value);
  const submit = () => {
    if (href == null) return;
    const chain = editor.chain().focus();
    if (!href) chain.extendMarkRange("link").unsetLink().run();
    else if (editor.state.selection.empty && !editor.isActive("link"))
      chain
        .insertContent({
          type: "text",
          text: value.trim(),
          marks: [{ type: "link", attrs: { href } }],
        })
        .run();
    else chain.extendMarkRange("link").setLink({ href }).run();
    onClose();
  };
  return (
    <Modal
      title="Link"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="gd-btn" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="gd-btn primary"
            disabled={href == null}
            onClick={submit}
          >
            {value.trim() ? "Aplicar" : "Remover link"}
          </button>
        </>
      }
    >
      <label className="gd-field">
        <span>Endereço</span>
        <input
          autoFocus
          value={value}
          placeholder="https://"
          aria-invalid={href == null}
          aria-describedby="gs-link-help"
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
        />
        <small id="gs-link-help">
          {href == null
            ? "Este endereço não pode ser usado. São aceitos sites e e-mails."
            : "Site ou e-mail. Deixe vazio para remover o link."}
        </small>
      </label>
    </Modal>
  );
}

export function BackgroundDialog({ slide, deck, urlOf, onClose, onApply }) {
  const [bg, setBg] = useState(slide.bg);
  const [image, setImage] = useState(
    slide.bgMedia
      ? { id: slide.bgMedia, url: urlOf(deck.media, slide.bgMedia) }
      : null
  );
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const themeBg = themeOf(deck.theme).bg;
  const pick = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const data = await prepareImage(file);
      setImage({ id: uid("m"), url: data, data });
    } catch (err) {
      appNotify.warning("Não foi possível usar esta imagem", err.message);
    } finally {
      setBusy(false);
    }
  };
  const send = (props, slideIds, media) => {
    onApply({ type: "slideProps", slideIds, props, media });
    onClose();
  };
  const apply = (slideIds) =>
    send(
      { bg, bgMedia: image?.id ?? null },
      slideIds,
      image?.data ? { [image.id]: image.data } : undefined
    );
  return (
    <Modal
      title="Plano de fundo"
      onClose={onClose}
      width={460}
      actions={
        <>
          <button
            type="button"
            className="gd-btn"
            onClick={() => send({ bg: null, bgMedia: null }, [slide.id])}
          >
            Usar o do tema
          </button>
          <button
            type="button"
            className="gd-btn"
            disabled={busy}
            onClick={() => apply("all")}
          >
            Aplicar a todos
          </button>
          <button
            type="button"
            className="gd-btn primary"
            disabled={busy}
            onClick={() => apply([slide.id])}
          >
            Aplicar
          </button>
        </>
      }
    >
      <div
        className="gs-bg-preview"
        style={{
          backgroundColor: bg || themeBg,
          backgroundImage: image ? `url("${image.url}")` : undefined,
          aspectRatio: `${deck.size.w} / ${deck.size.h}`,
        }}
      />
      <div className="gs-bg-colors" role="group" aria-label="Cor">
        {PALETTE.map((row, i) => (
          <div key={i} className="gd-palette-row">
            {row.map((c) => (
              <button
                key={c}
                type="button"
                className="gd-swatch"
                aria-label={`Cor ${c}`}
                aria-pressed={bg === c}
                title={c}
                style={{ background: c }}
                onClick={() => setBg(c)}
              />
            ))}
          </div>
        ))}
        <label className="gd-palette-custom">
          Personalizada{" "}
          <input
            type="color"
            value={/^#[0-9a-f]{6}$/i.test(bg || "") ? bg : themeBg}
            onChange={(e) => setBg(e.target.value)}
          />
        </label>
      </div>
      <div className="gs-row">
        <button
          type="button"
          className="gd-btn small"
          disabled={busy}
          onClick={() => fileRef.current.click()}
        >
          {busy ? "Preparando…" : "Escolher imagem"}
        </button>
        {image && (
          <button
            type="button"
            className="gd-btn small"
            onClick={() => setImage(null)}
          >
            Remover imagem
          </button>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
    </Modal>
  );
}

const PX_PER_CM = 96 / 2.54;
export function PageSetupDialog({ size, onClose, onApply }) {
  const known = SLIDE_SIZES.find((s) => s.w === size.w && s.h === size.h);
  const [id, setId] = useState(known?.id || "custom");
  const [custom, setCustom] = useState({
    w: String(Math.round((size.w / PX_PER_CM) * 100) / 100),
    h: String(Math.round((size.h / PX_PER_CM) * 100) / 100),
  });
  const chosen =
    id === "custom"
      ? {
          w: Math.round(custom.w * PX_PER_CM),
          h: Math.round(custom.h * PX_PER_CM),
        }
      : SLIDE_SIZES.find((s) => s.id === id);
  const { min, max } = LIMITS.size;
  const ok = [chosen.w, chosen.h].every((n) => n >= min && n <= max);
  return (
    <Modal
      title="Configuração da página"
      onClose={onClose}
      actions={
        <>
          <button type="button" className="gd-btn" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="gd-btn primary"
            disabled={!ok}
            onClick={() => {
              onApply({ type: "size", size: { w: chosen.w, h: chosen.h } });
              onClose();
            }}
          >
            Aplicar
          </button>
        </>
      }
    >
      <label className="gd-field">
        <span>Tamanho do slide</span>
        <select autoFocus value={id} onChange={(e) => setId(e.target.value)}>
          {SLIDE_SIZES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
          <option value="custom">Personalizado</option>
        </select>
      </label>
      {id === "custom" && (
        <div className="gs-grid2">
          {[
            ["w", "Largura (cm)"],
            ["h", "Altura (cm)"],
          ].map(([k, label]) => (
            <label key={k} className="gd-field">
              <span>{label}</span>
              <input
                type="number"
                step="0.1"
                min="2.54"
                max="142"
                value={custom[k]}
                onChange={(e) => setCustom({ ...custom, [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
      )}
      <p className="gs-note">
        {ok
          ? "Os objetos acompanham o novo tamanho, na mesma proporção."
          : "Use medidas de 2,54 a 142 cm."}
      </p>
    </Modal>
  );
}

const SHORTCUTS = [
  ["Apresentar do início / deste slide", "F5 / Ctrl+Enter"],
  ["Na apresentação: passar, voltar", "Setas, espaço ou clique"],
  ["Na apresentação: tela preta / notas / sair", "B / S / Esc"],
  ["Baixar em PDF, pela impressão", "Ctrl+P"],
  ["Novo slide", "Ctrl+M"],
  ["Slide anterior / seguinte", "Page Up / Page Down"],
  ["Passar pelos objetos do slide", "Tab / Shift+Tab"],
  ["Editar o texto do objeto", "Enter ou clique duplo"],
  ["Sair do texto / desmarcar", "Esc"],
  ["Mover 1 px / 10 px", "Setas / Shift+Setas"],
  ["Menu do objeto ou do slide", "Shift+F10"],
  ["Selecionar tudo", "Ctrl+A"],
  ["Copiar / Recortar / Colar", "Ctrl+C / Ctrl+X / Ctrl+V"],
  ["Duplicar", "Ctrl+D"],
  ["Excluir", "Delete"],
  ["Desfazer / Refazer", "Ctrl+Z / Ctrl+Y"],
  ["Negrito / Itálico / Sublinhado", "Ctrl+B / Ctrl+I / Ctrl+U"],
  ["Aumentar / diminuir fonte", "Ctrl+Shift+. / Ctrl+Shift+,"],
  ["Trazer para a frente / Enviar para trás", "Ctrl+Shift+↑ / Ctrl+Shift+↓"],
  ["Inserir a forma escolhida no centro do slide", "Enter"],
  ["Proporção fixa, linha reta ou giro de 15 em 15°", "Shift ao arrastar"],
  ["Mover sem as guias", "Alt ao arrastar"],
  ["Salvar", "Ctrl+S"],
];
export function ShortcutsDialog({ onClose }) {
  return (
    <Modal title="Atalhos do teclado" onClose={onClose} width={560}>
      <div className="gs-shortcuts" tabIndex={0} autoFocus>
        <table className="gd-stats">
          <tbody>
            {SHORTCUTS.map(([what, keys]) => (
              <tr key={what}>
                <td>{what}</td>
                <td>
                  <kbd>{keys}</kbd>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}
