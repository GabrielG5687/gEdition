/**
 * Cópia local (IndexedDB) do documento aberto, até o arquivo ser salvo.
 * Se o navegador não tiver IndexedDB, as funções simplesmente não fazem nada.
 */
const DB_NAME = "gedition-office";
const STORE = "drafts";
const VERSION = 1;

let dbPromise = null;

function openDb() {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      const request = indexedDB.open(DB_NAME, VERSION);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE)) {
          request.result.createObjectStore(STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    });
  }
  return dbPromise;
}

async function run(mode, action) {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      request.onsuccess = () => resolve(request.result ?? null);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

const keyFor = (userKey, fileId) => `${userKey || "anon"}:${String(fileId)}`;

const mediaRange = (key) => IDBKeyRange.bound(`${key}#`, `${key}#\uffff`);

/** Impressão digital do conteúdo (cyrb53): a mesma imagem é gravada uma vez só. */
export function contentKey(text) {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${text.length}-${(b >>> 0).toString(36)}${(a >>> 0).toString(36)}`;
}

/** { content, baseVersionId, savedAt, media? } ou null. As imagens ficam para readDraftMedia. */
export function readLocalDraft(userKey, fileId) {
  return run("readonly", (store) => store.get(keyFor(userKey, fileId)));
}

export function saveLocalDraft(userKey, fileId, { content, baseVersionId }) {
  return run("readwrite", (store) =>
    store.put(
      { content, baseVersionId: baseVersionId ?? null, savedAt: Date.now() },
      keyFor(userKey, fileId)
    )
  );
}

/**
 * O mesmo, com as imagens separadas do conteúdo: digitar não regrava 50 MB de fotos.
 * media: { id: texto }. Tudo numa transação só: ou fica a cópia inteira, ou a anterior.
 */
export async function saveLocalDraftWithMedia(
  userKey,
  fileId,
  { content, baseVersionId, media, keyOf = contentKey }
) {
  const db = await openDb();
  if (!db) return null;
  const key = keyFor(userKey, fileId);
  const keys = {};
  const values = new Map();
  for (const [id, value] of Object.entries(media)) {
    keys[id] = `${key}#${keyOf(value)}`;
    values.set(keys[id], value);
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      tx.oncomplete = () => resolve(key);
      tx.onabort = () => resolve(null); // ex.: sem espaço no navegador
      const stored = store.getAllKeys(mediaRange(key));
      stored.onsuccess = () => {
        const had = new Set(stored.result);
        for (const [name, value] of values)
          if (!had.has(name)) store.put(value, name);
        for (const name of had) if (!values.has(name)) store.delete(name);
        store.put(
          {
            content,
            baseVersionId: baseVersionId ?? null,
            savedAt: Date.now(),
            media: keys,
          },
          key
        );
      };
    } catch {
      resolve(null);
    }
  });
}

/** Imagens de uma cópia local: { id: texto }. */
export async function readDraftMedia(draft) {
  const entries = await Promise.all(
    Object.entries(draft?.media || {}).map(async ([id, name]) => [
      id,
      await run("readonly", (store) => store.get(name)),
    ])
  );
  return Object.fromEntries(entries.filter(([, value]) => value != null));
}

export function clearLocalDraft(userKey, fileId) {
  const key = keyFor(userKey, fileId);
  return run("readwrite", (store) => {
    store.delete(mediaRange(key));
    return store.delete(key);
  });
}
