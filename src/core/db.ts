// Minimal IndexedDB wrapper for local persistence (demo/local mode).
const DB = 'radview-db'
let dbp: Promise<IDBDatabase> | null = null
function open(): Promise<IDBDatabase> {
  if (!dbp)
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1)
      r.onupgradeneeded = () => {
        const d = r.result
        for (const s of ['files', 'kv']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s)
      }
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    })
  return dbp
}
async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const d = await open()
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode)
    const r = fn(t.objectStore(store))
    t.oncomplete = () => res(r ? (r as IDBRequest<T>).result : undefined)
    t.onerror = () => rej(t.error)
  })
}
export const putFile = (key: string, data: ArrayBuffer) => tx('files', 'readwrite', (s) => s.put(data, key))
export const getFile = (key: string) => tx<ArrayBuffer>('files', 'readonly', (s) => s.get(key))
export const delFile = (key: string) => tx('files', 'readwrite', (s) => s.delete(key))
export const kvSet = (key: string, v: unknown) => tx('kv', 'readwrite', (s) => s.put(v, key))
export const kvGet = <T>(key: string) => tx<T>('kv', 'readonly', (s) => s.get(key))
export const clearAll = async () => {
  await tx('files', 'readwrite', (s) => s.clear())
  await tx('kv', 'readwrite', (s) => s.clear())
}
