const { contextBridge } = require('electron');

const fs = require('fs');
const { ipcRenderer } = require('electron');
function argValue(prefix) {
  const arg = (process.argv || []).find((a) => typeof a === 'string' && a.startsWith(prefix));
  return arg ? arg.slice(prefix.length) : null;
}
contextBridge.exposeInMainWorld('gedition', {
  platform: process.platform,
  initialModule: argValue('--module='),
  initialFile: argValue('--file='),
  readFile: (p) => {
    const buf = fs.readFileSync(p);
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  },
  writeFile: (p, data) => {
    if (typeof data === 'string') fs.writeFileSync(p, data, 'utf8');
    else fs.writeFileSync(p, Buffer.from(data));
    return true;
  },
  showSaveDialog: (opts) => ipcRenderer.invoke('save-dialog', opts),
  showOpenDialog: (opts) => ipcRenderer.invoke('open-dialog', opts),
});