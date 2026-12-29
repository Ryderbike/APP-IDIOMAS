/**
 * La parte de análisis de la base: la estrella, la tabla maestra y los resúmenes (docs/base-de-datos.md).
 * La app no la necesita para funcionar y se instala en segundo plano: si algo falla aquí, se estudia y sincroniza igual.
 * Las tablas que la app sí necesita están en schema.ts.
 *
 * Cada cambio corre una sola vez y queda anotado en schema_migration. Para cambiar algo se agrega una migración
 * al final: nunca se edita una que ya se publicó.
 */
export interface Migration { id: number; name: string; sql: string[] }

/** Tipo de ejercicio. Los "x-…" los arma src/shared/path.ts con cada ítem, así que no están en el catálogo. */
const EXERCISE_TYPE = `CASE
    WHEN e.type IS NOT NULL THEN e.type
    WHEN a.exercise_id = 'review' THEN 'review_card'
    WHEN a.exercise_id GLOB 'x-mean-*' OR a.exercise_id GLOB 'x-pick-*' THEN 'meaning'
    WHEN a.exercise_id GLOB 'x-bank-*' THEN 'word_bank'
    WHEN a.exercise_id GLOB 'x-hear-*' THEN 'tap_hear'
    WHEN a.exercise_id GLOB 'x-gap-*' THEN 'fill_gap'
    WHEN a.exercise_id GLOB 'x-dict-*' THEN 'dictation'
    WHEN a.exercise_id GLOB 'x-say-*' THEN 'speak'
    WHEN a.exercise_id GLOB 'x-match-*' THEN 'match'
    ELSE 'desconocido' END`;

/** Qué se hizo en la sesión: dim_session lo guarda dentro de lesson_id ("b1u1-l01-s2", "ctl-b1-1"). */
const ACTIVITY = `CASE
    WHEN s.session_id IS NULL THEN NULL
    WHEN s.kind = 'review' THEN 'repaso' WHEN s.kind = 'practice' THEN 'práctica'
    WHEN s.lesson_id GLOB 'ctl-*' THEN 'control' WHEN s.lesson_id GLOB 'jump-*' THEN 'prueba para saltar'
    WHEN s.lesson_id GLOB '*-oro' THEN 'reto dorado' WHEN s.lesson_id GLOB '*-s[1-3]' THEN 'sesión ' || substr(s.lesson_id, -1)
    ELSE 'lección completa' END`;

export const MIGRATIONS: Migration[] = [
  {
    id: 1,
    name: 'modelo estrella y tabla maestra',
    sql: [
      // ---------- dimensiones ----------
      // WITHOUT ROWID: la clave ya es el orden de la tabla, así cada fila cuesta una escritura y no dos.
      `CREATE TABLE dim_lesson (
        lesson_id TEXT PRIMARY KEY, route_order INTEGER NOT NULL, position INTEGER NOT NULL, title_es TEXT NOT NULL,
        theme_es TEXT NOT NULL, grammar_es TEXT NOT NULL, unit_id TEXT NOT NULL, unit_order INTEGER NOT NULL, unit_title_es TEXT NOT NULL,
        section TEXT NOT NULL, cefr TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1) WITHOUT ROWID`,
      `CREATE TABLE dim_item (
        item_id TEXT PRIMARY KEY, lesson_id TEXT NOT NULL, kind TEXT NOT NULL, text_en TEXT NOT NULL, meaning_es TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1) WITHOUT ROWID`,
      `CREATE TABLE dim_exercise (
        exercise_id TEXT PRIMARY KEY, source_id TEXT NOT NULL, type TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1) WITHOUT ROWID`,
      `CREATE TABLE dim_date (
        date_key INTEGER PRIMARY KEY, day TEXT NOT NULL, year INTEGER NOT NULL, month TEXT NOT NULL, week_start TEXT NOT NULL,
        weekday INTEGER NOT NULL, weekday_es TEXT NOT NULL, is_weekend INTEGER NOT NULL)`,
      `INSERT INTO dim_date
        WITH RECURSIVE d(day) AS (SELECT '2026-01-01' UNION ALL SELECT date(day, '+1 day') FROM d WHERE day < '2035-12-31'),
        w AS (SELECT day, (CAST(strftime('%w', day) AS INTEGER) + 6) % 7 + 1 AS n FROM d)
        SELECT CAST(strftime('%Y%m%d', day) AS INTEGER), day, CAST(strftime('%Y', day) AS INTEGER), strftime('%Y-%m', day),
          date(day, '-' || (n - 1) || ' days'), n,
          CASE n WHEN 1 THEN 'lunes' WHEN 2 THEN 'martes' WHEN 3 THEN 'miércoles' WHEN 4 THEN 'jueves' WHEN 5 THEN 'viernes' WHEN 6 THEN 'sábado' ELSE 'domingo' END,
          n > 5 FROM w`,
      `CREATE TABLE catalog_load (id INTEGER PRIMARY KEY CHECK (id = 1), version TEXT NOT NULL, loaded_at INTEGER NOT NULL)`,
      // La persona, sin nada de su código de acceso.
      `CREATE VIEW dim_user AS SELECT user_id, name, role, created_at FROM account`,

      // ---------- segundo hecho: la sesión ----------
      // El día sale de sus respuestas, que ya lo traen en la hora local de la persona.
      `CREATE VIEW fact_session AS
        SELECT s.session_id, s.user_id, s.device_id, s.started_at, s.ended_at, s.completed, s.xp,
          COALESCE(k.date_key, CAST(strftime('%Y%m%d', s.ended_at) AS INTEGER)) AS date_key,
          ${ACTIVITY} AS activity,
          CASE WHEN s.kind <> 'lesson' OR s.lesson_id GLOB 'ctl-*' OR s.lesson_id GLOB 'jump-*' THEN ''
            WHEN s.lesson_id GLOB '*-oro' THEN substr(s.lesson_id, 1, length(s.lesson_id) - 4)
            WHEN s.lesson_id GLOB '*-s[1-3]' THEN substr(s.lesson_id, 1, length(s.lesson_id) - 3)
            ELSE s.lesson_id END AS lesson_id
        FROM dim_session s LEFT JOIN (SELECT session_id, MAX(date_key) AS date_key FROM fact_answer GROUP BY session_id) k ON k.session_id = s.session_id`,

      // ---------- tabla maestra ----------
      // Una fila por ítem evaluado, con todo al lado. LEFT JOIN: una respuesta nunca desaparece porque falte su dimensión.
      // El texto que escribió cada persona no se incluye a propósito.
      `CREATE VIEW tabla_maestra AS
        SELECT d.day AS fecha, d.weekday_es AS dia_semana, d.week_start AS semana, d.month AS mes, a.answered_at AS hora_utc,
          a.user_id AS persona_id, u.name AS persona,
          l.section AS tramo, l.unit_order AS unidad_n, l.unit_title_es AS unidad, l.route_order AS leccion_n, l.title_es AS leccion, l.grammar_es AS gramatica,
          ${ACTIVITY} AS actividad, s.completed AS sesion_terminada, ${EXERCISE_TYPE} AS tipo_ejercicio,
          i.kind AS tipo_item, i.text_en AS ingles, i.meaning_es AS espanol,
          a.is_correct AS correcto, a.grade AS nota, a.hints_used AS pistas, a.audio_replays AS repeticiones_audio,
          a.ms_share / 1000.0 AS segundos, a.xp_share AS xp,
          a.answer_id, a.item_id, a.exercise_id, a.lesson_id, a.session_id, a.device_id, a.version AS version_curso, a.date_key
        FROM fact_answer a
        LEFT JOIN dim_date d ON d.date_key = a.date_key
        LEFT JOIN dim_user u ON u.user_id = a.user_id
        LEFT JOIN dim_lesson l ON l.lesson_id = a.lesson_id
        LEFT JOIN dim_item i ON i.item_id = a.item_id
        LEFT JOIN dim_exercise e ON e.exercise_id = a.exercise_id
        LEFT JOIN dim_session s ON s.session_id = a.session_id`,

      // ---------- resúmenes ----------
      // XP del día = respuestas + premio por terminar la sesión, igual que en la app (src/shared/stats.ts).
      `CREATE VIEW resumen_dia AS
        SELECT u.name AS persona, x.user_id AS persona_id, d.day AS fecha, d.weekday_es AS dia_semana, SUM(x.answers) AS respuestas,
          ROUND(100.0 * SUM(x.ok) / NULLIF(SUM(x.items), 0), 1) AS aciertos_pct, ROUND(SUM(x.ms) / 60000.0, 1) AS minutos,
          CAST(ROUND(SUM(x.xp)) AS INTEGER) AS xp, SUM(x.sessions) AS sesiones_terminadas
        FROM (
          SELECT user_id, date_key, COUNT(DISTINCT answer_id) AS answers, COUNT(*) AS items, SUM(is_correct) AS ok, SUM(ms_share) AS ms, SUM(xp_share) AS xp, 0 AS sessions
          FROM fact_answer GROUP BY user_id, date_key
          UNION ALL
          SELECT user_id, date_key, 0, 0, 0, 0, SUM(xp), SUM(completed) FROM fact_session GROUP BY user_id, date_key
        ) x
        LEFT JOIN dim_date d ON d.date_key = x.date_key LEFT JOIN dim_user u ON u.user_id = x.user_id
        GROUP BY x.user_id, x.date_key`,
      `CREATE VIEW resumen_leccion AS
        SELECT persona, persona_id, tramo, unidad, leccion_n, leccion, COUNT(DISTINCT answer_id) AS respuestas,
          ROUND(100.0 * AVG(correcto), 1) AS aciertos_pct, ROUND(SUM(segundos) / 60, 1) AS minutos, MAX(fecha) AS ultima_vez
        FROM tabla_maestra GROUP BY persona_id, lesson_id`,
      `CREATE VIEW resumen_item AS
        SELECT persona, persona_id, tipo_item, ingles, espanol, COUNT(*) AS veces, SUM(correcto) AS aciertos, COUNT(*) - SUM(correcto) AS errores,
          ROUND(100.0 * AVG(correcto), 1) AS aciertos_pct, MAX(fecha) AS ultima_vez, item_id
        FROM tabla_maestra GROUP BY persona_id, item_id`,
    ],
  },
];

/** Aplica lo que falte. Cada migración entra completa o no entra (D1 corre el lote como una transacción). */
export async function migrate(db: D1Database, list: Migration[] = MIGRATIONS) {
  await db.prepare('CREATE TABLE IF NOT EXISTS schema_migration (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)').run();
  const applied = async () => new Set((await db.prepare('SELECT id FROM schema_migration').all<{ id: number }>()).results.map((r) => r.id));
  const done = await applied();
  for (const m of list) {
    if (done.has(m.id)) continue;
    try {
      // La anotación va primero: si otro pedido la está aplicando a la vez, este lote falla entero y no repite nada.
      await db.batch([
        db.prepare('INSERT INTO schema_migration (id, name, applied_at) VALUES (?, ?, ?)').bind(m.id, m.name, Date.now()),
        ...m.sql.map((s) => db.prepare(s)),
      ]);
    } catch (e) {
      if (!(await applied()).has(m.id)) throw e;
    }
  }
}
