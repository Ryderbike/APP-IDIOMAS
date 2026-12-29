/**
 * Esquema de D1. Se crea solo la primera vez (la base la crea Cloudflare en el primer deploy).
 * Tablas de progreso: copia en la nube de la estrella (fact_answer al centro). Solo se añaden filas,
 * y cada fila recibe un número de orden (seq) para que cada aparato descargue lo que le falta.
 */
export const SCHEMA = [
  // Anterior a las varias cuentas: una sola fila. Se conserva como respaldo; la app usa account.
  `CREATE TABLE IF NOT EXISTS owner (
    id INTEGER PRIMARY KEY CHECK (id = 1), user_id TEXT NOT NULL, code_hash TEXT NOT NULL, code_salt TEXT NOT NULL,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`,
  // Una fila por persona. role: 'owner' (dueño, administra la clave de IA) o 'guest' (invitado, solo su propio progreso).
  // Todas comparten code_salt, así entrar calcula un solo hash y UNIQUE impide que dos personas tengan el mismo código.
  `CREATE TABLE IF NOT EXISTS account (
    user_id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', role TEXT NOT NULL CHECK (role IN ('owner', 'guest')),
    code_hash TEXT NOT NULL UNIQUE, code_salt TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`,
  `INSERT OR IGNORE INTO account (user_id, role, code_hash, code_salt, created_at, updated_at)
   SELECT user_id, 'owner', code_hash, code_salt, created_at, updated_at FROM owner`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL, device_id TEXT NOT NULL, device_name TEXT NOT NULL,
    created_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS attempts (key TEXT NOT NULL, at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS attempts_key ON attempts(key, at)`,
  `CREATE TABLE IF NOT EXISTS fact_answer (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    answer_id TEXT NOT NULL, item_id TEXT NOT NULL, exercise_id TEXT NOT NULL, lesson_id TEXT NOT NULL, unit_id TEXT NOT NULL,
    session_id TEXT NOT NULL, character_id TEXT NOT NULL, clip_id TEXT NOT NULL, version TEXT NOT NULL, user_id TEXT NOT NULL,
    date_key INTEGER NOT NULL, answered_at TEXT NOT NULL, answer_text TEXT NOT NULL, is_correct INTEGER NOT NULL, grade INTEGER NOT NULL,
    hints_used INTEGER NOT NULL, audio_replays INTEGER NOT NULL, ms_share INTEGER NOT NULL, xp_share REAL NOT NULL, device_id TEXT NOT NULL,
    UNIQUE (answer_id, item_id))`,
  `CREATE INDEX IF NOT EXISTS fact_answer_user ON fact_answer(user_id, seq)`,
  `CREATE TABLE IF NOT EXISTS dim_session (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, lesson_id TEXT NOT NULL,
    started_at TEXT NOT NULL, ended_at TEXT NOT NULL, completed INTEGER NOT NULL, xp INTEGER NOT NULL, device_id TEXT NOT NULL, user_id TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS dim_session_user ON dim_session(user_id, seq)`,
  `CREATE TABLE IF NOT EXISTS setting_log (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, change_id TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL,
    updated_at TEXT NOT NULL, device_id TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS setting_log_user ON setting_log(user_id, seq)`,
  // Cuántas veces se usó cada modelo de IA en un día (hora del Pacífico, cuando Google reinicia las cuotas).
  `CREATE TABLE IF NOT EXISTS model_quota (
    model TEXT NOT NULL, date_pt TEXT NOT NULL, requests INTEGER NOT NULL DEFAULT 0, exhausted_until INTEGER NOT NULL DEFAULT 0,
    last_error TEXT NOT NULL DEFAULT '', PRIMARY KEY (model, date_pt))`,
  // Registro técnico de la IA: modelo, tiempo y resultado. Nunca el texto escrito.
  `CREATE TABLE IF NOT EXISTS ai_log (at INTEGER NOT NULL, model TEXT NOT NULL, ms INTEGER NOT NULL, outcome TEXT NOT NULL)`,
  // Clave de Gemini puesta desde la app. Nunca se devuelve al navegador.
  `CREATE TABLE IF NOT EXISTS app_secret (name TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL)`,
];

let ready: Promise<unknown> | undefined;
export function ensureSchema(db: D1Database) {
  ready ??= db.batch(SCHEMA.map((s) => db.prepare(s))).catch((e) => {
    ready = undefined;
    throw e;
  });
  return ready;
}
