/** Photos kept in this browser, in IndexedDB: the storage the rest of the app uses holds about five of them. */
let opening: Promise<IDBDatabase> | undefined;
const open = () => opening ??= new Promise<IDBDatabase>((done, fail) => {
  const r = indexedDB.open('locus-photos', 1); // throws where storage is switched off
  r.onupgradeneeded = () => { r.result.createObjectStore('photos'); };
  r.onsuccess = () => { r.result.onclose = () => { opening = undefined; }; done(r.result); };
  r.onerror = () => fail(r.error);
}).catch((e) => { opening = undefined; throw e; });
async function run<T>(mode: IDBTransactionMode, job: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  return new Promise((done, fail) => {
    const t = db.transaction('photos', mode), r = job(t.objectStore('photos'));
    t.oncomplete = () => done(r ? r.result : undefined);
    t.onabort = t.onerror = () => fail(t.error ?? (r && r.error));
  });
}
/** There's no space left, as opposed to nowhere to keep anything. */
export class NoRoom extends Error {}
export const device = {
  get: async (id: string): Promise<string | null> => (await run<string | undefined>('readonly', (s) => s.get(id))) ?? null,
  put: async (id: string, data: string) => { try { await run('readwrite', (s) => s.put(data, id)); } catch (e) { throw (e as Error | null)?.name === 'QuotaExceededError' ? new NoRoom() : e; } },
  drop: async (ids: string[]) => { if (ids.length) await run('readwrite', (s) => { ids.forEach((id) => s.delete(id)); }); },
  ids: async (): Promise<string[]> => ((await run('readonly', (s) => s.getAllKeys())) ?? []).map(String),
};
