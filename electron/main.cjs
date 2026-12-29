'use strict';
const { app, BrowserWindow, Menu, dialog, ipcMain, net, shell } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const files = require('./files.cjs');
const { MODULES, isModule, moduleForFile, readArgs } = require('./launch.cjs');
const { listCurrencies } = require('./currencies.cjs');

const APP_ID = 'com.gedition.app';
const DEV_URL = process.env.VITE_DEV_SERVER_URL;
const RESOURCES = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..', 'build');

const isFile = (p) => {
  try { return fs.statSync(p).isFile(); } catch { return false; }
};
const sameFile = (p) => {
  try { return fs.realpathSync.native(p).toLowerCase(); } catch { return path.resolve(p).toLowerCase(); }
};

/** webContents.id → { win, module, file, untitled, granted, guarded, closing } */
const windows = new Map();
const stateOf = (event) => windows.get(event.sender.id);
/** Só o que a pessoa escolheu (duplo clique, janela de abrir ou salvar, soltar) pode ser lido ou gravado. */
const allowed = (state, file) => Boolean(state && file && state.granted.has(sameFile(file)));
const DENIED = { error: 'Este arquivo não foi escolhido nesta janela.' };

const iconFor = (module) => {
  const icon = path.join(RESOURCES, 'icons', `${module || 'gedition'}.ico`);
  return fs.existsSync(icon) ? icon : undefined;
};

/** Cada programa tem ícone e grupo próprios na barra de tarefas. */
function dressWindow(state, module) {
  const { win } = state;
  state.module = module;
  const icon = iconFor(module);
  if (icon) win.setIcon(icon);
  if (process.platform !== 'win32') return;
  const launcher = path.join(path.dirname(process.execPath), `${module ? MODULES[module].name : 'gEdition'}.exe`);
  win.setAppDetails({
    appId: module ? `com.gedition.${module[0].toUpperCase()}${module.slice(1)}` : APP_ID,
    ...(icon ? { appIconPath: icon, appIconIndex: 0 } : {}),
    ...(app.isPackaged
      ? { relaunchCommand: `"${launcher}"`, relaunchDisplayName: module ? MODULES[module].name : 'gEdition' }
      : {}),
  });
}

function focus(win) {
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}
const ownerOf = (file) => {
  const wanted = sameFile(file);
  return [...windows.values()].find((s) => s.file === wanted) || null;
};

function openWindow({ module = null, file = null } = {}) {
  if (file) {
    const owner = ownerOf(file);
    if (owner) {
      focus(owner.win);
      return;
    }
  }
  const last = BrowserWindow.getFocusedWindow();
  const place = last && !last.isMaximized() ? last.getPosition() : null;
  const kind = isModule(module) ? module : moduleForFile(file);
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    ...(place ? { x: place[0] + 32, y: place[1] + 32 } : {}),
    minWidth: 760,
    minHeight: 520,
    show: false,
    autoHideMenuBar: true,
    title: kind ? MODULES[kind].name : 'gEdition',
    icon: iconFor(kind),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
      additionalArguments: [
        `--ge-startup=${encodeURIComponent(JSON.stringify({ module: kind, file, userName: userName() }))}`,
      ],
    },
  });
  const { id } = win.webContents;
  const state = { win, module: kind, file: null, untitled: null, granted: new Set(), guarded: false, closing: false };
  windows.set(id, state);
  if (file) {
    state.granted.add(sameFile(file));
    state.file = sameFile(file);
  }
  dressWindow(state, kind);
  win.once('ready-to-show', () => win.show());

  // Fechar pergunta antes ao documento; travado ou sem documento, fecha direto
  win.on('close', (event) => {
    if (state.closing || !state.guarded || win.webContents.isCrashed()) return;
    event.preventDefault();
    if (win.isMinimized()) win.restore();
    win.webContents.send('ge:close-request');
  });
  win.webContents.on('render-process-gone', () => { state.guarded = false; });
  win.on('closed', () => windows.delete(id));

  win.webContents.setWindowOpenHandler(({ url }) => {
    // Janela do apresentador
    if (url === '' || url === 'about:blank')
      return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, icon: iconFor('slides') } };
    if (/^(https?|mailto):/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // A página nunca sai do programa: link ou arquivo solto não pode trocar o documento da tela
  win.webContents.on('will-navigate', (event, url) => {
    if (DEV_URL && url.startsWith(DEV_URL)) return; // recarga do Vite
    event.preventDefault();
  });

  if (DEV_URL) win.loadURL(DEV_URL);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

function userName() {
  try { return os.userInfo().username.replace(/[._]+/g, ' '); } catch { return ''; }
}

const handle = (channel, run) =>
  ipcMain.handle(channel, (event, ...args) => run(stateOf(event), ...args));

handle('ge:read', (state, file) => (allowed(state, file) ? files.readFile(file) : DENIED));
handle('ge:save', (state, request) => (allowed(state, request?.path) ? files.saveFile(request) : DENIED));
handle('ge:rename', async (state, request) => {
  if (!allowed(state, request?.path)) return DENIED;
  const result = await files.renameFile(request);
  if (result.path) {
    state.granted.add(sameFile(result.path));
    state.file = sameFile(result.path);
  }
  return result;
});
handle('ge:choose-open', async (state, { label, extensions }) => {
  const result = await dialog.showOpenDialog(state.win, {
    title: 'Abrir',
    properties: ['openFile'],
    filters: [{ name: label, extensions }],
  });
  if (result.canceled) return null;
  const [file] = result.filePaths;
  state.granted.add(sameFile(file));
  return file;
});
handle('ge:choose-save', async (state, { name, from, label, extension }) => {
  const folder = from ? path.dirname(from) : app.getPath('documents');
  const result = await dialog.showSaveDialog(state.win, {
    title: 'Salvar como',
    defaultPath: path.join(folder, path.basename(name)),
    filters: [{ name: label, extensions: [extension] }],
  });
  if (result.canceled || !result.filePath) return null;
  state.granted.add(sameFile(result.filePath));
  return result.filePath;
});
handle('ge:claim', (state, file) => {
  if (!file) {
    state.file = null;
    return true;
  }
  const owner = ownerOf(file);
  if (owner && owner !== state) {
    focus(owner.win);
    return false;
  }
  state.file = sameFile(file);
  state.untitled = null;
  return true;
});
handle('ge:claim-untitled', (state, kind) => {
  if (!isModule(kind)) return null;
  const taken = new Set([...windows.values()].filter((s) => s !== state).map((s) => s.untitled));
  let n = 1;
  while (taken.has(`novo:${kind}:${n}`)) n += 1;
  state.file = null;
  state.untitled = `novo:${kind}:${n}`;
  return state.untitled;
});
handle('ge:open-window', (state, { module, file } = {}) => {
  if (file && !allowed(state, file)) return;
  openWindow({ module, file });
});
handle('ge:currencies', () => listCurrencies(net.fetch));

ipcMain.on('ge:module', (event, module) => {
  const state = stateOf(event);
  if (state) dressWindow(state, isModule(module) ? module : null);
});
ipcMain.on('ge:grant', (event, file) => {
  // Vem do preload, com o caminho do arquivo que a pessoa soltou na janela
  if (file && isFile(file)) stateOf(event)?.granted.add(sameFile(file));
});
ipcMain.on('ge:guard', (event, on) => {
  const state = stateOf(event);
  if (state) state.guarded = Boolean(on);
});
ipcMain.on('ge:close', (event) => {
  const state = stateOf(event);
  if (!state) return;
  state.closing = true;
  state.win.close();
});
ipcMain.on('ge:show-in-folder', (event, file) => {
  if (allowed(stateOf(event), file)) shell.showItemInFolder(file);
});

app.setAppUserModelId(APP_ID);
// Um processo só: cada arquivo aberto depois vira outra janela dele
const ownArgs = process.argv.slice(app.isPackaged ? 1 : 2);
if (!app.requestSingleInstanceLock({ args: ownArgs, cwd: process.cwd() })) app.quit();
else {
  app.on('second-instance', (_event, argv, cwd, data) => {
    const args = data?.args || argv.slice(1);
    readArgs(args, { cwd: data?.cwd || cwd, exists: isFile }).forEach(openWindow);
  });
  app.whenReady().then(() => {
    if (app.isPackaged) Menu.setApplicationMenu(null);
    readArgs(ownArgs, { cwd: process.cwd(), exists: isFile }).forEach(openWindow);
    app.on('activate', () => { if (!windows.size) openWindow(); });
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
