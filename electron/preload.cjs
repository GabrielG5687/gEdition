'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

function readStartup() {
  const prefix = '--ge-startup=';
  const arg = process.argv.find((a) => a.startsWith(prefix));
  try { return JSON.parse(decodeURIComponent(arg.slice(prefix.length))); } catch { return {}; }
}
const invoke = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);

let ask = null;
ipcRenderer.on('ge:close-request', async () => {
  let ok = true;
  // Se a pergunta falhar, a janela fica aberta: melhor do que perder o trabalho
  try { ok = ask ? await ask() : true; } catch { ok = false; }
  if (ok) ipcRenderer.send('ge:close');
});

contextBridge.exposeInMainWorld('gedition', {
  startup: readStartup(),
  readFile: invoke('ge:read'),
  saveFile: invoke('ge:save'),
  renameFile: invoke('ge:rename'),
  chooseOpen: invoke('ge:choose-open'),
  chooseSave: invoke('ge:choose-save'),
  claimFile: invoke('ge:claim'),
  claimUntitled: invoke('ge:claim-untitled'),
  openWindow: invoke('ge:open-window'),
  listCurrencies: invoke('ge:currencies'),
  setWindowModule: (module) => ipcRenderer.send('ge:module', module),
  showInFolder: (file) => ipcRenderer.send('ge:show-in-folder', file),
  closeWindow: () => ipcRenderer.send('ge:close'),
  droppedPath: (file) => {
    const path = webUtils.getPathForFile(file);
    ipcRenderer.send('ge:grant', path);
    return path;
  },
  guardClose: (fn) => {
    ask = fn;
    ipcRenderer.send('ge:guard', true);
    return () => {
      if (ask !== fn) return;
      ask = null;
      ipcRenderer.send('ge:guard', false);
    };
  },
});
