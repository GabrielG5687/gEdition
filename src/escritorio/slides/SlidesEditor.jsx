import React, {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AlertTriangle, X } from "lucide-react";
import { appNotify } from "../desktop/notify.js";
import MenuBar, { ContextMenu } from "../docs/MenuBar.jsx";
import { imageFromUrl, loadImage, prepareImage } from "../docs/imageFile.js";
import useCompact from "../useCompact.js";
import "../docs/docs.css";
import "./slides.css";
import BoxEditor from "./BoxEditor.jsx";
import Canvas from "./Canvas.jsx";
import Film from "./Film.jsx";
import Present, {
  BLOCKED,
  ONE_SCREEN,
  openPresenterWindow,
} from "./Present.jsx";
import SidePanel from "./SidePanel.jsx";
import { ElementView, MediaContext } from "./SlideView.jsx";
import {
  BackgroundDialog,
  ImageUrlDialog,
  LinkDialog,
  PageSetupDialog,
  ShortcutsDialog,
} from "./SlidesDialogs.jsx";
import { PrintSlides, SlidePicture } from "./SlidesOutput.jsx";
import SlidesToolbar from "./SlidesToolbar.jsx";
import { createMediaUrls } from "./mediaUrls.js";
import {
  cloneEl,
  emptyText,
  fontOf,
  plainText,
  shapeEl,
  textDoc,
  uid,
} from "./model.js";
import {
  drawnElement,
  elementName,
  grownHeight,
  isLeftover,
  mapCaret,
  slideName,
} from "./slidesCanvas.logic.js";
import { SlidesTooLargeError } from "./slidesCollab.logic.js";
import { buildSlidesPayload, openSlides } from "./slidesDocument.logic.js";
import { deckText, shownSlides } from "./slidesShow.logic.js";
import { buildMenus, canvasMenuItems, slideMenuItems } from "./slidesMenus.js";
import {
  SlidesOperationError,
  applyOperation,
} from "./slidesOperations.logic.js";
import { firstRunMarks, transformText } from "./textkit.js";
import useSlidesModel from "./useSlidesModel.js";

const CLIP = "application/x-gedition-slides";
const MARGIN = 48;
const NOTES = { min: 64, start: 110 };

const download = (blob, name) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name.replace(/[\\/:*?"<>|]+/g, "-");
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const isField = (node) =>
  ["INPUT", "TEXTAREA", "SELECT"].includes(node?.tagName) ||
  Boolean(node?.isContentEditable);
const SHAPE_TOOL = { text: "Caixa de texto", line: "Linha", arrow: "Seta" };

/** Notas do slide. O texto dos outros entra sem tirar o cursor do lugar. */
function Notes({ value, readOnly, spell, onChange, onTravel }) {
  const ref = useRef(null);
  const mine = useRef(value);
  const before = useRef(value);
  useLayoutEffect(() => {
    const field = ref.current;
    if (
      value !== before.current &&
      value !== mine.current &&
      document.activeElement === field
    ) {
      const at = [field.selectionStart, field.selectionEnd].map((pos) =>
        mapCaret(before.current, value, Math.min(pos, before.current.length))
      );
      field.setSelectionRange(...at);
    }
    before.current = value;
    mine.current = value;
  }, [value]);
  return (
    <textarea
      ref={ref}
      aria-label="Notas do apresentador"
      placeholder={
        readOnly ? "Este slide não tem notas" : "Adicione notas do apresentador"
      }
      value={value}
      readOnly={readOnly}
      spellCheck={spell}
      onChange={(e) => {
        mine.current = e.target.value;
        onChange(e.target.value);
      }}
      onKeyDown={(e) => {
        const key = e.key.toLowerCase();
        if (!(e.ctrlKey || e.metaKey) || e.altKey || !["z", "y"].includes(key))
          return;
        e.preventDefault();
        onTravel(key === "y" || e.shiftKey ? "redo" : "undo");
      }}
    />
  );
}

/**
 * gEdition Slides sobre o núcleo do Escritório.
 * Contrato: recebe o conteúdo, registra getSnapshot e avisa mudanças.
 */
export default function SlidesEditor({
  content,
  readOnly: fileReadOnly,
  theme,
  fileName,
  registerSnapshot,
  notifyChange,
  registerCommands,
  onPresent,
}) {
  const compact = useCompact();
  const opened = openSlides(content);
  const [deck, setDeck] = useState(opened.pres);
  const deckRef = useRef(deck);
  const { shared, awareness } = useSlidesModel(content, (next) => {
    deckRef.current = next;
    setDeck(next);
  });
  // Sem o modelo pronto não se edita: a alteração não teria onde ser guardada
  const readOnly = fileReadOnly || opened.readOnly || compact || !shared;

  // ---------------- onde a pessoa está
  const [slideId, setSlideId] = useState(deck.slides[0].id);
  const lastIndexRef = useRef(0);
  let index = deck.slides.findIndex((s) => s.id === slideId);
  // Alguém excluiu o slide aberto: fica no que ocupou o lugar dele
  if (index < 0) index = Math.min(lastIndexRef.current, deck.slides.length - 1);
  lastIndexRef.current = index;
  const slide = deck.slides[index];
  const [selection, setSelection] = useState([]);
  const [editing, setEditing] = useState(null); // { id, at }
  const [textEditor, setTextEditor] = useState(null);
  const [, refresh] = useState(0);
  const [tool, setToolNow] = useState("select");
  const [zoom, setZoom] = useState("fit");
  const [fit, setFit] = useState(0.5);
  const [panel, setPanel] = useState(null);
  const [showNotes, setShowNotes] = useState(true);
  const [notesHeight, setNotesHeight] = useState(NOTES.start);
  const [grid, setGrid] = useState(false);
  const [snap, setSnap] = useState(true);
  const [spell, setSpell] = useState(true);
  const [dialog, setDialog] = useState(null);
  const [menu, setMenu] = useState(null);
  // O menu do slide clicado: as ações valem para o slide aberto, que passa a ser ele
  const [slideMenu, setSlideMenu] = useState(null);
  const [notices, setNotices] = useState(opened.notices);
  const [said, setSaid] = useState("");
  const [urls] = useState(createMediaUrls);
  useEffect(() => () => urls.dispose(), [urls]);

  const selected = slide.elements.filter((el) => selection.includes(el.id));
  const editingEl =
    editing && slide.elements.find((el) => el.id === editing.id);
  const filmDeck = useDeferredValue(deck);

  const rootRef = useRef(null);
  const areaRef = useRef(null);
  const filmRef = useRef(null);
  const imageRef = useRef(null);
  const replaceRef = useRef(null);
  const clipRef = useRef(null);
  const now = useRef({});
  now.current = {
    readOnly,
    shared,
    slide,
    selected,
    editing,
  };

  // ---------------- contrato com o Escritório
  const notifyRef = useRef(notifyChange);
  notifyRef.current = notifyChange;
  const savedRef = useRef(null); // o que estava na tela quando o modelo ficou pronto
  useEffect(() => {
    if (!shared) return;
    if (savedRef.current?.shared !== shared)
      savedRef.current = { shared, deck };
    else if (savedRef.current.deck !== deck) {
      savedRef.current.deck = deck;
      notifyRef.current();
    }
  }, [deck, shared]);
  useEffect(() => {
    registerSnapshot(() =>
      // Modelo ainda não pronto: não há o que salvar
      now.current.shared ? buildSlidesPayload(deckRef.current) : null
    );
    return () => registerSnapshot(null);
  }, [registerSnapshot]);

  const name = String(fileName || "Apresentação").replace(/\.pptx$/i, "");
  // Só um por vez: { kind: "pdf" | "png", deck, slide, number }
  const [output, setOutput] = useState(null);
  // O conteúdo da hora do pedido, com a caixa que estava sendo escrita
  const takeDeck = () => {
    now.current.stopEditing();
    const taken = deckRef.current;
    if (shownSlides(taken).length) return taken;
    appNotify.warning(
      "Todos os slides estão pulados",
      "Para apresentar ou baixar, mostre pelo menos um: Slide › Pular slide."
    );
    return null;
  };
  const files = {
    pptx: async () => {
      try {
        const { exportPptx } = await import("./pptxExport.js");
        download(
          await exportPptx(buildSlidesPayload(deckRef.current)),
          `${name}.pptx`
        );
      } catch (err) {
        appNotify.error("Não foi possível baixar em PowerPoint", err.message);
      }
    },
    pdf: () => {
      const taken = !output && takeDeck();
      if (taken) setOutput({ kind: "pdf", deck: taken });
    },
    png: () => {
      if (output) return;
      now.current.stopEditing();
      const taken = deckRef.current;
      const at = taken.slides.findIndex((s) => s.id === now.current.slide.id);
      if (at < 0) return;
      setOutput({
        kind: "png",
        deck: taken,
        slide: taken.slides[at],
        number: at + 1,
      });
    },
    txt: () => {
      const taken = takeDeck();
      if (taken)
        download(
          new Blob(["\ufeff", deckText(taken)], {
            type: "text/plain;charset=utf-8",
          }),
          `${name}.txt`
        );
    },
  };
  const outputDone = (missing) => {
    setOutput(null);
    if (missing)
      appNotify.warning(
        missing > 1
          ? `${missing} imagens ficaram de fora`
          : "Uma imagem ficou de fora",
        "Ela não carregou, ou é de um site que não permite copiar. Insira a imagem pelo computador e tente de novo."
      );
  };

  // ---------------- apresentar
  const present = (from, withNotes = false) => {
    const taken = takeDeck();
    if (!taken) return;
    let win = null;
    let notice = "";
    if (withNotes) {
      if (window.screen.isExtended === false) notice = ONE_SCREEN;
      else {
        win = openPresenterWindow(name);
        if (!win) notice = BLOCKED;
      }
    }
    // Fica fora do editor: se a sala cair e ele for remontado, a apresentação continua
    onPresent(
      <Present
        deck={taken}
        slideId={from}
        name={name}
        presenterWindow={win}
        notice={notice}
        onClose={(id) => {
          onPresent(null);
          if (deckRef.current.slides.some((s) => s.id === id))
            now.current.goTo(id);
        }}
      />
    );
  };
  const presentItems = [
    {
      id: "current",
      label: "Apresentar deste slide",
      shortcut: "Ctrl+Enter",
      run: () => present(now.current.slide.id),
    },
    {
      id: "start",
      label: "Apresentar do início",
      shortcut: "F5",
      run: () => present(null),
    },
    {
      id: "notes",
      label: "Apresentar com notas em outra janela",
      run: () => present(now.current.slide.id, true),
    },
  ];
  const actions = useRef({});
  actions.current = { files, presentItems };
  useEffect(() => {
    const file = (kind) => () => actions.current.files[kind]();
    registerCommands?.({
      downloadCopy: file("pptx"),
      exports: [
        { id: "pptx", label: "PowerPoint (.pptx)", run: file("pptx") },
        { id: "pdf", label: "PDF, pela impressão", run: file("pdf") },
        { id: "png", label: "Imagem deste slide (.png)", run: file("png") },
        { id: "txt", label: "Texto com notas (.txt)", run: file("txt") },
      ],
      present: actions.current.presentItems.map(({ id, label }, i) => ({
        id,
        label,
        run: () => actions.current.presentItems[i].run(),
      })),
    });
    return () => registerCommands?.(null);
  }, [registerCommands]);

  // ---------------- toda alteração passa por aqui
  /** Devolve o resultado da operação, ou null quando ela não pôde ser feita. */
  const apply = useCallback((op, { group = null } = {}) => {
    const { readOnly: locked, shared: model } = now.current;
    if (locked || !model) return null;
    try {
      const out = applyOperation(model.current(), op);
      model.write(out.pres, {
        group,
        slideId: out.slideId ?? now.current.slide.id,
      });
      return out;
    } catch (err) {
      if (
        !(
          err instanceof SlidesOperationError ||
          err instanceof SlidesTooLargeError
        )
      )
        throw err;
      appNotify.warning("Não foi possível fazer a alteração", err.message);
      return null;
    }
  }, []);

  const stopEditing = useCallback(() => {
    const { editing: box, slide: page, shared: model } = now.current;
    if (!box) return;
    now.current.editing = null;
    setEditing(null);
    const el = model
      ?.current()
      .slides.find((s) => s.id === page.id)
      ?.elements.find((e) => e.id === box.id);
    // Caixa que ficou vazia some, menos quando há outra pessoa nela
    if (el && isLeftover(el)) {
      if (
        apply(
          { type: "remove", slideId: page.id, ids: [el.id] },
          { group: "typing" }
        )
      )
        setSelection([]);
    }
    model?.endGroup();
  }, [apply]);

  const startEditing = useCallback((id, at) => {
    const { readOnly: locked, shared: model } = now.current;
    if (locked) return;
    model.endGroup();
    setSelection([id]);
    setToolNow("select");
    setEditing({ id, at });
  }, []);

  const goTo = useCallback(
    (id) => {
      stopEditing();
      setSelection([]);
      setSlideId(id);
    },
    [stopEditing]
  );
  now.current.stopEditing = stopEditing;
  now.current.goTo = goTo;
  const step = (by) => {
    const next = deck.slides[index + by];
    if (next) goTo(next.id);
  };
  useEffect(() => {
    const name = slideName(slide);
    setSaid(
      `Slide ${index + 1} de ${deck.slides.length}${name ? `: ${name}` : ""}`
    );
    shared?.setPlace(slide.id);
    // Só ao trocar de slide, não a cada letra do título
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slide.id, index, shared]);

  // Sem permissão, ou o objeto sumiu: sai do texto
  useEffect(() => {
    if (editing && (readOnly || !editingEl)) stopEditing();
  }, [editing, editingEl, readOnly, stopEditing]);
  useEffect(() => {
    if (!readOnly) return;
    setToolNow("select");
    setPanel(null);
    setDialog((d) => (d === "shortcuts" ? d : null));
  }, [readOnly]);

  const travel = useCallback(
    (direction) => {
      const { readOnly: locked, shared: model } = now.current;
      if (locked || !model) return;
      const out = model.travel(direction);
      // Desfazer mostra onde a mudança aconteceu
      if (
        out?.slideId &&
        model.current().slides.some((s) => s.id === out.slideId)
      ) {
        if (out.slideId !== now.current.slide.id) stopEditing();
        setSlideId(out.slideId);
      }
      refresh((n) => n + 1);
    },
    [stopEditing]
  );
  const history = {
    undo: () => travel("undo"),
    redo: () => travel("redo"),
    canUndo: Boolean(shared?.canUndo()),
    canRedo: Boolean(shared?.canRedo()),
  };

  // ---------------- tamanho na tela
  const { w, h } = deck.size;
  useLayoutEffect(() => {
    const area = areaRef.current;
    if (!area) return undefined;
    const measure = () =>
      setFit(
        Math.max(
          0.05,
          Math.min(
            (area.clientWidth - MARGIN) / w,
            (area.clientHeight - MARGIN) / h
          )
        )
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    return () => observer.disconnect();
  }, [w, h, grid]);
  const scale = zoom === "fit" ? fit : zoom / 100;

  // ---------------- slides
  const afterSlides = (out) => {
    if (!out) return;
    setSelection([]);
    setSlideId(out.slideId);
  };
  const addSlide = (layout) => {
    stopEditing();
    afterSlides(
      apply({
        type: "addSlide",
        layout:
          layout ||
          (["title", "blank"].includes(slide.layout)
            ? "titleBody"
            : slide.layout),
        after: slide.id,
      })
    );
  };
  const duplicateSlide = () => {
    stopEditing();
    afterSlides(apply({ type: "duplicateSlides", slideIds: [slide.id] }));
  };
  const removeSlide = () => {
    stopEditing();
    afterSlides(apply({ type: "removeSlides", slideIds: [slide.id] }));
  };
  const moveSlide = (to, id = slide.id) => {
    if (apply({ type: "moveSlides", slideIds: [id], index: to })) goTo(id);
  };
  const setLayout = (layout) => {
    stopEditing();
    apply({ type: "layout", slideId: slide.id, layout });
  };

  // ---------------- objetos
  const ids = selected.map((el) => el.id);
  const target = { slideId: slide.id, ids };
  const patch = (value, options) =>
    ids.length && apply({ type: "patch", ...target, patch: value }, options);
  const remove = () => {
    if (!ids.length || !apply({ type: "remove", ...target })) return;
    setSelection([]);
    setSaid(
      ids.length > 1 ? `${ids.length} objetos excluídos` : "Objeto excluído"
    );
  };
  const duplicate = () => {
    const out = ids.length && apply({ type: "duplicate", ...target });
    if (out) setSelection(out.selection);
  };
  const order = (to) => ids.length && apply({ type: "order", ...target, to });
  const insert = (elements, media, onSlide = slide.id) => {
    stopEditing();
    const out = apply({
      type: "addElements",
      slideId: onSlide,
      elements,
      media,
    });
    if (out) {
      setSlideId(onSlide);
      setSelection(out.selection);
    }
    return out;
  };
  const setTool = (next) => {
    stopEditing();
    setToolNow(next);
    if (next !== "select") {
      const name = SHAPE_TOOL[next] || "Forma";
      setSaid(
        `${name}: arraste no slide, ou pressione Enter para inserir no centro`
      );
    }
  };
  const drawAtCenter = () => {
    const point =
      tool === "text"
        ? { x: w / 2 - 160, y: h / 2 - 20 }
        : { x: w / 2, y: h / 2 };
    const out = insert([drawnElement(tool, point, deck.theme)]);
    setToolNow("select");
    if (out && tool === "text") startEditing(out.selection[0], "end");
  };

  // ---------------- imagens
  const imageElement = async (src, { at = null } = {}) => {
    const image = await loadImage(src);
    const iw = image.naturalWidth || 600;
    const ih = image.naturalHeight || 400;
    const k = Math.min(1, (w * 0.6) / iw, (h * 0.6) / ih);
    const size = { w: iw * k, h: ih * k };
    const center = at || { x: w / 2, y: h / 2 };
    return {
      id: uid(),
      type: "image",
      ...size,
      x: center.x - size.w / 2,
      y: center.y - size.h / 2,
      rot: 0,
    };
  };
  const insertFiles = async (files, at = null) => {
    const onSlide = slide.id;
    for (const [i, file] of files.entries()) {
      try {
        const data = await prepareImage(file);
        const media = uid("m");
        const point = at && { x: at.x + i * 20, y: at.y + i * 20 };
        insert(
          [{ ...(await imageElement(data, { at: point })), media }],
          { [media]: data },
          onSlide
        );
      } catch (err) {
        appNotify.warning("Não foi possível inserir a imagem", err.message);
      }
    }
  };
  const insertUrl = async (href) => {
    const onSlide = slide.id;
    try {
      const { src, embedded } = await imageFromUrl(href);
      const el = await imageElement(src);
      if (embedded) {
        const media = uid("m");
        insert([{ ...el, media }], { [media]: src }, onSlide);
      } else if (insert([{ ...el, external: src }], undefined, onSlide))
        appNotify.info(
          "A imagem ficou ligada ao site",
          "O site não permite copiar a imagem. Se ela sair de lá, deixa de aparecer na apresentação."
        );
    } catch (err) {
      appNotify.warning("Não foi possível inserir a imagem", err.message);
    }
  };
  const replaceImage = async (file) => {
    const images = selected
      .filter((el) => el.type === "image")
      .map((el) => el.id);
    if (!file || !images.length) return;
    try {
      const data = await prepareImage(file);
      const image = await loadImage(data);
      const ratio = (image.naturalHeight || 1) / (image.naturalWidth || 1);
      const media = uid("m");
      apply({
        type: "patch",
        slideId: slide.id,
        ids: images,
        media: { [media]: data },
        // Mesma largura e mesmo centro; a altura acompanha a imagem nova
        patch: (el) => ({
          media,
          external: null,
          crop: null,
          alt: "",
          h: el.w * ratio,
          y: el.y + (el.h - el.w * ratio) / 2,
        }),
      });
    } catch (err) {
      appNotify.warning("Não foi possível trocar a imagem", err.message);
    }
  };

  // ---------------- copiar e colar
  const clipOf = () => {
    const media = {};
    for (const el of selected)
      if (el.media) media[el.media] = deck.media[el.media];
    return { from: slide.id, elements: selected, media };
  };
  const copy = () => {
    if (!selected.length) return;
    clipRef.current = clipOf();
    const text = selected
      .map((el) => plainText(el.text))
      .filter(Boolean)
      .join("\n");
    navigator.clipboard?.writeText(text).catch(() => {});
  };
  const pasteClip = (clip) => {
    if (!clip?.elements?.length) return;
    const again =
      clip.from === slide.id &&
      clip.elements.some((el) => slide.elements.some((x) => x.id === el.id));
    insert(
      clip.elements.map((el) => cloneEl(el, again ? 10 : 0)),
      clip.media
    );
  };
  const pasteText = (text) =>
    insert([
      shapeEl({
        x: w * 0.1,
        y: h * 0.15,
        w: w * 0.8,
        h: 40,
        text: textDoc(text.replace(/\r/g, "").trimEnd().split("\n")),
        autoHeight: true,
      }),
    ]);
  const pasteMenu = async () => {
    if (clipRef.current) {
      pasteClip(clipRef.current);
      return;
    }
    const text = await navigator.clipboard?.readText?.().catch(() => "");
    if (text?.trim()) pasteText(text);
    else
      appNotify.info(
        "Use Ctrl+V para colar",
        "Use o teclado para colar o conteúdo copiado."
      );
  };

  // ---------------- texto: na caixa em edição, ou em todas as escolhidas
  const textTargets = selected.filter((el) => el.type === "shape");
  const first = editingEl || textTargets[0];
  const live =
    editing && textEditor && !textEditor.isDestroyed ? textEditor : null;
  const textTools = (keepFocus) => {
    if (readOnly || !first || (editing && !live)) return null;
    let state;
    if (live) {
      const style = live.getAttributes("textStyle");
      const paragraph = live.getAttributes("paragraph");
      state = {
        ...Object.fromEntries(
          ["bold", "italic", "underline", "strike"].map((mark) => [
            mark,
            live.isActive(mark),
          ])
        ),
        color: style.color || null,
        fontSize: Number(style.fontSize) || null,
        fontFamily: style.fontFamily || null,
        highlight: live.getAttributes("highlight").color || null,
        align: paragraph.textAlign || "left",
        lineHeight: paragraph.lineHeight || null,
        list:
          ["bulletList", "orderedList"].find((name) => live.isActive(name)) ||
          null,
      };
    } else state = firstRunMarks(first.text);
    const run = (fn, change = null, group = null) => {
      if (live) {
        if (!group) shared.endGroup();
        fn(keepFocus ? live.chain() : live.chain().focus()).run();
        return;
      }
      patch(
        (el) => {
          if (el.type !== "shape") return {};
          const font = { ...el.font, ...change };
          for (const k of Object.keys(font))
            if (font[k] == null) delete font[k];
          return {
            text: transformText(el.text || emptyText(), (chain) =>
              fn(chain).run()
            ),
            ...(change ? { font: Object.keys(font).length ? font : null } : {}),
          };
        },
        { group }
      );
    };
    return {
      editing: Boolean(live),
      state,
      font: fontOf(first, deck.theme),
      valign: first.valign,
      cmd: run,
      setFont: (field, value) => {
        const set = {
          family: (c) => (value ? c.setFontFamily(value) : c.unsetFontFamily()),
          size: (c) => (value ? c.setFontSize(value) : c.unsetFontSize()),
          color: (c) => (value ? c.setColor(value) : c.unsetColor()),
        }[field];
        run(set, { [field]: value }, `font:${field}`);
      },
      setValign: (valign) => patch({ valign }),
      indent: (by) => {
        if (state.list)
          run((c) =>
            by > 0 ? c.sinkListItem("listItem") : c.liftListItem("listItem")
          );
        else run((c) => (by > 0 ? c.indent() : c.outdent()));
      },
      clear: () =>
        run((c) => c.clearFormatting(), { family: null, color: null }),
      link: () => setDialog("link"),
    };
  };
  const text = textTools(false);

  // ---------------- teclado e área de transferência
  const zoneOf = (node) => {
    if (!node || node === document.body || areaRef.current?.contains(node))
      return "canvas";
    if (filmRef.current?.contains(node)) return "film";
    return rootRef.current?.contains(node) ? "other" : null;
  };
  const events = useRef({});
  events.current = {
    keydown: (e) => {
      const zone = zoneOf(e.target);
      if (dialog || menu || slideMenu) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const outside = document.querySelector(".modal.show");
      if (key === "f5" && !mod && !outside) {
        e.preventDefault();
        present(e.shiftKey ? slide.id : null);
        return;
      }
      if (mod && key === "p" && !e.shiftKey && !outside) {
        e.preventDefault();
        files.pdf();
        return;
      }
      if (!zone) return;
      // O campo de texto marca o Esc como tratado mesmo sem fazer nada com ele
      if (e.defaultPrevented && !(editing && key === "escape")) return;
      const take = (run) => {
        e.preventDefault();
        run();
      };
      if (editing) {
        const size = text && (text.state.fontSize || text.font.size);
        if (!e.target.closest?.(".gs-box-editor")) return;
        if (key === "escape")
          take(() => {
            const { id } = editing;
            stopEditing();
            requestAnimationFrame(() =>
              areaRef.current
                ?.querySelector(`.gs-el[data-id="${CSS.escape(id)}"]`)
                ?.focus({ preventScroll: true })
            );
          });
        else if (mod && key === "k") take(() => setDialog("link"));
        else if (mod && e.shiftKey && [">", "."].includes(key))
          take(() => text?.setFont("size", Math.min(400, size + 1)));
        else if (mod && e.shiftKey && ["<", ","].includes(key))
          take(() => text?.setFont("size", Math.max(1, size - 1)));
        return;
      }
      if (isField(e.target)) return;
      if (mod && key === "z")
        return take(e.shiftKey ? history.redo : history.undo);
      if (mod && key === "y") return take(history.redo);
      if (mod && key === "m") return take(() => addSlide());
      if (mod && key === "enter") return take(() => present(slide.id));
      if (key === "pagedown") return take(() => step(1));
      if (key === "pageup") return take(() => step(-1));
      if (zone === "film") {
        if (["arrowdown", "arrowright"].includes(key)) take(() => step(1));
        else if (["arrowup", "arrowleft"].includes(key)) take(() => step(-1));
        else if (key === "home") take(() => goTo(deck.slides[0].id));
        else if (key === "end")
          take(() => goTo(deck.slides[deck.slides.length - 1].id));
        else if (key === "enter") take(() => setGrid(false));
        else if (["delete", "backspace"].includes(key)) take(removeSlide);
        else if (mod && key === "d") take(duplicateSlide);
        return;
      }
      if (zone !== "canvas" || grid) return;
      if (mod && key === "a")
        return take(() => setSelection(slide.elements.map((el) => el.id)));
      if (mod && key === "d") return take(duplicate);
      if (key === "escape") {
        setSelection([]);
        setToolNow("select");
        return;
      }
      if (key === "enter" && tool !== "select") return take(drawAtCenter);
      if (!selected.length || readOnly) return;
      if (["delete", "backspace"].includes(key)) return take(remove);
      if (
        key === "enter" &&
        selected.length === 1 &&
        selected[0].type === "shape"
      )
        return take(() => startEditing(selected[0].id, "all"));
      if (mod && e.shiftKey && key === "arrowup")
        return take(() => order("front"));
      if (mod && e.shiftKey && key === "arrowdown")
        return take(() => order("back"));
      const by = e.shiftKey ? 10 : 1;
      const move = {
        arrowleft: [-by, 0],
        arrowright: [by, 0],
        arrowup: [0, -by],
        arrowdown: [0, by],
      }[key];
      if (move && !mod && !e.altKey)
        take(() =>
          apply(
            { type: "move", ...target, dx: move[0], dy: move[1] },
            { group: "nudge" }
          )
        );
    },
    copy: (e) => {
      if (
        editing ||
        dialog ||
        isField(e.target) ||
        !selected.length ||
        zoneOf(e.target) !== "canvas"
      )
        return;
      // Texto marcado com o mouse (somente leitura) segue a cópia normal do navegador
      if (!window.getSelection()?.isCollapsed) return;
      e.preventDefault();
      const clip = clipOf();
      clipRef.current = clip;
      e.clipboardData.setData(CLIP, JSON.stringify(clip));
      e.clipboardData.setData(
        "text/plain",
        selected
          .map((el) => plainText(el.text))
          .filter(Boolean)
          .join("\n")
      );
      if (e.type === "cut") remove();
    },
    paste: (e) => {
      const zone = zoneOf(e.target);
      if (
        readOnly ||
        editing ||
        dialog ||
        grid ||
        isField(e.target) ||
        !zone ||
        zone === "other"
      )
        return;
      const data = e.clipboardData;
      const own = data.getData(CLIP);
      const plain = data.getData("text/plain");
      const files = [...data.files].filter((f) => f.type.startsWith("image/"));
      if (!own && !plain.trim() && !files.length) return;
      e.preventDefault();
      if (own) {
        try {
          pasteClip(JSON.parse(own));
        } catch {
          appNotify.warning(
            "Não foi possível colar",
            "O conteúdo copiado não é de uma apresentação."
          );
        }
      } else if (plain.trim()) pasteText(plain);
      else insertFiles(files);
    },
  };
  useEffect(() => {
    const names = {
      keydown: "keydown",
      copy: "copy",
      cut: "copy",
      paste: "paste",
    };
    const list = Object.entries(names).map(([type, name]) => [
      type,
      (e) => events.current[name](e),
    ]);
    list.forEach(([type, run]) => window.addEventListener(type, run));
    return () =>
      list.forEach(([type, run]) => window.removeEventListener(type, run));
  }, []);

  // ---------------- menus
  const ui = {
    setTool,
    addSlide,
    setLayout,
    openDialog: setDialog,
    openPanel: setPanel,
    togglePanel: (kind) => setPanel(panel === kind ? null : kind),
    pickImage: () => imageRef.current.click(),
    replaceImage: () => replaceRef.current.click(),
  };
  const commands = {
    readOnly,
    slide,
    index,
    total: deck.slides.length,
    selected,
    text,
    ui,
    history,
    grid,
    showNotes,
    snap,
    spell,
    zoom,
    setZoom,
    copy,
    pasteMenu,
    duplicate,
    remove,
    order,
    patch,
    downloadPptx: files.pptx,
    print: files.pdf,
    downloadPicture: files.png,
    downloadText: files.txt,
    presentItems,
    cut: () => {
      copy();
      remove();
    },
    selectAll: () => {
      stopEditing();
      setGrid(false);
      setSelection(slide.elements.map((el) => el.id));
    },
    align: (to, page) =>
      ids.length && apply({ type: "align", ...target, to, page }),
    distribute: (axis) => apply({ type: "distribute", ...target, axis }),
    duplicateSlide,
    removeSlide,
    moveSlide: (to) => moveSlide(to),
    toggleHidden: () =>
      apply({
        type: "slideProps",
        slideIds: [slide.id],
        props: { hidden: !slide.hidden },
      }),
    toggleGrid: () => {
      stopEditing();
      setSelection([]);
      setGrid(!grid);
    },
    toggleNotes: () => setShowNotes(!showNotes),
    toggleSnap: () => setSnap(!snap),
    toggleSpell: () => setSpell(!spell),
    fullscreen: () => rootRef.current?.requestFullscreen?.().catch(() => {}),
  };
  const openMenu = (e, items) => {
    // Pelo teclado (Shift+F10) o menu abre com o foco nele
    const box = e.button === 2 ? null : e.target.getBoundingClientRect();
    setMenu({
      x: box ? box.left + 24 : e.clientX,
      y: box ? box.top + 24 : e.clientY,
      items,
      takeFocus: Boolean(box),
    });
  };

  const editorNode = useMemo(() => {
    if (!editing || !editingEl || !shared) return null;
    const fragment = shared.textOf(slide.id, editing.id);
    if (!fragment) return null;
    return (
      <BoxEditor
        key={`${slide.id}:${editing.id}`}
        fragment={fragment}
        awareness={awareness}
        at={editing.at}
        spell={spell}
        label={elementName(editingEl)}
        still={
          <ElementView
            el={{ ...editingEl, x: 0, y: 0, rot: 0, fill: null, stroke: null }}
            theme={deck.theme}
          />
        }
        travel={travel}
        onEditor={setTextEditor}
        onChange={() => refresh((n) => n + 1)}
        onTyped={(height) => {
          const el = shared
            .current()
            .slides.find((s) => s.id === slide.id)
            ?.elements.find((x) => x.id === editing.id);
          const next = el && grownHeight(el, height);
          if (next)
            apply(
              {
                type: "patch",
                slideId: slide.id,
                ids: [el.id],
                patch: { h: next },
              },
              { group: "typing" }
            );
        }}
      />
    );
    // Digitar não refaz o editor: ele tem o próprio estado
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, Boolean(editingEl), shared, slide.id, spell, deck.theme]);

  const only = (type) =>
    selected.length > 0 && selected.every((el) => el.type === type);
  const formatOf = ["shape", "image", "line"].some(only) ? selected[0] : null;

  return (
    <MediaContext.Provider value={urls.get}>
      <div
        ref={rootRef}
        className={`gdocs gslides${theme === "dark" ? " gdocs--dark" : ""}${
          compact ? " gslides--compact" : ""
        }`}
        data-testid="office-slides"
      >
        {notices.map((notice) => (
          <div key={notice.code} className="gs-notice" role="status">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>{notice.message}</span>
            <button
              type="button"
              className="gd-icon-btn"
              aria-label="Fechar aviso"
              title="Fechar aviso"
              onClick={() => setNotices(notices.filter((n) => n !== notice))}
            >
              <X size={16} />
            </button>
          </div>
        ))}
        {compact && !fileReadOnly && !opened.readOnly && (
          <div className="gs-notice gs-notice--info" role="status">
            <span>
              Nesta tela a apresentação abre para consulta. Para editar, use uma
              tela mais larga.
            </span>
          </div>
        )}
        <div className="gd-chrome">
          <div className="gd-header">
            <div className="gd-header-main">
              <MenuBar menus={buildMenus(commands)} />
            </div>
            <div className="gd-header-aside">
            </div>
            <SlidesToolbar
              readOnly={readOnly}
              zoom={zoom}
              setZoom={setZoom}
              history={history}
              ui={ui}
              tool={tool}
              text={text}
              of={formatOf}
              set={(value) => patch(value)}
              selecting={selected.length > 0}
              panel={panel}
            />
          </div>
        </div>

        <div className={`gs-body${grid ? " gs-body--grid" : ""}`}>
          <Film
            key={grid ? "grid" : "film"}
            deck={filmDeck}
            currentId={slide.id}
            grid={grid}
            readOnly={readOnly}
            filmRef={filmRef}
            onOpen={(id) => {
              goTo(id);
              filmRef.current?.focus({ preventScroll: true });
            }}
            onEnter={(id) => {
              goTo(id);
              setGrid(false);
            }}
            onMenu={(e, id) => {
              e.preventDefault();
              goTo(id);
              const at = e.currentTarget.getBoundingClientRect();
              const mouse = e.button === 2;
              setSlideMenu({
                x: mouse ? e.clientX : at.left + 24,
                y: mouse ? e.clientY : at.top + 24,
                takeFocus: !mouse,
              });
            }}
            onMove={(from, to) => moveSlide(to, deck.slides[from]?.id)}
            onAdd={() => addSlide()}
          />
          {!grid && (
            <div className="gs-main">
              <div className="gs-area" ref={areaRef}>
                <div
                  className="gs-area-inner"
                  onPointerDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    stopEditing();
                    setSelection([]);
                  }}
                >
                  <Canvas
                    key={slide.id}
                    deck={deck}
                    slide={slide}
                    zoom={scale}
                    selection={selection}
                    onSelect={setSelection}
                    editingId={editing?.id ?? null}
                    editorNode={editorNode}
                    onEdit={startEditing}
                    onStopEditing={stopEditing}
                    tool={tool}
                    onTool={setToolNow}
                    apply={apply}
                    snap={snap}
                    readOnly={readOnly}
                    onMenu={(e) => openMenu(e, null)}
                    onFiles={insertFiles}
                  />
                </div>
              </div>
              {showNotes && (
                <div className="gs-notes" style={{ height: notesHeight }}>
                  <div
                    className="gs-notes-grip"
                    role="separator"
                    aria-orientation="horizontal"
                    aria-label="Altura das notas"
                    aria-valuenow={Math.round(notesHeight)}
                    aria-valuemin={NOTES.min}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      const by = { ArrowUp: 16, ArrowDown: -16 }[e.key];
                      if (!by) return;
                      e.preventDefault();
                      setNotesHeight((now) =>
                        Math.max(
                          NOTES.min,
                          Math.min(window.innerHeight * 0.5, now + by)
                        )
                      );
                    }}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      const from = e.clientY + notesHeight;
                      const move = (ev) =>
                        setNotesHeight(
                          Math.max(
                            NOTES.min,
                            Math.min(
                              window.innerHeight * 0.5,
                              from - ev.clientY
                            )
                          )
                        );
                      const up = () => {
                        window.removeEventListener("pointermove", move);
                        window.removeEventListener("pointerup", up);
                        window.removeEventListener("pointercancel", up);
                      };
                      window.addEventListener("pointermove", move);
                      window.addEventListener("pointerup", up);
                      window.addEventListener("pointercancel", up);
                    }}
                  />
                  <Notes
                    key={slide.id}
                    value={slide.notes}
                    readOnly={readOnly}
                    spell={spell}
                    onTravel={travel}
                    onChange={(notes) =>
                      apply(
                        {
                          type: "slideProps",
                          slideIds: [slide.id],
                          props: { notes },
                        },
                        { group: `notes:${slide.id}` }
                      )
                    }
                  />
                </div>
              )}
            </div>
          )}
          {panel && !readOnly && (
            <SidePanel
              kind={panel}
              onClose={() => setPanel(null)}
              deck={deck}
              slide={slide}
              selected={selected}
              apply={apply}
              text={panel === "format" ? textTools(true) : null}
              onPlay={() => present(slide.id)}
            />
          )}
        </div>
        <div className="visually-hidden" aria-live="polite">
          {said}
        </div>

        <input
          ref={imageRef}
          type="file"
          hidden
          multiple
          accept="image/*"
          onChange={(e) => {
            const files = [...e.target.files];
            e.target.value = "";
            insertFiles(files);
          }}
        />
        <input
          ref={replaceRef}
          type="file"
          hidden
          accept="image/*"
          onChange={(e) => {
            const file = e.target.files[0];
            e.target.value = "";
            replaceImage(file);
          }}
        />

        {output && (
          <div className="gs-output" role="status">
            {output.kind === "pdf" ? "Preparando o PDF…" : "Gerando a imagem…"}
          </div>
        )}
        {output?.kind === "pdf" && (
          <PrintSlides deck={output.deck} title={name} onDone={outputDone} />
        )}
        {output?.kind === "png" && (
          <SlidePicture
            deck={output.deck}
            slide={output.slide}
            onDone={(blob, missing) => {
              download(blob, `${name} - slide ${output.number}.png`);
              outputDone(missing);
            }}
            onError={(err) => {
              setOutput(null);
              appNotify.error("Não foi possível gerar a imagem", err.message);
            }}
          />
        )}

        {(menu || slideMenu) && (
          <ContextMenu
            menu={{
              ...(menu || slideMenu),
              items: menu
                ? canvasMenuItems(commands)
                : slideMenuItems(commands),
            }}
            takeFocus={(menu || slideMenu).takeFocus}
            container={rootRef.current}
            onClose={() => {
              setMenu(null);
              setSlideMenu(null);
            }}
          />
        )}
        {dialog === "shortcuts" && (
          <ShortcutsDialog onClose={() => setDialog(null)} />
        )}
        {!readOnly && dialog === "imageUrl" && (
          <ImageUrlDialog
            onClose={() => setDialog(null)}
            onInsert={insertUrl}
          />
        )}
        {!readOnly && dialog === "link" && live && (
          <LinkDialog editor={live} onClose={() => setDialog(null)} />
        )}
        {!readOnly && dialog === "background" && (
          <BackgroundDialog
            slide={slide}
            deck={deck}
            urlOf={urls.get}
            onClose={() => setDialog(null)}
            onApply={apply}
          />
        )}
        {!readOnly && dialog === "page" && (
          <PageSetupDialog
            size={deck.size}
            onClose={() => setDialog(null)}
            onApply={apply}
          />
        )}
      </div>
    </MediaContext.Provider>
  );
}
