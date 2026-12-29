/**
 * Copia el catálogo del curso (lecciones, ítems y ejercicios) a las dimensiones de la base.
 * El original sigue siendo content/. `npm run content` deja un resumen en /content/catalog.json y su huella en
 * /content/catalog.txt; el Worker lo carga una vez por versión, en segundo plano.
 */
import type { Env } from './env';
import { migrate } from './migrations';

const TABLES = [
  { list: 'lessons', table: 'dim_lesson', cols: ['lesson_id', 'route_order', 'position', 'title_es', 'theme_es', 'grammar_es', 'unit_id', 'unit_order', 'unit_title_es', 'section', 'cefr'] },
  { list: 'items', table: 'dim_item', cols: ['item_id', 'lesson_id', 'kind', 'text_en', 'meaning_es'] },
  { list: 'exercises', table: 'dim_exercise', cols: ['exercise_id', 'source_id', 'type'] },
] as const;

/**
 * Agrega lo nuevo, actualiza solo lo que cambió y marca active = 0 lo que ya no está. Nunca borra: las respuestas viejas
 * siguen teniendo a qué apuntar. El JSON va como texto y lo abre D1, para no gastar tiempo del Worker.
 */
export async function loadCatalog(db: D1Database, version: string, catalog: string) {
  await db.batch([
    ...TABLES.flatMap(({ list, table, cols }) => {
      const rest = cols.slice(1);
      const [id] = cols;
      return [
        db.prepare(
          `INSERT INTO ${table} (${cols.join(', ')}, active) SELECT ${cols.map((_, i) => `json_extract(value, '$[${i}]')`).join(', ')}, 1 FROM json_each(?, '$.${list}') WHERE true
           ON CONFLICT(${id}) DO UPDATE SET ${rest.map((c) => `${c} = excluded.${c}`).join(', ')}, active = 1
           WHERE (${rest.join(', ')}, active) IS NOT (${rest.map((c) => `excluded.${c}`).join(', ')}, 1)`,
        ).bind(catalog),
        db.prepare(`UPDATE ${table} SET active = 0 WHERE active = 1 AND ${id} NOT IN (SELECT json_extract(value, '$[0]') FROM json_each(?, '$.${list}'))`).bind(catalog),
      ];
    }),
    db.prepare('INSERT INTO catalog_load (id, version, loaded_at) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET version = excluded.version, loaded_at = excluded.loaded_at').bind(version, Date.now()),
  ]);
}

let checked = false;
/** Una vez por instancia: instala lo que falte del análisis y carga el catálogo si cambió. Nunca lanza: lo reintenta la próxima instancia. */
export async function refreshAnalysis(env: Env, origin: string) {
  if (checked) return;
  checked = true;
  try {
    await migrate(env.DB);
    const version = (await (await env.ASSETS.fetch(new Request(`${origin}/content/catalog.txt`))).text()).trim();
    if (!/^[0-9a-f]{16}$/.test(version)) return;
    const row = await env.DB.prepare('SELECT version FROM catalog_load WHERE id = 1').first<{ version: string }>();
    if (row?.version === version) return;
    const res = await env.ASSETS.fetch(new Request(`${origin}/content/catalog.json`));
    if (res.ok) await loadCatalog(env.DB, version, await res.text());
  } catch (e) {
    console.error('No se pudo actualizar la parte de análisis de la base', e);
  }
}
