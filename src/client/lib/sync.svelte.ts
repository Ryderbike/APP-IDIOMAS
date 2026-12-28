/**
 * Sincronización con la nube (D1). Nunca bloquea: si falla, guarda la cola y reintenta con esperas
 * cada vez más largas. Respuestas: solo se añaden (sin conflictos). Ajustes: gana el más reciente.
 */
import type { Cursor, PullResult } from '../../shared/types';
import { api, ApiError } from './api';
import { getMeta, setMeta, strip } from './db';
import { progress } from './progress.svelte';

const CHUNK = { answers: 400, sessions: 200, settings: 200 };
const BACKOFF = [1_000, 3_000, 30_000, 120_000, 600_000];

export const syncState = $state({
  running: false,
  lastOk: '' as string,
  lastError: '' as string,
  failures: 0,
  signedIn: true,
});

let timer: ReturnType<typeof setTimeout> | null = null;
let inflight: Promise<boolean> | null = null;

async function push(): Promise<void> {
  for (;;) {
    const answers = progress.answers.filter((a) => !a._s).slice(0, CHUNK.answers);
    const sessions = progress.sessions.filter((s) => !s._s).slice(0, CHUNK.sessions);
    const settings = progress.settingRows.filter((s) => !s._s).slice(0, CHUNK.settings);
    if (!answers.length && !sessions.length && !settings.length) return;
    await api.post('/api/sync/push', { answers: answers.map(strip), sessions: sessions.map(strip), settings: settings.map(strip) }, 30_000);
    // Lo rechazado por el servidor (fila dañada) también se marca: reintentarlo no lo arreglaría.
    await progress.markSynced(
      new Set(answers.map((a) => a.answer_id + '|' + a.item_id)),
      new Set(sessions.map((s) => s.session_id)),
      new Set(settings.map((s) => s.change_id)),
    );
  }
}

async function pull(): Promise<number> {
  let cursor = (await getMeta<Cursor>('cursor')) ?? { a: 0, s: 0, c: 0 };
  let added = 0;
  for (let page = 0; page < 50; page++) {
    const r = await api.get<PullResult>(`/api/sync/pull?a=${cursor.a}&s=${cursor.s}&c=${cursor.c}`, 30_000);
    added += await progress.merge(r.answers, r.sessions, r.settings);
    cursor = r.cursor;
    await setMeta('cursor', cursor);
    if (!r.more) break;
  }
  return added;
}

/** Sincroniza ahora. Devuelve true si todo salió bien. */
export function syncNow(): Promise<boolean> {
  if (!syncState.signedIn || !progress.userId) return Promise.resolve(false);
  inflight ??= (async () => {
    syncState.running = true;
    try {
      await push();
      await pull();
      syncState.failures = 0;
      syncState.lastError = '';
      syncState.lastOk = new Date().toISOString();
      await setMeta('lastSyncOk', syncState.lastOk);
      return true;
    } catch (e) {
      syncState.failures++;
      syncState.lastError = e instanceof ApiError ? `${e.status || 'sin red'} ${e.code || e.message}` : String(e);
      if (e instanceof ApiError && e.status === 401) syncState.signedIn = false;
      return false;
    } finally {
      syncState.running = false;
      inflight = null;
      schedule();
    }
  })();
  return inflight;
}

/** Próximo intento: pronto si hay cola o falló; cada minuto si todo está al día y la app está a la vista. */
function schedule() {
  if (timer) clearTimeout(timer);
  if (!syncState.signedIn) return;
  const wait = syncState.failures ? BACKOFF[Math.min(syncState.failures - 1, BACKOFF.length - 1)] : progress.pending ? 5_000 : 60_000;
  timer = setTimeout(() => {
    if (document.visibilityState === 'visible' || progress.pending) void syncNow();
    else schedule();
  }, wait);
}

/** Pide subir pronto (tras responder), sin esperar el minuto completo. */
export function nudge() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), 2_500);
}

export async function startSync() {
  syncState.lastOk = (await getMeta<string>('lastSyncOk')) ?? '';
  window.addEventListener('online', () => { syncState.failures = 0; void syncNow(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncNow();
    // Al salir de la app se intenta subir lo pendiente.
    else if (progress.pending) void syncNow();
  });
  void syncNow();
}

/** ¿Lleva más de un día sin sincronizar teniendo cosas pendientes? */
export const syncStuck = () =>
  progress.pending > 0 && !!syncState.lastOk && Date.now() - Date.parse(syncState.lastOk) > 86_400_000 && syncState.failures > 0;
