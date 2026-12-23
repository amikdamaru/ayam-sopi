/**
 * IndexedDB persistence.
 *  - store "kv":   'profile' -> { crown, audio }, 'round' -> active round snapshot
 *  - store "book": one record per unique word { word, foundAt, round }
 * Every write is a single transaction across both stores, and writes are queued so they
 * are applied in order and never interleave.
 */
const DB_NAME = 'ayam-sopi';
const DB_VERSION = 1;

export const DEFAULT_AUDIO = { bgm: true, sfx: true, bgmVolume: 0.35, sfxVolume: 0.85 };
export const defaultProfile = () => ({ crown: 0, audio: { ...DEFAULT_AUDIO } });

const req2p = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
const tx2p = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'));
});

export function openDatabase(idb = globalThis.indexedDB, name = DB_NAME) {
  return new Promise((resolve, reject) => {
    if (!idb) { reject(new Error('IndexedDB tidak tersedia')); return; }
    const req = idb.open(name, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('book')) db.createObjectStore('book', { keyPath: 'word' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function createIdbStorage(opts = {}) {
  const db = await openDatabase(opts.idb, opts.name);
  let queue = Promise.resolve();
  const enqueue = (fn) => {
    const p = queue.then(fn, fn);
    queue = p.catch((e) => console.error('[storage]', e));
    return p;
  };

  return {
    kind: 'indexeddb',
    async loadAll() {
      const tx = db.transaction(['kv', 'book'], 'readonly');
      const [profile, round, book] = await Promise.all([
        req2p(tx.objectStore('kv').get('profile')),
        req2p(tx.objectStore('kv').get('round')),
        req2p(tx.objectStore('book').getAllKeys()),
      ]);
      return { profile: profile ?? null, round: round ?? null, book: book ?? [] };
    },
    /** Atomic write of any of: round snapshot, profile, new book word. */
    commit({ round, profile, newWord } = {}) {
      // snapshot now: later mutations must not leak into this write
      const r = round ? structuredClone(round) : null;
      const p = profile ? structuredClone(profile) : null;
      return enqueue(async () => {
        const tx = db.transaction(['kv', 'book'], 'readwrite');
        if (r) tx.objectStore('kv').put(r, 'round');
        if (p) tx.objectStore('kv').put(p, 'profile');
        if (newWord) tx.objectStore('book').put(newWord);
        await tx2p(tx);
      });
    },
    clearAll() {
      return enqueue(async () => {
        const tx = db.transaction(['kv', 'book'], 'readwrite');
        tx.objectStore('kv').clear();
        tx.objectStore('book').clear();
        await tx2p(tx);
      });
    },
    flush() { return queue; },
    close() { db.close(); },
  };
}

/** Fallback when IndexedDB is unavailable (e.g. some private modes): progress lives in memory only. */
export function createMemoryStorage() {
  let data = { profile: null, round: null, book: new Map() };
  return {
    kind: 'memory',
    async loadAll() { return { profile: data.profile, round: data.round, book: [...data.book.keys()] }; },
    async commit({ round, profile, newWord } = {}) {
      if (round) data.round = structuredClone(round);
      if (profile) data.profile = structuredClone(profile);
      if (newWord) data.book.set(newWord.word, newWord);
    },
    async clearAll() { data = { profile: null, round: null, book: new Map() }; },
    flush() { return Promise.resolve(); },
    close() {},
  };
}

export async function createStorage() {
  try {
    return await createIdbStorage();
  } catch (e) {
    console.warn('IndexedDB unavailable, progress will not persist:', e);
    return createMemoryStorage();
  }
}
