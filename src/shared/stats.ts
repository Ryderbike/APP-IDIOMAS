/**
 * Tablas derivadas (agg_*). Se recalculan siempre desde fact_answer y las sesiones,
 * así que si algo se corrompe basta con volver a calcular: no se pierde nada.
 */
import { addDays, diffDays, keyToDay, localDay, weekStart } from './dates';
import type { FactAnswer, StudySession } from './types';

/** Escalones del repaso espaciado, en días. */
export const INTERVALS = [1, 3, 7, 16, 35, 90] as const;

export const XP = {
  match: 10, meaning: 8, tap_hear: 12, speak: 12, read: 12,
  listen: 10, fill_gap: 10, spot_error: 10, word_bank: 12, dictation: 12, conversation: 5, write: 15,
  review_ok: 3, review_miss: 1, perfect_bonus: 15,
} as const;

export interface SrsCard {
  item_id: string; step: number; due_on: string; streak_correct: number; lapses: number; last_seen_at: string; seen: number;
}

export interface DailyRow {
  date_key: number; day: string; xp: number; minutes: number; answers: number; accuracy: number; reviews_done: number; goal_met: 0 | 1;
}

export interface LessonRow { lesson_id: string; status: 'started' | 'completed'; best_accuracy: number; times_completed: number; last_done_at: string }

export interface WeekRow { week_start: string; xp: number; minutes: number; days_goal_met: number; rank: number }

const byTime = (a: { answered_at: string }, b: { answered_at: string }) => (a.answered_at < b.answered_at ? -1 : a.answered_at > b.answered_at ? 1 : 0);

/** Estado de repaso de cada ítem, reproduciendo las respuestas en orden. */
export function srsCards(answers: FactAnswer[], tz: string): Map<string, SrsCard> {
  const cards = new Map<string, SrsCard>();
  for (const a of [...answers].sort(byTime)) {
    const day = localDay(a.answered_at, tz);
    let c = cards.get(a.item_id);
    if (!c) {
      c = { item_id: a.item_id, step: 0, due_on: addDays(day, INTERVALS[0]), streak_correct: a.is_correct, lapses: 0, last_seen_at: a.answered_at, seen: 1 };
      cards.set(a.item_id, c);
      continue;
    }
    c.seen++;
    c.last_seen_at = a.answered_at;
    if (!a.is_correct) {
      // Se olvidó: vuelve al primer escalón. Un mismo día solo cuenta un olvido.
      if (c.streak_correct > 0 || c.due_on !== addDays(day, INTERVALS[0])) c.lapses++;
      c.step = 0;
      c.streak_correct = 0;
      c.due_on = addDays(day, INTERVALS[0]);
      continue;
    }
    c.streak_correct++;
    // Acertar antes de tiempo no adelanta escalón (evita que repasar diez veces el mismo día lo dispare).
    if (diffDays(c.due_on, day) < 0) continue;
    const jump = a.grade === 3 ? 2 : 1;
    c.step = Math.min(c.step + jump, INTERVALS.length - 1);
    c.due_on = addDays(day, INTERVALS[c.step]);
  }
  return cards;
}

export function dueCards(cards: Map<string, SrsCard>, today: string): SrsCard[] {
  return [...cards.values()].filter((c) => diffDays(c.due_on, today) >= 0).sort((a, b) => (a.due_on < b.due_on ? -1 : 1));
}

/** Un día por fila: XP, minutos, aciertos y si se cumplió la meta. */
export function daily(answers: FactAnswer[], sessions: StudySession[], goal: number, tz: string): Map<number, DailyRow> {
  const rows = new Map<number, DailyRow & { _ok: number; _rows: number; _ids: Set<string>; _ms: number }>();
  const row = (key: number) => {
    let r = rows.get(key);
    if (!r) {
      r = { date_key: key, day: keyToDay(key), xp: 0, minutes: 0, answers: 0, accuracy: 0, reviews_done: 0, goal_met: 0, _ok: 0, _rows: 0, _ids: new Set(), _ms: 0 };
      rows.set(key, r);
    }
    return r;
  };
  for (const a of answers) {
    const r = row(a.date_key);
    r.xp += a.xp_share;
    r._ms += a.ms_share;
    r._rows++;
    r._ok += a.is_correct;
    r._ids.add(a.answer_id);
    if (a.exercise_id === 'review') r.reviews_done++;
  }
  for (const s of sessions) {
    if (!s.xp || !s.ended_at) continue;
    const key = Number(localDay(s.ended_at, tz).replaceAll('-', ''));
    row(key).xp += s.xp;
  }
  const out = new Map<number, DailyRow>();
  for (const [k, r] of rows) {
    const xp = Math.round(r.xp);
    out.set(k, {
      date_key: k, day: r.day, xp, minutes: Math.round(r._ms / 60_000), answers: r._ids.size,
      accuracy: r._rows ? r._ok / r._rows : 0, reviews_done: r.reviews_done, goal_met: xp >= goal ? 1 : 0,
    });
  }
  return out;
}

export interface Streak { current: number; best: number; todayMet: boolean; /** Días salvados con un protector. */ frozen: Set<string>; /** Protectores sin usar. */ freezes: number }

/**
 * Racha: días seguidos con la meta cumplida. Si hoy aún no se cumple, cuenta hasta ayer.
 * Un protector comprado antes (freezeDays: día de cada compra) salva un día perdido: la racha no suma, pero no se corta.
 */
export function streak(days: Map<number, DailyRow>, today: string, freezeDays: string[] = []): Streak {
  const met = new Set([...days.values()].filter((r) => r.goal_met).map((r) => r.day));
  const frozen = new Set<string>();
  const bought = [...freezeDays].sort();
  const todayMet = met.has(today);
  const start = [...met].sort()[0];
  let run = 0, best = 0, stock = 0, b = 0;
  for (let d = start; d && d <= today; d = addDays(d, 1)) {
    while (b < bought.length && bought[b] <= d) { stock++; b++; }
    if (met.has(d)) { run++; best = Math.max(best, run); }
    else if (d === today) break;
    else if (run && stock) { stock--; frozen.add(d); }
    else run = 0;
  }
  // Compras de antes del primer día con meta.
  stock += bought.length - b;
  return { current: run, best, todayMet, frozen, freezes: stock };
}

/** Lecciones empezadas y terminadas, con la mejor precisión. */
export function lessons(answers: FactAnswer[], sessions: StudySession[]): Map<string, LessonRow> {
  const out = new Map<string, LessonRow>();
  const bySession = new Map<string, { n: number; ok: number }>();
  for (const a of answers) {
    const r = bySession.get(a.session_id) ?? { n: 0, ok: 0 };
    r.n++; r.ok += a.is_correct;
    bySession.set(a.session_id, r);
  }
  for (const s of sessions) {
    if (s.kind !== 'lesson' || !s.lesson_id) continue;
    const r = out.get(s.lesson_id) ?? { lesson_id: s.lesson_id, status: 'started' as const, best_accuracy: 0, times_completed: 0, last_done_at: '' };
    if (s.completed) {
      r.status = 'completed';
      r.times_completed++;
      if (s.ended_at > r.last_done_at) r.last_done_at = s.ended_at;
      const rows = bySession.get(s.session_id);
      if (rows) r.best_accuracy = Math.max(r.best_accuracy, rows.ok / rows.n);
    }
    out.set(s.lesson_id, r);
  }
  return out;
}

/** Tabla semanal sin rivales: cada semana tuya contra tus otras semanas. */
export function weeks(days: Map<number, DailyRow>): WeekRow[] {
  const map = new Map<string, WeekRow>();
  for (const d of days.values()) {
    const ws = weekStart(d.day);
    const w = map.get(ws) ?? { week_start: ws, xp: 0, minutes: 0, days_goal_met: 0, rank: 0 };
    w.xp += d.xp;
    w.minutes += d.minutes;
    w.days_goal_met += d.goal_met;
    map.set(ws, w);
  }
  const list = [...map.values()].sort((a, b) => b.xp - a.xp || (a.week_start < b.week_start ? 1 : -1));
  list.forEach((w, i) => (w.rank = i + 1));
  return list;
}
