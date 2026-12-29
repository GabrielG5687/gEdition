import React, { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Extension } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import { yCursorPlugin, ySyncPlugin, ySyncPluginKey } from "y-prosemirror";
import { slideTextExtensions } from "./textkit.js";

const COLOR = /^#[0-9a-f]{6}$/i;

const buildCaret = (user) => {
  const caret = document.createElement("span");
  caret.className = "gs-caret";
  caret.style.borderColor = user.color;
  const label = document.createElement("span");
  label.className = "gs-caret-name";
  label.style.background = user.color;
  label.textContent = String(user.name || "Alguém").slice(0, 60);
  caret.append(label);
  return caret;
};

/**
 * Liga o TipTap ao texto que está na sala. Desfazer é o da apresentação inteira
 * (slidesCollab.logic.js), não um histórico da caixa.
 */
const sharedText = ({ fragment, awareness, onReady, travel }) =>
  Extension.create({
    name: "sharedText",
    priority: 1000,
    addKeyboardShortcuts: () => ({
      "Mod-z": () => travel("undo"),
      "Mod-y": () => travel("redo"),
      "Shift-Mod-z": () => travel("redo"),
    }),
    addProseMirrorPlugins: () => [
      ySyncPlugin(fragment, { onFirstRender: onReady }),
      yCursorPlugin(awareness, {
        cursorBuilder: buildCaret,
        selectionBuilder: (user) => ({
          style: `background-color: ${
            COLOR.test(user.color) ? user.color : "#2563eb"
          }40`,
        }),
      }),
    ],
  });

/**
 * Texto de uma caixa, em edição. Um editor por caixa: abrir outra não traz nada desta.
 * at: onde pôr o cursor: { x, y } na tela, "all" (tudo selecionado) ou "end".
 */
export default function BoxEditor({
  fragment,
  awareness,
  at,
  spell,
  label,
  still,
  travel,
  onEditor,
  onChange,
  onTyped,
}) {
  const [ready, setReady] = useState(false);
  const latest = useRef({});
  latest.current = { at, travel, onEditor, onChange, onTyped };
  const boxRef = useRef(null);
  const editorRef = useRef(null);
  const aliveRef = useRef(true);

  const editor = useEditor(
    {
      extensions: [
        ...slideTextExtensions(),
        sharedText({
          fragment,
          awareness,
          travel: (direction) => {
            latest.current.travel(direction);
            return true;
          },
          // Só agora o texto da sala está no editor: antes disso o clique cairia no vazio
          onReady: () =>
            queueMicrotask(() => {
              const current = editorRef.current;
              if (!aliveRef.current || !current || current.isDestroyed) return;
              flushSync(() => setReady(true));
              const { at: place } = latest.current;
              const pos =
                place?.x != null
                  ? current.view.posAtCoords({ left: place.x, top: place.y })
                      ?.pos
                  : null;
              if (pos != null)
                current.chain().focus().setTextSelection(pos).run();
              else current.commands.focus(place === "all" ? "all" : "end");
            }),
        }),
      ],
      editorProps: {
        attributes: {
          role: "textbox",
          "aria-multiline": "true",
          "aria-label": label,
        },
      },
      onTransaction: ({ transaction }) => {
        latest.current.onChange();
        // Só quem digita acerta a altura da caixa
        const remote = transaction.getMeta(ySyncPluginKey)?.isChangeOrigin;
        const node = boxRef.current?.querySelector(".ProseMirror");
        if (transaction.docChanged && !remote && node)
          queueMicrotask(() => {
            if (aliveRef.current) latest.current.onTyped(node.offsetHeight);
          });
      },
    },
    []
  );
  editorRef.current = editor;

  useEffect(() => {
    aliveRef.current = true;
    latest.current.onEditor(editor);
    return () => {
      aliveRef.current = false;
      latest.current.onEditor(null);
    };
  }, [editor]);
  useEffect(() => {
    editor?.view.dom.setAttribute("spellcheck", spell ? "true" : "false");
  }, [editor, spell]);

  return (
    <div ref={boxRef} className="gs-box-editor">
      {!ready && still}
      <div className={ready ? undefined : "gs-box-editor-wait"}>
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
