/**
 * Corrección de escritura libre desde la app. Habla solo con nuestro Worker (la clave nunca llega aquí).
 * Si la IA no responde, la frase se guarda en una cola y se revisa después: nunca se pierde.
 */
import { ulid } from '../../shared/ids';
import type { CorrectError, CorrectResult, WriteEx } from '../../shared/types';
import { api, ApiError } from './api';
import { del, getAll, putMany, type PendingReview } from './db';
import { MSG } from './messages';

export type Outcome =
  | { kind: 'ai'; result: CorrectResult }
  | { kind: 'queued'; message: string; offerQuick?: boolean }
  | { kind: 'fallback'; message: string };

const TOTAL_MS = 20_000;

/** Pide la corrección. A los 3 s llama a `onSlow` (el personaje pensando); a los 20 s se rinde y deja la frase en cola. */
export async function correctWrite(ex: WriteEx, text: string, answerId: string, depth: 'short' | 'deep', onSlow: () => void): Promise<Outcome> {
  const slow = setTimeout(onSlow, 3_000);
  const body = { task_es: ex.task_es, text, expected: ex.answers, must: ex.must, depth };
  const queue = (notBefore = new Date()) => enqueue({ answer_id: answerId, exercise_id: ex.id, ...body, not_before: notBefore.toISOString() });
  try {
    const r = await api.post<{ result: CorrectResult }>('/api/ai/correct', body, TOTAL_MS);
    return { kind: 'ai', result: r.result };
  } catch (e) {
    const err = e instanceof ApiError ? e : new ApiError(0, 'offline', 'offline');
    const code = err.code as CorrectError | 'offline' | 'timeout' | '';
    if (code === 'timeout') { await queue(); return { kind: 'queued', message: MSG.tooSlow }; }
    if (err.status === 0) { await queue(); return { kind: 'queued', message: navigator.onLine ? MSG.serverDown : MSG.cutDuringCorrection }; }
    if (code === 'ai_off') return { kind: 'fallback', message: MSG.aiOff };
    if (code === 'blocked') return { kind: 'fallback', message: MSG.blocked };
    if (code === 'quota_short') { await queue(tomorrowPT()); return { kind: 'queued', message: MSG.quotaShort }; }
    if (code === 'quota_deep') return { kind: 'queued', message: MSG.quotaDeep, offerQuick: true };
    if (code === 'bad_output') { await queue(); return { kind: 'queued', message: MSG.badOutput }; }
    await queue();
    return { kind: 'queued', message: MSG.serverDown };
  } finally {
    clearTimeout(slow);
  }
}

/** Mañana temprano: las cuotas se reinician a medianoche del Pacífico (madrugada en Chile). */
function tomorrowPT() {
  const d = new Date(Date.now() + 86_400_000);
  d.setUTCHours(9, 0, 0, 0);
  return d;
}

export async function enqueue(r: Omit<PendingReview, 'id' | 'created_at'>) {
  await putMany('reviews', [{ ...r, id: ulid(), created_at: new Date().toISOString() }]);
}

export const listReviews = () => getAll<PendingReview>('reviews');
export const forgetReview = (id: string) => del('reviews', id);

let running = false;
/** Revisa las frases en cola. Devuelve cuántas quedaron revisadas en esta pasada. */
export async function processQueue(): Promise<number> {
  if (running || !navigator.onLine) return 0;
  running = true;
  let doneCount = 0;
  try {
    const now = new Date().toISOString();
    const todo = (await listReviews()).filter((r) => !r.result && r.not_before <= now).slice(0, 5);
    for (const r of todo) {
      try {
        const res = await api.post<{ result: CorrectResult }>('/api/ai/correct', { task_es: r.task_es, text: r.text, expected: r.expected, must: r.must, depth: r.depth }, TOTAL_MS);
        await putMany('reviews', [{ ...r, result: res.result, done_at: new Date().toISOString() }]);
        doneCount++;
      } catch (e) {
        const code = e instanceof ApiError ? e.code : '';
        if (code === 'blocked') { await putMany('reviews', [{ ...r, result: { ok: false, corrected: r.expected[0] ?? '', explanation_es: MSG.blocked }, done_at: new Date().toISOString() }]); continue; }
        if (code === 'quota_short' || code === 'quota_deep') { await putMany('reviews', [{ ...r, not_before: tomorrowPT().toISOString() }]); }
        break; // Sin red o IA caída: se reintenta en la próxima pasada.
      }
    }
  } finally {
    running = false;
  }
  return doneCount;
}
