/** Avisos curtos no canto da janela. Quem mostra é o Toasts.jsx. */
let listener = null;
let next = 1;
const waiting = [];

function show(type, title, message = "") {
  const notice = { id: next++, type, title, message };
  if (listener) listener(notice);
  else waiting.push(notice);
}

export function onNotice(fn) {
  listener = fn;
  waiting.splice(0).forEach(fn);
  return () => {
    if (listener === fn) listener = null;
  };
}

export const appNotify = {
  success: (title, message) => show("success", title, message),
  error: (title, message) => show("error", title, message),
  warning: (title, message) => show("warning", title, message),
  info: (title, message) => show("info", title, message),
};
