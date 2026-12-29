import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import catalogData from '../public/content/catalog.json';
import data from '../public/content/course.json';
import { ulid } from '../src/shared/ids';
import { buildControl, buildGold, buildPractice, buildReview, buildSession, sections, type PathCourse } from '../src/shared/path';
import { daily } from '../src/shared/stats';
import type { Course, FactAnswer, StudySession } from '../src/shared/types';
import { loadCatalog } from '../src/worker/catalog';
import type { Env } from '../src/worker/env';
import { MIGRATIONS, migrate } from '../src/worker/migrations';
import { ensureSchema } from '../src/worker/schema';

/** La parte de análisis: que ninguna respuesta se pierda o se duplique al mirarla desde la tabla maestra. */
const db = (env as unknown as Env).DB;
const catalog = JSON.stringify(catalogData);
const raw = data as unknown as Course;
const course: PathCourse = {
  units: raw.units, controls: raw.controls,
  lessonById: new Map(raw.lessons.map((l) => [l.id, l])),
  itemById: new Map(raw.lessons.flatMap((l) => l.items.map((i) => [i.id, { ...i, lesson_id: l.id }] as const))),
};
const ANA = ulid(), BETO = ulid(), dev = ulid();
const one = <T = any>(sql: string, ...p: unknown[]) => db.prepare(sql).bind(...p).first<T>() as Promise<T>;
const all = async <T = any>(sql: string, ...p: unknown[]) => (await db.prepare(sql).bind(...p).all<T>()).results;

const answer = (o: Partial<FactAnswer> = {}): FactAnswer => ({
  answer_id: ulid(), item_id: 'it-b1u1-l01-k1', exercise_id: 'b1u1-l01-ex02', lesson_id: 'b1u1-l01', unit_id: 'b1u1', session_id: ulid(),
  character_id: 'guia', clip_id: '', version: '1.3.0', user_id: ANA, date_key: 20261228, answered_at: '2026-12-29T01:30:00.000Z',
  answer_text: 'algo privado', is_correct: 1, grade: 2, hints_used: 0, audio_replays: 0, ms_share: 30_000, xp_share: 5, device_id: dev, ...o,
});
const session = (o: Partial<StudySession> = {}): StudySession => ({
  session_id: ulid(), kind: 'lesson', lesson_id: 'b1u1-l01-s1', started_at: '2026-12-29T01:20:00.000Z', ended_at: '2026-12-29T01:40:00.000Z',
  completed: 1, xp: 10, device_id: dev, user_id: ANA, ...o,
});
async function insert(table: string, rows: object[]) {
  const cols = Object.keys(rows[0]);
  await db.prepare(`INSERT INTO ${table} (${cols.join(',')}) SELECT ${cols.map((c) => `json_extract(value,'$.${c}')`).join(',')} FROM json_each(?)`).bind(JSON.stringify(rows)).run();
}

beforeAll(async () => {
  await ensureSchema(db);
  await migrate(db);
  await loadCatalog(db, 'a'.repeat(16), catalog);
  const now = Date.now();
  for (const [id, name, role] of [[ANA, 'Ana', 'owner'], [BETO, 'Beto', 'guest']]) {
    await db.prepare('INSERT INTO account (user_id, name, role, code_hash, code_salt, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, name, role, 'secreto-' + id, 'sal', now, now).run();
  }
});

describe('migraciones', () => {
  it('correr dos veces, o dos a la vez, no repite nada', async () => {
    await Promise.all([migrate(db), migrate(db)]);
    expect((await one('SELECT COUNT(*) n FROM schema_migration')).n).toBe(MIGRATIONS.length);
    expect((await one('SELECT COUNT(*) n FROM dim_date')).n).toBe(3652);
  });

  it('dos pedidos aplicando a la vez una migración nueva: entra una sola vez', async () => {
    const list = [...MIGRATIONS, { id: 9001, name: 'prueba', sql: ['CREATE TABLE prueba (n INTEGER)', 'INSERT INTO prueba VALUES (1)'] }];
    await Promise.all([migrate(db, list), migrate(db, list), migrate(db, list)]);
    expect((await one('SELECT COUNT(*) n FROM prueba')).n).toBe(1);
  });

  it('una migración que falla no deja nada a medias', async () => {
    const bad = [...MIGRATIONS, { id: 9002, name: 'mala', sql: ['CREATE TABLE a_medias (n INTEGER)', 'ESTO NO ES SQL'] }];
    await expect(migrate(db, bad)).rejects.toThrow();
    expect(await one("SELECT name FROM sqlite_master WHERE name = 'a_medias'")).toBeNull();
    expect(await one('SELECT id FROM schema_migration WHERE id = 9002')).toBeNull();
  });
});

describe('catálogo', () => {
  it('carga el curso completo, con los mismos tramos que la app', async () => {
    expect((await one('SELECT COUNT(*) n FROM dim_lesson')).n).toBe(raw.lessons.length);
    expect((await one('SELECT COUNT(*) n FROM dim_item')).n).toBe(course.itemById.size);
    for (const s of sections(raw)) for (const u of s.units) {
      expect(await all('SELECT DISTINCT section FROM dim_lesson WHERE unit_id = ?', u.id)).toEqual([{ section: s.code }]);
    }
    const order = await all('SELECT lesson_id FROM dim_lesson ORDER BY route_order');
    expect(order.map((r) => r.lesson_id)).toEqual(raw.units.flatMap((u) => u.lessons));
  });

  it('al cargar otra versión actualiza lo que cambió y conserva lo retirado como inactivo', async () => {
    const c = JSON.parse(catalog);
    const gone = c.items.pop()[0];
    c.lessons[0][3] = 'Título nuevo';
    await loadCatalog(db, 'b'.repeat(16), JSON.stringify(c));
    expect((await one('SELECT active FROM dim_item WHERE item_id = ?', gone)).active).toBe(0);
    expect((await one('SELECT title_es FROM dim_lesson WHERE route_order = 1')).title_es).toBe('Título nuevo');
    await loadCatalog(db, 'a'.repeat(16), catalog);
    expect((await one('SELECT COUNT(*) n FROM dim_item WHERE active = 0')).n).toBe(0);
  });
});

describe('tabla maestra', () => {
  it('una fila por respuesta: nada se pierde ni se duplica, aunque falte la dimensión', async () => {
    const s = session();
    await insert('dim_session', [s, session({ user_id: BETO, lesson_id: 'ctl-b1-1' }), session({ kind: 'review', lesson_id: '', xp: 0 })]);
    await insert('fact_answer', [
      answer({ session_id: s.session_id }),
      answer({ session_id: s.session_id, is_correct: 0, xp_share: 0 }),
      answer({ user_id: BETO }), // sesión que nunca se cerró
      answer({ item_id: 'item-que-ya-no-existe', lesson_id: '', exercise_id: 'review', date_key: 20210101 }),
    ]);
    const facts = await one('SELECT COUNT(*) n, SUM(xp_share) xp FROM fact_answer');
    expect(await one('SELECT COUNT(*) n, SUM(xp) xp FROM tabla_maestra')).toEqual(facts);
    expect(await one("SELECT actividad, sesion_terminada FROM tabla_maestra WHERE persona = 'Beto'")).toEqual({ actividad: null, sesion_terminada: null });
    const row = await one('SELECT * FROM tabla_maestra WHERE session_id = ? AND correcto = 1', s.session_id);
    expect(row).toMatchObject({ fecha: '2026-12-28', dia_semana: 'lunes', semana: '2026-12-28', persona: 'Ana', tramo: 'B1.1', leccion_n: 1, actividad: 'sesión 1', tipo_ejercicio: 'listen', segundos: 30 });
  });

  it('no muestra códigos de acceso ni lo que escribió cada persona', async () => {
    const dump = JSON.stringify([await all('SELECT * FROM tabla_maestra'), await all('SELECT * FROM dim_user')]);
    expect(dump).not.toContain('algo privado');
    expect(dump).not.toContain('secreto-');
  });

  it('resumen_dia da lo mismo que la app y no mezcla personas', async () => {
    const answers = await all<FactAnswer>('SELECT * FROM fact_answer WHERE user_id = ?', ANA);
    const sessions = await all<StudySession>('SELECT * FROM dim_session WHERE user_id = ?', ANA);
    const app = daily(answers, sessions, 30, 'America/Santiago').get(20261228)!;
    const row = await one("SELECT * FROM resumen_dia WHERE persona = 'Ana' AND fecha = '2026-12-28'");
    // El repaso sin respuestas no tiene de dónde sacar el día local: cuenta en el día UTC, el 29.
    expect(row).toMatchObject({ xp: app.xp, respuestas: app.answers, minutos: app.minutes, aciertos_pct: app.accuracy * 100, sesiones_terminadas: 1 });
    expect((await one("SELECT SUM(veces) n FROM resumen_item WHERE persona = 'Beto'")).n).toBe(1);
    expect((await one("SELECT respuestas FROM resumen_leccion WHERE persona = 'Ana' AND leccion_n = 1")).respuestas).toBe(2);
  });

  it('separa qué se hizo de la lección a la que pertenece', async () => {
    const cases: [string, StudySession['kind'], string, string][] = [
      ['b1u1-l03-s3', 'lesson', 'sesión 3', 'b1u1-l03'], ['b1u1-l03-oro', 'lesson', 'reto dorado', 'b1u1-l03'], ['jump-b1u2', 'lesson', 'prueba para saltar', ''],
      ['ctl-b2-1', 'lesson', 'control', ''], ['u01-l01', 'lesson', 'lección completa', 'u01-l01'], ['', 'practice', 'práctica', ''],
    ];
    for (const [lesson_id, kind, activity, base] of cases) {
      const s = session({ lesson_id, kind });
      await insert('dim_session', [s]);
      expect(await one('SELECT activity, lesson_id FROM fact_session WHERE session_id = ?', s.session_id)).toEqual({ activity, lesson_id: base });
    }
  });

  it('reconoce el tipo de todos los ejercicios que la app puede armar', async () => {
    const review = [...course.itemById.values()].flatMap((it, k) => [{ ...it, step: k % 4 }]);
    const ctx = { course, review };
    const ex = new Map(raw.lessons.flatMap((l) => [1, 2, 3].flatMap((n) => buildSession(l, n, { course })).concat(buildGold(l, { course })))
      .concat(sections(raw).flatMap((s) => buildControl(s, ctx)), buildReview(ctx, review.length), (['escucha', 'habla', 'palabras'] as const).flatMap((k) => buildPractice(k, raw.lessons, ctx)))
      .map((e) => [e.id, e.type]));
    const s = ulid();
    await insert('fact_answer', [...ex.keys()].map((exercise_id) => answer({ exercise_id, session_id: s })));
    const got = await all('SELECT exercise_id, tipo_ejercicio FROM tabla_maestra WHERE session_id = ?', s);
    expect(got.length).toBe(ex.size);
    expect(got.filter((r) => ex.get(r.exercise_id) !== r.tipo_ejercicio)).toEqual([]);
  });

  it('leerla cuesta en proporción a las respuestas, no al cuadrado', async () => {
    const ses = Array.from({ length: 1000 }, () => session());
    await insert('dim_session', ses);
    await insert('fact_answer', ses.flatMap((s) => Array.from({ length: 10 }, () => answer({ session_id: s.session_id }))));
    const n = (await one('SELECT COUNT(*) n FROM fact_answer')).n;
    for (const v of ['tabla_maestra', 'resumen_dia', 'resumen_leccion', 'resumen_item']) {
      const { meta } = await db.prepare(`SELECT * FROM ${v}`).all();
      console.log(v, n, meta.rows_read, meta.duration);
      expect(meta.rows_read).toBeLessThan(n * 12);
    }
  });
});
