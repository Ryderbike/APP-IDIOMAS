import { describe, expect, it } from 'vitest';
import data from '../public/content/course.json';
import { buildControl, buildGold, buildJump, buildReview, buildSession, chunksOf, findExercise, lessonWords, pathNodes, reviewQueue, seeded, sections, sessionsDone, type PathCourse } from '../src/shared/path';
import { lessons, type LessonRow, type SrsCard } from '../src/shared/stats';
import { norm } from '../src/shared/text';
import { cleanAnswer } from '../src/shared/validate';
import type { Course, Exercise, StudySession } from '../src/shared/types';

const raw = data as unknown as Course;
const course: PathCourse = {
  units: raw.units, controls: raw.controls,
  lessonById: new Map(raw.lessons.map((l) => [l.id, l])),
  itemById: new Map(raw.lessons.flatMap((l) => l.items.map((i) => [i.id, { ...i, lesson_id: l.id }] as const))),
};
const secs = sections(raw);
const card = (item_id: string, over: Partial<SrsCard> = {}): SrsCard => ({ item_id, step: 0, due_on: '2026-12-28', streak_correct: 1, lapses: 0, last_seen_at: '', seen: 1, ...over });
const session = (lesson_id: string, completed: 0 | 1 = 1): StudySession => ({ session_id: lesson_id, kind: 'lesson', lesson_id, started_at: '', ended_at: '2026-12-20T10:00:00Z', completed, xp: 0, device_id: 'd', user_id: 'u' });
const rows = (...ids: string[]): Map<string, LessonRow> => lessons([], ids.map((i) => session(i)));

/** Problemas de un ejercicio que lo harían injusto o imposible. */
function problems(e: Exercise): string[] {
  const bad: string[] = [];
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(e.id)) bad.push('id');
  if ('distractors' in e && 'answers' in e) {
    const ok = e.answers.map(norm);
    if (e.type === 'meaning') { if (e.distractors.length < 3 || e.distractors.includes(e.answers[0])) bad.push('opciones'); }
    else if (e.type === 'word_bank' || e.type === 'tap_hear') { if (e.distractors.some((d) => e.answers.some((a) => a.toLowerCase().replace(/[.,!?]/g, '').split(' ').includes(d.toLowerCase())))) bad.push('ficha de más ya está en la respuesta'); }
    else if (e.distractors.some((d) => ok.includes(norm(d)))) bad.push('distractor correcto');
  }
  if (e.type === 'fill_gap' && e.sentence.split('___').length !== 2) bad.push('hueco');
  if (e.type === 'match' && (e.pairs.length < 3 || new Set(e.pairs.map((p) => p.es)).size !== e.pairs.length)) bad.push('parejas');
  return bad.map((b) => `${e.id}: ${b}`);
}

describe('la ruta', () => {
  it('son cuatro subniveles de cuatro unidades, cada uno con su control', () => {
    expect(secs.map((s) => [s.id, s.units.length])).toEqual([['b1-1', 4], ['b1-2', 4], ['b2-1', 4], ['b2-2', 4]]);
    for (const s of secs) expect(course.controls!.some((c) => c.section_id === s.id)).toBe(true);
  });
  it('arma las tres sesiones de todas las lecciones sin ejercicios injustos ni repetidos', () => {
    const review = reviewQueue(['gr-b1u1-l01', 'it-b1u1-l01-k1', 'w-b1u1-habit'].map((i) => card(i)), course.itemById, '2026-12-28');
    const all: string[] = [];
    for (const l of raw.lessons) for (const n of [1, 2, 3]) {
      const s = buildSession(l, n, { course, review });
      if (s.length < 5 || s.length > 11) all.push(`${l.id}-s${n}: ${s.length} ejercicios`);
      if (new Set(s.map((e) => e.id)).size !== s.length) all.push(`${l.id}-s${n}: repetidos`);
      all.push(...s.flatMap(problems));
      for (const e of s) for (const i of e.item_ids) if (!course.itemById.has(i)) all.push(`${e.id}: ${i}`);
    }
    expect([...new Set(all)]).toEqual([]);
  });
  it('en tres sesiones se practican todas las frases, palabras y la regla de la lección', () => {
    const lost = raw.lessons.flatMap((l) => {
      const seen = new Set([1, 2, 3].flatMap((n) => buildSession(l, n, { course })).flatMap((e) => e.item_ids));
      return l.items.filter((i) => !seen.has(i.id)).map((i) => i.id);
    });
    expect(lost).toEqual([]);
  });
  it('cada unidad enseña sus 24 palabras, y los retos y las pruebas se arman', () => {
    for (const u of raw.units) expect(u.lessons.flatMap((id) => lessonWords(course.lessonById.get(id)!)).length).toBe(24);
    expect(raw.lessons.flatMap((l) => buildGold(l, { course })).flatMap(problems)).toEqual([]);
    expect(buildJump('b2u1', 'b1u1', { course }, seeded('x')).length).toBe(12);
  });
});

describe('progreso', () => {
  it('una lección completa de la versión anterior cuenta como sus tres sesiones', () => {
    const r = rows('u01-l01', 'b1u1-l01-s1', 'b1u1-l01-s2');
    expect(sessionsDone(r, 'u01-l01')).toBe(3);
    expect(sessionsDone(r, 'b1u1-l01')).toBe(2);
    expect(sessionsDone(r, 'b1u1-l03')).toBe(0);
  });
  it('las 160 lecciones publicadas conservan su id y las nuevas solo se añaden', () => {
    const published = raw.lessons.filter((l) => !l.id.endsWith('-l11')).map((l) => l.id);
    expect(published.length).toBe(160);
    const nodes = pathNodes(secs, rows(...published));
    expect(published.every((id) => nodes.get(id)!.state === 'done')).toBe(true);
    expect(nodes.get('b1u1-l11')!.state).toBe('current');
  });
  it('empieza en B1 y el control superado abre B2', () => {
    expect(pathNodes(secs, rows()).get('b1u1-l01')!.state).toBe('current');
    expect(pathNodes(secs, rows('ctl-b1-2')).get('b2u1-l01')!.state).toBe('current');
  });
});

describe('repaso', () => {
  it('pone primero lo que está más cerca de olvidarse', () => {
    const q = reviewQueue([
      card('it-b1u1-l01-k1', { step: 5, due_on: '2026-12-26' }), card('it-b1u1-l01-k2', { step: 0, due_on: '2026-12-26' }), card('it-b1u1-l01-k3', { due_on: '2026-12-29' }), card('no-existe'),
    ], course.itemById, '2026-12-28');
    expect(q.map((i) => i.id)).toEqual(['it-b1u1-l01-k2', 'it-b1u1-l01-k1']);
  });
  it('sube de reconocer a escribir según el escalón, y también repasa reglas', () => {
    const type = (id: string, step: number) => buildReview({ course, review: [{ ...course.itemById.get(id)!, step }] })[0].type;
    expect([0, 1, 2, 3].map((s) => type('it-b1u1-l01-k1', s))).toEqual(['meaning', 'tap_hear', 'word_bank', 'dictation']);
    expect(type('w-b1u1-habit', 2)).toBe('fill_gap');
    expect(['fill_gap', 'spot_error', 'word_bank']).toContain(type('gr-b1u1-l01', 0));
  });
  it('junta las palabras nuevas en parejas y mezcla el resto', () => {
    const l = raw.lessons.filter((x) => x.unit_id === 'b1u1');
    const review = l.flatMap((x) => [...lessonWords(x), ...chunksOf(x), ...x.items.filter((i) => i.kind === 'grammar')]).map((i) => ({ ...course.itemById.get(i.id)!, step: 0 }));
    const r = buildReview({ course, review }, 12);
    expect(r.length).toBe(12);
    expect(r[0].type).toBe('match');
    expect(r.flatMap(problems)).toEqual([]);
  });
});

describe('controles', () => {
  it('traen lectura, escucha, uso y escritura, y lo fallado apunta a una regla repasable', () => {
    for (const s of secs) {
      const e = buildControl(s, { course }, seeded(s.id));
      expect(e.flatMap(problems)).toEqual([]);
      expect(new Set(e.map((x) => x.id)).size).toBe(e.length);
      expect(new Set(e.map((x) => x.type)).has('read')).toBe(true);
      expect(e.at(-1)!.type).toBe('write');
      const units = new Set(s.units.map((u) => u.id));
      for (const x of e) for (const i of x.item_ids) expect(units.has(course.lessonById.get(course.itemById.get(i)!.lesson_id)!.unit_id), `${x.id} ${i}`).toBe(true);
    }
  });
  it('encuentra cualquier ejercicio armado por su id', () => {
    const l = course.lessonById.get('b1u1-l01')!;
    for (const n of [2, 3]) for (const e of buildSession(l, n, { course })) expect(findExercise(course, l.id, e.id)?.id).toBe(e.id);
    expect(findExercise(course, 'b1u2-l03', 'ctl-b1-1-ex01')?.type).toBe('read');
  });
});

describe('un solo personaje', () => {
  it('no queda ninguna mención al elenco anterior ni marcadores sin resolver', () => {
    const text = JSON.stringify(raw);
    expect(raw.characters.map((c) => c.id)).toEqual(['guia']);
    expect(text.match(/.{0,30}\b(Chispa|Kiko|Tuerca|Lía|Pastor)\b.{0,30}/g) ?? []).toEqual([]);
    expect(text.match(/\{\w+\}/g) ?? []).toEqual([]);
  });
  it('las respuestas guardadas con el elenco anterior siguen siendo válidas', () => {
    const id = '01HZZZZZZZZZZZZZZZZZZZZZZZ';
    for (const character_id of ['chispa', 'lia', 'pastor', 'kiko', 'tuerca', 'guia']) {
      expect(cleanAnswer({
        answer_id: id, item_id: 'it-b1u1-l01-k1', exercise_id: 'b1u1-l01-ex02', lesson_id: 'b1u1-l01', unit_id: 'b1u1', session_id: id, character_id, clip_id: '',
        version: '1.0.0', date_key: 20261210, answered_at: '2026-12-10T10:00:00Z', answer_text: '', is_correct: 1, grade: 2, hints_used: 0, audio_replays: 0, ms_share: 1, xp_share: 1, device_id: id,
      }, 'u')).not.toBeNull();
    }
  });
  it('los ids de lecciones, frases y ejercicios publicados no cambian', () => {
    const ids = raw.lessons.filter((l) => !l.id.endsWith('-l11')).flatMap((l) => [l.id, ...l.items.filter((i) => i.kind !== 'word').map((i) => i.id), ...l.exercises.map((e) => e.id)]).sort();
    expect([ids.length, seeded(ids.join())()]).toEqual([2082, 0.4130076044239104]);
  });
});
