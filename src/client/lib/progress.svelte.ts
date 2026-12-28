/**
 * Tu progreso en este aparato: filas de la estrella (respuestas, sesiones, ajustes) y las tablas
 * derivadas, que se recalculan solas cada vez que cambia algo.
 */
import { DEFAULT_TZ, dateKey, localDay } from '../../shared/dates';
import { ulid } from '../../shared/ids';
import { dayStats, quests, SHOP, wallet, type OutfitId, type Quest, type ShopId } from '../../shared/rewards';
import { daily, dueCards, lessons as lessonAgg, srsCards, streak, weeks } from '../../shared/stats';
import type { FactAnswer, SettingChange, StudySession } from '../../shared/types';
import { getAll, putMany, type LocalAnswer, type LocalSession, type LocalSetting } from './db';

export const DEFAULTS: Record<string, string> = {
  daily_xp_goal: '30',
  timezone: (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || DEFAULT_TZ; } catch { return DEFAULT_TZ; } })(),
  display_name: '',
  sound: '1',
  voice_speed: '1',
  theme: 'auto',
  outfit: 'lab',
  speaking: '1',
};
/** Registros: cuenta cada fila, no la última. */
const LOGS = new Set(['premio', 'compra']);

class Progress {
  answers = $state<LocalAnswer[]>([]);
  sessions = $state<LocalSession[]>([]);
  settingRows = $state<LocalSetting[]>([]);
  userId = $state('');
  deviceId = $state('');
  version = $state('1.0.0');
  /** Para que "hoy" cambie a medianoche sin recargar. */
  now = $state(Date.now());
  saveError = $state(false);

  /** Último valor de cada ajuste (gana el más reciente). */
  settings = $derived.by(() => {
    const out = { ...DEFAULTS };
    const latest = new Map<string, SettingChange>();
    for (const s of this.settingRows) {
      if (LOGS.has(s.key)) continue;
      const cur = latest.get(s.key);
      if (!cur || s.updated_at > cur.updated_at || (s.updated_at === cur.updated_at && s.change_id > cur.change_id)) latest.set(s.key, s);
    }
    for (const [k, s] of latest) out[k] = s.value;
    return out;
  });
  tz = $derived(this.settings.timezone || DEFAULT_TZ);
  goal = $derived(Math.max(5, Number(this.settings.daily_xp_goal) || 30));
  today = $derived(localDay(this.now, this.tz));
  cards = $derived(srsCards(this.answers, this.tz));
  days = $derived(daily(this.answers, this.sessions, this.goal, this.tz));
  wallet = $derived(wallet(this.sessions, this.settingRows, this.tz));
  streak = $derived(streak(this.days, this.today, this.wallet.freezeDays));
  quests = $derived(quests(this.today, dayStats(this.answers, this.sessions, this.today, this.tz), this.goal));
  /** Misiones listas para cobrar. */
  claimable = $derived(this.quests.filter((q) => q.have >= q.need && !this.wallet.claimed.has(q.id)));
  outfit = $derived((this.wallet.owned.has(this.settings.outfit) ? this.settings.outfit : 'lab') as OutfitId);
  boosted = $derived(this.wallet.boostUntil > this.now);
  weeks = $derived(weeks(this.days));
  lessons = $derived(lessonAgg(this.answers, this.sessions));
  todayRow = $derived(this.days.get(dateKey(this.now, this.tz)));
  due = $derived(dueCards(this.cards, this.today));
  totalXp = $derived(Math.round(this.answers.reduce((n, a) => n + a.xp_share, 0) + this.sessions.reduce((n, s) => n + s.xp, 0)));
  pending = $derived(this.answers.filter((a) => !a._s).length + this.sessions.filter((s) => !s._s).length + this.settingRows.filter((s) => !s._s).length);

  async load() {
    const [a, s, c] = await Promise.all([getAll<LocalAnswer>('answers'), getAll<LocalSession>('sessions'), getAll<LocalSetting>('settings')]);
    this.answers = a;
    this.sessions = s;
    this.settingRows = c;
  }

  private async save(store: 'answers' | 'sessions' | 'settings', rows: object[]) {
    try {
      await putMany(store, rows);
    } catch {
      // Queda en memoria: la app avisa y ofrece descargar una copia.
      this.saveError = true;
    }
  }

  /** Registra una respuesta: una fila por ítem evaluado, con tiempo y XP repartidos. */
  async record(r: {
    itemIds: string[]; exerciseId: string; lessonId: string; unitId: string; sessionId: string; characterId: string;
    text: string; correct: boolean; grade?: 0 | 1 | 2 | 3; ms: number; xp: number; replays?: number; hints?: number; answerId?: string;
  }) {
    if (!r.itemIds.length) return;
    const now = new Date();
    const answerId = r.answerId ?? ulid(now.getTime());
    const n = r.itemIds.length;
    const xp = r.xp * (this.wallet.boostUntil > now.getTime() ? 2 : 1);
    const rows: LocalAnswer[] = r.itemIds.map((item) => ({
      answer_id: answerId, item_id: item, exercise_id: r.exerciseId, lesson_id: r.lessonId, unit_id: r.unitId,
      session_id: r.sessionId, character_id: r.characterId, clip_id: '', version: this.version, user_id: this.userId,
      date_key: dateKey(now, this.tz), answered_at: now.toISOString(), answer_text: r.text.slice(0, 1000),
      is_correct: r.correct ? 1 : 0, grade: r.grade ?? (r.correct ? 2 : 0), hints_used: r.hints ?? 0,
      audio_replays: r.replays ?? 0, ms_share: Math.round(Math.min(r.ms, 3_600_000) / n),
      xp_share: Math.round((xp / n) * 100) / 100, device_id: this.deviceId, _s: 0,
    }));
    this.answers = [...this.answers, ...rows];
    this.now = Date.now();
    await this.save('answers', rows);
    return answerId;
  }

  async endSession(s: Omit<StudySession, 'device_id' | 'user_id' | 'ended_at'>) {
    const row: LocalSession = { ...s, ended_at: new Date().toISOString(), device_id: this.deviceId, user_id: this.userId, _s: 0 };
    this.sessions = [...this.sessions, row];
    this.now = Date.now();
    await this.save('sessions', [row]);
  }

  async setSetting(key: string, value: string) {
    if (this.settings[key] === value) return;
    await this.log(key, value);
  }

  /** Cobra un premio una sola vez. Devuelve los voltios ganados. */
  async claim(id: string, volts: number) {
    if (this.wallet.claimed.has(id)) return 0;
    await this.log('premio', `${id}:${volts}`);
    return volts;
  }
  claimQuest = (q: Quest) => this.claim(q.id, q.volts);

  async buy(id: ShopId) {
    if (this.wallet.volts < SHOP[id].cost) return false;
    await this.log('compra', id);
    this.now = Date.now();
    return true;
  }

  private async log(key: string, value: string) {
    const row: LocalSetting = { change_id: ulid(), key, value, updated_at: new Date().toISOString(), device_id: this.deviceId, _s: 0 };
    this.settingRows = [...this.settingRows, row];
    await this.save('settings', [row]);
  }

  /** Filas que llegan de la nube (ya sincronizadas) o de una copia importada. Ignora las que ya existen. */
  async merge(answers: FactAnswer[], sessions: StudySession[], settings: SettingChange[], synced: 0 | 1 = 1) {
    const ak = new Set(this.answers.map((a) => a.answer_id + '|' + a.item_id));
    const sk = new Set(this.sessions.map((s) => s.session_id));
    const ck = new Set(this.settingRows.map((s) => s.change_id));
    const na = answers.filter((a) => !ak.has(a.answer_id + '|' + a.item_id)).map((a) => ({ ...a, _s: synced }));
    const ns = sessions.filter((s) => !sk.has(s.session_id)).map((s) => ({ ...s, _s: synced }));
    const nc = settings.filter((s) => !ck.has(s.change_id)).map((s) => ({ ...s, _s: synced }));
    if (na.length) { this.answers = [...this.answers, ...na]; await this.save('answers', na); }
    if (ns.length) { this.sessions = [...this.sessions, ...ns]; await this.save('sessions', ns); }
    if (nc.length) { this.settingRows = [...this.settingRows, ...nc]; await this.save('settings', nc); }
    return na.length + ns.length + nc.length;
  }

  /** Marca filas como subidas. */
  async markSynced(answerKeys: Set<string>, sessionIds: Set<string>, changeIds: Set<string>) {
    const a = this.answers.filter((x) => !x._s && answerKeys.has(x.answer_id + '|' + x.item_id));
    const s = this.sessions.filter((x) => !x._s && sessionIds.has(x.session_id));
    const c = this.settingRows.filter((x) => !x._s && changeIds.has(x.change_id));
    for (const x of a) x._s = 1;
    for (const x of s) x._s = 1;
    for (const x of c) x._s = 1;
    this.answers = [...this.answers];
    this.sessions = [...this.sessions];
    this.settingRows = [...this.settingRows];
    await Promise.all([this.save('answers', a.map((x) => ({ ...x }))), this.save('sessions', s.map((x) => ({ ...x }))), this.save('settings', c.map((x) => ({ ...x })))]);
  }

  /** Copia completa para descargar. */
  backup() {
    return {
      app: 'puente', kind: 'backup', schema: 1, exported_at: new Date().toISOString(), user_id: this.userId,
      answers: this.answers.map(({ _s, ...r }) => (void _s, r)),
      sessions: this.sessions.map(({ _s, ...r }) => (void _s, r)),
      settings: this.settingRows.map(({ _s, ...r }) => (void _s, r)),
    };
  }
}

export const progress = new Progress();

if (typeof window !== 'undefined') {
  // "Hoy" se actualiza cada minuto (por si pasas la medianoche estudiando).
  setInterval(() => (progress.now = Date.now()), 60_000);
}
