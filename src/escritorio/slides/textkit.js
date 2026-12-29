import { generateHTML, getSchema, Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TextStyle from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import Highlight from '@tiptap/extension-highlight';
import FontFamily from '@tiptap/extension-font-family';
import TextAlign from '@tiptap/extension-text-align';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import LinkExt from '@tiptap/extension-link';
import { FontSize, ParagraphFormat } from '../docs/extensions.js';
import { isSafeLink } from './slidesText.logic.js';

// Extensões do texto dentro das caixas do slide (as mesmas no editor, nas miniaturas e na apresentação).
// Sem histórico próprio: desfazer é do modelo compartilhado (slidesCollab.logic.js).
export const slideTextExtensions = () => [
  StarterKit.configure({ heading: false, codeBlock: false, blockquote: false, horizontalRule: false, code: false, history: false }),
  Underline, TextStyle, Color, FontFamily, FontSize, Subscript, Superscript,
  Highlight.configure({ multicolor: true }),
  TextAlign.configure({ types: ['paragraph'] }),
  ParagraphFormat.configure({ types: ['paragraph'] }),
  LinkExt.configure({ openOnClick: false, autolink: true, isAllowedUri: (url) => isSafeLink(url) }),
];

let schema = null;
export const slideTextSchema = () => (schema = schema || getSchema(slideTextExtensions()));

let exts = null;
const cache = new WeakMap();
// HTML estático de um texto (memorizado pelo próprio objeto JSON, que é imutável no estado).
export function textHtml(doc) {
  if (!doc) return '';
  if (!cache.has(doc)) {
    exts = exts || slideTextExtensions();
    try { cache.set(doc, generateHTML(doc, exts)); } catch { cache.set(doc, ''); }
  }
  return cache.get(doc);
}

// Aplica um comando do TipTap ao texto inteiro de um elemento que não está em edição
// (ex.: negrito na caixa selecionada). Devolve o novo JSON.
export function transformText(doc, run) {
  const ed = new Editor({ extensions: slideTextExtensions(), content: doc });
  try {
    run(ed.chain().selectAll(), ed);
    return ed.getJSON();
  } finally {
    ed.destroy();
  }
}

// Estado de formatação do primeiro trecho de texto (para a barra quando a caixa só está selecionada).
export function firstRunMarks(doc) {
  let found = null;
  let para = null;
  const walk = (n, p) => {
    if (found) return;
    if (n.type === 'paragraph') p = n;
    if (n.type === 'text') { found = n.marks || []; para = p; return; }
    (n.content || []).forEach((c) => walk(c, p));
  };
  if (doc) walk(doc, null);
  const marks = found || [];
  const has = (t) => marks.some((m) => m.type === t);
  const ts = marks.find((m) => m.type === 'textStyle')?.attrs || {};
  let list = null;
  const findList = (n) => { if (list) return; if (n.type === 'bulletList' || n.type === 'orderedList') { list = n.type; return; } (n.content || []).forEach(findList); };
  if (doc) findList(doc);
  return {
    bold: has('bold'), italic: has('italic'), underline: has('underline'), strike: has('strike'),
    color: ts.color || null, fontSize: ts.fontSize || null, fontFamily: ts.fontFamily || null,
    highlight: marks.find((m) => m.type === 'highlight')?.attrs?.color || null,
    align: para?.attrs?.textAlign || 'left', lineHeight: para?.attrs?.lineHeight || null, list,
  };
}
