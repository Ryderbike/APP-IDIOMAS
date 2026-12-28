/**
 * Lista todo lo que se dice en voz alta en la app, con el personaje que lo dice y su archivo.
 * Uso: node scripts/audio-lines.mjs > frases.json   (Node 22.18 o más)
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { clipId, clipText } from '../src/shared/clip.ts';

const root = fileURLToPath(new URL('../content/', import.meta.url));
const read = (p) => JSON.parse(readFileSync(root + p, 'utf8'));
const out = new Map();
const add = (who, text) => {
  const t = text && clipText(text);
  if (t) out.set(`${who}/${clipId(t)}`, { who, text: t });
};
const DONE = ['Perfect run. Not a single explosion.', 'Done! Mistakes became data. Great work.'];
const cast = read('characters.json');
for (const c of cast) for (const t of [c.hello, ...c.praise, ...c.oops, ...DONE]) add(c.id, t);
for (const f of readdirSync(root + 'lessons').filter((f) => f.endsWith('.json')).sort()) {
  const l = read('lessons/' + f);
  for (const i of l.items) if (i.kind === 'chunk') add(l.character, i.text_en);
  for (const e of l.exercises) {
    const say = (t) => add(e.character ?? l.character, t);
    e.lines?.forEach(say);
    Object.keys(e.glossary ?? {}).forEach(say);
    say(e.say); say(e.text); say(e.fixed);
    for (const t of e.turns ?? []) { say(t.say); t.options.forEach((o) => say(o.reply)); }
    if (e.type === 'word_bank' || e.type === 'write') say(e.answers[0]);
    if (e.type === 'fill_gap') say(e.sentence.replace('___', e.answers[0]));
  }
}
process.stdout.write(JSON.stringify([...out].map(([file, x]) => ({ file: file + '.mp3', ...x })), null, 1));
