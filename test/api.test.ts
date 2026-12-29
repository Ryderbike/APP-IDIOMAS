import { env, exports } from 'cloudflare:workers';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ulid } from '../src/shared/ids';
import type { FactAnswer } from '../src/shared/types';
import { hashCode } from '../src/worker/auth';
import type { Env } from '../src/worker/env';
import { SCHEMA } from '../src/worker/schema';

/**
 * Pruebas de la API y de seguridad, dentro del mismo motor de Cloudflare (Workers + D1 locales).
 * Cada bloque simula lo que haría alguien que no eres tú.
 */
const BASE = 'https://puente.test';
const E = env as unknown as Env;

interface Opts { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string>; ip?: string }

async function api(path: string, o: Opts = {}) {
  const method = o.method ?? (o.body !== undefined ? 'POST' : 'GET');
  const headers: Record<string, string> = { 'cf-connecting-ip': o.ip ?? '10.0.0.1' };
  if (method !== 'GET' && method !== 'HEAD') { headers['x-puente'] = '1'; headers.origin = BASE; }
  if (o.body !== undefined) headers['content-type'] = 'application/json';
  if (o.cookie) headers.cookie = o.cookie;
  Object.assign(headers, o.headers);
  for (const [k, v] of Object.entries(headers)) if (v === '') delete headers[k];
  const res = await exports.default.fetch(new Request(BASE + path, {
    method, headers, body: o.body !== undefined ? (typeof o.body === 'string' ? o.body : JSON.stringify(o.body)) : undefined,
  }));
  const text = res.status === 204 ? '' : await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { res, status: res.status, data, cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' };
}

const CODE = 'puente-azul-2026';
const devA = ulid(), devB = ulid();
let cookieA = '';
let userId = '';

// ---------- Gemini falso ----------
type Fake = (model: string, body: any) => Response;
let fake: Fake = () => new Response('{}', { status: 500 });
const calls: string[] = [];
const geminiOk = (obj: unknown) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] }, finishReason: 'STOP' }] }), { headers: { 'content-type': 'application/json' } });

beforeAll(() => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    const model = /models\/([^:]+):/.exec(url)?.[1] ?? '';
    calls.push(model);
    return fake(model, init?.body ? JSON.parse(String(init.body)) : null);
  });
});
afterAll(() => vi.restoreAllMocks());

describe('crear el código de seguridad', () => {
  it('al principio pide crear el código y no revela nada más', async () => {
    const r = await api('/api/status');
    expect(r.status).toBe(200);
    expect(r.data).toMatchObject({ needsSetup: true, signedIn: false, userId: null });
  });

  it('rechaza códigos cortos o fáciles', async () => {
    expect((await api('/api/setup', { body: { code: 'corto' } })).status).toBe(400);
    expect((await api('/api/setup', { body: { code: '12345678' } })).status).toBe(400);
    expect((await api('/api/setup', { body: { code: 'aaaaaaaaaa' } })).status).toBe(400);
  });

  it('crea el código, guarda solo un hash y entra en este aparato', async () => {
    const r = await api('/api/setup', { body: { code: CODE, deviceId: devA, deviceName: 'Notebook' } });
    expect(r.status).toBe(201);
    expect(r.res.headers.get('set-cookie')).toMatch(/__Host-puente=.+; Path=\/; HttpOnly; Secure; SameSite=Strict/);
    cookieA = r.cookie;
    userId = r.data.userId;
    const row = await E.DB.prepare('SELECT code_hash FROM account').first<{ code_hash: string }>();
    expect(row!.code_hash).not.toContain(CODE);
    const tokens = await E.DB.prepare('SELECT token_hash FROM sessions').all<{ token_hash: string }>();
    expect(tokens.results.map((t) => t.token_hash)).not.toContain(cookieA.split('=')[1]);
  });

  it('nadie puede crear otro código encima', async () => {
    const r = await api('/api/setup', { body: { code: 'otro-codigo-malo' } });
    expect(r.status).toBe(409);
  });
});

describe('entrar con el código', () => {
  it('un código equivocado no entra, y tras 5 intentos se bloquea esa IP', async () => {
    for (let i = 0; i < 5; i++) expect((await api('/api/login', { body: { code: 'adivinando-' + i }, ip: '66.6.6.6' })).status).toBe(401);
    expect((await api('/api/login', { body: { code: CODE }, ip: '66.6.6.6' })).status).toBe(429);
    // Desde otra IP aún se puede (el total permite 20).
    expect((await api('/api/login', { body: { code: CODE, deviceId: devB, deviceName: 'iPhone' }, ip: '10.0.0.2' })).status).toBe(200);
    await E.DB.prepare('DELETE FROM attempts').run();
  });

  it('cambiar de IP no da intentos infinitos: el límite total también corta', async () => {
    for (let i = 0; i < 20; i++) await api('/api/login', { body: { code: 'x-' + i + '-xxxxxx' }, ip: `20.0.0.${i}` });
    expect((await api('/api/login', { body: { code: CODE }, ip: '20.0.1.1' })).status).toBe(429);
    await E.DB.prepare('DELETE FROM attempts').run();
  });

  it('entra desde otro aparato y ve la lista de aparatos', async () => {
    const r = await api('/api/login', { body: { code: CODE, deviceId: devB, deviceName: 'Tablet' } });
    expect(r.status).toBe(200);
    expect(r.data.userId).toBe(userId);
    const list = await api('/api/devices', { cookie: r.cookie });
    expect(list.data.devices.length).toBeGreaterThanOrEqual(2);
    expect(list.data.devices.filter((d: any) => d.current)).toHaveLength(1);
  });

  it('sin sesión, todo lo privado responde 401', async () => {
    for (const p of ['/api/devices', '/api/sync/pull', '/api/ai/status']) expect((await api(p)).status).toBe(401);
    expect((await api('/api/sync/push', { body: { answers: [] } })).status).toBe(401);
    expect((await api('/api/devices', { cookie: '__Host-puente=inventada' })).status).toBe(401);
  });

  it('bloquea pedidos que vienen de otro sitio (CSRF)', async () => {
    const other = await api('/api/sync/push', { body: { answers: [] }, cookie: cookieA, headers: { origin: 'https://malo.test' } });
    expect(other.status).toBe(403);
    const noHeader = await api('/api/sync/push', { body: { answers: [] }, cookie: cookieA, headers: { 'x-puente': '' } });
    expect(noHeader.status).toBe(403);
    const cross = await api('/api/devices', { cookie: cookieA, headers: { 'sec-fetch-site': 'cross-site' } });
    expect(cross.status).toBe(403);
  });
});

// ---------- Sincronización ----------
const answer = (over: Partial<FactAnswer> = {}): FactAnswer => ({
  answer_id: ulid(), item_id: 'gr-u01-l01', exercise_id: 'u01-l01-ex02', lesson_id: 'u01-l01', unit_id: 'u01', session_id: ulid(),
  character_id: 'chispa', clip_id: '', version: '1.0.0', user_id: 'lo-que-sea', date_key: 20261209, answered_at: '2026-12-09T20:00:00.000Z',
  answer_text: 'Check the phone right away', is_correct: 1, grade: 2, hints_used: 0, audio_replays: 1, ms_share: 4000, xp_share: 10, device_id: devA,
  ...over,
});

describe('sincronización entre aparatos', () => {
  let cookieB = '';
  beforeEach(async () => {
    if (!cookieB) cookieB = (await api('/api/login', { body: { code: CODE, deviceId: devB, deviceName: 'iPhone' } })).cookie;
  });

  it('sube respuestas, sesiones y ajustes; repetir la subida no duplica', async () => {
    const a = [answer(), answer({ item_id: 'it-u01-l01-k1', is_correct: 0, grade: 0, xp_share: 0 })];
    const s = [{ session_id: a[0].session_id, kind: 'lesson', lesson_id: 'u01-l01', started_at: '2026-12-09T19:50:00.000Z', ended_at: '2026-12-09T20:05:00.000Z', completed: 1, xp: 15, device_id: devA }];
    const c = [{ change_id: ulid(), key: 'daily_xp_goal', value: '30', updated_at: '2026-12-09T20:00:00.000Z', device_id: devA }];
    const r1 = await api('/api/sync/push', { cookie: cookieA, body: { answers: a, sessions: s, settings: c } });
    expect(r1.status).toBe(200);
    expect(r1.data.accepted).toEqual({ answers: 2, sessions: 1, settings: 1 });
    await api('/api/sync/push', { cookie: cookieA, body: { answers: a, sessions: s, settings: c } });
    const n = await E.DB.prepare('SELECT COUNT(*) AS n FROM fact_answer').first<{ n: number }>();
    expect(n!.n).toBe(2);
    // El servidor fija el usuario: nadie puede escribir a nombre de otro.
    const u = await E.DB.prepare('SELECT DISTINCT user_id FROM fact_answer').all<{ user_id: string }>();
    expect(u.results).toEqual([{ user_id: userId }]);
  });

  it('otro aparato descarga lo que le falta, por páginas y con cursor', async () => {
    const p1 = await api('/api/sync/pull?a=0&s=0&c=0', { cookie: cookieB });
    expect(p1.status).toBe(200);
    expect(p1.data.answers).toHaveLength(2);
    expect(p1.data.sessions).toHaveLength(1);
    expect(p1.data.settings[0]).toMatchObject({ key: 'daily_xp_goal', value: '30' });
    const { a, s, c } = p1.data.cursor;
    const p2 = await api(`/api/sync/pull?a=${a}&s=${s}&c=${c}`, { cookie: cookieB });
    expect(p2.data.answers).toHaveLength(0);
    expect(p2.data.cursor).toEqual(p1.data.cursor);
  });

  it('descarta filas mal formadas o con ajustes desconocidos sin frenar las buenas', async () => {
    const bad = [
      answer({ answer_id: 'no-es-ulid' }),
      answer({ is_correct: 7 as 1 }),
      answer({ answered_at: 'ayer' }),
      { ...answer(), item_id: "x'); DROP TABLE fact_answer;--" },
      'texto',
    ];
    const r = await api('/api/sync/push', { cookie: cookieA, body: { answers: [...bad, answer()], settings: [{ change_id: ulid(), key: 'is_admin', value: '1', updated_at: '2026-12-09T20:00:00.000Z', device_id: devA }] } });
    expect(r.status).toBe(200);
    expect(r.data.accepted.answers).toBe(1);
    expect(r.data.rejected.answers).toBe(5);
    expect(r.data.accepted.settings).toBe(0);
    expect((await E.DB.prepare('SELECT COUNT(*) AS n FROM fact_answer').first<{ n: number }>())!.n).toBe(3);
  });

  it('acepta muchas filas de una vez (D1 limita parámetros, por eso viajan como JSON)', async () => {
    const many = Array.from({ length: 400 }, () => answer());
    const r = await api('/api/sync/push', { cookie: cookieA, body: { answers: many } });
    expect(r.data.accepted.answers).toBe(400);
    const tooMany = Array.from({ length: 501 }, () => answer());
    expect((await api('/api/sync/push', { cookie: cookieA, body: { answers: tooMany } })).status).toBe(413);
  });
});

// ---------- IA ----------
const REQ = { task_es: 'Cuenta un hábito', text: 'I use to run every morning', expected: ['I used to run every morning.'], must: ['used to'], depth: 'short' };

describe('corrección con Gemini', () => {
  beforeEach(async () => {
    calls.length = 0;
    await E.DB.prepare('DELETE FROM model_quota').run();
  });

  it('devuelve la corrección con el formato de siempre y nunca expone la clave', async () => {
    fake = (_m, body) => {
      expect(JSON.stringify(body)).not.toContain('clave-de-prueba');
      return geminiOk({ ok: false, corrected: 'I used to run every morning.', explanation_es: 'Es "used to", con d.', tip_es: '' });
    };
    const r = await api('/api/ai/correct', { cookie: cookieA, body: REQ });
    expect(r.status).toBe(200);
    expect(r.data.result).toMatchObject({ ok: false, corrected: 'I used to run every morning.', model: 'gemini-3.5-flash-lite' });
    expect(JSON.stringify(r.data)).not.toContain('clave-de-prueba');
  });

  it('si un modelo agotó su cuota, pasa al siguiente sin que se note', async () => {
    fake = (m) => (m === 'gemini-3.5-flash-lite' ? new Response('{"error":{"status":"RESOURCE_EXHAUSTED"}}', { status: 429 }) : geminiOk({ ok: true, corrected: 'x y', explanation_es: 'Bien.', tip_es: '' }));
    const r = await api('/api/ai/correct', { cookie: cookieA, body: REQ });
    expect(r.status).toBe(200);
    expect(calls).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
    // El agotado queda fuera de la rotación hasta el día siguiente.
    calls.length = 0;
    await api('/api/ai/correct', { cookie: cookieA, body: REQ });
    expect(calls).toEqual(['gemini-3.1-flash-lite']);
  });

  it('alterna entre los dos principales según el uso del día', async () => {
    fake = () => geminiOk({ ok: true, corrected: 'ok ok', explanation_es: 'Bien.', tip_es: '' });
    await api('/api/ai/correct', { cookie: cookieA, body: REQ });
    await api('/api/ai/correct', { cookie: cookieA, body: REQ });
    expect(new Set(calls)).toEqual(new Set(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']));
  });

  it('una respuesta rara se reintenta una vez con otro modelo y luego se rinde con un código claro', async () => {
    fake = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'no es json' }] } }] }));
    const r = await api('/api/ai/correct', { cookie: cookieA, body: REQ });
    expect(r.status).toBe(502);
    expect(r.data.error).toBe('bad_output');
    expect(calls).toHaveLength(2);
  });

  it('con Gemma (sin modo JSON) entiende el JSON aunque venga con texto alrededor', async () => {
    for (const m of ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']) {
      await E.DB.prepare("INSERT INTO model_quota (model, date_pt, requests) VALUES (?, ?, 500)").bind(m, new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date())).run();
    }
    fake = (m, body) => {
      expect(m).toBe('gemma-4-26b-a4b-it');
      expect(body.generationConfig.responseMimeType).toBeUndefined();
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '```json\n{"ok":true,"corrected":"Fine.","explanation_es":"Muy bien."}\n```' }] } }] }));
    };
    const r = await api('/api/ai/correct', { cookie: cookieA, body: REQ });
    expect(r.data.result).toMatchObject({ ok: true, model: 'gemma-4-26b-a4b-it' });
  });

  it('si todas las cuotas cortas se acabaron, avisa quota_short sin llamar a Google', async () => {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
    for (const [m, n] of [['gemini-3.5-flash-lite', 500], ['gemini-3.1-flash-lite', 500], ['gemma-4-26b-a4b-it', 14400], ['gemma-4-31b-it', 14400]] as const) {
      await E.DB.prepare('INSERT INTO model_quota (model, date_pt, requests) VALUES (?, ?, ?)').bind(m, day, n).run();
    }
    const r = await api('/api/ai/correct', { cookie: cookieA, body: REQ });
    expect(r.data.error).toBe('quota_short');
    expect(calls).toHaveLength(0);
  });

  it('una frase bloqueada por los filtros no se reintenta', async () => {
    fake = () => new Response(JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } }));
    const r = await api('/api/ai/correct', { cookie: cookieA, body: REQ });
    expect(r.data.error).toBe('blocked');
    expect(calls).toHaveLength(1);
  });

  it('el panel técnico muestra uso por modelo, sin el texto escrito', async () => {
    const r = await api('/api/ai/status', { cookie: cookieA });
    expect(r.data.enabled).toBe(true);
    expect(r.data.models.length).toBe(7);
    expect(JSON.stringify(r.data)).not.toContain('I use to run');
  });

  it('la clave se pone desde la app: se prueba, se usa y nunca vuelve completa', async () => {
    const KEY = 'AIzaClaveDesdeLaApp_1234567890abcdWXYZ';
    let sentKey = '';
    vi.mocked(globalThis.fetch).mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      sentKey = new Headers(init?.headers).get('x-goog-api-key') ?? '';
      if (url.includes('/models?')) return new Response(sentKey === KEY ? '{"models":[]}' : '{"error":{"message":"API key not valid"}}', { status: sentKey === KEY ? 200 : 400 });
      return geminiOk({ ok: true, corrected: 'ok ok', explanation_es: 'Bien.', tip_es: '' });
    });
    expect((await api('/api/ai/key', { body: { key: KEY } })).status).toBe(401);
    expect((await api('/api/ai/key', { cookie: cookieA, body: { key: 'corta' } })).status).toBe(400);
    expect((await api('/api/ai/key', { cookie: cookieA, body: { key: 'AIzaClaveFalsaQueGoogleRechaza_000000' } })).status).toBe(400);
    const r = await api('/api/ai/key', { cookie: cookieA, body: { key: KEY } });
    expect(r.status).toBe(200);
    const st = await api('/api/ai/status', { cookie: cookieA });
    expect(st.data).toMatchObject({ enabled: true, source: 'app', hint: '…WXYZ' });
    expect(JSON.stringify(st.data)).not.toContain(KEY);
    await api('/api/ai/correct', { cookie: cookieA, body: REQ });
    expect(sentKey).toBe(KEY);
    // Formato nuevo de Google (empieza con "AQ.") también se acepta.
    const NEW = 'AQ.FormatoNuevoDePrueba_1234567890';
    vi.mocked(globalThis.fetch).mockImplementation(async (_i: RequestInfo | URL, init?: RequestInit) =>
      new Response('{"models":[]}', { status: new Headers(init?.headers).get('x-goog-api-key') === NEW ? 200 : 400 }));
    expect((await api('/api/ai/key', { cookie: cookieA, body: { key: NEW } })).status).toBe(200);
    expect((await api('/api/ai/key', { cookie: cookieA, method: 'DELETE' })).status).toBe(204);
    expect((await api('/api/ai/status', { cookie: cookieA })).data.source).toBe('cloudflare');
  });
});

describe('segunda cuenta en la misma base', () => {
  const GUEST = 'codigo-de-invitada-26';
  let guest = '', guestId = '';

  it('entra con su propio código a otra cuenta vacía', async () => {
    const { code_salt } = (await E.DB.prepare('SELECT code_salt FROM account').first<{ code_salt: string }>())!;
    guestId = ulid();
    await E.DB.prepare("INSERT INTO account (user_id, name, role, code_hash, code_salt, created_at, updated_at) VALUES (?, 'Invitada', 'guest', ?, ?, 1, 1)")
      .bind(guestId, await hashCode(GUEST, code_salt), code_salt).run();
    const r = await api('/api/login', { body: { code: GUEST, deviceName: 'Su iPhone' } });
    expect(r.status).toBe(200);
    expect(r.data.userId).toBe(guestId);
    guest = r.cookie;
    const p = await api('/api/sync/pull', { cookie: guest });
    expect(p.data).toMatchObject({ answers: [], sessions: [], settings: [] });
    // El código de siempre sigue entrando a la cuenta de siempre.
    expect((await api('/api/login', { body: { code: CODE } })).data.userId).toBe(userId);
  });

  it('lo que ella avanza no aparece en la otra cuenta, ni ve sus aparatos', async () => {
    const mine = answer();
    await api('/api/sync/push', { cookie: guest, body: { answers: [mine] } });
    expect((await api('/api/sync/pull', { cookie: guest })).data.answers).toHaveLength(1);
    const row = await E.DB.prepare('SELECT user_id FROM fact_answer WHERE answer_id = ?').bind(mine.answer_id).first();
    expect(row).toEqual({ user_id: guestId });
    expect((await api('/api/devices', { cookie: guest })).data.devices).toHaveLength(1);
  });

  it('no puede ver, cambiar ni borrar la clave de la IA', async () => {
    expect((await api('/api/ai/status', { cookie: guest })).data).toMatchObject({ enabled: true, canEdit: false, hint: '' });
    expect((await api('/api/ai/status', { cookie: cookieA })).data.canEdit).toBe(true);
    expect((await api('/api/ai/key', { cookie: guest, body: { key: 'AIzaClaveDeOtraPersona_1234567890' } })).status).toBe(403);
    expect((await api('/api/ai/key', { cookie: guest, method: 'DELETE' })).status).toBe(403);
  });

  it('cambiar su código solo afecta su cuenta y sus aparatos', async () => {
    const count = async () => (await E.DB.prepare('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?').bind(userId).first<{ n: number }>())!.n;
    const before = await count();
    expect((await api('/api/code', { cookie: guest, body: { current: GUEST, next: CODE } })).status).toBe(409);
    expect((await api('/api/code', { cookie: guest, body: { current: GUEST, next: 'su-codigo-nuevo-27', closeOthers: true } })).status).toBe(204);
    expect(await count()).toBe(before);
    expect((await api('/api/login', { body: { code: 'su-codigo-nuevo-27' } })).data.userId).toBe(guestId);
    expect((await api('/api/login', { body: { code: CODE } })).data.userId).toBe(userId);
  });
});

describe('pasar de una cuenta a varias', () => {
  it('copia el código y el usuario que ya existían, sin pisar nada al repetirse', async () => {
    const [copy] = SCHEMA.filter((s) => s.startsWith('INSERT'));
    await E.DB.prepare("INSERT INTO owner VALUES (1, 'usuario-antiguo', 'hash-antiguo', 'salt', 5, 6)").run();
    await E.DB.prepare(copy).run();
    await E.DB.prepare("UPDATE account SET code_hash = 'hash-nuevo' WHERE user_id = 'usuario-antiguo'").run();
    await E.DB.prepare(copy).run();
    const { results } = await E.DB.prepare("SELECT role, code_hash, created_at FROM account WHERE user_id = 'usuario-antiguo'").all();
    expect(results).toEqual([{ role: 'owner', code_hash: 'hash-nuevo', created_at: 5 }]);
    await E.DB.batch([E.DB.prepare('DELETE FROM owner'), E.DB.prepare("DELETE FROM account WHERE user_id = 'usuario-antiguo'")]);
  });
});

describe('cambiar el código y cerrar sesiones', () => {
  it('exige el código actual y puede cerrar los demás aparatos', async () => {
    expect((await api('/api/code', { cookie: cookieA, body: { current: 'equivocado-123', next: 'nuevo-codigo-2027' } })).status).toBe(403);
    const r = await api('/api/code', { cookie: cookieA, body: { current: CODE, next: 'nuevo-codigo-2027', closeOthers: true } });
    expect(r.status).toBe(204);
    const left = await E.DB.prepare('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?').bind(userId).first<{ n: number }>();
    expect(left!.n).toBe(1);
    expect((await api('/api/login', { body: { code: CODE } })).status).toBe(401);
    expect((await api('/api/login', { body: { code: 'nuevo-codigo-2027' } })).status).toBe(200);
  });

  it('cerrar sesión invalida la cookie en el servidor', async () => {
    const r = await api('/api/logout', { cookie: cookieA, body: {} });
    expect(r.status).toBe(204);
    expect((await api('/api/devices', { cookie: cookieA })).status).toBe(401);
  });
});
