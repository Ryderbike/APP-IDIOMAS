/**
 * Lista todo lo que se dice en voz alta en la app, en el orden de la ruta, con su archivo de voz.
 * Lee el contenido ya compilado (npm run content), donde el nombre del personaje está puesto.
 * Uso: node scripts/audio-lines.mjs [unidad ...] > frases.json   (Node 22.18 o más)
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { clipId, clipText } from '../src/shared/clip.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => JSON.parse(readFileSync(root + p, 'utf8'));
const course = read('public/content/course.json');
const only = new Set(process.argv.slice(2));
const who = course.characters[0].id, name = course.characters[0].name;
const out = new Map();
const say = (text) => {
  const t = text && clipText(text);
  if (!t) return;
  if (/[{}]/.test(t)) throw new Error(`Falta reemplazar un nombre en "${t}"`);
  const file = `${who}/${clipId(t)}.mp3`;
  if (!out.has(file)) out.set(file, { file, text: t, name: t.includes(name) });
};
const exercise = (e) => {
  if (e.type === 'read') return; // las lecturas no llevan voz
  e.lines?.forEach(say);
  Object.keys(e.glossary ?? {}).forEach(say);
  say(e.say); say(e.fixed);
  if (e.type === 'dictation') say(e.text);
  for (const t of e.turns ?? []) { say(t.say); t.options.forEach((o) => say(o.reply)); }
  if (e.type === 'word_bank' || e.type === 'write') say(e.answers[0]);
  if (e.type === 'fill_gap') say(e.sentence.replace('___', e.answers[0]));
};

const c = course.characters[0];
[c.hello, ...c.praise, ...c.oops].forEach(say);
const lessons = new Map(course.lessons.map((l) => [l.id, l]));
for (const u of course.units) {
  if (only.size && !only.has(u.id)) continue;
  for (const id of u.lessons) {
    const l = lessons.get(id);
    for (const i of l.items) if (i.kind === 'chunk') say(i.text_en);
    l.exercises.forEach(exercise);
  }
}
if (!only.size) {
  for (const k of course.controls ?? []) k.exercises.forEach(exercise);
  if (existsSync(root + 'content/vocab.json')) {
    const v = read('content/vocab.json');
    for (const w of Array.isArray(v) ? v : Object.values(v).flat()) { say(w.en); say(w.example); }
  }
}
process.stdout.write(JSON.stringify([...out.values()], null, 1));
