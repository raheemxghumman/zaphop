/** Tiny key-value store on IndexedDB. Unlike localStorage it can hold CryptoKeys. */
const open = () => new Promise<IDBDatabase>((ok, no) => {
  const r = indexedDB.open('zaphop', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
let db: Promise<IDBDatabase> | undefined;

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const d = await (db ??= open());
  return new Promise((ok, no) => {
    const r = work(d.transaction('kv', mode).objectStore('kv'));
    r.onsuccess = () => ok(r.result as T);
    r.onerror = () => no(r.error);
  });
}

export const store = {
  get: <T,>(key: string) => run<T | undefined>('readonly', (s) => s.get(key)),
  set: async (key: string, value: unknown) => { await run('readwrite', (s) => s.put(value, key)); },
  clear: async () => { await run('readwrite', (s) => s.clear()); },
};
