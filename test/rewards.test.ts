import { describe, expect, it } from 'vitest';
import { ulid } from '../src/shared/ids';
import { badges, dayStats, quests, SHOP, VOLT_SESSION, wallet } from '../src/shared/rewards';
import { daily, streak } from '../src/shared/stats';
import type { FactAnswer, SettingChange, StudySession } from '../src/shared/types';
import { SETTING_KEYS } from '../src/shared/validate';

const TZ = 'America/Santiago';
const log = (key: string, value: string, at = '2026-12-10T15:00:00.000Z'): SettingChange => ({ change_id: ulid(), key, value, updated_at: at, device_id: ulid() });
const answer = (day: string, over: Partial<FactAnswer> = {}): FactAnswer => ({
  answer_id: ulid(), item_id: 'it-a', exercise_id: 'e', lesson_id: 'l', unit_id: 'u', session_id: 'S', character_id: 'chispa', clip_id: '', version: '1.0.0', user_id: 'U',
  date_key: Number(day.replaceAll('-', '')), answered_at: `${day}T15:00:00.000Z`, answer_text: '', is_correct: 1, grade: 2, hints_used: 0, audio_replays: 0, ms_share: 60_000, xp_share: 30, device_id: ulid(), ...over,
});
const session = (day: string, id = ulid()): StudySession => ({ session_id: id, kind: 'lesson', lesson_id: 'l-s1', started_at: `${day}T14:00:00.000Z`, ended_at: `${day}T15:00:00.000Z`, completed: 1, xp: 10, device_id: ulid(), user_id: 'U' });

describe('voltios', () => {
  it('los registros nuevos se pueden sincronizar', () => {
    for (const k of ['premio', 'compra', 'outfit', 'speaking', 'theme']) expect(SETTING_KEYS).toContain(k);
  });
  it('un premio cobrado en dos aparatos cuenta una vez y las compras descuentan', () => {
    const w = wallet([{ completed: 1 }, { completed: 0 }], [log('premio', 'cofre-b1u1-6:100'), log('premio', 'cofre-b1u1-6:100'), log('premio', 'mes-2026-12:100'), log('compra', 'gorra'), log('compra', 'gorra')], TZ);
    expect(w.volts).toBe(VOLT_SESSION + 200 - SHOP.gorra.cost);
    expect(w.owned.has('gorra')).toBe(true);
  });
  it('un premio dañado o exagerado no rompe el saldo', () => {
    expect(wallet([], [log('premio', 'x:nada'), log('premio', 'y:999999'), log('compra', 'inexistente')], TZ).volts).toBe(100);
  });
  it('XP doble dura 15 minutos y se acumula', () => {
    const t = '2026-12-10T15:00:00.000Z';
    expect(wallet([], [log('compra', 'doble', t)], TZ).boostUntil).toBe(Date.parse(t) + 900_000);
    expect(wallet([], [log('compra', 'doble', t), log('compra', 'doble', '2026-12-10T15:05:00.000Z')], TZ).boostUntil).toBe(Date.parse(t) + 1_800_000);
  });
});

describe('protector de racha', () => {
  const days = daily([answer('2026-12-07'), answer('2026-12-08'), answer('2026-12-10')], [], 20, TZ);
  it('sin protector, el día perdido corta la racha', () => {
    expect(streak(days, '2026-12-10')).toMatchObject({ current: 1, best: 2 });
  });
  it('con uno comprado antes, el día se salva sin sumar y el protector se gasta', () => {
    const s = streak(days, '2026-12-10', ['2026-12-08']);
    expect(s).toMatchObject({ current: 3, freezes: 0 });
    expect([...s.frozen]).toEqual(['2026-12-09']);
  });
  it('comprado después no arregla el pasado', () => {
    expect(streak(days, '2026-12-10', ['2026-12-10'])).toMatchObject({ current: 1, freezes: 1 });
  });
  it('hoy sin meta no gasta el protector', () => {
    expect(streak(days, '2026-12-11', ['2026-12-10'])).toMatchObject({ current: 1, freezes: 1, todayMet: false });
  });
});

describe('misiones y logros', () => {
  it('cuenta la racha de aciertos por respuesta, no por ítem', () => {
    const a = ulid();
    const rows = [answer('2026-12-09', { answer_id: a }), answer('2026-12-09', { answer_id: a, item_id: 'it-b' }), answer('2026-12-09', { answered_at: '2026-12-09T15:01:00.000Z' }), answer('2026-12-09', { is_correct: 0, answered_at: '2026-12-09T15:02:00.000Z' })];
    expect(dayStats(rows, [session('2026-12-09', 'S'), session('2026-12-09')], '2026-12-09', TZ)).toMatchObject({ best: 2, correct: 2, sessions: 2, perfect: 1 });
  });
  it('cada día trae cuatro misiones con ids distintos que no piden lo mismo dos veces', () => {
    const s = dayStats([], [], '2026-12-09', TZ);
    for (let d = 1; d <= 31; d++) {
      const q = quests(`2027-01-${String(d).padStart(2, '0')}`, s, 30);
      expect(new Set(q.map((x) => x.id)).size).toBe(4);
      expect(new Set(q.map((x) => x.text.replace(/\d+/g, '#').replace(/sesiones/, 'una sesión'))).size).toBe(4);
    }
  });
  it('los logros suben de escalón', () => {
    const b = badges({ streak: 7, xp: 0, sessions: 0, phrases: 0, perfect: 0, gold: 0 }).find((x) => x.id === 'racha')!;
    expect(b).toMatchObject({ tier: 2, need: 14, have: 7 });
  });
});
