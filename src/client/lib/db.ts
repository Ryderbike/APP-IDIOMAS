/**
 * Almacén local (IndexedDB). Es la fuente de verdad en cada aparato: todo se guarda aquí primero
 * y después se sube a la nube. Si IndexedDB falla (modo incógnito, disco lleno), se usa memoria
 * y la app avisa para descargar una copia.
 */
import type { FactAnswer, SettingChange, StudySession } from '../../shared/types';

export type Synced<T> = T & { _s: 0 | 1 };
export interface PendingReview {
  id: string; answer_id: string; exercise_id: string; task_es: string; text: string; expected: string[]; must: string[];
  depth: 'short' | 'deep'; created_at: string; not_before: string;
  result?: { ok: boolean; corrected: string; explanation_es: string; tip_es?: string }; done_at?: string;
}

const STORES = {
  answers: ['answer_id', 'item_id'],
  sessions: 'session_id',
  settings: 'change_id',
  meta: 'k',
  reviews: 'id',
} as const;
type StoreName = keyof typeof STORES;

let dbp: Promise<IDBDatabase | null> | null = null;
/** true cuando se está usando memoria porque IndexedDB no funcionó. */
export let memoryOnly = false;
const mem = new Map<StoreName, Map<string, unknown>>();

const keyOf = (store: StoreName, v: Record<string, unknown>) => {
  const k = STORES[store];
  return Array.isArray(k) ? k.map((x) => v[x]).join('\u0000') : String(v[k as string]);
};

function open(): Promise<IDBDatabase | null> {
  dbp ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open('puente', 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const [name, keyPath] of Object.entries(STORES)) {
          if (db.objectStoreNames.contains(name)) continue;
          const s = db.createObjectStore(name, { keyPath: keyPath as string | string[] });
          if (name !== 'meta' && name !== 'reviews') s.createIndex('_s', '_s');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { memoryOnly = true; resolve(null); };
      req.onblocked = () => { memoryOnly = true; resolve(null); };
    } catch {
      memoryOnly = true;
      resolve(null);
    }
  });
  return dbp;
}

const done = (tx: IDBTransaction) => new Promise<void>((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
const memStore = (s: StoreName) => { let m = mem.get(s); if (!m) { m = new Map(); mem.set(s, m); } return m; };

export async function getAll<T>(store: StoreName): Promise<T[]> {
  const db = await open();
  if (!db) return [...memStore(store).values()] as T[];
  return new Promise((res, rej) => {
    const r = db.transaction(store).objectStore(store).getAll();
    r.onsuccess = () => res(r.result as T[]);
    r.onerror = () => rej(r.error);
  });
}

/** Guarda varias filas. Reintenta una vez; si sigue fallando, guarda en memoria y lanza para avisar. */
export async function putMany(store: StoreName, input: object[]): Promise<void> {
  if (!input.length) return;
  // Copia plana: las filas pueden venir envueltas por la reactividad de Svelte, que IndexedDB no sabe clonar.
  const rows = JSON.parse(JSON.stringify(input)) as object[];
  for (const r of rows) memStore(store).set(keyOf(store, r as Record<string, unknown>), r);
  const db = await open();
  if (!db) return;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const tx = db.transaction(store, 'readwrite');
      const os = tx.objectStore(store);
      for (const r of rows) os.put(r);
      await done(tx);
      return;
    } catch (e) {
      if (attempt === 1) { memoryOnly = true; throw e; }
    }
  }
}

export async function del(store: StoreName, key: string): Promise<void> {
  memStore(store).delete(key);
  const db = await open();
  if (!db) return;
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  await done(tx);
}

export async function clearAll(): Promise<void> {
  mem.clear();
  const db = await open();
  if (!db) return;
  const names = Object.keys(STORES) as StoreName[];
  const tx = db.transaction(names, 'readwrite');
  for (const n of names) tx.objectStore(n).clear();
  await done(tx);
}

export async function getMeta<T>(k: string): Promise<T | undefined> {
  const all = await getAll<{ k: string; v: T }>('meta');
  return all.find((m) => m.k === k)?.v;
}
export const setMeta = (k: string, v: unknown) => putMany('meta', [{ k, v }]);

export type LocalAnswer = Synced<FactAnswer>;
export type LocalSession = Synced<StudySession>;
export type LocalSetting = Synced<SettingChange>;

/** Quita la marca local antes de subir. */
export const strip = <T extends { _s: 0 | 1 }>(r: T): Omit<T, '_s'> => {
  const { _s, ...rest } = r;
  void _s;
  return rest;
};
