import { describe, expect, it } from 'vitest';
import { addDays, dateKey, localDay, weekStart } from '../src/shared/dates';
import { ulid, ULID_RE } from '../src/shared/ids';
import { daily, dueCards, lessons, srsCards, streak, weeks } from '../src/shared/stats';
import { matches, missingWords, norm, offlineWriteCheck } from '../src/shared/text';
import type { FactAnswer, StudySession } from '../src/shared/types';
import { cleanAnswer } from '../src/shared/validate';
import { order, parseResult } from '../src/worker/gemini';

const TZ = 'America/Santiago';
const dev = ulid();
const SID = ulid();
const row = (day: string, over: Partial<FactAnswer> = {}): FactAnswer => ({
  answer_id: ulid(), item_id: 'it-a', exercise_id: 'u01-l01-ex02', lesson_id: 'u01-l01', unit_id: 'u01', session_id: SID,
  character_id: 'chispa', clip_id: '', version: '1.0.0', user_id: 'U', date_key: Number(day.replaceAll('-', '')),
  answered_at: `${day}T15:00:00.000Z`, answer_text: '', is_correct: 1, grade: 2, hints_used: 0, audio_replays: 0,
  ms_share: 60_000, xp_share: 10, device_id: dev, ...over,
});

describe('texto', () => {
  it('ignora mayúsculas, puntuación y contracciones', () => {
    expect(norm("I'm   going, to BED!")).toBe('i am going to bed');
    expect(matches("I haven't found a flat yet", ['I have not found a flat yet.'])).toBe(true);
    expect(matches('I havent found a flat yet', ['I have not found a flat yet.'])).toBe(false);
    expect(matches('I havent found a flat yet', ['I have not found a flat yet.'], true)).toBe(true);
  });
  it('dice qué palabras faltaron en el dictado', () => {
    expect(missingWords('could you speak slowly', 'Could you speak a little more slowly?')).toEqual(['a', 'little', 'more']);
  });
  it('revisión sin IA: largo mínimo y palabras obligatorias', () => {
    expect(offlineWriteCheck('I used to run a lot when I was young', ['used to'], ['x']).ok).toBe(true);
    expect(offlineWriteCheck('I run a lot when I was young', ['used to'], ['x'])).toMatchObject({ ok: false, missing: ['used to'] });
  });
});

describe('fechas', () => {
  it('el día depende de la zona horaria del perfil', () => {
    // 02:00 UTC del 10 de diciembre es todavía 9 de diciembre en Santiago.
    expect(localDay('2026-12-10T02:00:00Z', TZ)).toBe('2026-12-09');
    expect(dateKey('2026-12-10T02:00:00Z', TZ)).toBe(20261209);
    expect(weekStart('2026-12-13')).toBe('2026-12-07');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
  it('los ULID son válidos y ordenables', () => {
    const a = ulid(1000), b = ulid(2000);
    expect(ULID_RE.test(a)).toBe(true);
    expect(a < b).toBe(true);
  });
});

describe('repaso espaciado', () => {
  it('sube escalones 1 → 3 → 7 días y repasar antes de tiempo no adelanta', () => {
    const rows = [row('2026-12-01'), row('2026-12-01'), row('2026-12-02'), row('2026-12-05')];
    const c = srsCards(rows, TZ).get('it-a')!;
    expect(c.step).toBe(2);
    expect(c.due_on).toBe('2026-12-12');
  });
  it('olvidar vuelve al primer escalón y cuenta un olvido', () => {
    const c = srsCards([row('2026-12-01'), row('2026-12-02'), row('2026-12-05', { is_correct: 0, grade: 0 })], TZ).get('it-a')!;
    expect(c).toMatchObject({ step: 0, lapses: 1, due_on: '2026-12-06' });
    expect(dueCards(new Map([['it-a', c]]), '2026-12-06')).toHaveLength(1);
    expect(dueCards(new Map([['it-a', c]]), '2026-12-05')).toHaveLength(0);
  });
});

describe('racha, meta y tabla semanal', () => {
  const answers = [row('2026-12-07'), row('2026-12-07'), row('2026-12-08'), row('2026-12-09', { xp_share: 5 })];
  const sessions: StudySession[] = [{ session_id: SID, kind: 'lesson', lesson_id: 'u01-l01', started_at: '2026-12-08T14:00:00.000Z', ended_at: '2026-12-08T15:00:00.000Z', completed: 1, xp: 15, device_id: dev, user_id: 'U' }];
  const days = daily(answers, sessions, 20, TZ);
  it('suma XP de respuestas y bonos de sesión por día', () => {
    expect(days.get(20261207)!.xp).toBe(20);
    expect(days.get(20261208)!.xp).toBe(25);
    expect(days.get(20261209)!.goal_met).toBe(0);
  });
  it('si hoy aún no cumples la meta, la racha cuenta hasta ayer', () => {
    expect(streak(days, '2026-12-09')).toMatchObject({ current: 2, best: 2, todayMet: false });
    expect(streak(days, '2026-12-11').current).toBe(0);
  });
  it('compara tus semanas, sin rivales', () => {
    const w = weeks(days);
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ week_start: '2026-12-07', xp: 50, days_goal_met: 2, rank: 1 });
  });
  it('marca lecciones terminadas con su mejor precisión', () => {
    expect(lessons(answers, sessions).get('u01-l01')).toMatchObject({ status: 'completed', times_completed: 1, best_accuracy: 1 });
  });
});

describe('validación y Gemini', () => {
  it('una fila válida pasa y el usuario lo fija el servidor', () => {
    expect(cleanAnswer(row('2026-12-09'), 'YO')!.user_id).toBe('YO');
    expect(cleanAnswer({ ...row('2026-12-09'), xp_share: -1 }, 'YO')).toBeNull();
  });
  it('lee el JSON del modelo aunque venga envuelto y rechaza lo incompleto', () => {
    expect(parseResult('Here: {"ok":true,"corrected":"Hi.","explanation_es":"Bien."} done')).toEqual({ ok: true, corrected: 'Hi.', explanation_es: 'Bien.' });
    expect(parseResult('{"ok":"yes","corrected":"x","explanation_es":"y"}')).toBeNull();
    expect(parseResult('{"ok":true,"corrected":"","explanation_es":"y"}')).toBeNull();
  });
  it('salta modelos agotados o en pausa y deja el respaldo al final', () => {
    const q = new Map([
      ['a', { model: 'a', requests: 10, exhausted_until: 0 }],
      ['b', { model: 'b', requests: 2, exhausted_until: 0 }],
      ['c', { model: 'c', requests: 0, exhausted_until: Date.now() + 1000 }],
    ]);
    expect(order(['a', 'b', 'c', 'd'], q, Date.now())).toEqual(['b', 'a', 'd']);
  });
});
