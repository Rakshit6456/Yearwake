import type { Dataset } from "./types";
// Optional on-device storage (IndexedDB). Only used after the person opts in.
const DB = "timeline-visualizer", STORE = "data";
function open(): Promise<IDBDatabase> {
  return new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((ok, no) => {
      const tx = db.transaction(STORE, mode), r = f(tx.objectStore(STORE));
      tx.oncomplete = () => ok(r.result);
      tx.onerror = tx.onabort = () => no(tx.error);
    });
  } finally { db.close(); }
}
export const saveDataset = (d: Dataset) => run("readwrite", (s) => s.put(d, "dataset"));
export const loadDataset = () => run<Dataset | undefined>("readonly", (s) => s.get("dataset"));
export const wipeDataset = () => run("readwrite", (s) => s.clear());
