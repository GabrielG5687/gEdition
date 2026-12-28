const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('node:path');

const fs = require('node:fs');
function parseFileArg(argv) {
  const start = app.isPackaged ? 1 : 2;
  const cand = argv.slice(start).find((a) => typeof a === 'string' && !a.startsWith('-') && !a.endsWith('main.cjs') && fs.existsSync(a));
  return cand || null;
}
function moduleForFile(p) {
  if (!p) return null;
  const ext = (p.split('.').pop() || '').toLowerCase();
  if (['docx', 'mdoc', 'html', 'htm', 'txt', 'md'].includes(ext)) return 'docs';
  if (['xlsx', 'xlsm', 'xls', 'ods', 'csv', 'tsv', 'msheet'].includes(ext)) return 'sheets';
  if (['pptx', 'odp', 'mslide'].includes(ext)) return 'slides';
  if (['excalidraw'].includes(ext)) return 'draw';
  return null;
}
const fileArg = parseFileArg(process.argv);
const initialFile = fileArg || (process.argv.find((a) => a.startsWith('--file=')) || '').split('=').slice(1).join('=') || null;
const initialModule = moduleForFile(initialFile) || process.env.GE_MODULE || (process.argv.find((a) => a.startsWith('--module=')) || '').split('=')[1] || null;

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: initialModule ? `gEdition ${initialModule}` : 'gEdition',
    icon: (function(){ try { const p = path.join(__dirname, '..', 'build', 'icon.ico'); return require('node:fs').existsSync(p) ? p : undefined; } catch(e){ return undefined; } })(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      additionalArguments: [
      ...(initialModule ? [`--module=${initialModule}`] : []),
      ...(initialFile ? [`--file=${initialFile}`] : []),
    ],
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    win.loadURL(devUrl);
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

ipcMain.handle('save-dialog', async (_e, opts) => {
  const res = await dialog.showSaveDialog(opts || {});
  return res.canceled ? null : res.filePath;
});
ipcMain.handle('open-dialog', async (_e, opts) => {
  const res = await dialog.showOpenDialog(opts || {});
  return res.canceled ? null : res.filePaths;
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});