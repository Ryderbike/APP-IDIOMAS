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

let dbp: Promise<IDBDatabase> | null = null;
/** true cuando se está usando memoria porque IndexedDB no funcionó. */
export let memoryOnly = false;
const mem = new Map<StoreName, Map<string, unknown>>();

const keyOf = (store: StoreName, v: Record<string, unknown>) => {
  const k = STORES[store];
  return Array.isArray(k) ? k.map((x) => v[x]).join('\u0000') : String(v[k as string]);
};

const WAIT_MS = 5_000;
/** iOS a veces no contesta nunca: pasado el plazo cuenta como fallo. */
const inTime = <T>(p: Promise<T>) => new Promise<T>((res, rej) => {
  const t = setTimeout(() => rej(new Error('IndexedDB no respondió')), WAIT_MS);
  p.then(res, rej).finally(() => clearTimeout(t));
});

function connect(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('puente', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [name, keyPath] of Object.entries(STORES)) {
        if (db.objectStoreNames.contains(name)) continue;
        const s = db.createObjectStore(name, { keyPath: keyPath as string | string[] });
        if (name !== 'meta' && name !== 'reviews') s.createIndex('_s', '_s');
      }
    };
    req.onsuccess = () => {
      // Si el sistema corta la conexión, la próxima operación abre otra.
      req.result.onclose = () => { dbp = null; };
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB bloqueado'));
  });
}

/**
 * Hace una operación en la base. iOS puede cortar la conexión al abrir o recargar la app: se intenta otra vez con una
 * nueva. Si tampoco sirve, se sigue en memoria hasta cerrar la app; lo que ya estaba en el aparato no se toca.
 */
async function use<T>(work: (db: IDBDatabase) => Promise<T>, fallback: () => T): Promise<T> {
  for (let attempt = 0; attempt < 2 && !memoryOnly; attempt++) {
    try {
      dbp ??= connect();
      return await inTime(dbp.then(work));
    } catch (e) {
      console.warn('IndexedDB', e);
      dbp = null;
    }
  }
  memoryOnly = true;
  return fallback();
}

const done = (tx: IDBTransaction) => new Promise<void>((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
const memStore = (s: StoreName) => { let m = mem.get(s); if (!m) { m = new Map(); mem.set(s, m); } return m; };

export function getAll<T>(store: StoreName): Promise<T[]> {
  return use((db) => new Promise<T[]>((res, rej) => {
    const r = db.transaction(store).objectStore(store).getAll();
    r.onsuccess = () => res(r.result as T[]);
    r.onerror = () => rej(r.error);
  }), () => [...memStore(store).values()] as T[]);
}

/** Guarda varias filas. Si la base falla, quedan en memoria y se lanza una vez para avisar. */
export async function putMany(store: StoreName, input: object[]): Promise<void> {
  if (!input.length) return;
  // Copia plana: las filas pueden venir envueltas por la reactividad de Svelte, que IndexedDB no sabe clonar.
  const rows = JSON.parse(JSON.stringify(input)) as object[];
  for (const r of rows) memStore(store).set(keyOf(store, r as Record<string, unknown>), r);
  const before = memoryOnly;
  await use((db) => {
    const tx = db.transaction(store, 'readwrite');
    const os = tx.objectStore(store);
    for (const r of rows) os.put(r);
    return done(tx);
  }, () => undefined);
  if (memoryOnly && !before) throw new Error('No se pudo guardar en el aparato');
}

export async function del(store: StoreName, key: string): Promise<void> {
  memStore(store).delete(key);
  await use((db) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(key);
    return done(tx);
  }, () => undefined);
}

export async function clearAll(): Promise<void> {
  mem.clear();
  const names = Object.keys(STORES) as StoreName[];
  await use((db) => {
    const tx = db.transaction(names, 'readwrite');
    for (const n of names) tx.objectStore(n).clear();
    return done(tx);
  }, () => undefined);
}

export async function getMeta<T>(k: string): Promise<T | undefined> {
  const all = await getAll<{ k: string; v: T }>('meta');
  return all.find((m) => m.k === k)?.v;
}
/** Si no se puede guardar queda en memoria: no impide abrir la app ni sincronizar. */
export const setMeta = (k: string, v: unknown) => putMany('meta', [{ k, v }]).catch(() => undefined);

export type LocalAnswer = Synced<FactAnswer>;
export type LocalSession = Synced<StudySession>;
export type LocalSetting = Synced<SettingChange>;

/** Quita la marca local antes de subir. */
export const strip = <T extends { _s: 0 | 1 }>(r: T): Omit<T, '_s'> => {
  const { _s, ...rest } = r;
  void _s;
  return rest;
};
