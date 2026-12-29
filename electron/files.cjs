'use strict';
// Leitura e gravação dos arquivos abertos. Sem Electron aqui, para dar para testar sozinho.
const fs = require('node:fs/promises');
const path = require('node:path');

const REASONS = {
  ENOENT: 'O arquivo não foi encontrado. Ele pode ter sido movido, renomeado ou excluído.',
  EBUSY: 'O arquivo está aberto em outro programa. Feche-o lá e tente de novo.',
  EACCES: 'Você não tem permissão para usar este arquivo ou esta pasta.',
  EPERM: 'O Windows não deixou alterar o arquivo. Ele pode estar aberto em outro programa ou ser somente leitura.',
  ENOSPC: 'Não há espaço livre no disco.',
  EROFS: 'O disco é somente leitura.',
  EISDIR: 'Isto é uma pasta, e não um arquivo.',
};
const failure = (err) => ({
  error: REASONS[err?.code] || 'Não foi possível acessar o arquivo.',
  code: err?.code || null,
});

const canWrite = (file) => fs.access(file, fs.constants.W_OK).then(() => true, () => false);

async function readFile(file) {
  try {
    const data = await fs.readFile(file);
    const { mtimeMs } = await fs.stat(file);
    return { name: path.basename(file), data, version: mtimeMs, writable: await canWrite(file) };
  } catch (err) {
    return failure(err);
  }
}

/**
 * Grava num arquivo ao lado e só depois troca: se faltar luz ou espaço no meio, o arquivo
 * antigo continua inteiro. expected: versão que foi aberta; se mudou, não grava.
 */
async function saveFile({ path: file, data, expected = null }) {
  let real = file;
  try {
    real = await fs.realpath(file);
  } catch (err) {
    if (err.code !== 'ENOENT') return failure(err);
  }
  const temp = path.join(path.dirname(real), `.~${path.basename(real)}.${process.pid}.tmp`);
  try {
    if (expected != null) {
      const now = await fs.stat(real).catch((err) => {
        if (err.code === 'ENOENT') return null;
        throw err;
      });
      if (now && now.mtimeMs !== expected) return { conflict: true, version: now.mtimeMs };
    }
    const exists = await fs.stat(real).then(() => true, () => false);
    if (exists && !(await canWrite(real))) return failure({ code: 'EPERM' });
    await fs.writeFile(temp, data, { flush: true });
    await fs.rename(temp, real);
    return { version: (await fs.stat(real)).mtimeMs };
  } catch (err) {
    await fs.rm(temp, { force: true }).catch(() => {});
    return failure(err);
  }
}

async function renameFile({ path: file, name }) {
  if (path.basename(name) !== name || /[\\/:*?"<>|]/.test(name))
    return { error: 'Este nome tem caracteres que o Windows não aceita.' };
  const target = path.join(path.dirname(file), name);
  try {
    // Só mudar maiúsculas e minúsculas é o mesmo arquivo; outro com o nome não pode ser apagado
    if (target.toLowerCase() !== file.toLowerCase()) {
      const taken = await fs.stat(target).then(() => true, () => false);
      if (taken) return { error: 'Já existe um arquivo com este nome na pasta.' };
    }
    await fs.rename(file, target);
    return { path: target };
  } catch (err) {
    return failure(err);
  }
}

module.exports = { readFile, renameFile, saveFile };
