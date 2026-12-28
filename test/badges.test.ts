import { describe, expect, it } from 'vitest';
import { badges, badgeValues, badgeVolts, exerciseTypes, hasBadgeClaims, nearest, newBadges, type BadgeInput, type BadgeValues } from '../src/shared/badges';
import { ulid } from '../src/shared/ids';
import { sections, sessionKey } from '../src/shared/path';
import { wallet } from '../src/shared/rewards';
import { daily, lessons, srsCards, streak, weeks } from '../src/shared/stats';
import type { FactAnswer, StudySession, Unit } from '../src/shared/types';
import { cleanSetting } from '../src/shared/validate';

const TZ = 'America/Santiago';
const zero = Object.fromEntries(badges({} as BadgeValues).map((b) => [b.id, 0])) as BadgeValues;
let clock = 0;
const answer = (day: string, over: Partial<FactAnswer> = {}): FactAnswer => ({
  answer_id: ulid(), item_id: 'it-a', exercise_id: 'e', lesson_id: 'l', unit_id: 'u', session_id: 'S', character_id: 'guia', clip_id: '', version: '1.0.0', user_id: 'U',
  date_key: Number(day.replaceAll('-', '')), answered_at: new Date(Date.parse(`${day}T15:00:00.000Z`) + clock++ * 1000).toISOString(), answer_text: '', is_correct: 1, grade: 2, hints_used: 0, audio_replays: 0, ms_share: 60_000, xp_share: 30, device_id: ulid(), ...over,
});
const session = (lesson_id: string, over: Partial<StudySession> = {}): StudySession => ({ session_id: ulid(), kind: 'lesson', lesson_id, started_at: '2026-12-10T14:00:00.000Z', ended_at: '2026-12-10T15:00:00.000Z', completed: 1, xp: 10, device_id: ulid(), user_id: 'U', ...over });
const unit: Unit = { id: 'b1u1', position: 1, cefr: 'B1', title_es: '', note_es: '', lessons: ['b1u1-l01'] };
const types = exerciseTypes({
  lessons: [{ exercises: [{ id: 'ex-listen', type: 'listen' }, { id: 'ex-chat', type: 'conversation' }, { id: 'ex-write', type: 'write' }] }],
  controls: [{ exercises: [{ id: 'ctl-listen', type: 'listen' }] }],
} as unknown as Parameters<typeof exerciseTypes>[0]);
function values(answers: FactAnswer[], sess: StudySession[] = [], over: Partial<BadgeInput> = {}) {
  const days = daily(answers, sess, 20, TZ);
  return badgeValues({
    answers, sessions: sess, cards: srsCards(answers, TZ), weeks: weeks(days), lessons: lessons(answers, sess), bestStreak: streak(days, '2026-12-31').best, totalXp: 0,
    claimed: new Set(), tz: TZ, kindOf: (id) => (id.startsWith('g-') ? 'grammar' : 'chunk'), typeOf: types, sections: sections({ units: [unit] }), ...over,
  });
}

describe('definición de los logros', () => {
  const list = badges(zero);
  it('cada escalón sube, tiene su texto y ningún logro parte ganado', () => {
    expect(new Set(list.map((b) => b.id)).size).toBe(list.length);
    for (const b of list) {
      expect(b.tier).toBe(0);
      for (const [k, s] of b.steps.entries()) {
        expect(s.won, `${b.id} ${k + 1}`).toBeTruthy();
        if (k) expect(s.n).toBeGreaterThan(b.steps[k - 1].n);
      }
    }
  });
});

describe('premios de los logros', () => {
  it('suben de escalón y saltar varios da un solo aviso con todos los voltios', () => {
    const list = badges({ ...zero, racha: 7 });
    expect(list.find((b) => b.id === 'racha')).toMatchObject({ tier: 2, need: 14, have: 7 });
    const fresh = newBadges(list, new Set());
    expect(fresh).toHaveLength(1);
    expect(fresh[0]).toMatchObject({ volts: badgeVolts(1) + badgeVolts(2), claims: [{ id: 'logro-racha-1' }, { id: 'logro-racha-2' }] });
  });
  it('lo anotado no se vuelve a avisar, se sincroniza y suma voltios una vez', () => {
    const [f] = newBadges(badges({ ...zero, racha: 3 }), new Set());
    const row = () => cleanSetting({ change_id: ulid(), key: 'premio', value: `${f.claims[0].id}:${f.claims[0].volts}`, updated_at: '2026-12-10T15:00:00.000Z', device_id: ulid() })!;
    const w = wallet([], [row(), row()], TZ);
    expect(w.volts).toBe(badgeVolts(1));
    expect(hasBadgeClaims(w.claimed)).toBe(true);
    expect(newBadges(badges({ ...zero, racha: 3 }, w.claimed), w.claimed)).toEqual([]);
  });
  it('un logro ganado no se pierde si después baja el dato', () => {
    const claimed = new Set(['logro-frases-1']);
    expect(badges({ ...zero, frases: 4 }, claimed).find((b) => b.id === 'frases')).toMatchObject({ tier: 1, have: 4, need: 50 });
  });
  it('los más cercanos van primero, sin los completos ni los que no empiezas', () => {
    expect(nearest(badges({ ...zero, racha: 2, sesiones: 1, regreso: 1 })).map((b) => b.id)).toEqual(['racha', 'sesiones']);
  });
});

describe('de dónde sale cada número', () => {
  it('escuchar, hablar, escribir y conversar', () => {
    const v = values([
      answer('2026-12-09', { exercise_id: 'ex-listen' }), answer('2026-12-09', { exercise_id: 'ctl-listen', audio_replays: 2 }), answer('2026-12-09', { exercise_id: 'x-hear-a', is_correct: 0 }),
      answer('2026-12-09', { exercise_id: 'x-say-a' }), answer('2026-12-09', { exercise_id: 'ex-write' }),
      answer('2026-12-09', { exercise_id: 'ex-chat' }), answer('2026-12-09', { exercise_id: 'ex-chat', is_correct: 0 }),
    ]);
    expect(v).toMatchObject({ oido: 2, primera: 1, habla: 1, escritura: 1, charla: 1 });
  });
  it('aciertos seguidos: una respuesta con dos ítems cuenta una vez y las parejas no cuentan', () => {
    const id = ulid();
    const v = values([answer('2026-12-09', { answer_id: id }), answer('2026-12-09', { answer_id: id, item_id: 'it-b' }), answer('2026-12-09', { exercise_id: 'x-match-l' }), answer('2026-12-09'), answer('2026-12-09', { is_correct: 0 })]);
    expect(v.seguidas).toBe(2);
  });
  it('una frase fallada que después queda firme es una revancha', () => {
    const v = values([answer('2026-12-01', { is_correct: 0 }), answer('2026-12-02'), answer('2026-12-05')]);
    expect(v).toMatchObject({ rescate: 1, frases: 1, gramatica: 0, mes: 0 });
  });
  it('volver tras tres días de pausa cuenta; tras dos, no', () => {
    expect(values([answer('2026-12-01'), answer('2026-12-04')]).regreso).toBe(0);
    expect(values([answer('2026-12-01'), answer('2026-12-05')]).regreso).toBe(1);
  });
  it('unidades y controles; las lecciones antiguas completas también valen', () => {
    expect(values([], [session('b1u1-l01')]).unidades).toBe(1);
    expect(values([], [1, 2].map((n) => session(sessionKey('b1u1-l01', n)))).unidades).toBe(0);
    expect(values([], [session('ctl-b1-1')]).control).toBe(1);
    expect(values([], [session('ctl-b1-1', { completed: 0 })]).control).toBe(0);
  });
});
