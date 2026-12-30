import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  AlignCenter, AlignLeft, AlignRight, Bold, Check, Download, Eye, ImagePlus, Italic, Maximize, Minus, Plus,
  Redo2, RotateCcw, RotateCw, ScanText, Shrink, Trash2, Type, Undo2,
} from "lucide-react";
import { downloadBlob } from "../../desktop/bridge.js";
import { appNotify } from "../../desktop/notify.js";
import { Pop } from "../ContextBar.jsx";
import { fitView, resizeBox, zoomAt } from "../quadroGeometry.logic.js";
import EditedImage from "./EditedImage.jsx";
import { measureText, openImage, renderImage } from "./imageTools.js";
import {
  IMAGE_FONTS, TEXT_LINE, createRegion, fitToOriginal, guessAligns, regionFont, regionFromReading, restoreRegion, restyle, trimEdit,
} from "./regions.logic.js";
import "./imagem.css";

const HANDLES = { nw: [-1, -1], ne: [1, -1], e: [1, 0], se: [1, 1], sw: [-1, 1], w: [-1, 0] };
const FORMATS = [["PNG", "image/png", "png"], ["JPG", "image/jpeg", "jpg"], ["WebP", "image/webp", "webp"]];
const LOW = 0.85;
const FIT = { padding: 40, maxZoom: 1 };
const MAX_HISTORY = 100;
const isField = (target) => target instanceof Element && Boolean(target.closest("input, textarea, select"));
const percent = (n) => `${Math.round(n * 100)}%`;
/** Remendos entram na mídia do quadro com este começo, para não aparecerem entre as imagens. */
export const PATCH_PREFIX = "patch-";

/** Número que só vale ao sair do campo ou com Enter. */
function NumberField({ label, value, min = -1e5, max = 1e5, step = 1, onChange }) {
  const shown = String(Math.round(value * 10) / 10);
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const apply = () => {
    const n = parseFloat(text.replace(",", "."));
    if (Number.isFinite(n) && text !== shown) onChange(Math.min(max, Math.max(min, n)));
    else setText(shown);
  };
  return (
    <label className="gqi-number">
      <span>{label}</span>
      <input
        inputMode="decimal"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={apply}
        onKeyDown={(e) => {
          if (e.key === "Enter") apply();
          else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            onChange(Math.min(max, Math.max(min, value + (e.key === "ArrowUp" ? step : -step))));
          }
        }}
      />
    </label>
  );
}

/** Campo em cima da imagem, com a letra do próprio texto. */
function RegionField({ r, view, onInput, onDone }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current.focus();
    ref.current.select();
  }, []);
  const slack = { left: 0, center: -0.25, right: -0.5 }[r.align] * r.size; // lugar para o cursor
  return (
    <textarea
      ref={ref}
      className="gqi-field"
      aria-label="Texto na imagem"
      value={r.text}
      spellCheck={false}
      onChange={(e) => onInput(e.target.value)}
      onBlur={onDone}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === "Escape" || (e.key === "Enter" && !e.shiftKey)) {
          e.preventDefault();
          e.stopPropagation();
          onDone();
        }
      }}
      style={{
        transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom}) translate(${r.x + r.w / 2}px, ${r.y + r.h / 2}px) rotate(${r.rotation}deg) translate(${slack - r.w / 2}px, ${-r.h / 2}px)`,
        width: r.w + r.size / 2,
        height: r.h,
        font: regionFont(r),
        lineHeight: `${r.size * TEXT_LINE}px`,
        letterSpacing: `${r.spacing}px`,
        textAlign: r.align,
        whiteSpace: r.wrap ? "pre-wrap" : "pre",
        color: r.color,
      }}
    />
  );
}

/**
 * Edição dos textos de uma imagem do quadro.
 * onChange(edit, media) a cada mudança; onUpload(arquivo) troca para outra imagem.
 */
export default function ImageTextEditor({ el, media, name, onChange, onClose, onUpload }) {
  const src = media[el.mediaId];
  const [size, setSize] = useState(el.edit ? { w: el.edit.w, h: el.edit.h } : null);
  const [regions, setRegions] = useState(el.edit?.regions || []);
  const [patches, setPatches] = useState(() => {
    const out = {};
    for (const [id, p] of Object.entries(el.edit?.patches || {})) if (media[p.media]) out[id] = { ...p, src: media[p.media] };
    return out;
  });
  const [history, setHistory] = useState({ entries: [{ label: el.edit ? "Imagem aberta" : "Imagem original", regions: el.edit?.regions || [] }], at: 0 });
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(null);
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  const [busy, setBusy] = useState("Abrindo a imagem…");
  const [error, setError] = useState(null);
  const [compare, setCompare] = useState(false);
  const [format, setFormat] = useState(0);
  const [quality, setQuality] = useState(92);
  const [exporting, setExporting] = useState(false);
  const [panning, setPanning] = useState(false);

  const stageRef = useRef(null);
  const fileRef = useRef(null);
  const toolRef = useRef(null);
  const pendingRef = useRef(new Map());
  const dragRef = useRef(null);
  const spaceRef = useRef(false);
  const lastRef = useRef({ key: null, at: 0 });
  const now = useRef({});
  // Valores mais novos para funções que terminam depois (OCR, remendo, teclado)
  const regionsRef = useRef(regions);
  const patchesRef = useRef(patches);
  const historyRef = useRef(history);
  now.current = { selected, editing, view, size, onChange };

  // ---------------- mudanças e histórico
  const publish = useCallback(() => {
    const list = regionsRef.current;
    if (!now.current.size || (!el.edit && !list.some((r) => r.changed || r.deleted))) return;
    const kept = Object.fromEntries(Object.entries(patchesRef.current).map(([id, { src: _, ...p }]) => [id, p]));
    const edit = trimEdit({ ...now.current.size, regions: list, patches: kept });
    const used = Object.fromEntries(Object.keys(edit.patches).map((id) => [patchesRef.current[id].media, patchesRef.current[id].src]));
    now.current.onChange(edit, used);
  }, [el.edit]);
  const put = useCallback((list) => {
    regionsRef.current = list;
    setRegions(list);
  }, []);
  const setPast = (next) => {
    historyRef.current = next;
    setHistory(next);
  };
  /** Guarda o estado atual com um nome. A mesma chave em seguida conta como uma mudança só. */
  const commit = useCallback((label, key = null) => {
    const { entries, at } = historyRef.current;
    if (entries[at].regions === regionsRef.current) return;
    const time = Date.now();
    const join = key && lastRef.current.key === key && time - lastRef.current.at < 900 && at > 0;
    lastRef.current = { key, at: time };
    const past = entries.slice(0, join ? at : at + 1);
    const next = [...past, { label, regions: regionsRef.current }].slice(-MAX_HISTORY);
    setPast({ entries: next, at: next.length - 1 });
    publish();
  }, [publish]);
  const goTo = useCallback((at) => {
    const { entries } = historyRef.current;
    if (!entries[at]) return;
    setEditing(null);
    lastRef.current = { key: null, at: 0 };
    put(entries[at].regions);
    setPast({ entries, at });
    publish();
  }, [publish, put]);

  /** Fundo sem o texto original; fica pronto já na seleção para a troca ser imediata. */
  const ensurePatch = useCallback((r) => {
    if (!r?.box || !toolRef.current || patchesRef.current[r.id]) return Promise.resolve();
    const waiting = pendingRef.current;
    if (!waiting.has(r.id)) {
      const tool = toolRef.current;
      waiting.set(r.id, tool.erase(r.box).then(
        (patch) => {
          patchesRef.current = { ...patchesRef.current, [r.id]: { ...patch, media: `${PATCH_PREFIX}${r.id}-${Date.now().toString(36)}` } };
          setPatches(patchesRef.current);
          publish();
        },
        (err) => { if (toolRef.current === tool) appNotify.error("O fundo deste texto não foi reconstruído", err.message); }
      ).finally(() => waiting.delete(r.id)));
    }
    return waiting.get(r.id);
  }, [publish]);

  const change = useCallback((id, fn, label, key = null) => {
    const r = regionsRef.current.find((item) => item.id === id);
    if (!r) return;
    const next = fn(r);
    ensurePatch(r);
    put(regionsRef.current.map((item) => (item.id === id ? next : item)));
    if (label) commit(label, key && `${key}:${id}`);
  }, [commit, ensurePatch, put]);
  const style = useCallback(
    (id, values, label, key) => change(id, (r) => restyle(r, values, measureText), label, key),
    [change]
  );
  const place = (id, values, label, key) => change(id, (r) => ({ ...r, ...values, changed: true }), label, key);

  const choose = useCallback((id) => {
    setSelected(id);
    if (id) ensurePatch(regionsRef.current.find((r) => r.id === id));
  }, [ensurePatch]);
  const startEdit = useCallback((id) => {
    choose(id);
    setEditing(id);
  }, [choose]);
  const finishEdit = useCallback(() => {
    const id = now.current.editing;
    if (!id) return;
    setEditing(null);
    const r = regionsRef.current.find((item) => item.id === id);
    // Texto novo deixado vazio não fica perdido na imagem
    if (r && !r.box && !r.text.trim()) {
      put(regionsRef.current.filter((item) => item !== r));
      setSelected(null);
    }
    commit(r?.box ? "Texto alterado" : "Texto adicionado");
    stageRef.current?.focus({ preventScroll: true });
  }, [commit, put]);

  const remove = useCallback((id) => {
    const r = regionsRef.current.find((item) => item.id === id);
    if (!r) return;
    if (r.box) change(id, (item) => ({ ...item, deleted: true }), "Texto excluído");
    else {
      put(regionsRef.current.filter((item) => item !== r));
      commit("Texto excluído");
    }
    setSelected(null);
  }, [change, commit, put]);
  const addText = () => {
    const { w, h } = now.current.size;
    const letter = Math.max(12, Math.round(Math.min(w, h) / 14));
    const base = createRegion({ text: "Novo texto", size: letter, align: "center", x: w / 2, y: h / 2, w: 0, h: 0 });
    const r = restyle(base, {}, measureText);
    put([...regionsRef.current, r]);
    startEdit(r.id);
  };

  // ---------------- abrir e reconhecer
  const analyze = useCallback(async (tool) => {
    setError(null);
    setBusy("Preparando o reconhecimento…");
    try {
      const found = (await tool.analyze((text) => toolRef.current === tool && setBusy(text))).map(createRegion);
      if (toolRef.current !== tool) return;
      const aligns = guessAligns(found, tool.width);
      // Reconhecer de novo não mexe no que a pessoa já alterou
      const mine = regionsRef.current.filter((r) => r.changed || r.deleted);
      const same = (a, b) => b && Math.hypot(a.cx - b.cx, a.cy - b.cy) < Math.min(a.h, b.h) / 2;
      const fresh = found
        .map(({ id: _, ...r }, i) => regionFromReading({ ...r, align: aligns[i] }))
        .filter((r) => !mine.some((m) => same(r.box, m.box)));
      const first = historyRef.current.entries.length === 1 && !regionsRef.current.length;
      put([...mine, ...fresh]);
      if (first) {
        setPast({ entries: [{ label: "Textos reconhecidos", regions: regionsRef.current }], at: 0 });
        publish();
      } else commit("Textos reconhecidos de novo");
    } catch (err) {
      if (toolRef.current === tool) setError(err.message);
    } finally {
      if (toolRef.current === tool) setBusy(null);
    }
  }, [commit, publish, put]);

  useEffect(() => {
    let gone = false;
    let tool = null;
    openImage(src).then((opened) => {
      tool = opened;
      if (gone) return void tool.close();
      toolRef.current = tool;
      now.current.size = { w: tool.width, h: tool.height };
      setSize(now.current.size);
      if (!el.edit) return void analyze(tool);
      setBusy(null);
      for (const r of regionsRef.current) if (r.changed || r.deleted) ensurePatch(r);
    }).catch((err) => {
      if (gone) return;
      setBusy(null);
      setError(err.message);
    });
    return () => {
      gone = true;
      toolRef.current = null;
      tool?.close();
    };
    // Só ao abrir: as mudanças seguintes partem daqui
  }, []);

  // ---------------- vista
  const showAll = useCallback(() => {
    if (!now.current.size) return;
    const { clientWidth, clientHeight } = stageRef.current;
    setView(fitView({ x: 0, y: 0, ...now.current.size }, clientWidth, clientHeight, FIT));
  }, []);
  useLayoutEffect(showAll, [showAll, size?.w, size?.h]);
  const zoomBy = (k) => {
    const { clientWidth, clientHeight } = stageRef.current;
    setView((v) => zoomAt(v, v.zoom * k, clientWidth / 2, clientHeight / 2));
  };
  useEffect(() => {
    const stage = stageRef.current;
    const onWheel = (e) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 32 : 1;
      if (e.ctrlKey || e.metaKey) {
        const rect = stage.getBoundingClientRect();
        const k = Math.exp(-Math.max(-60, Math.min(60, e.deltaY * unit)) / 200);
        setView((v) => zoomAt(v, v.zoom * k, e.clientX - rect.left, e.clientY - rect.top));
      } else {
        const [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY];
        setView((v) => ({ ...v, x: v.x - dx * unit, y: v.y - dy * unit }));
      }
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, []);

  // ---------------- ponteiro
  const toImage = (e) => {
    const rect = stageRef.current.getBoundingClientRect();
    const v = now.current.view;
    return { x: (e.clientX - rect.left - v.x) / v.zoom, y: (e.clientY - rect.top - v.y) / v.zoom };
  };
  const onPointerDown = (e) => {
    if (e.target.closest(".gq-ui") || (e.button !== 0 && e.button !== 1)) return;
    finishEdit();
    stageRef.current.focus({ preventScroll: true });
    const handle = e.target.closest("[data-handle]")?.dataset.handle;
    const id = handle ? selected : e.target.closest("[data-region]")?.dataset.region;
    const r = regionsRef.current.find((item) => item.id === id);
    if (!r || e.button === 1 || spaceRef.current || compare) {
      e.preventDefault();
      if (!r && !spaceRef.current && e.button === 0) choose(null);
      dragRef.current = { mode: "pan", x: e.clientX, y: e.clientY, view };
      setPanning(true);
    } else {
      choose(id);
      dragRef.current = { mode: handle ? (handle === "rotate" ? "rotate" : "resize") : "move", handle, r, start: toImage(e), cx: e.clientX, cy: e.clientY };
    }
    stageRef.current.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.mode === "pan") {
      setView({ ...drag.view, x: drag.view.x + e.clientX - drag.x, y: drag.view.y + e.clientY - drag.y });
      return;
    }
    if (!drag.moved && Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy) < 4) return;
    drag.moved = true;
    const { r, handle } = drag;
    const p = toImage(e);
    let dx = p.x - drag.start.x;
    let dy = p.y - drag.start.y;
    if (drag.mode === "move") {
      if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
      change(r.id, () => ({ ...r, x: r.x + dx, y: r.y + dy, changed: true }));
    } else if (drag.mode === "rotate") {
      let angle = (Math.atan2(p.y - r.y - r.h / 2, p.x - r.x - r.w / 2) * 180) / Math.PI - 90;
      angle = e.shiftKey ? Math.round(angle / 15) * 15 : Math.round(angle);
      for (const straight of [-270, -180, -90, 0, 90]) if (Math.abs(angle - straight) < 3) angle = straight;
      change(r.id, () => ({ ...r, rotation: angle < -180 ? angle + 360 : angle, changed: true }));
    } else {
      const corner = handle.length === 2;
      const box = resizeBox(r, handle, dx, dy, corner);
      if (corner) {
        const k = Math.max(4 / r.size, box.w / r.w);
        change(r.id, () => ({ ...r, ...box, size: r.size * k, spacing: r.spacing * k, changed: true }));
      } else change(r.id, () => restyle({ ...r, ...box }, { wrap: true }, measureText));
    }
  };
  const onPointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    setPanning(false);
    if (drag?.moved) commit({ move: "Texto movido", rotate: "Texto girado", resize: "Texto redimensionado" }[drag.mode]);
  };
  const onDoubleClick = (e) => {
    if (compare || e.target.closest?.(".gq-ui")) return;
    const id = document.elementsFromPoint(e.clientX, e.clientY).map((n) => n.dataset?.region).find(Boolean);
    if (id) startEdit(id);
  };

  // ---------------- teclado
  const keysRef = useRef(null);
  keysRef.current = (e) => {
    if (document.querySelector(".modal.show")) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    const run = (action) => { e.preventDefault(); action(); };
    const r = regionsRef.current.find((item) => item.id === selected);
    if (ctrl && (key === "b" || key === "i") && r) {
      const [prop, label] = key === "b" ? ["bold", "Negrito"] : ["italic", "Itálico"];
      return run(() => style(r.id, { [prop]: !r[prop] }, label));
    }
    if (isField(e.target)) return undefined;
    if (ctrl) {
      if (key === "z") run(() => goTo(historyRef.current.at + (e.shiftKey ? 1 : -1)));
      else if (key === "y") run(() => goTo(historyRef.current.at + 1));
      else if (key === "+" || key === "=") run(() => zoomBy(1.2));
      else if (key === "-") run(() => zoomBy(1 / 1.2));
      else if (key === "0") run(showAll);
      return undefined;
    }
    if (e.target.closest?.("button")) return undefined;
    if (e.key === " ") return run(() => { spaceRef.current = true; });
    if (e.key === "Escape") return run(() => choose(null));
    if (!r) return undefined;
    const step = e.shiftKey ? 10 : 1;
    const arrow = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (arrow) run(() => place(r.id, { x: r.x + arrow[0], y: r.y + arrow[1] }, "Texto movido", "nudge"));
    else if (e.key === "Delete" || e.key === "Backspace") run(() => remove(r.id));
    else if (e.key === "Enter") run(() => startEdit(r.id));
    return undefined;
  };
  useEffect(() => {
    const down = (e) => keysRef.current(e);
    const release = (e) => { if (e.type === "blur" || e.key === " ") spaceRef.current = false; };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", release);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", release);
      window.removeEventListener("blur", release);
    };
  }, []);

  // ---------------- exportar
  const save = async (close) => {
    finishEdit();
    setExporting(true);
    try {
      const [, type, extension] = FORMATS[format];
      const missing = () => regionsRef.current.filter((r) => (r.changed || r.deleted) && r.box && !patchesRef.current[r.id]);
      await Promise.all(missing().map(ensurePatch));
      if (missing().length) throw new Error("O fundo de um dos textos ainda não foi reconstruído.");
      const blob = await renderImage({
        src, type, quality: quality / 100,
        edit: { ...now.current.size, regions: regionsRef.current },
        patchOf: (r) => patchesRef.current[r.id],
      });
      downloadBlob(blob, `${name}.${extension}`);
      close();
    } catch (err) {
      appNotify.error("Não foi possível exportar", err.message);
    } finally {
      setExporting(false);
    }
  };

  // ---------------- tela
  const r = regions.find((item) => item.id === selected && !item.deleted) || null;
  const colors = [...new Set(regions.map((item) => item.color))].slice(0, 8);
  const px = (n) => n / view.zoom;
  const patchMedia = Object.fromEntries(Object.values(patches).map((p) => [p.media, p.src]));
  const { entries, at } = history;
  const label = (text) => text.replace(/\s+/g, " ").trim() || "(vazio)";

  return (
    <div className="gqi" role="region" aria-label="Editar textos da imagem">
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          const [file] = e.target.files;
          e.target.value = "";
          if (file) onUpload(file);
        }}
      />
      <aside className="gqi-panel" aria-label="Textos e histórico">
        <div className="gqi-actions">
          <button type="button" className="gqi-btn" onClick={() => fileRef.current.click()}><ImagePlus size={16} aria-hidden="true" /> Enviar outra imagem</button>
          <button type="button" className="gqi-btn" onClick={addText} disabled={!size}><Type size={16} aria-hidden="true" /> Adicionar texto</button>
        </div>
        <header>
          <h2>Textos {regions.length > 0 && <small>{regions.length}</small>}</h2>
          <button type="button" className="gq-icon" disabled={Boolean(busy) || !size} onClick={() => analyze(toolRef.current)} aria-label="Reconhecer de novo" title="Reconhecer de novo"><ScanText size={16} aria-hidden="true" /></button>
        </header>
        {!busy && !error && !regions.length && <p className="gqi-hint">Nenhum texto encontrado. Você ainda pode adicionar um.</p>}
        <ul className="gqi-list">
          {regions.map((item) => (
            <li key={item.id}>
              <button type="button" className={`gqi-row ${item.id === selected ? "active" : ""} ${item.deleted ? "gqi-row--gone" : ""}`} disabled={item.deleted} onClick={() => choose(item.id)} onDoubleClick={() => startEdit(item.id)}>
                <span>{label(item.text)}</span>
                {item.confidence === null ? <small>novo</small> : (
                  <small className={item.confidence < LOW ? "low" : ""} title="Confiança do reconhecimento">{percent(item.confidence)}</small>
                )}
              </button>
              {item.original && (item.changed || item.deleted) && (
                <button type="button" className="gq-icon" aria-label={`Restaurar “${label(item.read)}”`} title="Voltar ao original" onClick={() => { change(item.id, restoreRegion, "Texto restaurado"); choose(item.id); }}><RotateCcw size={14} aria-hidden="true" /></button>
              )}
            </li>
          ))}
        </ul>
        <header><h2>Histórico</h2></header>
        <ol className="gqi-history">
          {entries.map((entry, i) => (
            <li key={i}><button type="button" className={i === at ? "active" : ""} aria-current={i === at} data-later={i > at} onClick={() => goTo(i)}>{entry.label}</button></li>
          )).reverse()}
        </ol>
      </aside>

      <div
        ref={stageRef}
        className="gqi-stage"
        data-testid="gqi-stage"
        tabIndex={0}
        role="application"
        aria-label="Imagem"
        style={{ cursor: panning ? "grabbing" : undefined }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={onDoubleClick}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const file = [...e.dataTransfer.files].find((f) => f.type.startsWith("image/"));
          if (file) onUpload(file);
        }}
      >
        {size && (
          <svg className="gq-svg" width="100%" height="100%">
            <g transform={`translate(${view.x} ${view.y}) scale(${view.zoom})`}>
              <svg width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`}>
                <EditedImage src={src} edit={{ ...size, regions: compare ? [] : regions, patches }} media={patchMedia} hide={editing} />
              </svg>
              {!compare && regions.filter((item) => !item.deleted).map((item) => (
                <rect
                  key={item.id}
                  data-region={item.id}
                  className={`gqi-box ${item.id === selected ? "active" : ""} ${item.confidence !== null && item.confidence < LOW ? "low" : ""}`}
                  x={item.x} y={item.y} width={item.w} height={item.h}
                  transform={`rotate(${item.rotation} ${item.x + item.w / 2} ${item.y + item.h / 2})`}
                  strokeWidth={px(item.id === selected ? 2 : 1.25)}
                >
                  <title>{label(item.text)}</title>
                </rect>
              ))}
              {r && !editing && !compare && (
                <g className="gq-over" fill="none" strokeWidth={px(1.5)} transform={`translate(${r.x + r.w / 2} ${r.y + r.h / 2}) rotate(${r.rotation})`}>
                  {Object.entries(HANDLES).map(([id, [sx, sy]]) => (sy ? (
                    <circle key={id} className="gq-handle" data-handle={id} style={{ cursor: `${id}-resize` }} cx={(sx * r.w) / 2} cy={(sy * r.h) / 2} r={px(5.5)} />
                  ) : (
                    <rect key={id} className="gq-handle" data-handle={id} style={{ cursor: "ew-resize" }} x={(sx * r.w) / 2 - px(3.5)} y={-px(8)} width={px(7)} height={px(16)} rx={px(3.5)} />
                  )))}
                  <g className="gq-rotate" data-handle="rotate" transform={`translate(0 ${r.h / 2 + px(26)}) scale(${px(1)})`}>
                    <title>Girar</title>
                    <circle r={12} strokeWidth={1} />
                    <RotateCw x={-7} y={-7} size={14} />
                  </g>
                </g>
              )}
            </g>
          </svg>
        )}
        {editing && r && (
          <RegionField
            key={editing}
            r={r}
            view={view}
            onInput={(text) => { change(editing, (item) => restyle(item, { text }, measureText)); publish(); }}
            onDone={finishEdit}
          />
        )}
        {busy && <div className="gq-ui gqi-status" role="status"><span className="gqi-spin" aria-hidden="true" />{busy}</div>}
        {error && (
          <div className="gq-ui gqi-status gqi-status--error" role="alert">
            {error}
            {toolRef.current && <button type="button" className="gqi-btn" onClick={() => analyze(toolRef.current)}>Tentar de novo</button>}
          </div>
        )}
        <div className="gq-ui gq-bottom">
          <div className="gq-bar">
            <button type="button" className="gq-icon" onClick={() => goTo(at - 1)} disabled={!at} aria-label="Desfazer" title="Desfazer (Ctrl+Z)"><Undo2 size={16} aria-hidden="true" /></button>
            <button type="button" className="gq-icon" onClick={() => goTo(at + 1)} disabled={at === entries.length - 1} aria-label="Refazer" title="Refazer (Ctrl+Y)"><Redo2 size={16} aria-hidden="true" /></button>
            <span className="gq-sep" />
            <button type="button" className={`gq-text-btn ${compare ? "active" : ""}`} aria-pressed={compare} onClick={() => { finishEdit(); setCompare(!compare); }}><Eye size={15} aria-hidden="true" /> Ver original</button>
          </div>
          <div className="gq-bar">
            <button type="button" className="gq-icon" onClick={() => zoomBy(1 / 1.2)} aria-label="Diminuir zoom" title="Diminuir zoom (Ctrl+-)"><Minus size={16} aria-hidden="true" /></button>
            <button type="button" className="gq-text-btn gq-zoom" onClick={() => zoomBy(1 / view.zoom)} title="Tamanho real">{percent(view.zoom)}</button>
            <button type="button" className="gq-icon" onClick={() => zoomBy(1.2)} aria-label="Aumentar zoom" title="Aumentar zoom (Ctrl++)"><Plus size={16} aria-hidden="true" /></button>
            <button type="button" className="gq-icon" onClick={showAll} aria-label="Ver tudo" title="Ver tudo (Ctrl+0)"><Maximize size={16} aria-hidden="true" /></button>
          </div>
        </div>
      </div>

      <aside className="gqi-panel gqi-panel--right" aria-label="Propriedades">
        <div className="gqi-actions gqi-actions--row">
          <Pop label="Exportar imagem" className="gqi-btn" button={<><Download size={16} aria-hidden="true" /> Exportar</>}>
            {(close) => (
              <div className="gqi-export">
                <div className="gq-row">
                  {FORMATS.map(([text], i) => <button key={text} type="button" className={`gq-text-btn ${format === i ? "active" : ""}`} aria-pressed={format === i} onClick={() => setFormat(i)}>{text}</button>)}
                </div>
                {format > 0 ? (
                  <label className="gq-slider"><span>Qualidade</span><input type="range" min={40} max={100} value={quality} onChange={(e) => setQuality(Number(e.target.value))} /><output>{quality}%</output></label>
                ) : <p className="gqi-hint">Sem perda de qualidade.</p>}
                {size && <p className="gqi-hint">{size.w} × {size.h} px, o tamanho original.</p>}
                <button type="button" className="gqi-btn gqi-btn--main" disabled={!size || exporting} onClick={() => save(close)}>{exporting ? "Exportando…" : `Baixar ${FORMATS[format][0]}`}</button>
              </div>
            )}
          </Pop>
          <button type="button" className="gqi-btn gqi-btn--main" onClick={() => { finishEdit(); onClose(); }}><Check size={16} aria-hidden="true" /> Concluir</button>
        </div>
        {!r ? <p className="gqi-hint">Clique num texto da imagem para selecionar. Dois cliques para escrever em cima dele.</p> : (
          <>
            <h3>Conteúdo</h3>
            <textarea className="gqi-text" aria-label="Conteúdo" rows={3} value={r.text} onChange={(e) => style(r.id, { text: e.target.value }, "Texto alterado", "text")} />
            {r.confidence !== null && <p className={`gqi-hint ${r.confidence < LOW ? "low" : ""}`}>Lido como “{r.read}”, {percent(r.confidence)} de confiança.{r.confidence < LOW && " Confira se está certo."}</p>}
            {r.complex && <p className="gqi-hint">Fundo de foto ou textura: a reconstrução é aproximada.</p>}
            <h3>Tipografia</h3>
            <select className="gq-select gqi-font" aria-label="Fonte" value={r.font} onChange={(e) => style(r.id, { font: e.target.value }, "Fonte alterada")}>
              {[...new Set([...IMAGE_FONTS, r.font])].map((f) => <option key={f}>{f}</option>)}
            </select>
            <div className="gqi-tools">
              {[["bold", "Negrito", Bold], ["italic", "Itálico", Italic]].map(([key, text, Icon]) => (
                <button key={key} type="button" className={`gq-tool ${r[key] ? "active" : ""}`} aria-pressed={r[key]} aria-label={text} title={text} onClick={() => style(r.id, { [key]: !r[key] }, text)}><Icon size={16} aria-hidden="true" /></button>
              ))}
              <span className="gq-sep" />
              {[["left", "Texto à esquerda", AlignLeft], ["center", "Texto no centro", AlignCenter], ["right", "Texto à direita", AlignRight]].map(([align, text, Icon]) => (
                <button key={align} type="button" className={`gq-tool ${r.align === align ? "active" : ""}`} aria-pressed={r.align === align} aria-label={text} title={text} onClick={() => style(r.id, { align }, "Alinhamento alterado")}><Icon size={16} aria-hidden="true" /></button>
              ))}
            </div>
            <div className="gqi-grid">
              <NumberField label="Tamanho" value={r.size} min={4} max={4000} onChange={(value) => style(r.id, { size: value }, "Tamanho alterado", "size")} />
              <NumberField label="Espaço" value={r.spacing} min={-200} max={400} step={0.5} onChange={(spacing) => style(r.id, { spacing }, "Espaçamento alterado", "spacing")} />
            </div>
            <h3>Cor</h3>
            <div className="gqi-colors">
              <input type="color" aria-label="Cor da letra" value={r.color} onChange={(e) => style(r.id, { color: e.target.value }, "Cor alterada", "color")} />
              {colors.map((c) => <button key={c} type="button" className={`gq-swatch ${c === r.color ? "active" : ""}`} style={{ "--c": c }} aria-label={`Cor ${c}`} title={`${c}, usada na imagem`} onClick={() => style(r.id, { color: c }, "Cor alterada")} />)}
            </div>
            <h3>Posição</h3>
            <div className="gqi-grid">
              <NumberField label="X" value={r.x} onChange={(x) => place(r.id, { x }, "Texto movido", "x")} />
              <NumberField label="Y" value={r.y} onChange={(y) => place(r.id, { y }, "Texto movido", "y")} />
              <NumberField label="Largura" value={r.w} min={8} onChange={(w) => change(r.id, (item) => restyle({ ...item, w }, { wrap: true }, measureText), "Largura alterada", "w")} />
              <NumberField label="Giro" value={r.rotation} min={-180} max={180} onChange={(rotation) => place(r.id, { rotation }, "Texto girado", "rotation")} />
            </div>
            <div className="gqi-actions">
              {r.box && <button type="button" className="gqi-btn" onClick={() => change(r.id, (item) => fitToOriginal(item, measureText), "Ajustado à largura original")}><Shrink size={16} aria-hidden="true" /> Caber na largura original</button>}
              {r.original && r.changed && <button type="button" className="gqi-btn" onClick={() => change(r.id, restoreRegion, "Texto restaurado")}><RotateCcw size={16} aria-hidden="true" /> Voltar ao original</button>}
              <button type="button" className="gqi-btn gqi-btn--danger" onClick={() => remove(r.id)}><Trash2 size={16} aria-hidden="true" /> Excluir texto</button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
