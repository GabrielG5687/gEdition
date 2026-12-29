/**
 * Ponte com o programa instalado (electron/preload.cjs). Aberto num navegador comum
 * (npm run dev), os arquivos são escolhidos e baixados pela própria página.
 */
const native = typeof window !== "undefined" ? window.gedition : null;
export const isDesktop = Boolean(native?.saveFile);

/** Erro que o processo principal devolveu, já com mensagem para a pessoa. */
export class FileError extends Error {
  constructor(message, extra = {}) {
    super(message);
    this.name = "FileError";
    Object.assign(this, extra);
  }
}
const unwrap = (result) => {
  if (result?.error) throw new FileError(result.error, { code: result.code });
  return result;
};

export const baseName = (path) => String(path || "").split(/[\\/]/).pop();

// ---------------- navegador comum: os arquivos escolhidos ficam só na memória
const picked = new Map();
const pickFile = (accept) =>
  new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept.map((ext) => `.${ext}`).join(",");
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      picked.set(file.name, file);
      return resolve(file.name);
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
export const downloadBlob = (blob, name) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const DEFAULTS = { module: null, file: null, userName: "" };
export const startup = () => ({ ...DEFAULTS, ...(native?.startup || {}) });

/** { name, data: Uint8Array, version, writable } */
export async function readFile(path) {
  if (isDesktop) return unwrap(await native.readFile(path));
  const file = picked.get(path);
  if (!file) throw new FileError("Arquivo não encontrado.");
  return {
    name: file.name,
    data: new Uint8Array(await file.arrayBuffer()),
    version: file.lastModified,
    writable: true,
  };
}

/**
 * Grava o arquivo. expected: a versão que foi aberta; se o arquivo mudou depois disso,
 * nada é gravado e volta { conflict: true, version }.
 */
export async function saveFile(path, blob, expected = null) {
  if (isDesktop)
    return unwrap(
      await native.saveFile({
        path,
        data: new Uint8Array(await blob.arrayBuffer()),
        expected,
      })
    );
  const file = new File([blob], path);
  picked.set(path, file);
  downloadBlob(blob, path);
  return { version: file.lastModified };
}

/** Caminho escolhido para abrir, ou null. extensions: as que aparecem no filtro. */
export const chooseOpen = (label, extensions) =>
  isDesktop
    ? native.chooseOpen({ label, extensions })
    : pickFile(extensions);

/** Caminho escolhido para salvar, ou null. */
export const chooseSave = ({ name, from, label, extension }) =>
  isDesktop
    ? native.chooseSave({ name, from, label, extension })
    : Promise.resolve(name);

export async function renameFile(path, name) {
  if (isDesktop) return unwrap(await native.renameFile({ path, name }));
  picked.set(name, picked.get(path));
  picked.delete(path);
  return { path: name };
}

/** Reserva o arquivo para esta janela. false: outra janela já o tem (e veio para a frente). */
export const claimFile = (path) =>
  isDesktop ? native.claimFile(path) : Promise.resolve(true);

/** Lugar deste documento novo entre as janelas: a cópia local de cada um fica separada. */
export const claimUntitled = (kind) =>
  isDesktop ? native.claimUntitled(kind) : Promise.resolve(`novo:${kind}:1`);

/** Outra janela, no programa do arquivo. No navegador devolve false. */
export const openWindow = (options) => {
  if (!isDesktop) return false;
  native.openWindow(options);
  return true;
};
export const setWindowModule = (module) => native?.setWindowModule?.(module);
export const showInFolder = (path) => native?.showInFolder?.(path);
export const closeWindow = () => native?.closeWindow?.();
/** Caminho de um arquivo solto na janela. */
export const droppedPath = (file) => {
  if (isDesktop) return native.droppedPath(file);
  picked.set(file.name, file);
  return file.name;
};

/** Antes de fechar a janela: ask() → true pode fechar. Devolve a função que desliga. */
export function guardClose(ask, isDirty) {
  if (isDesktop) return native.guardClose(ask);
  const handler = (event) => {
    if (!isDirty()) return;
    event.preventDefault();
    event.returnValue = "";
  };
  window.addEventListener("beforeunload", handler);
  return () => window.removeEventListener("beforeunload", handler);
}

export async function listCurrencies() {
  if (!isDesktop)
    throw new FileError("As cotações só estão disponíveis no programa instalado.");
  return unwrap(await native.listCurrencies()).items;
}
