/**
 * Pipeline de contenido: valida content/ y genera public/content/course.json (lo que carga la app).
 * Falla con un mensaje claro si algo no cuadra: ids repetidos, ítems inexistentes, respuestas vacías…
 * Uso: npm run content
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => JSON.parse(readFileSync(join(root, 'content', p), 'utf8'));
const errors = [];
const fail = (where, msg) => errors.push(`${where}: ${msg}`);

const course = read('course.json');
const characters = read('characters.json');
const vocab = read('vocab.json');
const controls = read('controls.json');
// Un solo personaje cuenta todo. Los textos lo nombran con marcadores, así su nombre vive solo en characters.json.
const guide = characters[0];
const pron = { he: ['he', 'his', 'him'], she: ['she', 'her', 'her'] }[guide.pronoun] ?? ['they', 'their', 'them'];
const TOKENS = { name: guide.name, fruit: guide.fruit_en, he: pron[0], his: pron[1], him: pron[2] };
const upper = (s) => s[0].toUpperCase() + s.slice(1);
const fill = (o, where) => {
  if (typeof o === 'string') {
    return o.replace(/\{(\w+)\}/g, (m, k) => {
      const low = k.toLowerCase();
      if (!TOKENS[low]) { fail(where, `marcador desconocido ${m}`); return m; }
      return k === low ? TOKENS[low] : upper(TOKENS[low]);
    });
  }
  if (Array.isArray(o)) return o.map((x) => fill(x, where));
  return o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, fill(v, where)])) : o;
};
const lessons = readdirSync(join(root, 'content/lessons')).filter((f) => f.endsWith('.json')).sort().map((f) => fill(read(`lessons/${f}`), f));

// Vocabulario: 24 palabras por unidad, repartidas de tres en tres entre sus lecciones (no en el repaso ni en la misión).
const PER_LESSON = 3;
const slug = (s) => s.normalize('NFD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
for (const u of course.units) {
  const own = u.lessons.map((id) => lessons.find((l) => l.id === id)).filter(Boolean);
  // El número de la lección es su lugar en la unidad: se pueden insertar lecciones sin renumerar archivos.
  own.forEach((l, i) => { l.position = i + 1; });
  const hosts = own.filter((l) => !['constelación', 'misión real'].includes(l.experiment_type));
  const words = vocab[u.id] ?? [];
  if (words.length > hosts.length * PER_LESSON) fail(`vocabulario ${u.id}`, 'hay más palabras que lecciones donde ponerlas');
  words.forEach((w, i) => {
    const count = w.example.toLowerCase().split(new RegExp(`(?<![\\w-])${w.en.toLowerCase()}(?![\\w-])`)).length - 1;
    if (count !== 1) fail(`vocabulario ${u.id} › ${w.en}`, 'el ejemplo debe contener la palabra una sola vez');
    hosts[Math.floor(i / PER_LESSON)]?.items.push({ id: `w-${u.id}-${slug(w.en)}`, kind: 'word', text_en: w.en, meaning_es: w.es, example_en: w.example });
  });
}

const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const seen = new Set();
const unique = (id, where) => {
  if (!ID.test(id)) fail(where, `id no válido "${id}"`);
  if (seen.has(id)) fail(where, `id repetido "${id}"`);
  seen.add(id);
};
const nonEmpty = (arr, where, what) => { if (!Array.isArray(arr) || !arr.length || arr.some((x) => typeof x !== 'string' || !x.trim())) fail(where, `${what} vacío`); };

if (!/^\d+\.\d+\.\d+$/.test(course.version)) fail('course.json', 'versión no válida');
if (characters.length !== 1) fail('characters.json', 'la app tiene un solo personaje');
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
  const items = new Set();
  for (const it of l.items) { unique(it.id, at); items.add(it.id); if (!it.text_en || !it.meaning_es) fail(at, `ítem ${it.id} incompleto`); }
  for (const ex of l.exercises) {
    const w = `${at} › ${ex.id}`;
    unique(ex.id, w);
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

const allItems = new Set(lessons.flatMap((l) => l.items.map((i) => i.id)));
for (const c of controls) {
  unique(c.id, `control ${c.id}`);
  for (const ex of c.exercises) {
    const w = `${c.id} › ${ex.id}`;
    unique(ex.id, w);
    if (!ex.item_ids.length) fail(w, 'no evalúa ningún ítem');
    for (const i of ex.item_ids) if (!allItems.has(i)) fail(w, `ítem inexistente ${i}`);
    nonEmpty(ex.answers, w, 'answers');
    if (ex.type !== 'write') nonEmpty(ex.distractors, w, 'distractors');
    if (ex.type === 'read' && !ex.text) fail(w, 'falta la lectura');
    if (ex.type === 'fill_gap' && !ex.sentence.includes('___')) fail(w, 'la frase no tiene ___');
    if (!['read', 'listen', 'fill_gap', 'write'].includes(ex.type)) fail(w, `tipo no permitido en un control: ${ex.type}`);
  }
}

if (errors.length) {
  console.error(`El contenido tiene ${errors.length} problema(s):\n- ` + errors.join('\n- '));
  process.exit(1);
}
const out = { ...course, lessons, characters, controls };
mkdirSync(join(root, 'public/content'), { recursive: true });
writeFileSync(join(root, 'public/content/course.json'), JSON.stringify(out));

// Resumen para las dimensiones de la base (src/worker/catalog.ts). Las filas son listas en el orden de sus columnas.
let order = 0;
const byCefr = (cefr) => course.units.filter((u) => u.cefr === cefr);
// Mismos tramos que src/shared/path.ts › sections().
const sectionOf = (u) => `${u.cefr}.${byCefr(u.cefr).indexOf(u) < Math.ceil(byCefr(u.cefr).length / 2) ? 1 : 2}`;
const catalog = JSON.stringify({
  lessons: course.units.flatMap((u, n) => u.lessons.map((id) => byId.get(id)).map((l) =>
    [l.id, ++order, l.position, l.title_es, l.theme_es, l.grammar_es, u.id, n + 1, u.title_es, sectionOf(u), l.cefr])),
  items: lessons.flatMap((l) => l.items.map((i) => [i.id, l.id, i.kind, i.text_en, i.meaning_es])),
  exercises: [...lessons, ...controls].flatMap((s) => s.exercises.map((e) => [e.id, s.id, e.type])),
});
// D1 admite hasta 2 MB por texto.
if (Buffer.byteLength(catalog) > 1_900_000) { console.error('El catálogo no cabe en una consulta de D1: hay que partirlo.'); process.exit(1); }
writeFileSync(join(root, 'public/content/catalog.json'), catalog);
writeFileSync(join(root, 'public/content/catalog.txt'), createHash('sha256').update(catalog).digest('hex').slice(0, 16));
console.log(`Contenido ${course.version}: ${course.units.length} unidades, ${lessons.length} lecciones, ${lessons.reduce((n, l) => n + l.exercises.length, 0)} ejercicios. OK.`);
