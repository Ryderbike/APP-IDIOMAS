/**
 * Voltios, misiones del día, cofres, tienda y logros. Todo se calcula desde lo que ya se guarda:
 * respuestas, sesiones y dos registros en setting_log ("premio" y "compra"), así que se junta solo entre aparatos.
 */
import { localDay } from './dates';
import type { FactAnswer, SettingChange, StudySession } from './types';

export const VOLT_SESSION = 5;
export const BOOST_MIN = 15;
export const MAX_FREEZES = 2;

export type OutfitId = 'lab' | 'casco' | 'gorra' | 'audifonos' | 'piloto';
export const SHOP = {
  protector: { cost: 100, title: 'Protector de racha', text: 'Si un día no llegas a la meta, tu racha no se corta. Se usa solo.' },
  doble: { cost: 40, title: 'XP doble', text: `Durante ${BOOST_MIN} minutos, cada acierto vale el doble.` },
  casco: { cost: 120, title: 'Casco de obra', text: 'Préstamo de Tuerca. Chispa promete no perderlo.' },
  gorra: { cost: 120, title: 'Gorra', text: 'Para los días sin laboratorio.' },
  audifonos: { cost: 180, title: 'Audífonos', text: 'Para practicar el oído con estilo.' },
  piloto: { cost: 250, title: 'Traje de piloto', text: 'Por si el experimento despega.' },
} as const;
export type ShopId = keyof typeof SHOP;
export const OUTFITS: OutfitId[] = ['lab', 'casco', 'gorra', 'audifonos', 'piloto'];

export interface Wallet { volts: number; claimed: Set<string>; owned: Set<string>; freezeDays: string[]; boostUntil: number }

/** Saldo y compras. Un premio cobrado en dos aparatos a la vez cuenta una sola vez, y un traje repetido también. */
export function wallet(sessions: Pick<StudySession, 'completed'>[], log: SettingChange[], tz: string): Wallet {
  let volts = sessions.reduce((n, s) => n + (s.completed ? VOLT_SESSION : 0), 0);
  const claimed = new Set<string>(), owned = new Set<string>(['lab']), freezeDays: string[] = [];
  let boostUntil = 0;
  for (const r of [...log].sort((a, b) => (a.updated_at < b.updated_at ? -1 : 1))) {
    if (r.key === 'premio') {
      const [id, n] = r.value.split(':');
      if (claimed.has(id)) continue;
      claimed.add(id);
      volts += Math.min(100, Math.max(0, Number(n) || 0));
    } else if (r.key === 'compra' && r.value in SHOP) {
      const id = r.value as ShopId;
      if (id !== 'protector' && id !== 'doble' && owned.has(id)) continue;
      volts -= SHOP[id].cost;
      if (id === 'protector') freezeDays.push(localDay(r.updated_at, tz));
      else if (id === 'doble') boostUntil = Math.max(boostUntil, Date.parse(r.updated_at)) + BOOST_MIN * 60_000;
      else owned.add(id);
    }
  }
  return { volts: Math.max(0, volts), claimed, owned, freezeDays, boostUntil };
}

// ---------- misiones ----------
export interface DayStats { xp: number; sessions: number; perfect: number; best: number; reviews: number; correct: number; minutes: number }

export function dayStats(answers: FactAnswer[], sessions: StudySession[], day: string, tz: string): DayStats {
  const key = Number(day.replaceAll('-', ''));
  const today = answers.filter((a) => a.date_key === key).sort((a, b) => (a.answered_at < b.answered_at ? -1 : 1));
  const seen = new Map<string, boolean>();
  for (const a of today) seen.set(a.answer_id, (seen.get(a.answer_id) ?? true) && a.is_correct === 1);
  let run = 0, best = 0, correct = 0;
  for (const ok of seen.values()) { run = ok ? run + 1 : 0; best = Math.max(best, run); if (ok) correct++; }
  const ended = sessions.filter((s) => s.completed && s.kind !== 'review' && localDay(s.ended_at, tz) === day);
  const wrong = new Set(today.filter((a) => !a.is_correct).map((a) => a.session_id));
  return {
    xp: Math.round(today.reduce((n, a) => n + a.xp_share, 0) + sessions.filter((s) => s.xp && localDay(s.ended_at, tz) === day).reduce((n, s) => n + s.xp, 0)),
    sessions: ended.length, perfect: ended.filter((s) => !wrong.has(s.session_id)).length, best, correct,
    reviews: new Set(today.filter((a) => a.exercise_id === 'review').map((a) => a.answer_id)).size,
    minutes: Math.floor(today.reduce((n, a) => n + a.ms_share, 0) / 60_000),
  };
}

export interface Quest { id: string; text: string; have: number; need: number; volts: number }
type Def = [keyof DayStats, number, (n: number) => string, number];
const EASY: Def[] = [['sessions', 1, () => 'Termina una sesión', 10], ['correct', 12, (n) => `Acierta ${n} respuestas`, 10], ['minutes', 5, (n) => `Practica ${n} minutos`, 10]];
const MID: Def[] = [['best', 6, (n) => `Acierta ${n} seguidas`, 15], ['sessions', 2, (n) => `Termina ${n} sesiones`, 15], ['minutes', 10, (n) => `Practica ${n} minutos`, 15]];
const HARD: Def[] = [['perfect', 1, () => 'Termina una sesión sin errores', 20], ['best', 12, (n) => `Acierta ${n} seguidas`, 20], ['sessions', 4, (n) => `Termina ${n} sesiones`, 20]];

/** Tres misiones por día, iguales en todos tus aparatos. */
export function quests(day: string, s: DayStats, goal: number): Quest[] {
  const n = Math.floor(Date.parse(day + 'T12:00:00Z') / 86_400_000);
  const make = ([k, need, text, volts]: Def, i: number): Quest => ({ id: `mision-${day}-${i}`, text: text(need), have: Math.min(need, s[k]), need, volts });
  // Si la fácil y la media miden lo mismo, la media cambia para no repetir.
  const easy = EASY[n % 3];
  let mid = MID[Math.floor(n / 3) % 3];
  if (mid[0] === easy[0]) mid = MID[0];
  let hard = HARD[Math.floor(n / 2) % 3];
  if (hard[0] === mid[0] || hard[0] === easy[0]) hard = HARD[0];
  return [{ id: `mision-${day}-meta`, text: `Llega a tu meta de ${goal} XP`, have: Math.min(goal, s.xp), need: goal, volts: 10 }, make(easy, 0), make(mid, 1), make(hard, 2)];
}
export const MONTH_GOAL = 30;
/** Misiones cobradas en un mes ("2026-12"). */
export const monthQuests = (claimed: Set<string>, month: string) => [...claimed].filter((c) => c.startsWith(`mision-${month}`)).length;

// ---------- logros ----------
export interface Badge { id: string; title: string; text: string; have: number; need: number; tier: number; tiers: number }
export function badges(v: { streak: number; xp: number; sessions: number; phrases: number; perfect: number; gold: number }): Badge[] {
  const b = (id: string, title: string, text: (n: number) => string, have: number, steps: number[]): Badge => {
    const tier = steps.filter((s) => have >= s).length;
    const need = steps[Math.min(tier, steps.length - 1)];
    return { id, title, text: text(need), have: Math.min(have, need), need, tier, tiers: steps.length };
  };
  return [
    b('racha', 'Corriente continua', (n) => `Llega a ${n} días de racha`, v.streak, [3, 7, 14, 30, 100, 365]),
    b('xp', 'Alto voltaje', (n) => `Junta ${n} XP`, v.xp, [250, 1000, 3000, 10000, 25000]),
    b('sesiones', 'Residente del laboratorio', (n) => `Termina ${n} sesiones`, v.sessions, [5, 25, 100, 250, 480]),
    b('frases', 'Memoria de largo plazo', (n) => `Fija ${n} frases o palabras`, v.phrases, [10, 50, 150, 400, 900]),
    b('perfecto', 'Sin margen de error', (n) => `Termina ${n} sesiones sin errores`, v.perfect, [1, 10, 40, 120]),
    b('oro', 'Nivel dorado', (n) => `Supera ${n} ${n === 1 ? 'reto dorado' : 'retos dorados'}`, v.gold, [1, 5, 20, 80, 160]),
  ];
}
