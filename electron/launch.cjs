'use strict';
// O que cada janela deve abrir, a partir dos argumentos do Windows. Regras puras.
const path = require('node:path');

const MODULES = {
  docs: { name: 'gEdition Docs', extensions: ['docx', 'mdoc', 'html', 'htm', 'txt', 'md'] },
  sheets: { name: 'gEdition Sheets', extensions: ['xlsx', 'xlsm', 'xls', 'ods', 'csv', 'tsv', 'msheet'] },
  slides: { name: 'gEdition Slides', extensions: ['pptx', 'odp', 'mslide'] },
  draw: { name: 'gEdition Draw', extensions: ['excalidraw'] },
  quadro: { name: 'gEdition Quadro', extensions: ['gquadro'] },
};
const isModule = (id) => typeof id === 'string' && Object.hasOwn(MODULES, id);

function moduleForFile(file) {
  const ext = path.extname(String(file || '')).slice(1).toLowerCase();
  return Object.keys(MODULES).find((id) => MODULES[id].extensions.includes(ext)) || null;
}

/**
 * argv sem o executável → lista do que abrir: [{ module, file }]. Nada escolhido abre o início.
 * exists(caminho): se é um arquivo. O programa do arquivo vale mais que o do atalho.
 */
function readArgs(args, { cwd, exists }) {
  let module = null;
  const files = [];
  for (const arg of args) {
    if (typeof arg !== 'string' || !arg) continue;
    if (arg.startsWith('--module=')) {
      const id = arg.slice(9);
      if (isModule(id)) module = id;
      continue;
    }
    if (arg.startsWith('-')) continue;
    const file = path.resolve(cwd, arg);
    if (exists(file)) files.push(file);
  }
  if (!files.length) return [{ module, file: null }];
  return files.map((file) => ({ module: moduleForFile(file) || module, file }));
}

module.exports = { MODULES, isModule, moduleForFile, readArgs };
