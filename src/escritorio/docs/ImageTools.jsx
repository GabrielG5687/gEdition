// Ferramentas da imagem selecionada: barra inferior, edição e origens para trocar a imagem
// (câmera e URL).
import React, { useEffect, useRef, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Camera,
  Check,
  ChevronDown,
  Crop,
  FlipHorizontal2,
  MessageSquarePlus,
  Paintbrush,
  RotateCcw,
  RotateCw,
  SmilePlus,
  Trash2,
  WandSparkles,
} from "lucide-react";
import Modal from "./Modal.jsx";
import {
  FULL_CROP,
  MIN_IMAGE_SIZE,
  NEUTRAL_ADJUST,
  adjustToCss,
  IMAGE_MODES,
  dragCrop,
  imageAlign,
  layoutMode,
  normRotation,
  sizeAfterCrop,
} from "./docsImage.logic.js";
import {
  cleanImageUrl,
  imageFromUrl,
  prepareImage,
  renderEdits,
} from "./imageFile.js";
import useOutsidePress from "./useOutsidePress.js";

// Ícones do ajuste de texto: linhas de texto e a imagem (quadrado) na posição de cada modo.
const MODE_ART = {
  inline: { lines: ["M3 5h18", "M13 14h8", "M3 19h18"], rect: [3, 9, 7, 5] },
  wrap: {
    lines: [
      "M3 5h18",
      "M3 9.7h3",
      "M18 9.7h3",
      "M3 14.3h3",
      "M18 14.3h3",
      "M3 19h18",
    ],
    rect: [9, 9, 6, 6],
  },
  break: { lines: ["M3 5h18", "M3 19h18"], rect: [8.5, 9, 7, 6] },
  behind: {
    lines: ["M3 5h18", "M3 9.7h18", "M3 14.3h18", "M3 19h18"],
    rect: [8, 7.5, 8, 9],
  },
  front: {
    lines: [
      "M3 5h18",
      "M3 9.7h4",
      "M17 9.7h4",
      "M3 14.3h4",
      "M17 14.3h4",
      "M3 19h18",
    ],
    rect: [7, 7.5, 10, 9],
    solid: true,
  },
};
function ModeIcon({ mode, size = 18 }) {
  const { lines, rect, solid } = MODE_ART[mode];
  const [x, y, width, height] = rect;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
    >
      {lines.map((d) => (
        <path key={d} d={d} />
      ))}
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        fill={solid ? "currentColor" : "none"}
      />
    </svg>
  );
}
const MODE_LABELS = {
  inline: "Inline",
  wrap: "Ajustar texto",
  break: "Quebrar texto",
  behind: "Atrás do texto",
  front: "Na frente do texto",
};
const ALIGNS = [
  ["left", "À esquerda", AlignLeft],
  ["center", "Centralizar", AlignCenter],
  ["right", "À direita", AlignRight],
];
export const REACTIONS = [
  ["👍", "Gostei"],
  ["❤️", "Amei"],
  ["👏", "Parabéns"],
  ["🎉", "Comemorar"],
  ["😂", "Engraçado"],
  ["😮", "Surpreso"],
  ["👀", "De olho"],
  ["✅", "Aprovado"],
];

const messageOf = (err, fallback) =>
  err?.response?.data?.error || err?.message || fallback;

/** Barra que aparece embaixo da imagem selecionada. */
export function ImageBar({
  attrs,
  copying,
  onEdit,
  onMode,
  onAlign,
  measure,
  onCopyFormat,
  onComment,
  onReact,
  onRemove,
}) {
  const [open, setOpen] = useState(null); // 'layout' | 'react'
  const ref = useRef(null);
  useOutsidePress(ref, Boolean(open), () => setOpen(null));
  useEffect(() => {
    if (!open) return undefined;
    const key = (e) => {
      if (e.key === "Escape") setOpen(null);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open]);

  const mode = layoutMode(attrs.layout);
  // Só mede a página com o menu aberto
  const area = open === "layout" ? measure() : null;
  const align = area && imageAlign(attrs, area.width, area.full);
  const toggle = (name) => setOpen((v) => (v === name ? null : name));

  return (
    <div
      className="gd-imgbar"
      role="toolbar"
      aria-label="Ferramentas da imagem"
      ref={ref}
      onMouseDown={(e) => e.preventDefault()} // mantém a imagem selecionada
    >
      <button type="button" className="gd-imgbar-main" onClick={onEdit}>
        <WandSparkles size={18} /> Editar
      </button>
      <span className="gd-imgbar-pop">
        <button
          type="button"
          title="Ajuste de texto"
          aria-label="Ajuste de texto"
          aria-haspopup="menu"
          aria-expanded={open === "layout"}
          className={open === "layout" ? "active" : ""}
          onClick={() => toggle("layout")}
        >
          <ModeIcon mode={mode} />
          <ChevronDown size={14} />
        </button>
        {open === "layout" && (
          <div className="gd-imgbar-menu" role="menu">
            {IMAGE_MODES.map((m) => (
              <button
                type="button"
                key={m}
                role="menuitemradio"
                aria-checked={m === mode}
                className={m === mode ? "active" : ""}
                onClick={() => {
                  setOpen(null);
                  onMode(m);
                }}
              >
                <ModeIcon mode={m} />
                <span>{MODE_LABELS[m]}</span>
                {m === mode && <Check size={18} />}
              </button>
            ))}
            <div className="gd-menu-divider" />
            <div
              className="gd-imgbar-aligns"
              role="group"
              aria-label="Alinhamento da imagem"
            >
              {ALIGNS.map(([a, label, Icon]) => (
                <button
                  type="button"
                  key={a}
                  title={label}
                  aria-label={label}
                  aria-pressed={a === align}
                  className={a === align ? "active" : ""}
                  onClick={() => onAlign(a)}
                >
                  <Icon size={18} />
                </button>
              ))}
            </div>
          </div>
        )}
      </span>
      <button
        type="button"
        title="Copiar tamanho e posição para outra imagem"
        aria-label="Copiar tamanho e posição para outra imagem"
        aria-pressed={copying}
        className={copying ? "active" : ""}
        onClick={onCopyFormat}
      >
        <Paintbrush size={18} />
      </button>
      <span className="gd-imgbar-sep" />
      <button
        type="button"
        title="Comentar (Ctrl+Alt+M)"
        aria-label="Comentar na imagem"
        onClick={onComment}
      >
        <MessageSquarePlus size={18} />
      </button>
      <span className="gd-imgbar-pop">
        <button
          type="button"
          title="Reagir"
          aria-label="Reagir à imagem"
          aria-haspopup="menu"
          aria-expanded={open === "react"}
          className={open === "react" ? "active" : ""}
          onClick={() => toggle("react")}
        >
          <SmilePlus size={18} />
        </button>
        {open === "react" && (
          <div className="gd-imgbar-menu gd-imgbar-emojis" role="menu">
            {REACTIONS.map(([emoji, label]) => (
              <button
                type="button"
                key={emoji}
                role="menuitem"
                title={label}
                aria-label={label}
                onClick={() => {
                  setOpen(null);
                  onReact(emoji);
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
        )}
      </span>
      <button
        type="button"
        title="Remover imagem"
        aria-label="Remover imagem"
        onClick={onRemove}
      >
        <Trash2 size={18} />
      </button>
    </div>
  );
}

const SLIDERS = [
  ["brightness", "Brilho"],
  ["contrast", "Contraste"],
  ["saturation", "Saturação"],
];

/** Recorte, espelhar, cor, tamanho, giro e descrição. onApply(attrs) devolve false se falhar. */
export function ImageEditDialog({
  attrs,
  currentWidth,
  startCropping = false,
  onApply,
  onClose,
}) {
  const startWidth = Math.round(currentWidth || 0);
  const [crop, setCrop] = useState(FULL_CROP);
  const [cropping, setCropping] = useState(startCropping);
  const [flip, setFlip] = useState(false);
  const [adjust, setAdjust] = useState(NEUTRAL_ADJUST);
  const [width, setWidth] = useState(String(startWidth || ""));
  const [rotation, setRotation] = useState(normRotation(attrs.rotation));
  const [alt, setAlt] = useState(attrs.alt || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const stageRef = useRef(null);

  const startCrop = (event, handle) => {
    if (event.button) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    const rect = stageRef.current.getBoundingClientRect();
    const from = { x: event.clientX, y: event.clientY, crop };
    target.setPointerCapture?.(event.pointerId);
    const move = (e) =>
      setCrop(
        dragCrop(
          from.crop,
          handle,
          (e.clientX - from.x) / rect.width,
          (e.clientY - from.y) / rect.height
        )
      );
    const end = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", end);
      target.removeEventListener("pointercancel", end);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", end);
    target.addEventListener("pointercancel", end);
  };

  const reset = () => {
    setCrop(FULL_CROP);
    setFlip(false);
    setAdjust(NEUTRAL_ADJUST);
    setRotation(0);
    setError(null);
  };

  const apply = async () => {
    setBusy(true);
    setError(null);
    try {
      // O recorte é marcado na prévia já espelhada
      const src = await renderEdits(attrs.src, {
        crop: flip ? { ...crop, x: 1 - crop.x - crop.w } : crop,
        flip,
        adjust,
      });
      const typed = Math.round(Number(width));
      const resized = typed >= MIN_IMAGE_SIZE && typed !== startWidth;
      let size = { width: attrs.width ?? null, height: attrs.height ?? null };
      if (resized) {
        const k = typed / (parseFloat(size.width) || typed);
        const ownHeight =
          size.height && !String(size.width).endsWith("%")
            ? `${Math.round(parseFloat(size.height) * k)}px`
            : null;
        size = { width: `${typed}px`, height: ownHeight };
      }
      // Largura digitada é a final; sem digitar, o recorte mantém a escala
      const cropped = sizeAfterCrop(size, crop);
      if (resized) {
        const ratio = crop.h / crop.w;
        size = {
          width: size.width,
          height: size.height
            ? `${Math.round(parseFloat(size.height) * ratio)}px`
            : null,
        };
      } else size = cropped;
      const ok = onApply({
        ...(src ? { src } : {}),
        ...size,
        rotation: normRotation(rotation) || null,
        alt: alt.trim() || null,
      });
      if (ok !== false) onClose();
    } catch (err) {
      setError(messageOf(err, "Não foi possível editar a imagem."));
    } finally {
      setBusy(false);
    }
  };

  const pct = (v) => `${v * 100}%`;
  // clip-path vale antes do espelhamento: usa o recorte no sentido original
  const clipX = flip ? 1 - crop.x - crop.w : crop.x;
  return (
    <Modal
      title="Editar imagem"
      width={560}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="gd-btn" onClick={reset}>
            Redefinir
          </button>
          <button type="button" className="gd-btn" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="gd-btn primary"
            onClick={apply}
            disabled={busy}
          >
            {busy ? "Aplicando…" : "Aplicar"}
          </button>
        </>
      }
    >
      <div className="gd-imgedit-preview">
        <div
          className="gd-imgedit-stage"
          ref={stageRef}
          style={{
            transform: cropping
              ? ""
              : `rotate(${rotation}deg) scale(${rotation % 180 ? 0.7 : 1})`,
          }}
        >
          <img
            src={attrs.src}
            alt=""
            draggable={false}
            style={{
              filter: adjustToCss(adjust),
              transform: flip ? "scaleX(-1)" : "",
              clipPath: cropping
                ? ""
                : `inset(${pct(crop.y)} ${pct(1 - clipX - crop.w)} ${pct(
                    1 - crop.y - crop.h
                  )} ${pct(clipX)})`,
            }}
          />
          {cropping && (
            <div
              className="gd-imgedit-crop"
              style={{
                left: pct(crop.x),
                top: pct(crop.y),
                width: pct(crop.w),
                height: pct(crop.h),
              }}
              onPointerDown={(e) => startCrop(e, "move")}
            >
              {["nw", "n", "ne", "e", "se", "s", "sw", "w"].map((h) => (
                <span
                  key={h}
                  className={`gd-img-handle gd-img-handle--${h}`}
                  onPointerDown={(e) => startCrop(e, h)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="gd-imgedit-tools">
        <button
          type="button"
          className={`gd-chip${cropping ? " on" : ""}`}
          aria-pressed={cropping}
          onClick={() => setCropping(!cropping)}
        >
          <Crop size={16} /> Cortar
        </button>
        <button
          type="button"
          className={`gd-chip${flip ? " on" : ""}`}
          aria-pressed={flip}
          onClick={() => {
            setFlip(!flip);
            setCrop((c) => ({ ...c, x: 1 - c.x - c.w }));
          }}
        >
          <FlipHorizontal2 size={16} /> Espelhar
        </button>
        <button
          type="button"
          className="gd-chip"
          onClick={() => setRotation(normRotation(rotation - 90))}
        >
          <RotateCcw size={16} /> 90° à esquerda
        </button>
        <button
          type="button"
          className="gd-chip"
          onClick={() => setRotation(normRotation(rotation + 90))}
        >
          <RotateCw size={16} /> 90° à direita
        </button>
      </div>
      <div className="gd-imgedit-sliders">
        {SLIDERS.map(([key, label]) => (
          <label key={key}>
            <span>{label}</span>
            <input
              type="range"
              min="0"
              max="200"
              value={adjust[key]}
              onChange={(e) =>
                setAdjust({ ...adjust, [key]: Number(e.target.value) })
              }
            />
            <output>{adjust[key]}%</output>
          </label>
        ))}
      </div>
      <div className="gd-imgedit-fields">
        <label className="gd-field">
          <span>Largura (px)</span>
          <input
            type="number"
            min={MIN_IMAGE_SIZE}
            value={width}
            onChange={(e) => setWidth(e.target.value)}
          />
        </label>
        <label className="gd-field">
          <span>Giro (graus)</span>
          <input
            type="number"
            min="0"
            max="359"
            value={rotation}
            onChange={(e) => setRotation(normRotation(e.target.value))}
          />
        </label>
      </div>
      <label className="gd-field">
        <span>Descrição da imagem (para leitores de tela)</span>
        <input
          value={alt}
          maxLength={300}
          placeholder="Ex.: gráfico de vendas de 2026"
          onChange={(e) => setAlt(e.target.value)}
        />
      </label>
      {error && (
        <p className="gd-img-error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}

/** Troca por URL. onPick(src, { embedded }). */
export function ImageUrlDialog({ onPick, onClose }) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    const href = cleanImageUrl(url);
    if (!href) {
      setError("Digite um endereço completo, começando com https://");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { src, embedded } = await imageFromUrl(href);
      onPick(src, { embedded });
    } catch {
      setError("Não encontramos uma imagem neste endereço.");
      setBusy(false);
    }
  };
  return (
    <Modal title="Imagem por URL" onClose={onClose}>
      <form onSubmit={submit}>
        <label className="gd-field">
          <span>Endereço da imagem</span>
          <input
            autoFocus
            value={url}
            placeholder="https://…/imagem.png"
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        {error && (
          <p className="gd-img-error" role="alert">
            {error}
          </p>
        )}
        <div className="gd-dialog-actions">
          <button type="button" className="gd-btn" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="submit"
            className="gd-btn primary"
            disabled={busy || !url.trim()}
          >
            {busy ? "Carregando…" : "Usar imagem"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Foto da câmera do computador; no celular abre o aplicativo da câmera. */
export function CameraDialog({ onPick, onClose }) {
  const videoRef = useRef(null);
  const fileRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => {
    let stream = null;
    let closed = false;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(
          "A câmera não está disponível. Você pode escolher uma foto do computador."
        );
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (closed) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setReady(true);
      } catch (err) {
        if (closed) return;
        setError(
          err?.name === "NotAllowedError"
            ? "A câmera está bloqueada. Libere o acesso no cadeado ao lado do endereço e tente de novo."
            : err?.name === "NotFoundError"
            ? "Nenhuma câmera foi encontrada neste aparelho."
            : "Não foi possível abrir a câmera. Veja se outro programa está usando."
        );
      }
    })();
    return () => {
      closed = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const send = async (blob) => {
    try {
      onPick(await prepareImage(blob));
    } catch (err) {
      setError(messageOf(err, "Não foi possível usar a foto."));
    }
  };
  const shoot = () => {
    const video = videoRef.current;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d").drawImage(video, 0, 0);
    canvas.toBlob((blob) => send(blob), "image/jpeg", 0.92);
  };

  return (
    <Modal
      title="Câmera"
      width={560}
      onClose={onClose}
      actions={
        <>
          <button type="button" className="gd-btn" onClick={onClose}>
            Cancelar
          </button>
          {error ? (
            <button
              type="button"
              className="gd-btn primary"
              onClick={() => fileRef.current?.click()}
            >
              Usar foto do aparelho
            </button>
          ) : (
            <button
              type="button"
              className="gd-btn primary"
              onClick={shoot}
              disabled={!ready}
            >
              <Camera size={16} /> Tirar foto
            </button>
          )}
        </>
      }
    >
      {error ? (
        <p className="gd-img-error" role="alert">
          {error}
        </p>
      ) : (
        <div className="gd-camera">
          <video ref={videoRef} playsInline muted />
          {!ready && <span>Abrindo a câmera…</span>}
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => e.target.files?.[0] && send(e.target.files[0])}
      />
    </Modal>
  );
}
