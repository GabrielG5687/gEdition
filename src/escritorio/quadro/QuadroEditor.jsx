import React, { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Copy, Eraser, Frame, Hand, Highlighter, Lock, LockOpen, Maximize, Minus, MousePointer2, Pencil,
  Plus, Redo2, RotateCw, StickyNote, Table, Trash2, Type, Undo2,
} from "lucide-react";
import { SHAPES } from "../slides/shapes.js";
import { downloadBlob } from "../desktop/bridge.js";
import { appNotify } from "../desktop/notify.js";
import ContextBar, { ColorPop, Pop } from "./ContextBar.jsx";
import { Elements } from "./ElementView.jsx";
import PresentBoard from "./PresentBoard.jsx";
import StartScreen from "./StartScreen.jsx";
import SidePanel, { BoardTimer, ITEM_MIME, LINES, ShapeIcon } from "./QuadroPanels.jsx";
import {
  DEFAULTS, NOTE_COLORS, PATTERNS, TEXT_TYPES, buildQuadroPayload, cloneElements, createElement, emptyQuadro, newId, openQuadro,
} from "./quadroDocument.logic.js";
import { pageBox, withPhotoPage } from "./pages.logic.js";
import {
  anchorPoint, arrange, boundsOf, boundsOfAll, boxFrom, byIdOf, centerOf, contains, drawFromPoints, fitView,
  inside, lineGeometry, moveElement, nearestSide, paintedBounds, removeElements, reorder, resizeBox, rotate,
  scaleElement, snapMove, unionBox, withBox, withSectionContents, zoomAt,
} from "./quadroGeometry.logic.js";
import ImageTextEditor, { PATCH_PREFIX } from "./imagem/ImageTextEditor.jsx";
import { imagesToText, readAsDataUrl, renderImage, splitImage } from "./imagem/imageTools.js";
import { comFotoEditada, temTextoMudado } from "./foto/foto.logic.js";
import { LINE_HEIGHT, layoutText, withTextHeight } from "./quadroText.logic.js";
import "./quadro.css";

const FotoEditor = lazy(() => import("./foto/FotoEditor.jsx"));
const CLIP_MIME = "application/x-gquadro";
const MAX_UNDO = 100;
const MAX_IMAGE = 25 * 1024 * 1024;
const CREATE = ["shape", "note", "text", "section", "table"];
const SIDES = ["t", "r", "b", "l"];
const HANDLES = { nw: [-1, -1], n: [0, -1], ne: [1, -1], e: [1, 0], se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0] };
const TOOL_KEYS = { v: "select", h: "hand", p: "pen", m: "marker", e: "eraser", r: "shape", l: "line", n: "note", t: "text", s: "section" };
const isField = (target) => target instanceof Element && Boolean(target.closest("input, textarea, select, [contenteditable=true]"));
const NONE = new Set();

const readImage = async (file) => {
  if (file.size > MAX_IMAGE) throw new Error(`“${file.name}” passa de 25 MB.`);
  const src = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`Não foi possível ler “${file.name}”.`));
    reader.readAsDataURL(file);
  });
  const image = new Image();
  image.src = src;
  await image.decode().catch(() => { throw new Error(`“${file.name}” não é uma imagem que o gQuadro consiga abrir.`); });
  return { src, w: image.naturalWidth || 300, h: image.naturalHeight || 300 };
};
const imageSize = ({ w, h }, page = null) => {
  const k = page ? Math.min(1, (page.w * 0.8) / w, (page.h * 0.8) / h) : Math.min(1, 480 / Math.max(w, h));
  return { w: Math.max(8, w * k), h: Math.max(8, h * k) };
};

/** Campo por cima do elemento, com a mesma letra e quebra do desenho. */
function TextField({ el, cell, view, onInput, onDone, onNextCell }) {
  const ref = useRef(null);
  const { box, size, text } = layoutText(el, cell);
  useLayoutEffect(() => {
    ref.current.style.height = "0";
    ref.current.style.height = `${ref.current.scrollHeight}px`;
  });
  useEffect(() => {
    ref.current.focus();
    ref.current.select();
  }, [cell?.r, cell?.c]);
  return (
    <div
      className="gq-edit"
      style={{
        transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom}) translate(${el.x + el.w / 2}px, ${el.y + el.h / 2}px) rotate(${el.rotation}deg) translate(${box.x - el.w / 2}px, ${box.y - el.h / 2}px)`,
        width: box.w,
        height: box.h,
        alignItems: el.type === "text" ? "flex-start" : "center",
      }}
    >
      <textarea
        ref={ref}
        rows={1}
        value={text}
        aria-label="Texto do elemento"
        spellCheck
        onChange={(e) => onInput(e.target.value)}
        onBlur={onDone}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape" || (e.key === "Enter" && (e.ctrlKey || el.type === "section"))) {
            e.preventDefault();
            onDone();
          } else if (e.key === "Tab" && cell) {
            e.preventDefault();
            onNextCell(e.shiftKey ? -1 : 1);
          }
        }}
        style={{
          fontFamily: `"${el.font}", "Segoe UI", sans-serif`,
          fontSize: size,
          lineHeight: LINE_HEIGHT,
          fontWeight: el.bold || cell?.r === 0 ? 700 : 400,
          fontStyle: el.italic ? "italic" : "normal",
          textDecoration: el.underline ? "underline" : "none",
          textAlign: el.align,
          color: el.color,
          whiteSpace: el.type === "section" ? "pre" : "pre-wrap",
        }}
      />
    </div>
  );
}

/**
 * Quadro aberto: sem limite de tamanho, ou com uma página de medida certa.
 * photoId: imagem que já abre no editor de foto; onLeavePhoto: a pessoa desistiu dela.
 */
function Board({
  content, readOnly, fileName, registerSnapshot, notifyChange, registerCommands, onPresent, photoId = null, onLeavePhoto,
}) {
  const [doc, setDoc] = useState(() => openQuadro(content).doc);
  const [selection, setSelection] = useState(NONE);
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  const [tool, setTool] = useState("select");
  const [panel, setPanel] = useState(() => (readOnly || doc.elements.length ? null : doc.page ? "elements" : "templates"));
  const [editing, setEditing] = useState(null); // { id, cell }
  const [imageId, setImageId] = useState(null); // imagem com os textos em edição
  const [photo, setPhoto] = useState(() => { // { id, src, camadas } no editor de foto
    const el = doc.elements.find((item) => item.id === photoId);
    return el ? { id: el.id, src: doc.media[el.mediaId], camadas: null, first: true } : null;
  });
  const [splitting, setSplitting] = useState(null); // andamento da separação de uma imagem
  const [overlay, setOverlay] = useState({}); // { marquee, guides, target, draft, panning }
  const [history, setHistory] = useState({ undo: 0, redo: 0 });
  const [shapeId, setShapeId] = useState("rect");
  const [lineProps, setLineProps] = useState(LINES[1].props);
  const [noteFill, setNoteFill] = useState(NOTE_COLORS[0]);
  const [pen, setPen] = useState({ pen: { stroke: "#111827", strokeWidth: 4 }, marker: { stroke: "#facc15", strokeWidth: 22 } });

  const stageRef = useRef(null);
  const fileInputRef = useRef(null);
  const docRef = useRef(doc);
  const viewRef = useRef(view);
  const selectionRef = useRef(selection);
  const editingRef = useRef(null);
  const editBaseRef = useRef(null);
  const imageBaseRef = useRef(null);
  const splitRef = useRef(null); // separação de imagem em andamento
  const undoRef = useRef([]);
  const redoRef = useRef([]);
  const lastChangeRef = useRef({ key: null, at: 0 });
  const dragRef = useRef(null);
  const spaceRef = useRef(false);
  const pointerRef = useRef(null); // última posição no quadro, para colar ali
  viewRef.current = view;
  selectionRef.current = selection;

  // ---------------- mudanças e desfazer
  const put = useCallback((next) => {
    docRef.current = next;
    setDoc(next);
  }, []);
  const syncHistory = () => setHistory({ undo: undoRef.current.length, redo: redoRef.current.length });
  /** Fecha uma mudança que começou em base. A mesma chave em seguida conta como uma só. */
  const commit = useCallback((base, key = null) => {
    if (base === docRef.current) return;
    const last = lastChangeRef.current;
    const now = Date.now();
    if (!(key && last.key === key && now - last.at < 900)) {
      undoRef.current = [...undoRef.current, base].slice(-MAX_UNDO);
    }
    lastChangeRef.current = { key, at: now };
    redoRef.current = [];
    syncHistory();
    notifyChange();
  }, [notifyChange]);
  const change = useCallback((fn, key) => {
    if (readOnly) return;
    const base = docRef.current;
    put(fn(base));
    commit(base, key);
  }, [commit, put, readOnly]);
  const changeElements = useCallback(
    (fn, key) => change((d) => ({ ...d, elements: fn(d.elements) }), key),
    [change]
  );

  /** Grupo é escolhido inteiro. */
  const select = useCallback((ids) => {
    const { elements } = docRef.current;
    const wanted = new Set(ids);
    const groups = new Set(elements.filter((el) => wanted.has(el.id) && el.groupId).map((el) => el.groupId));
    const next = new Set(elements.filter((el) => wanted.has(el.id) || groups.has(el.groupId)).map((el) => el.id));
    selectionRef.current = next;
    setSelection(next);
  }, []);

  const finishEdit = useCallback(() => {
    const now = editingRef.current;
    if (!now) return;
    editingRef.current = null;
    setEditing(null);
    const el = docRef.current.elements.find((e) => e.id === now.id);
    // Caixa de texto vazia não fica perdida no quadro
    if (el?.type === "text" && !el.text.trim()) {
      put({ ...docRef.current, elements: removeElements(docRef.current.elements, new Set([el.id])) });
      select([]);
    }
    commit(editBaseRef.current);
  }, [commit, put, select]);
  const startEdit = useCallback((id, cell = null, base = docRef.current) => {
    finishEdit();
    editBaseRef.current = base;
    editingRef.current = { id, cell };
    setEditing(editingRef.current);
  }, [finishEdit]);
  const editText = (text) => {
    const { id, cell } = editingRef.current;
    put({
      ...docRef.current,
      elements: docRef.current.elements.map((el) => {
        if (el.id !== id) return el;
        if (!cell) return withTextHeight({ ...el, text });
        const cells = el.cells.map((row, r) => (r === cell.r ? row.map((v, c) => (c === cell.c ? text : v)) : row));
        return { ...el, cells };
      }),
    });
    notifyChange();
  };
  const nextCell = (step) => {
    const { id, cell } = editingRef.current;
    const el = docRef.current.elements.find((e) => e.id === id);
    const at = cell.r * el.cols + cell.c + step;
    if (at < 0 || at >= el.rows * el.cols) return finishEdit();
    editingRef.current = { id, cell: { r: Math.floor(at / el.cols), c: at % el.cols } };
    return setEditing(editingRef.current);
  };

  const travel = useCallback((from, to) => {
    finishEdit();
    if (readOnly || !from.current.length) return;
    to.current = [...to.current, docRef.current];
    put(from.current[from.current.length - 1]);
    from.current = from.current.slice(0, -1);
    lastChangeRef.current = { key: null, at: 0 };
    const alive = new Set(docRef.current.elements.map((el) => el.id));
    select([...selectionRef.current].filter((id) => alive.has(id)));
    syncHistory();
    notifyChange();
  }, [finishEdit, notifyChange, put, readOnly, select]);
  const undo = useCallback(() => travel(undoRef, redoRef), [travel]);
  const redo = useCallback(() => travel(redoRef, undoRef), [travel]);

  // ---------------- contrato com o Escritório
  useEffect(() => {
    registerSnapshot(() => buildQuadroPayload(docRef.current), () => {
      finishEdit();
      return true;
    });
    return () => registerSnapshot(null);
  }, [finishEdit, registerSnapshot]);

  useEffect(() => {
    const name = String(fileName || "quadro").replace(/\.gquadro$/i, "");
    const save = (extension, build) => async () => {
      finishEdit();
      try {
        const tools = await import("./quadroExport.jsx");
        downloadBlob(await build(tools), `${name}.${extension}`);
      } catch (err) {
        appNotify.error("Não foi possível exportar", err.message);
      }
    };
    registerCommands?.({
      exports: [
        { id: "png", label: "Imagem PNG", run: save("png", (t) => t.boardToPng(docRef.current)) },
        {
          id: "png-selection",
          label: "PNG só da seleção, sem fundo",
          run: save("png", (t) => {
            if (!selectionRef.current.size) throw new Error("Selecione no quadro o que quer exportar.");
            return t.boardToPng(docRef.current, withSectionContents(docRef.current.elements, selectionRef.current));
          }),
        },
        { id: "jpg", label: "Imagem JPG", run: save("jpg", (t) => t.boardToJpg(docRef.current)) },
        { id: "pdf", label: "PDF", run: save("pdf", (t) => t.boardToPdf(docRef.current)) },
        { id: "svg", label: "Imagem SVG", run: save("svg", (t) => t.boardToSvg(docRef.current)) },
      ],
      present: [
        {
          id: "sections",
          label: "Apresentar as seções em tela cheia",
          run: () => {
            finishEdit();
            onPresent(<PresentBoard doc={docRef.current} onClose={() => onPresent(null)} />);
          },
        },
      ],
    });
    return () => registerCommands?.(null);
  }, [fileName, finishEdit, onPresent, registerCommands]);

  // ---------------- vista
  const stageSize = () => ({ width: stageRef.current.clientWidth, height: stageRef.current.clientHeight });
  const showBox = useCallback((box, options) => {
    const { width, height } = stageSize();
    setView(fitView(box, width, height, options));
  }, []);
  const showAll = useCallback(() => {
    const { page, elements } = docRef.current;
    showBox(page ? pageBox(page) : paintedBounds(elements));
  }, [showBox]);
  useLayoutEffect(showAll, [showAll]);
  const zoomTo = useCallback((zoom) => {
    const { width, height } = stageSize();
    setView((v) => zoomAt(v, typeof zoom === "function" ? zoom(v.zoom) : zoom, width / 2, height / 2));
  }, []);
  useEffect(() => {
    const stage = stageRef.current;
    const onWheel = (e) => {
      if (e.target.closest?.(".gq-pop__box")) return;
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
  const toBoard = (e) => {
    const rect = stageRef.current.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (e.clientX - rect.left - v.x) / v.zoom, y: (e.clientY - rect.top - v.y) / v.zoom };
  };
  const viewCenter = () => {
    const { width, height } = stageSize();
    const v = viewRef.current;
    return { x: (width / 2 - v.x) / v.zoom, y: (height / 2 - v.y) / v.zoom };
  };

  // ---------------- adicionar
  /** Seção nova entra atrás de tudo, para não cobrir o que já está ali. */
  const withNew = (elements, added) => [
    ...added.filter((el) => el.type === "section"),
    ...elements,
    ...added.filter((el) => el.type !== "section"),
  ];
  const add = useCallback((type, props = {}, at = null) => {
    if (readOnly) return;
    finishEdit();
    let p = at || viewCenter();
    // Adicionar várias vezes no mesmo lugar não empilha uma em cima da outra
    const taken = (q) => docRef.current.elements.some((el) => el.type !== "line" && Math.hypot(centerOf(el).x - q.x, centerOf(el).y - q.y) < 4);
    while (!at && taken(p)) p = { x: p.x + 24, y: p.y + 24 };
    let el = createElement(type, props);
    if (type === "line") el = { ...el, a: { x: p.x - 80, y: p.y }, b: { x: p.x + 80, y: p.y } };
    else {
      el = withTextHeight(el);
      el = { ...el, x: p.x - el.w / 2, y: p.y - el.h / 2 };
    }
    changeElements((list) => withNew(list, [el]));
    select([el.id]);
    setTool("select");
    stageRef.current.focus({ preventScroll: true });
  }, [changeElements, finishEdit, readOnly, select]);

  const addTemplate = (elements) => {
    const measured = elements.map(withTextHeight);
    const { page } = docRef.current;
    if (page) {
      // Cabe inteiro na página, no centro
      const area = paintedBounds(measured);
      const k = Math.min((page.w * 0.9) / area.w, (page.h * 0.9) / area.h);
      const fitted = measured.map((el) => withTextHeight(scaleElement(el, area, k)));
      const added = fitted.map((el) => moveElement(el, (page.w - area.w * k) / 2 - area.x, (page.h - area.h * k) / 2 - area.y));
      changeElements((list) => [...list, ...added]);
      select([]);
      return;
    }
    const existing = boundsOfAll(docRef.current.elements);
    const box = boundsOfAll(measured);
    const moved = existing
      ? measured.map((el) => moveElement(el, existing.x + existing.w + 120 - box.x, existing.y - box.y))
      : measured;
    change((d) => ({ ...d, elements: [...d.elements, ...moved] }));
    select([]);
    showBox(paintedBounds(moved));
  };

  const addImages = useCallback(async (files, at = null) => {
    if (readOnly) return;
    const p = at || viewCenter();
    const added = [];
    const media = {};
    for (const file of files) {
      try {
        const image = await readImage(file);
        const id = newId();
        const { w, h } = imageSize(image, docRef.current.page);
        media[id] = image.src;
        const offset = added.length * 30;
        added.push(createElement("image", { mediaId: id, w, h, x: p.x - w / 2 + offset, y: p.y - h / 2 + offset }));
      } catch (err) {
        appNotify.error("Imagem não adicionada", err.message);
      }
    }
    if (!added.length) return added;
    change((d) => ({ ...d, media: { ...d.media, ...media }, elements: [...d.elements, ...added] }));
    select(added.map((el) => el.id));
    return added;
  }, [change, readOnly, select]);
  const addMedia = async (id) => {
    const image = new Image();
    image.src = docRef.current.media[id];
    await image.decode().catch(() => {});
    add("image", { mediaId: id, ...imageSize({ w: image.naturalWidth || 300, h: image.naturalHeight || 300 }, docRef.current.page) });
  };

  // ---------------- textos dentro de uma imagem
  const openImageTexts = (id) => {
    finishEdit();
    imageBaseRef.current = docRef.current;
    setImageId(id);
  };
  /** A edição inteira de uma imagem conta como um desfazer do quadro. */
  const closeImageTexts = () => {
    setImageId(null);
    commit(imageBaseRef.current);
  };
  const putImageTexts = (edit, media) => {
    const d = docRef.current;
    put({ ...d, media: { ...d.media, ...media }, elements: d.elements.map((el) => (el.id === imageId ? { ...el, edit } : el)) });
    notifyChange();
  };
  const addImageForTexts = async (file) => {
    const [added] = await addImages([file]);
    if (!added) return;
    if (imageId) commit(imageBaseRef.current);
    openImageTexts(added.id);
  };

  // ---------------- editor de foto
  const openPhoto = async (id) => {
    finishEdit();
    const { media, elements } = docRef.current;
    const el = elements.find((item) => item.id === id);
    if (!media[el?.mediaId]) return;
    let src = media[el.mediaId];
    let camadas = media[el.foto] || null;
    if (temTextoMudado(el.edit)) {
      // Os textos trocados viram parte da foto; as camadas antigas não têm eles
      const patchOf = (r) => { const p = el.edit.patches[r.id]; return p && media[p.media] ? { ...p, src: media[p.media] } : null; };
      try {
        src = await readAsDataUrl(await renderImage({ src, edit: el.edit, patchOf, type: "image/png" }));
        camadas = null;
      } catch (err) {
        appNotify.error("Não foi possível abrir a foto", err.message);
        return;
      }
    }
    setPhoto({ id, src, camadas });
  };
  const savePhoto = (result) => {
    change((d) => withPhotoPage(comFotoEditada(d, photo.id, result, newId), photo.id, result));
    setPhoto(null);
    if (docRef.current.page?.photo) showAll();
  };

  /** Imagem → elementos soltos, ao lado; a imagem de partida fica como está. */
  const splitElements = async (id) => {
    if (splitRef.current) return;
    finishEdit();
    const el = docRef.current.elements.find((item) => item.id === id);
    const job = { tool: null, stopped: false };
    splitRef.current = job;
    setSplitting("Abrindo a imagem…");
    try {
      const at = { x: el.x + el.w + 60, y: el.y, w: el.w };
      const { list, media, photo } = await splitImage({
        src: docRef.current.media[el.mediaId], edit: el.edit, at, newId,
        progress: (text) => !job.stopped && setSplitting(text),
        onOpen: (tool) => { job.tool = tool; if (job.stopped) tool.close(); },
      });
      if (job.stopped) return;
      const added = list.map(([type, props]) => withTextHeight(createElement(type, props)));
      if (added.length < 2) {
        appNotify.error("Nada para separar", photo
          ? "Esta imagem é uma foto inteira, sem textos. Separar objetos de fotos ainda não é possível."
          : "Não encontrei textos nem figuras sobre o fundo.");
        return;
      }
      change((d) => ({ ...d, media: { ...d.media, ...media }, elements: [...d.elements, ...added] }));
      select([]);
      showBox(paintedBounds([el, ...added]));
      const count = added.length - (added[0].locked ? 1 : 0);
      appNotify.success(`${count} ${count === 1 ? "elemento separado" : "elementos separados"}`, photo
        ? "O fundo é uma foto: só os textos saíram dela."
        : "A imagem original continua ao lado. Para reescrever letras desenhadas, selecione todas da palavra e clique em Virar texto.");
    } catch (err) {
      if (!job.stopped) appNotify.error("Não foi possível separar a imagem", err.message);
    } finally {
      if (splitRef.current === job) { splitRef.current = null; setSplitting(null); }
    }
  };
  /** Letras que são imagens → um texto só, no lugar delas. */
  const turnIntoText = async () => {
    if (splitRef.current) return;
    finishEdit();
    const ids = new Set(selectionRef.current);
    const elements = docRef.current.elements.filter((el) => ids.has(el.id) && el.type === "image");
    if (!elements.length) return;
    const job = { tool: null, stopped: false };
    splitRef.current = job;
    setSplitting("Lendo as letras…");
    try {
      const { media } = docRef.current;
      const props = await imagesToText({
        elements, srcOf: (el) => media[el.mediaId],
        onOpen: (tool) => { job.tool = tool; if (job.stopped) tool.close(); },
      });
      if (job.stopped) return;
      if (!props) {
        appNotify.error("Não consegui ler estas letras", "Selecione todas as letras de uma palavra só, sem outras figuras junto.");
        return;
      }
      const text = withTextHeight(createElement("text", props));
      const last = elements[elements.length - 1].id;
      change((d) => ({
        ...d,
        elements: removeElements(d.elements.flatMap((el) => (el.id === last ? [el, text] : [el])), ids),
      }));
      select([text.id]);
    } catch (err) {
      if (!job.stopped) appNotify.error("Não foi possível virar texto", err.message);
    } finally {
      if (splitRef.current === job) { splitRef.current = null; setSplitting(null); }
    }
  };
  const stopSplit = useCallback(() => {
    const job = splitRef.current;
    if (!job) return;
    job.stopped = true;
    job.tool?.close();
    splitRef.current = null;
    setSplitting(null);
  }, []);
  useEffect(() => stopSplit, [stopSplit]);

  // ---------------- ações da seleção
  const update = useCallback((fn, key) => {
    const ids = selectionRef.current;
    changeElements((list) => list.map((el) => (ids.has(el.id) && !el.locked ? withTextHeight(fn(el)) : el)), key);
  }, [changeElements]);
  const patch = useCallback(
    (values, types = null, key = null) =>
      update((el) => (!types || types.includes(el.type) ? { ...el, ...values } : el), key && `${key}:${[...selectionRef.current].join()}`),
    [update]
  );
  const removeSelected = useCallback(() => {
    const ids = new Set(docRef.current.elements.filter((el) => selectionRef.current.has(el.id) && !el.locked).map((el) => el.id));
    if (!ids.size) return;
    changeElements((list) => removeElements(list, ids));
    select([]);
  }, [changeElements, select]);
  const chosen = () => {
    const ids = withSectionContents(docRef.current.elements, selectionRef.current);
    return docRef.current.elements.filter((el) => ids.has(el.id));
  };
  const duplicate = useCallback(() => {
    const copies = cloneElements(chosen(), 24, 24);
    if (!copies.length) return;
    changeElements((list) => [...list, ...copies]);
    select(copies.map((el) => el.id));
  }, [changeElements, select]);
  const toggleLock = useCallback(() => {
    const ids = selectionRef.current;
    const locked = !docRef.current.elements.some((el) => ids.has(el.id) && el.locked);
    changeElements((list) => list.map((el) => (ids.has(el.id) ? { ...el, locked } : el)));
  }, [changeElements]);
  const setGroup = useCallback((groupId) => update((el) => ({ ...el, groupId })), [update]);
  const order = useCallback((where) => changeElements((list) => reorder(list, selectionRef.current, where)), [changeElements]);
  const nudge = useCallback((dx, dy, key) => {
    const ids = withSectionContents(docRef.current.elements, selectionRef.current);
    changeElements((list) => list.map((el) => (ids.has(el.id) && !el.locked ? moveElement(el, dx, dy, ids) : el)), key);
  }, [changeElements]);
  const arrangeSelected = (how) => {
    const byId = byIdOf(docRef.current.elements);
    const blocks = new Map();
    for (const el of docRef.current.elements)
      if (selectionRef.current.has(el.id) && !el.locked) {
        const key = el.groupId || el.id;
        blocks.set(key, [...(blocks.get(key) || []), el]);
      }
    const keys = [...blocks.keys()];
    if (keys.length < 2) return;
    const moves = arrange([...blocks.values()].map((list) => unionBox(list.map((el) => boundsOf(el, byId)))), how);
    update((el) => {
      const move = moves[keys.indexOf(el.groupId || el.id)];
      return moveElement(el, move.dx, move.dy, selectionRef.current);
    });
  };

  // ---------------- ponteiro
  /** Ponta de linha perto de um elemento gruda no lado mais próximo. */
  const attach = (p, except = []) => {
    const reach = 14 / viewRef.current.zoom;
    const { elements } = docRef.current;
    for (let i = elements.length - 1; i >= 0; i -= 1) {
      const el = elements[i];
      if (el.type === "line" || el.type === "section" || el.type === "draw" || except.includes(el.id)) continue;
      const b = boundsOf(el);
      if (contains({ x: b.x - reach, y: b.y - reach, w: b.w + reach * 2, h: b.h + reach * 2 }, p)) {
        const { side, x, y } = nearestSide(el, p);
        return { x, y, ref: el.id, side };
      }
    }
    return { x: p.x, y: p.y };
  };
  const cellAt = (el, p) => {
    const c = centerOf(el);
    const q = rotate(p.x - c.x, p.y - c.y, -el.rotation);
    const index = (value, size, count) => Math.min(count - 1, Math.max(0, Math.floor(((value + size / 2) / size) * count)));
    return { r: index(q.y, el.h, el.rows), c: index(q.x, el.w, el.cols) };
  };
  const eraseAt = (e) => {
    const id = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("[data-id]")?.dataset.id;
    const el = docRef.current.elements.find((item) => item.id === id);
    if (el?.type === "draw" && !el.locked)
      put({ ...docRef.current, elements: docRef.current.elements.filter((item) => item !== el) });
  };

  const onPointerDown = (e) => {
    if (e.target.closest(".gq-ui")) return;
    finishEdit();
    stageRef.current.focus({ preventScroll: true });
    if (e.button === 1 || (e.button === 0 && (tool === "hand" || spaceRef.current || readOnly))) {
      e.preventDefault();
      dragRef.current = { mode: "pan", x: e.clientX, y: e.clientY, view: viewRef.current };
      setOverlay({ panning: true });
      stageRef.current.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0) return;
    const p = toBoard(e);
    const base = docRef.current;
    const start = { base, start: p, cx: e.clientX, cy: e.clientY, moved: false };
    const byId = byIdOf(base.elements);
    const handle = e.target.closest("[data-handle]")?.dataset.handle;
    const ids = selectionRef.current;
    if (handle) {
      const list = base.elements.filter((el) => ids.has(el.id));
      const [one] = list;
      if (handle === "a" || handle === "b") dragRef.current = { ...start, mode: "end", id: one.id, end: handle };
      else if (handle.startsWith("link-")) {
        const side = handle.slice(5);
        const line = createElement("line", { ...lineProps, a: { ...anchorPoint(one, side), ref: one.id, side }, b: { x: p.x, y: p.y } });
        dragRef.current = { ...start, mode: "line", line };
      } else if (handle === "rotate") dragRef.current = { ...start, mode: "rotate", el: one };
      else if (list.length === 1) dragRef.current = { ...start, mode: "resize", el: one, handle };
      else dragRef.current = { ...start, mode: "scale", box: boundsOfAll(list, byId), handle };
    } else if (tool === "pen" || tool === "marker") {
      dragRef.current = { ...start, mode: "pen", points: [p] };
      setOverlay({ draft: createElement("draw", { ...pen[tool], ...drawFromPoints([p]), marker: tool === "marker" }) });
    } else if (tool === "eraser") {
      dragRef.current = { ...start, mode: "erase" };
      eraseAt(e);
    } else if (tool === "line") {
      const line = createElement("line", { ...lineProps, a: attach(p), b: { x: p.x, y: p.y } });
      dragRef.current = { ...start, mode: "line", line };
    } else if (CREATE.includes(tool)) dragRef.current = { ...start, mode: "create", type: tool };
    else {
      const node = e.target.closest("[data-id]");
      const el = byId.get(node?.dataset.id);
      const onBody = el?.type === "section" && !e.target.closest("[data-title]") && !e.target.closest("text");
      if (!el || (onBody && !ids.has(el.id))) {
        // Dentro de uma seção: arrastar escolhe o que está ali; só clicar escolhe a seção
        dragRef.current = { ...start, mode: "marquee", click: el?.id, keep: e.shiftKey ? [...ids] : [] };
        if (!e.shiftKey) select([]);
      } else {
        if (e.shiftKey) {
          const next = new Set(ids);
          const members = el.groupId ? base.elements.filter((item) => item.groupId === el.groupId).map((item) => item.id) : [el.id];
          const had = ids.has(el.id);
          for (const id of members) had ? next.delete(id) : next.add(id);
          select(next);
          if (had) return;
        } else if (!ids.has(el.id)) select([el.id]);
        const moving = new Set(
          [...withSectionContents(base.elements, selectionRef.current)].filter((id) => !byId.get(id).locked)
        );
        const free = base.elements.filter((item) => moving.has(item.id));
        const area = { x: -viewRef.current.x / viewRef.current.zoom, y: -viewRef.current.y / viewRef.current.zoom, w: stageSize().width / viewRef.current.zoom, h: stageSize().height / viewRef.current.zoom };
        dragRef.current = {
          ...start, mode: "move", moving, copy: e.altKey,
          box: free.length ? boundsOfAll(free, byId) : null,
          others: [...(base.page ? [pageBox(base.page)] : []), ...base.elements
            .filter((item) => !moving.has(item.id) && item.type !== "line" && item.type !== "draw")
            .map((item) => boundsOf(item))]
            .filter((b) => b.x < area.x + area.w && b.x + b.w > area.x && b.y < area.y + area.h && b.y + b.h > area.y),
        };
      }
    }
    stageRef.current.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e) => {
    const p = toBoard(e);
    pointerRef.current = p;
    const drag = dragRef.current;
    if (!drag) return;
    if (drag.mode === "pan") {
      setView({ ...drag.view, x: drag.view.x + e.clientX - drag.x, y: drag.view.y + e.clientY - drag.y });
      return;
    }
    if (!drag.moved && Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy) < 4 && drag.mode !== "pen") return;
    drag.moved = true;
    const { base } = drag;
    const dx = p.x - drag.start.x;
    const dy = p.y - drag.start.y;
    const replace = (next) => put({ ...base, elements: base.elements.map((el) => (el.id === next.id ? withTextHeight(next) : el)) });
    switch (drag.mode) {
      case "move": {
        if (!drag.box) return;
        let mx = dx;
        let my = dy;
        if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? (my = 0) : (mx = 0);
        const snap = e.ctrlKey ? { dx: 0, dy: 0, guides: [] }
          : snapMove({ ...drag.box, x: drag.box.x + mx, y: drag.box.y + my }, drag.others, 6 / viewRef.current.zoom);
        const shift = (el) => (drag.moving.has(el.id) ? moveElement(el, mx + snap.dx, my + snap.dy, drag.moving) : el);
        if (drag.copy && !drag.copies) {
          drag.copies = cloneElements(base.elements.filter((el) => drag.moving.has(el.id)));
          drag.moving = new Set(drag.copies.map((el) => el.id));
        }
        put({ ...base, elements: [...base.elements, ...(drag.copies || [])].map(shift) });
        setOverlay({ guides: snap.guides });
        break;
      }
      case "resize": {
        const { el, handle } = drag;
        const corner = handle.length === 2;
        const ratio = corner && (["image", "text", "note", "draw"].includes(el.type) !== e.shiftKey);
        const box = resizeBox(el, handle, dx, dy, ratio);
        replace(el.type === "text" && corner ? { ...el, ...box, size: Math.max(4, (el.size * box.w) / el.w) } : withBox(el, box));
        break;
      }
      case "scale": {
        const box = resizeBox(drag.box, drag.handle, dx, dy, true);
        const [sx, sy] = HANDLES[drag.handle];
        const origin = { x: sx < 0 ? drag.box.x + drag.box.w : drag.box.x, y: sy < 0 ? drag.box.y + drag.box.h : drag.box.y };
        const k = box.w / drag.box.w;
        put({ ...base, elements: base.elements.map((el) => (selectionRef.current.has(el.id) && !el.locked ? withTextHeight(scaleElement(el, origin, k)) : el)) });
        break;
      }
      case "rotate": {
        const c = centerOf(drag.el);
        let angle = (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI - 90; // a alça fica embaixo
        angle = e.shiftKey ? Math.round(angle / 15) * 15 : Math.round(angle);
        for (const straight of [-270, -180, -90, 0, 90]) if (Math.abs(angle - straight) < 4) angle = straight;
        replace({ ...drag.el, rotation: (angle + 360) % 360 });
        break;
      }
      case "end": {
        const line = base.elements.find((el) => el.id === drag.id);
        const other = line[drag.end === "a" ? "b" : "a"].ref;
        const end = attach(p, [other]);
        replace({ ...line, [drag.end]: end });
        setOverlay({ target: end.ref });
        break;
      }
      case "line": {
        const end = attach(p, [drag.line.a.ref]);
        drag.line = { ...drag.line, b: end };
        setOverlay({ draft: drag.line, target: end.ref });
        break;
      }
      case "pen": {
        const last = drag.points[drag.points.length - 1];
        if (Math.hypot(p.x - last.x, p.y - last.y) * viewRef.current.zoom < 2) return;
        drag.points.push(p);
        setOverlay(({ draft }) => ({ draft: { ...draft, ...drawFromPoints(drag.points) } }));
        break;
      }
      case "erase":
        eraseAt(e);
        break;
      default: // create, marquee
        drag.area = boxFrom(drag.start, p);
        setOverlay({ marquee: drag.area });
        if (drag.mode === "marquee") {
          const byId = byIdOf(base.elements);
          const hit = base.elements.filter((el) => {
            if (el.locked) return false;
            const b = boundsOf(el, byId);
            // Seção e linha só entram inteiras: é fácil passar por cima delas sem querer
            if (el.type === "section" || el.type === "line") return inside(drag.area, b);
            return b.x < drag.area.x + drag.area.w && b.x + b.w > drag.area.x && b.y < drag.area.y + drag.area.h && b.y + b.h > drag.area.y;
          });
          select([...drag.keep, ...hit.map((el) => el.id)]);
        }
    }
  };

  const onPointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    setOverlay({});
    const { base } = drag;
    if (drag.mode === "pan") return;
    if (drag.mode === "marquee") {
      if (!drag.moved && drag.click) select([...drag.keep, drag.click]);
      return;
    }
    if (drag.mode === "pen") {
      const el = createElement("draw", { ...pen[tool], ...drawFromPoints(drag.points), marker: tool === "marker" });
      changeElements((list) => [...list, el]);
      return;
    }
    if (drag.mode === "line") {
      const { line } = drag;
      // Clique sem arrastar: uma linha de tamanho comum
      if (!drag.moved) line.b = { x: line.a.x + 160, y: line.a.y };
      changeElements((list) => [...list, line]);
      select([line.id]);
      setTool("select");
      return;
    }
    if (drag.mode === "create") {
      const { type, area } = drag;
      const props = type === "shape" ? { shape: shapeId } : type === "note" ? { fill: noteFill } : {};
      let el = createElement(type, props);
      const { w, h } = DEFAULTS[type];
      if (area && area.w > 10 && (area.h > 10 || type === "text")) {
        const side = Math.max(area.w, area.h);
        el = { ...el, ...(type === "note" ? { ...area, w: side, h: side } : area) };
      } else el = { ...el, x: drag.start.x - (type === "text" ? 0 : w / 2), y: drag.start.y - h / 2 };
      el = withTextHeight(el);
      const next = { ...docRef.current, elements: withNew(docRef.current.elements, [el]) };
      put(next);
      setTool("select");
      select([el.id]);
      if (type === "note" || type === "text") startEdit(el.id, null, base);
      else commit(base);
      return;
    }
    if (drag.copies) select(drag.copies.map((el) => el.id));
    commit(base);
  };

  const onDoubleClick = (e) => {
    if (readOnly || tool !== "select" || e.target.closest(".gq-ui")) return;
    // Com o ponteiro capturado, o alvo do evento é o quadro: procura o que está embaixo
    const id = document.elementsFromPoint(e.clientX, e.clientY).map((n) => n.closest?.("[data-id]")?.dataset.id).find(Boolean);
    const el = docRef.current.elements.find((item) => item.id === id);
    if (!el || el.locked) return;
    if (el.type === "image" && doc.media[el.mediaId]) openImageTexts(el.id);
    if (!TEXT_TYPES.includes(el.type)) return;
    select([el.id]);
    startEdit(el.id, el.type === "table" ? cellAt(el, toBoard(e)) : null);
  };

  // ---------------- teclado
  const keysRef = useRef(null);
  keysRef.current = (e) => {
    if (document.querySelector(".modal.show, .gq-present, .gqi, .gqf")) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    const run = (action) => { e.preventDefault(); action(); };
    if (ctrl && ["b", "i", "u"].includes(key) && (editingRef.current || !isField(e.target)) && selectionRef.current.size) {
      const name = { b: "bold", i: "italic", u: "underline" }[key];
      const el = docRef.current.elements.find((item) => selectionRef.current.has(item.id) && TEXT_TYPES.includes(item.type));
      if (el) run(() => patch({ [name]: !el[name] }, TEXT_TYPES));
      return;
    }
    if (isField(e.target)) return;
    if (e.key === " " && !e.target.closest?.("button")) {
      e.preventDefault();
      spaceRef.current = true;
      setOverlay((o) => (o.panning || dragRef.current ? o : { ...o, space: true }));
      return;
    }
    if (ctrl) {
      if (key === "z") run(e.shiftKey ? redo : undo);
      else if (key === "y") run(redo);
      else if (key === "a") run(() => select(docRef.current.elements.filter((el) => !el.locked).map((el) => el.id)));
      else if (key === "d") run(duplicate);
      else if (key === "g") run(() => setGroup(e.shiftKey ? null : newId()));
      else if (e.code === "BracketRight" || key === "]" || key === "}") run(() => order(e.shiftKey ? "front" : "forward"));
      else if (e.code === "BracketLeft" || key === "[" || key === "{") run(() => order(e.shiftKey ? "back" : "backward"));
      else if (key === "+" || key === "=") run(() => zoomTo((z) => z * 1.2));
      else if (key === "-") run(() => zoomTo((z) => z / 1.2));
      else if (key === "0") run(() => zoomTo(1));
      return;
    }
    if (e.altKey) return;
    const step = e.shiftKey ? 10 : 1;
    const arrows = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (arrows[e.key] && !e.target.closest?.(".gq-ui")) {
      if (selectionRef.current.size) run(() => nudge(...arrows[e.key], `nudge:${[...selectionRef.current].join()}`));
      else run(() => setView((v) => ({ ...v, x: v.x - arrows[e.key][0] * 40, y: v.y - arrows[e.key][1] * 40 })));
    } else if (e.key === "Delete" || e.key === "Backspace") run(removeSelected);
    else if (e.key === "Escape") {
      if (dragRef.current?.base) {
        put(dragRef.current.base);
        dragRef.current = null;
        setOverlay({});
      } else if (tool !== "select") setTool("select");
      else select([]);
    } else if (e.key === "Enter" && !e.target.closest?.("button") && selectionRef.current.size === 1) {
      const el = docRef.current.elements.find((item) => selectionRef.current.has(item.id));
      if (TEXT_TYPES.includes(el.type) && !el.locked && !readOnly)
        run(() => startEdit(el.id, el.type === "table" ? { r: 0, c: 0 } : null));
    } else if (e.shiftKey && e.code === "Digit1") run(showAll);
    else if (!e.shiftKey && !readOnly && TOOL_KEYS[key]) run(() => setTool(TOOL_KEYS[key]));
  };
  useEffect(() => {
    const down = (e) => keysRef.current(e);
    const release = () => {
      spaceRef.current = false;
      setOverlay((o) => (o.space ? { ...o, space: false } : o));
    };
    const up = (e) => { if (e.key === " ") release(); };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", release);
    };
  }, []);

  // ---------------- copiar, recortar e colar
  useEffect(() => {
    const busy = (e) => isField(e.target) || document.querySelector(".modal.show, .gq-present, .gqi, .gqf");
    const copy = (e) => {
      if (busy(e) || !selectionRef.current.size) return;
      const elements = chosen();
      const { media } = buildQuadroPayload({ ...docRef.current, elements });
      e.preventDefault();
      e.clipboardData.setData(CLIP_MIME, JSON.stringify({ type: "gquadro", schemaVersion: 1, elements, media }));
      e.clipboardData.setData("text/plain", elements.map((el) => (el.type === "table" ? el.cells.map((r) => r.join("\t")).join("\n") : el.text)).filter(Boolean).join("\n"));
      if (e.type === "cut") removeSelected();
    };
    const paste = (e) => {
      if (busy(e) || readOnly) return;
      const board = e.clipboardData.getData(CLIP_MIME);
      const images = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/"));
      const text = e.clipboardData.getData("text/plain").trim();
      const at = pointerRef.current || viewCenter();
      e.preventDefault();
      if (board) {
        try {
          const { doc: from } = openQuadro(JSON.parse(board));
          const box = boundsOfAll(from.elements);
          if (!box) return;
          const copies = cloneElements(from.elements, at.x - box.x - box.w / 2, at.y - box.y - box.h / 2);
          change((d) => ({ ...d, media: { ...d.media, ...from.media }, elements: [...d.elements, ...copies] }));
          select(copies.map((el) => el.id));
        } catch { /* conteúdo de outro programa */ }
      } else if (images.length) addImages(images, at);
      else if (text) add("text", { text: text.slice(0, 20000), size: 20, w: Math.min(480, Math.max(120, text.length * 11)) }, at);
    };
    document.addEventListener("copy", copy);
    document.addEventListener("cut", copy);
    document.addEventListener("paste", paste);
    return () => {
      document.removeEventListener("copy", copy);
      document.removeEventListener("cut", copy);
      document.removeEventListener("paste", paste);
    };
  }, [add, addImages, change, readOnly, removeSelected, select]);

  const onDrop = (e) => {
    e.preventDefault();
    const item = e.dataTransfer.getData(ITEM_MIME);
    if (item) {
      const { type, props } = JSON.parse(item);
      add(type, props, toBoard(e));
      return;
    }
    const files = [...e.dataTransfer.files];
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (images.length) addImages(images, toBoard(e));
    else if (files.length) appNotify.error("Só imagens podem ser soltas no quadro", files[0].name);
  };

  // ---------------- tela
  const byId = useMemo(() => byIdOf(doc.elements), [doc.elements]);
  const selected = doc.elements.filter((el) => selection.has(el.id));
  const one = selected.length === 1 ? selected[0] : null;
  const editedImage = imageId && byId.get(imageId);
  const pictures = useMemo(() => Object.fromEntries(Object.entries(doc.media).filter(([id]) => !id.startsWith(PATCH_PREFIX))), [doc.media]);
  const locked = selected.some((el) => el.locked);
  const box = selected.length ? boundsOfAll(selected, byId) : null;
  const { zoom } = view;
  const { page } = doc;
  const px = (n) => n / zoom;
  const dragging = Boolean(dragRef.current?.moved);
  const editEl = editing && byId.get(editing.id);
  const step = (() => {
    let size = 24 * zoom;
    while (size < 14) size *= 2;
    while (size > 60) size /= 2;
    return size;
  })();
  const target = overlay.target && byId.get(overlay.target);
  const cursor = overlay.panning ? "grabbing"
    : tool === "hand" || overlay.space || readOnly ? "grab"
    : tool === "select" ? "default"
    : tool === "text" ? "text" : "crosshair";
  const patterns = {
    dots: `radial-gradient(circle, rgba(100,116,139,.45) 1px, transparent 1.4px)`,
    grid: `linear-gradient(rgba(100,116,139,.18) 1px, transparent 1px), linear-gradient(90deg, rgba(100,116,139,.18) 1px, transparent 1px)`,
    none: "none",
  };

  const toolButton = (id, label, Icon) => (
    <button
      type="button"
      className={`gq-tool ${tool === id ? "active" : ""}`}
      aria-pressed={tool === id}
      aria-label={label}
      title={label}
      onClick={() => { setTool(id); select([]); }}
    >
      <Icon size={20} aria-hidden="true" />
    </button>
  );
  const pick = (id, action, close) => () => { action(); setTool(id); select([]); close(); };
  const LineIcon = LINES.find((l) => l.props === lineProps).icon;

  return (
    <div className={`gq ${editedImage ? "gq--image" : ""} ${photo ? "gq--foto" : ""}`}>
      {!readOnly && (
        <SidePanel
          tab={panel}
          onTab={setPanel}
          media={pictures}
          onAdd={add}
          onTemplate={addTemplate}
          onPickImages={() => fileInputRef.current.click()}
          onAddMedia={addMedia}
          onImageTexts={addImageForTexts}
        />
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          addImages([...e.target.files]);
          e.target.value = "";
        }}
      />
      <div
        ref={stageRef}
        className="gq-stage"
        data-testid="gq-stage"
        tabIndex={0}
        role="application"
        aria-label="Quadro"
        style={{
          cursor,
          backgroundColor: page ? "var(--office-tools)" : doc.background.color,
          backgroundImage: page ? "none" : patterns[doc.background.pattern],
          backgroundSize: `${step}px ${step}px`,
          backgroundPosition: `${view.x - (doc.background.pattern === "dots" ? step / 2 : 0)}px ${view.y - (doc.background.pattern === "dots" ? step / 2 : 0)}px`,
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={onDoubleClick}
        onDragOver={(e) => !readOnly && e.preventDefault()}
        onDrop={readOnly ? undefined : onDrop}
      >
        <svg className="gq-svg" width="100%" height="100%">
          <g transform={`translate(${view.x} ${view.y}) scale(${zoom})`}>
            {page && <rect className="gq-page" width={page.w} height={page.h} fill={doc.background.color} />}
            <Elements doc={doc} editing={editing} />
            {overlay.draft && <Elements doc={{ ...doc, elements: [...(overlay.draft.type === "line" ? doc.elements.filter((el) => el.id === overlay.draft.a.ref || el.id === overlay.draft.b.ref) : []), overlay.draft] }} />}
            {/* O que passa da página não sai na imagem: fica apagado */}
            {page && <path className="gq-outside" fillRule="evenodd" d={`M-99999 -99999H199999V199999H-99999Z M0 0H${page.w}V${page.h}H0Z`} />}

            <g className="gq-over" fill="none" strokeWidth={px(1.5)}>
              {selected.length > 1 && selected.filter((el) => el.type !== "line").map((el) => (
                <rect key={el.id} x={el.x} y={el.y} width={el.w} height={el.h} transform={`rotate(${el.rotation} ${el.x + el.w / 2} ${el.y + el.h / 2})`} opacity={0.6} />
              ))}
              {target && <rect x={target.x} y={target.y} width={target.w} height={target.h} strokeWidth={px(3)} transform={`rotate(${target.rotation} ${target.x + target.w / 2} ${target.y + target.h / 2})`} />}
              {selected.length > 1 && <rect {...{ x: box.x, y: box.y, width: box.w, height: box.h }} />}
              {selected.length > 1 && !locked && !dragging && ["nw", "ne", "se", "sw"].map((id) => (
                <circle key={id} className="gq-handle" data-handle={id} style={{ cursor: `${id}-resize` }} cx={box.x + (HANDLES[id][0] > 0 ? box.w : 0)} cy={box.y + (HANDLES[id][1] > 0 ? box.h : 0)} r={px(6)} />
              ))}
              {one && one.type !== "line" && (
                <g transform={`translate(${one.x + one.w / 2} ${one.y + one.h / 2}) rotate(${one.rotation})`}>
                  <rect x={-one.w / 2} y={-one.h / 2} width={one.w} height={one.h} strokeDasharray={locked ? `${px(5)} ${px(4)}` : undefined} />
                  {!locked && !readOnly && !editing && (
                    <>
                      {Object.entries(HANDLES).filter(([id]) => (one.type === "text" ? id !== "n" && id !== "s" : true)).map(([id, [sx, sy]]) => (
                        id.length === 2 ? (
                          <circle key={id} className="gq-handle" data-handle={id} style={{ cursor: `${id}-resize` }} cx={(sx * one.w) / 2} cy={(sy * one.h) / 2} r={px(6)} />
                        ) : (
                          <rect
                            key={id}
                            className="gq-handle"
                            data-handle={id}
                            style={{ cursor: sx ? "ew-resize" : "ns-resize" }}
                            x={(sx * one.w) / 2 - px(sx ? 3.5 : 9)}
                            y={(sy * one.h) / 2 - px(sx ? 9 : 3.5)}
                            width={px(sx ? 7 : 18)}
                            height={px(sx ? 18 : 7)}
                            rx={px(3.5)}
                          />
                        )
                      ))}
                      {!dragging && one.type !== "section" && one.type !== "draw" && SIDES.map((side) => {
                        const [sx, sy] = { t: [0, -1], r: [1, 0], b: [0, 1], l: [-1, 0] }[side];
                        return (
                          <circle key={side} className="gq-link" data-handle={`link-${side}`} cx={sx * (one.w / 2 + px(22))} cy={sy * (one.h / 2 + px(22))} r={px(5)}>
                            <title>Arraste para ligar a outro elemento</title>
                          </circle>
                        );
                      })}
                      {/* A seção não gira: o conteúdo dela ficaria para trás */}
                      {one.type !== "section" && (
                        <g className="gq-rotate" data-handle="rotate" transform={`translate(0 ${one.h / 2 + px(50)}) scale(${px(1)})`}>
                          <title>Girar</title>
                          <circle r={12} strokeWidth={1} />
                          <RotateCw x={-7} y={-7} size={14} />
                        </g>
                      )}
                    </>
                  )}
                </g>
              )}
              {one?.type === "line" && (() => {
                const geo = lineGeometry(one, byId.get(one.a.ref), byId.get(one.b.ref));
                return (
                  <>
                    <path d={geo.d} opacity={0.5} />
                    {!locked && ["a", "b"].map((end) => <circle key={end} className="gq-handle" data-handle={end} cx={geo[end].x} cy={geo[end].y} r={px(6)} />)}
                  </>
                );
              })()}
              {overlay.marquee && <rect className="gq-marquee" x={overlay.marquee.x} y={overlay.marquee.y} width={overlay.marquee.w} height={overlay.marquee.h} strokeWidth={px(1)} />}
              {overlay.guides?.map((g) => (
                <path key={g.axis} className="gq-guide" strokeWidth={px(1)} d={g.axis === "x" ? `M${g.at} ${g.from} V${g.to}` : `M${g.from} ${g.at} H${g.to}`} />
              ))}
            </g>
          </g>
        </svg>

        {editEl && (
          <TextField el={editEl} cell={editing.cell} view={view} onInput={editText} onDone={finishEdit} onNextCell={nextCell} />
        )}

        {!readOnly && (
          <div className="gq-ui gq-palette" role="toolbar" aria-label="Ferramentas" aria-orientation="vertical">
            {toolButton("select", "Selecionar (V)", MousePointer2)}
            {toolButton("hand", "Mover a tela (H ou espaço)", Hand)}
            {toolButton("section", "Seção (S)", Frame)}
            <span className="gq-sep" />
            {toolButton("pen", "Caneta (P)", Pencil)}
            {toolButton("marker", "Marca-texto (M)", Highlighter)}
            {toolButton("eraser", "Borracha: apaga traços (E)", Eraser)}
            <span className="gq-sep" />
            <Pop label="Formas (R)" className={tool === "shape" ? "active" : ""} button={<ShapeIcon id={shapeId} size={22} />}>
              {(close) => (
                <div className="gq-grid gq-grid--pop">
                  {SHAPES.map((s) => (
                    <button key={s.id} type="button" className="gq-item" aria-label={s.label} title={s.label} onClick={pick("shape", () => setShapeId(s.id), close)}><ShapeIcon id={s.id} size={22} /></button>
                  ))}
                </div>
              )}
            </Pop>
            <Pop label="Linhas (L)" className={tool === "line" ? "active" : ""} button={<LineIcon size={20} aria-hidden="true" />}>
              {(close) => (
                <div className="gq-list">
                  {LINES.map(({ label, icon: Icon, props }) => (
                    <button key={label} type="button" className="gq-menu-item" onClick={pick("line", () => setLineProps(props), close)}><Icon size={18} aria-hidden="true" /> {label}</button>
                  ))}
                </div>
              )}
            </Pop>
            <Pop label="Notas (N)" className={tool === "note" ? "active" : ""} button={<StickyNote size={20} fill={noteFill} color="#475569" aria-hidden="true" />}>
              {(close) => (
                <div className="gq-colors">
                  {NOTE_COLORS.map((c, i) => (
                    <button key={c} type="button" className="gq-swatch" style={{ "--c": c }} aria-label={`Nota, cor ${i + 1}`} onClick={pick("note", () => setNoteFill(c), close)} />
                  ))}
                </div>
              )}
            </Pop>
            {toolButton("text", "Texto (T)", Type)}
            {toolButton("table", "Tabela", Table)}
          </div>
        )}

        {!readOnly && (tool === "pen" || tool === "marker") && (
          <div className="gq-ui gq-context" role="toolbar" aria-label={tool === "pen" ? "Caneta" : "Marca-texto"}>
            <ColorPop label="Cor" value={pen[tool].stroke} onChange={(stroke) => setPen({ ...pen, [tool]: { ...pen[tool], stroke } })} />
            <label className="gq-slider">
              <span>Espessura</span>
              <input type="range" min={1} max={60} value={pen[tool].strokeWidth} onChange={(e) => setPen({ ...pen, [tool]: { ...pen[tool], strokeWidth: Number(e.target.value) } })} />
              <output>{pen[tool].strokeWidth}</output>
            </label>
          </div>
        )}
        {!readOnly && selected.length > 0 && !locked && tool === "select" && (
          <div className="gq-ui">
            <ContextBar
              selected={selected}
              onEditPhoto={openPhoto}
              onEditImage={openImageTexts}
              onSplitImage={splitElements}
              onImagesToText={turnIntoText}
              patch={patch}
              update={update}
              onOrder={order}
              onArrange={arrangeSelected}
              onGroup={() => setGroup(newId())}
              onUngroup={() => setGroup(null)}
            />
          </div>
        )}
        {!readOnly && box && !dragging && !editing && (
          <div
            className="gq-ui gq-mini"
            role="toolbar"
            aria-label="Ações da seleção"
            style={{
              left: `clamp(130px, ${view.x + (box.x + box.w / 2) * zoom}px, calc(100% - 70px))`,
              top: `clamp(112px, ${view.y + box.y * zoom - (one?.type === "section" ? 36 * zoom + 22 : 54)}px, calc(100% - 60px))`,
            }}
          >
            <button type="button" className="gq-icon" onClick={toggleLock} aria-label={locked ? "Desbloquear" : "Bloquear"} title={locked ? "Desbloquear" : "Bloquear"}>
              {locked ? <Lock size={16} aria-hidden="true" /> : <LockOpen size={16} aria-hidden="true" />}
            </button>
            {!locked && (
              <>
                <button type="button" className="gq-icon" onClick={duplicate} aria-label="Duplicar" title="Duplicar (Ctrl+D)"><Copy size={16} aria-hidden="true" /></button>
                <button type="button" className="gq-icon" onClick={removeSelected} aria-label="Excluir" title="Excluir (Delete)"><Trash2 size={16} aria-hidden="true" /></button>
              </>
            )}
          </div>
        )}

        {splitting && (
          <div className="gq-ui gqi-status gqi-status--board" role="status">
            <span className="gqi-spin" aria-hidden="true" />{splitting}
            <button type="button" className="gq-text-btn" onClick={stopSplit}>Cancelar</button>
          </div>
        )}
        <div className="gq-ui gq-bottom">
          {!readOnly && (
            <div className="gq-bar">
              <button type="button" className="gq-icon" onClick={undo} disabled={!history.undo} aria-label="Desfazer" title="Desfazer (Ctrl+Z)"><Undo2 size={16} aria-hidden="true" /></button>
              <button type="button" className="gq-icon" onClick={redo} disabled={!history.redo} aria-label="Refazer" title="Refazer (Ctrl+Y)"><Redo2 size={16} aria-hidden="true" /></button>
              <span className="gq-sep" />
              <Pop label={page ? "Fundo da página" : "Fundo do quadro"} button="Fundo" className="gq-tool--text">
                {() => (
                  <>
                    {!page && <div className="gq-row">
                      {PATTERNS.map((p) => (
                        <button key={p.id} type="button" className={`gq-text-btn ${doc.background.pattern === p.id ? "active" : ""}`} onClick={() => change((d) => ({ ...d, background: { ...d.background, pattern: p.id } }))}>{p.label}</button>
                      ))}
                    </div>}
                    <label className="gq-custom">
                      Cor do fundo
                      <input type="color" value={/^#[0-9a-f]{6}$/i.test(doc.background.color) ? doc.background.color : "#ffffff"} onChange={(e) => { const color = e.target.value; change((d) => ({ ...d, background: { ...d.background, color } }), "background"); }} />
                    </label>
                  </>
                )}
              </Pop>
              <BoardTimer />
            </div>
          )}
          <div className="gq-bar">
            <button type="button" className="gq-icon" onClick={() => zoomTo((z) => z / 1.2)} aria-label="Diminuir zoom" title="Diminuir zoom (Ctrl+-)"><Minus size={16} aria-hidden="true" /></button>
            <button type="button" className="gq-text-btn gq-zoom" onClick={() => zoomTo(1)} title="Voltar a 100% (Ctrl+0)">{Math.round(zoom * 100)}%</button>
            <button type="button" className="gq-icon" onClick={() => zoomTo((z) => z * 1.2)} aria-label="Aumentar zoom" title="Aumentar zoom (Ctrl++)"><Plus size={16} aria-hidden="true" /></button>
            <button type="button" className="gq-icon" onClick={showAll} aria-label="Ver tudo" title="Ver tudo (Shift+1)"><Maximize size={16} aria-hidden="true" /></button>
          </div>
        </div>
      </div>
      {photo && (
        <Suspense fallback={<div className="gqf-carregando" role="status">Abrindo o editor de foto…</div>}>
          <FotoEditor
            key={photo.id}
            src={photo.src}
            camadas={photo.camadas}
            nome={String(fileName || "imagem").replace(/\.gquadro$/i, "")}
            onMudou={notifyChange}
            onConcluir={savePhoto}
            onFechar={() => (photo.first ? onLeavePhoto() : setPhoto(null))}
            onSemMudanca={() => setPhoto(null)}
          />
        </Suspense>
      )}
      {editedImage && (
        <ImageTextEditor
          key={imageId}
          el={editedImage}
          media={doc.media}
          name={String(fileName || "imagem").replace(/\.gquadro$/i, "")}
          onChange={putImageTexts}
          onClose={closeImageTexts}
          onUpload={addImageForTexts}
        />
      )}
    </div>
  );
}

const blankImage = ({ w, h }) => {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, w, h);
  return { src: canvas.toDataURL("image/png"), w, h };
};

/**
 * gQuadro. Contrato do Escritório: recebe o conteúdo, registra getSnapshot e avisa mudanças.
 * Um trabalho novo começa pela escolha do formato; um arquivo abre direto.
 */
export default function QuadroEditor(props) {
  const { content, readOnly } = props;
  const [started, setStarted] = useState(null); // { content, photoId } escolhido na tela inicial
  if (!readOnly && !started && !Object.keys(content || {}).length) {
    const start = (doc, photoId = null) => setStarted({ content: buildQuadroPayload(doc), photoId });
    const startPhoto = ({ src, w, h }) => {
      const mediaId = newId();
      const image = createElement("image", { mediaId, w, h });
      start({ ...emptyQuadro({ w, h, print: false, photo: true }), elements: [image], media: { [mediaId]: src } }, image.id);
    };
    return (
      <StartScreen
        onPage={(page) => start(emptyQuadro(page))}
        onBoard={(elements) => start({ ...emptyQuadro(), elements: elements.map(withTextHeight) })}
        onOpenPhoto={(file) => readImage(file).then(startPhoto, (err) => appNotify.error("Não foi possível abrir a imagem", err.message))}
        onBlankPhoto={(page) => startPhoto(blankImage(page))}
      />
    );
  }
  return <Board {...props} {...started} onLeavePhoto={() => setStarted(null)} />;
}
