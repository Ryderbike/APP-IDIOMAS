/**
 * Sincronización entre aparatos.
 * - push: el aparato sube sus filas nuevas. Se insertan con INSERT OR IGNORE: repetir una subida no duplica nada.
 * - pull: el aparato pide lo que tenga un número de orden (seq) mayor que su cursor, tabla por tabla.
 * Las filas viajan como un solo JSON y D1 las separa con json_each (D1 admite pocos parámetros por consulta).
 */
import { cleanAnswer, cleanSession, cleanSetting, SETTING_KEYS } from '../../shared/validate';
import type { FactAnswer, PullResult, SettingChange, StudySession } from '../../shared/types';
import type { Ctx } from '../env';
import { HttpError, json, readJson } from '../http';
import type { Router } from '../router';

export const MAX_PUSH = 500;
export const PAGE = 500;

const A_COLS = [
  'answer_id', 'item_id', 'exercise_id', 'lesson_id', 'unit_id', 'session_id', 'character_id', 'clip_id', 'version', 'user_id',
  'date_key', 'answered_at', 'answer_text', 'is_correct', 'grade', 'hints_used', 'audio_replays', 'ms_share', 'xp_share', 'device_id',
] as const;
const S_COLS = ['session_id', 'kind', 'lesson_id', 'started_at', 'ended_at', 'completed', 'xp', 'device_id', 'user_id'] as const;
const C_COLS = ['change_id', 'user_id', 'key', 'value', 'updated_at', 'device_id'] as const;

const insertFrom = (table: string, cols: readonly string[]) =>
  `INSERT OR IGNORE INTO ${table} (${cols.join(', ')}) SELECT ${cols.map((c) => `json_extract(value, '$.${c}')`).join(', ')} FROM json_each(?)`;

function list(v: unknown, field: string): unknown[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) throw new HttpError(400, `${field} inválido`);
  if (v.length > MAX_PUSH) throw new HttpError(413, `Máximo ${MAX_PUSH} filas por envío`);
  return v;
}

const cursorParam = (url: URL, k: string) => {
  const n = Number(url.searchParams.get(k) ?? 0);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
};

export function syncRoutes(r: Router) {
  r.on('POST', '/api/sync/push', async (c: Ctx) => {
    const body = await readJson(c.req, 1_500_000);
    const uid = c.user!.user_id;
    // Lo que no pasa la validación se descarta y se informa, sin frenar el resto.
    const answers = list(body.answers, 'answers').map((a) => cleanAnswer(a, uid));
    const sessions = list(body.sessions, 'sessions').map((s) => cleanSession(s, uid));
    const settings = list(body.settings, 'settings').map(cleanSetting)
      .map((s) => (s && (SETTING_KEYS as readonly string[]).includes(s.key) ? { ...s, user_id: uid } : null));
    const okA = answers.filter(Boolean) as FactAnswer[];
    const okS = sessions.filter(Boolean) as StudySession[];
    const okC = settings.filter(Boolean) as (SettingChange & { user_id: string })[];
    const stmts: D1PreparedStatement[] = [];
    if (okA.length) stmts.push(c.env.DB.prepare(insertFrom('fact_answer', A_COLS)).bind(JSON.stringify(okA)));
    if (okS.length) stmts.push(c.env.DB.prepare(insertFrom('dim_session', S_COLS)).bind(JSON.stringify(okS)));
    if (okC.length) stmts.push(c.env.DB.prepare(insertFrom('setting_log', C_COLS)).bind(JSON.stringify(okC)));
    stmts.push(c.env.DB.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').bind(Date.now(), c.user!.session_id));
    await c.env.DB.batch(stmts);
    return json({
      accepted: { answers: okA.length, sessions: okS.length, settings: okC.length },
      rejected: {
        answers: answers.length - okA.length,
        sessions: sessions.length - okS.length,
        settings: settings.length - okC.length,
      },
    });
  });

  r.on('GET', '/api/sync/pull', async (c: Ctx) => {
    const uid = c.user!.user_id;
    const cur = { a: cursorParam(c.url, 'a'), s: cursorParam(c.url, 's'), c: cursorParam(c.url, 'c') };
    const [a, s, st] = await c.env.DB.batch<Record<string, unknown> & { seq: number }>([
      c.env.DB.prepare(`SELECT seq, ${A_COLS.join(', ')} FROM fact_answer WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?`).bind(uid, cur.a, PAGE),
      c.env.DB.prepare(`SELECT seq, ${S_COLS.join(', ')} FROM dim_session WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?`).bind(uid, cur.s, PAGE),
      c.env.DB.prepare(`SELECT seq, change_id, key, value, updated_at, device_id FROM setting_log WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?`).bind(uid, cur.c, PAGE),
    ]);
    const last = (rows: { seq: number }[], fallback: number) => (rows.length ? rows[rows.length - 1].seq : fallback);
    const strip = <T>(rows: (Record<string, unknown> & { seq: number })[]) => rows.map(({ seq: _seq, ...rest }) => rest as T);
    const out: PullResult = {
      answers: strip<FactAnswer>(a.results),
      sessions: strip<StudySession>(s.results),
      settings: strip<SettingChange>(st.results),
      cursor: { a: last(a.results, cur.a), s: last(s.results, cur.s), c: last(st.results, cur.c) },
      more: a.results.length === PAGE || s.results.length === PAGE || st.results.length === PAGE,
    };
    return json(out);
  });
}
