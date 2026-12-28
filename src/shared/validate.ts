/**
 * Validación de filas de progreso. La usa el Worker antes de guardar y la app al importar una copia.
 * Devuelve la fila limpia o null si no sirve (nunca lanza).
 */
import { ULID_RE } from './ids';
import type { FactAnswer, SettingChange, StudySession } from './types';

const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const KEY = /^[a-z][a-z0-9_]{0,39}$/;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown, max: number, re?: RegExp, allowEmpty = false): string | null => {
  if (typeof v !== 'string' || v.length > max) return null;
  if (!v) return allowEmpty ? '' : null;
  if (re && !re.test(v)) return null;
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v)) return null;
  return v;
};
const int = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null);
const num = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null);
const iso = (v: unknown) => {
  const s = text(v, 30, ISO);
  return s && !Number.isNaN(Date.parse(s)) ? s : null;
};

export function cleanAnswer(v: unknown, userId: string): FactAnswer | null {
  if (!isObj(v)) return null;
  const r = {
    answer_id: text(v.answer_id, 26, ULID_RE),
    item_id: text(v.item_id, 64, ID),
    exercise_id: text(v.exercise_id, 64, ID),
    lesson_id: text(v.lesson_id, 64, ID, true),
    unit_id: text(v.unit_id, 64, ID, true),
    session_id: text(v.session_id, 26, ULID_RE),
    character_id: text(v.character_id, 32, ID, true),
    clip_id: text(v.clip_id, 64, ID, true),
    version: text(v.version, 20, /^\d+\.\d+\.\d+$/),
    user_id: userId,
    date_key: int(v.date_key, 20200101, 21001231),
    answered_at: iso(v.answered_at),
    answer_text: text(v.answer_text, 2000, undefined, true),
    is_correct: int(v.is_correct, 0, 1),
    grade: int(v.grade, 0, 3),
    hints_used: int(v.hints_used, 0, 100),
    audio_replays: int(v.audio_replays, 0, 1000),
    ms_share: int(v.ms_share, 0, 3_600_000),
    xp_share: num(v.xp_share, 0, 1000),
    device_id: text(v.device_id, 26, ULID_RE),
  };
  return Object.values(r).some((x) => x === null) ? null : (r as FactAnswer);
}

export function cleanSession(v: unknown, userId: string): StudySession | null {
  if (!isObj(v)) return null;
  const kind = v.kind === 'lesson' || v.kind === 'review' || v.kind === 'practice' ? v.kind : null;
  const r = {
    session_id: text(v.session_id, 26, ULID_RE),
    kind,
    lesson_id: text(v.lesson_id, 64, ID, true),
    started_at: iso(v.started_at),
    ended_at: iso(v.ended_at),
    completed: int(v.completed, 0, 1),
    xp: int(v.xp, 0, 1000),
    device_id: text(v.device_id, 26, ULID_RE),
    user_id: userId,
  };
  return Object.values(r).some((x) => x === null) ? null : (r as StudySession);
}

export function cleanSetting(v: unknown): SettingChange | null {
  if (!isObj(v)) return null;
  const r = {
    change_id: text(v.change_id, 26, ULID_RE),
    key: text(v.key, 40, KEY),
    value: text(v.value, 2000, undefined, true),
    updated_at: iso(v.updated_at),
    device_id: text(v.device_id, 26, ULID_RE),
  };
  return Object.values(r).some((x) => x === null) ? null : (r as SettingChange);
}

/**
 * Ajustes que existen. Un ajuste desconocido se ignora.
 * 'premio' y 'compra' son un registro: cuenta cada fila, no solo la última (ver src/shared/rewards.ts).
 */
export const SETTING_KEYS = ['daily_xp_goal', 'timezone', 'display_name', 'sound', 'voice_speed', 'theme', 'outfit', 'speaking', 'premio', 'compra'] as const;
