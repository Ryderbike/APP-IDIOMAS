/**
 * Pipeline de contenido: valida content/ y genera public/content/course.json (lo que carga la app).
 * Falla con un mensaje claro si algo no cuadra: ids repetidos, ítems inexistentes, respuestas vacías…
 * Uso: npm run content
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => JSON.parse(readFileSync(join(root, 'content', p), 'utf8'));
const errors = [];
const fail = (where, msg) => errors.push(`${where}: ${msg}`);

const course = read('course.json');
const characters = read('characters.json');
const lessons = readdirSync(join(root, 'content/lessons')).filter((f) => f.endsWith('.json')).sort().map((f) => read(`lessons/${f}`));

const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const charIds = new Set(characters.map((c) => c.id));
const seen = new Set();
const unique = (id, where) => {
  if (!ID.test(id)) fail(where, `id no válido "${id}"`);
  if (seen.has(id)) fail(where, `id repetido "${id}"`);
  seen.add(id);
};
const nonEmpty = (arr, where, what) => { if (!Array.isArray(arr) || !arr.length || arr.some((x) => typeof x !== 'string' || !x.trim())) fail(where, `${what} vacío`); };

if (!/^\d+\.\d+\.\d+$/.test(course.version)) fail('course.json', 'versión no válida');
for (const c of characters) {
  if (!c.voice || typeof c.voice.rate !== 'number') fail(`personaje ${c.id}`, 'falta la voz');
  nonEmpty(c.praise, `personaje ${c.id}`, 'praise');
  nonEmpty(c.oops, `personaje ${c.id}`, 'oops');
}
const byId = new Map(lessons.map((l) => [l.id, l]));
for (const u of course.units) {
  unique(u.id, `unidad ${u.id}`);
  for (const lid of u.lessons) {
    const l = byId.get(lid);
    if (!l) fail(`unidad ${u.id}`, `falta la lección ${lid}`);
    else if (l.unit_id !== u.id) fail(`lección ${lid}`, `dice ser de ${l.unit_id}`);
  }
}
for (const l of lessons) {
  const at = `lección ${l.id}`;
  unique(l.id, at);
  if (!charIds.has(l.character)) fail(at, `personaje desconocido ${l.character}`);
  const items = new Set();
  for (const it of l.items) { unique(it.id, at); items.add(it.id); if (!it.text_en || !it.meaning_es) fail(at, `ítem ${it.id} incompleto`); }
  for (const ex of l.exercises) {
    const w = `${at} › ${ex.id}`;
    unique(ex.id, w);
    if (ex.character && !charIds.has(ex.character)) fail(w, `personaje desconocido ${ex.character}`);
    for (const i of ex.item_ids) if (!items.has(i)) fail(w, `ítem inexistente ${i}`);
    if (ex.type !== 'story' && !ex.item_ids.length) fail(w, 'no practica ningún ítem');
    switch (ex.type) {
      case 'story': nonEmpty(ex.lines, w, 'lines'); break;
      case 'listen': case 'fill_gap': nonEmpty(ex.answers, w, 'answers'); nonEmpty(ex.distractors, w, 'distractors'); break;
      case 'word_bank': nonEmpty(ex.answers, w, 'answers'); break;
      case 'conversation':
        for (const t of ex.turns) if (!t.options.some((o) => o.ok)) fail(w, `turno "${t.say}" sin respuesta buena`);
        break;
      case 'dictation': if (!ex.text) fail(w, 'falta el texto'); break;
      case 'spot_error': {
        const n = ex.sentence.split(' ').length;
        if (!ex.wrong.length || ex.wrong.some((i) => i < 0 || i >= n)) fail(w, 'índice de error fuera de la frase');
        break;
      }
      case 'write': nonEmpty(ex.answers, w, 'answers'); if (!ex.task_es) fail(w, 'falta la consigna'); break;
      default: fail(w, `tipo desconocido ${ex.type}`);
    }
    if (ex.type === 'fill_gap' && !ex.sentence.includes('___')) fail(w, 'la frase no tiene ___');
  }
}
for (const l of lessons) if (!course.units.some((u) => u.lessons.includes(l.id))) fail(`lección ${l.id}`, 'no está en ninguna unidad');

if (errors.length) {
  console.error(`El contenido tiene ${errors.length} problema(s):\n- ` + errors.join('\n- '));
  process.exit(1);
}
const out = { ...course, lessons, characters };
mkdirSync(join(root, 'public/content'), { recursive: true });
writeFileSync(join(root, 'public/content/course.json'), JSON.stringify(out));
console.log(`Contenido ${course.version}: ${course.units.length} unidades, ${lessons.length} lecciones, ${lessons.reduce((n, l) => n + l.exercises.length, 0)} ejercicios. OK.`);
