/**
 * La ruta: subniveles (B1.1, B1.2, B2.1, B2.2), unidades, niveles y sesiones.
 * Cada lección de content/ es un nivel con tres sesiones cortas. Las sesiones se arman aquí con los ejercicios
 * de la lección y otros que salen de sus frases y palabras. Módulo puro: no toca pantalla ni datos guardados.
 *
 * Progreso: una sesión terminada se guarda con lesson_id "<lección>-s1", "-s2" o "-s3". Una lección completa de la
 * versión anterior (lesson_id sin sufijo) cuenta como las tres.
 */
import type { LessonRow } from './stats';
import { norm } from './text';
import type { Course, Exercise, Item, Lesson, StoryEx, Unit } from './types';

export const SESSIONS = 3;
export const SESSION_NAMES = ['Descubre', 'Practica', 'Úsalo'] as const;
/** Aciertos para aprobar un control. */
export const CONTROL_PASS = 0.7;
export const JUMP_PASS = 0.8;
export const LIVES = 3;

export interface Section { id: string; code: string; cefr: 'B1' | 'B2'; title_es: string; goal_es: string; units: Unit[] }

const SECTION_INFO: Record<string, [string, string]> = {
  'B1.1': ['Moverte solo', 'Presentarte, contar lo que hiciste y resolver el día a día en otro país.'],
  'B1.2': ['Tener conversación', 'Hacer planes, hablar de dinero, explicar cómo funciona algo y dar consejos.'],
  'B2.1': ['Contar y convencer', 'Contar historias con detalle, pasar una entrevista y hablar de inversiones.'],
  'B2.2': ['Trabajar en inglés', 'Explicar errores, negociar, hablar de tecnología y dar una charla.'],
};

/** Cada nivel se parte en dos subniveles con la mitad de sus unidades. */
export function sections(course: Pick<Course, 'units'>): Section[] {
  return (['B1', 'B2'] as const).flatMap((cefr) => {
    const us = course.units.filter((u) => u.cefr === cefr);
    const half = Math.ceil(us.length / 2);
    return [us.slice(0, half), us.slice(half)].filter((x) => x.length).map((units, k) => {
      const code = `${cefr}.${k + 1}`;
      return { id: code.toLowerCase().replace('.', '-'), code, cefr, title_es: SECTION_INFO[code][0], goal_es: SECTION_INFO[code][1], units };
    });
  });
}

// ---------- estado de los niveles ----------
export const sessionKey = (lessonId: string, n: number) => `${lessonId}-s${n}`;
export const goldKey = (lessonId: string) => `${lessonId}-oro`;
export const controlKey = (sectionId: string) => `ctl-${sectionId}`;
export const jumpKey = (unitId: string) => `jump-${unitId}`;

type Rows = Map<string, LessonRow>;
const isDone = (rows: Rows, key: string) => rows.get(key)?.status === 'completed';

/** Sesiones terminadas de un nivel (0 a 3). */
export function sessionsDone(rows: Rows, lessonId: string): number {
  if (isDone(rows, lessonId)) return SESSIONS;
  let n = 0;
  while (n < SESSIONS && isDone(rows, sessionKey(lessonId, n + 1))) n++;
  return n;
}

export type NodeState = 'done' | 'current' | 'open' | 'locked';
export interface PathNode { lessonId: string; done: number; gold: boolean; state: NodeState }

/**
 * Estado de cada nivel en orden. Se abre el primero sin terminar; lo que se saltó con una prueba o ya se empezó
 * queda abierto.
 */
export function pathNodes(secs: Section[], rows: Rows): Map<string, PathNode> {
  const order = secs.flatMap((s) => s.units.flatMap((u) => u.lessons));
  let floor = 0, at = 0;
  for (const s of secs) {
    for (const u of s.units) {
      if (isDone(rows, jumpKey(u.id))) floor = Math.max(floor, at);
      at += u.lessons.length;
    }
    if (isDone(rows, controlKey(s.id))) floor = Math.max(floor, at);
  }
  const done = order.map((id) => sessionsDone(rows, id));
  let current = done.findIndex((d, i) => i >= floor && d < SESSIONS);
  if (current < 0) current = done.findIndex((d) => d < SESSIONS);
  return new Map(order.map((lessonId, i) => [lessonId, {
    lessonId, done: done[i], gold: isDone(rows, goldKey(lessonId)),
    state: done[i] === SESSIONS ? 'done' : i === current ? 'current' : i < floor || done[i] > 0 ? 'open' : 'locked',
  }]));
}

// ---------- palabras y frases ----------
const slug = (s: string) => s.normalize('NFD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

/** Palabras del glosario de la historia, como ítems que se pueden repasar. */
export function lessonWords(l: Lesson): Item[] {
  const story = l.exercises.find((e): e is StoryEx => e.type === 'story');
  return Object.entries(story?.glossary ?? {}).map(([en, es]) => ({ id: `vo-${l.id}-${slug(en)}`, kind: 'word', text_en: en, meaning_es: es }));
}
export const chunksOf = (l: Lesson) => l.items.filter((i) => i.kind === 'chunk');

export type Rng = () => number;
export function shuffled<T>(a: readonly T[], rng: Rng = Math.random): T[] {
  const out = a.slice();
  for (let j = out.length - 1; j > 0; j--) { const k = Math.floor(rng() * (j + 1)); [out[j], out[k]] = [out[k], out[j]]; }
  return out;
}
/** Azar repetible a partir de un texto: la misma lección arma siempre los mismos ejercicios. */
export function seeded(seed: string): Rng {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}

const bare = (s: string) => s.replace(/^[¡¿"“]+|[.!?"”]+$/g, '');

// ---------- ejercicios que salen de los ítems ----------
export interface PathCourse { units: Unit[]; lessonById: Map<string, Lesson>; itemById: Map<string, Item & { lesson_id: string }> }

const unitLessons = (c: PathCourse, l: Lesson) =>
  (c.units.find((u) => u.id === l.unit_id)?.lessons ?? [l.id]).map((id) => c.lessonById.get(id)).filter((x): x is Lesson => !!x);

/** Fichas de más para armar una frase: palabras de otras frases de la unidad que no estén en la respuesta. */
function extraTiles(c: PathCourse, l: Lesson, text: string, n: number): string[] {
  const used = new Set(norm(text).split(' '));
  const seen = new Set<string>();
  const words = unitLessons(c, l).flatMap((x) => chunksOf(x)).flatMap((i) => i.text_en.split(' '))
    .map((w) => w.toLowerCase().replace(/[^a-z']/g, '')).filter((w) => w.length > 1 && !used.has(norm(w)) && !seen.has(w) && seen.add(w));
  return shuffled(words, seeded(l.id + text)).slice(0, n);
}

function meaning(c: PathCourse, l: Lesson, it: Item, dir: 'en_es' | 'es_en'): Exercise {
  const key = dir === 'en_es' ? 'meaning_es' : 'text_en';
  const pool = unitLessons(c, l).flatMap((x) => (it.kind === 'word' ? lessonWords(x) : chunksOf(x)))
    .filter((i) => i.id !== it.id && norm(i.text_en) !== norm(it.text_en) && i.meaning_es !== it.meaning_es);
  const texts = [...new Set(pool.map((i) => i[key]))];
  // Las opciones de largo parecido obligan a leer, no a descartar a ojo.
  const near = shuffled(texts, seeded(it.id + dir)).sort((a, b) => Math.abs(a.length - it[key].length) - Math.abs(b.length - it[key].length));
  return {
    id: `x-${dir === 'en_es' ? 'mean' : 'pick'}-${it.id}`.slice(0, 64), type: 'meaning', dir, prompt: dir === 'en_es' ? it.text_en : it.meaning_es,
    answers: [it[key]], distractors: near.slice(0, 3), why_es: `“${bare(it.text_en)}” = ${bare(it.meaning_es)}.`, item_ids: [it.id],
  };
}
function bank(c: PathCourse, l: Lesson, it: Item): Exercise {
  const text = bare(it.text_en);
  return {
    id: `x-bank-${it.id}`.slice(0, 64), type: 'word_bank', prompt_es: it.meaning_es, answers: [text], distractors: extraTiles(c, l, text, 3),
    why_es: `“${text}” es una frase hecha: apréndela entera.`, item_ids: [it.id],
  };
}
const tapHear = (c: PathCourse, l: Lesson, it: Item): Exercise =>
  ({ id: `x-hear-${it.id}`.slice(0, 64), type: 'tap_hear', text: bare(it.text_en), answers: [bare(it.text_en)], meaning_es: it.meaning_es, distractors: extraTiles(c, l, it.text_en, 3), item_ids: [it.id] });
const speakEx = (it: Item): Exercise => ({ id: `x-say-${it.id}`.slice(0, 64), type: 'speak', text: it.text_en, meaning_es: it.meaning_es, item_ids: [it.id] });

function matchEx(id: string, items: Item[]): Exercise | null {
  const en = new Set<string>(), es = new Set<string>();
  const pairs = items.filter((i) => !en.has(norm(i.text_en)) && !es.has(i.meaning_es.toLowerCase()) && en.add(norm(i.text_en)) && es.add(i.meaning_es.toLowerCase()))
    .slice(0, 5).map((i) => ({ item_id: i.id, en: i.text_en, es: i.meaning_es }));
  return pairs.length < 3 ? null : { id: `x-match-${id}`, type: 'match', pairs, item_ids: pairs.map((p) => p.item_id) };
}
/** Palabras de esta lección y, si faltan, de las vecinas de la unidad. */
function matchFor(c: PathCourse, l: Lesson) {
  const near = unitLessons(c, l).filter((x) => x.id !== l.id).sort((a, b) => Math.abs(a.position - l.position) - Math.abs(b.position - l.position));
  return matchEx(l.id, [...lessonWords(l), ...near.flatMap(lessonWords)]);
}

const real = (l: Lesson, type: Exercise['type']) => l.exercises.filter((e) => e.type === type);
const present = (list: (Exercise | null | undefined | false)[]) => list.filter((e): e is Exercise => !!e);
const from = (l: Lesson, e: Exercise): Exercise => ({ ...e, lesson_id: l.id, character: e.character ?? l.character });

export interface SessionCtx { course: PathCourse; /** Ítems que toca repasar hoy: uno abre las sesiones 2 y 3. */ review?: (Item & { lesson_id: string })[] }

/** Los ejercicios de la sesión n (1, 2 o 3) de un nivel. */
export function buildSession(l: Lesson, n: number, ctx: SessionCtx): Exercise[] {
  const c = ctx.course;
  const ch = chunksOf(l);
  const at = (k: number) => ch[k % ch.length] as Item | undefined;
  const first = real(l, 'word_bank')[0];
  // La frase que ya se arma en la lección no se vuelve a armar igual.
  const fresh = ch.filter((i) => first?.type !== 'word_bank' || !first.answers.some((a) => norm(a) === norm(i.text_en)));
  const gaps = real(l, 'fill_gap');
  const a = at(0), b = at(1), z = at(2);
  if (n === 1) return present([...real(l, 'story'), ...real(l, 'listen'), a && meaning(c, l, a, 'en_es'), matchFor(c, l), first, gaps[0]]);
  const due = (ctx.review ?? []).filter((i) => i.lesson_id !== l.id)[n - 2];
  const dl = due && c.lessonById.get(due.lesson_id);
  const warm = due && dl && { ...from(dl, due.kind === 'chunk' && n === 3 ? bank(c, dl, due) : meaning(c, dl, due, 'es_en')), _review: true };
  if (n === 2) return present([warm, b && tapHear(c, l, b), fresh[0] && bank(c, l, fresh[0]), gaps[1], ...real(l, 'spot_error'), a && speakEx(a), ...real(l, 'dictation')]);
  return present([warm, z && meaning(c, l, z, 'es_en'), ...real(l, 'conversation'), fresh[1] && bank(c, l, fresh[1]), z && speakEx(z), ...real(l, 'write')]);
}

/** Reto dorado de un nivel ya terminado: lo más difícil, sin ayudas y con tres vidas. */
export function buildGold(l: Lesson, ctx: SessionCtx): Exercise[] {
  const c = ctx.course;
  return present([...real(l, 'fill_gap'), ...real(l, 'spot_error'), ...chunksOf(l).slice(0, 2).map((i) => bank(c, l, i)), ...real(l, 'conversation'), ...chunksOf(l).slice(-1).map((i) => tapHear(c, l, i)), ...real(l, 'dictation')]);
}

const TEST_TYPES: Exercise['type'][] = ['listen', 'fill_gap', 'word_bank', 'spot_error', 'dictation'];
function test(ls: Lesson[], n: number, rng: Rng): Exercise[] {
  const picks = shuffled(ls, rng);
  const out: Exercise[] = [];
  for (let k = 0; out.length < n && k < n * 4; k++) {
    const l = picks[k % picks.length];
    const e = shuffled(real(l, TEST_TYPES[k % TEST_TYPES.length]), rng)[0];
    if (e && !out.some((o) => o.id === e.id)) out.push(from(l, e));
  }
  return out;
}
const lessonsOf = (units: Unit[], c: PathCourse) => units.flatMap((u) => u.lessons).map((id) => c.lessonById.get(id)).filter((x): x is Lesson => !!x);

/** Control al final de un subnivel: 20 preguntas de todas sus unidades. */
export const buildControl = (s: Section, ctx: SessionCtx, rng: Rng = Math.random) => test(lessonsOf(s.units, ctx.course), 20, rng);
/** Prueba para saltar directo a una unidad: 12 preguntas de lo que se salta. */
export function buildJump(unitId: string, fromUnitId: string | null, ctx: SessionCtx, rng: Rng = Math.random) {
  const us = ctx.course.units;
  const to = us.findIndex((u) => u.id === unitId);
  const start = Math.max(0, us.findIndex((u) => u.id === fromUnitId));
  return test(lessonsOf(us.slice(Math.min(start, to - 1), to), ctx.course), 12, rng);
}

// ---------- práctica ----------
/** Repaso mixto de lo que toca hoy. */
export function buildReview(ctx: SessionCtx, n = 10): Exercise[] {
  const c = ctx.course;
  return (ctx.review ?? []).slice(0, n).flatMap((it, k) => {
    const l = c.lessonById.get(it.lesson_id);
    if (!l) return [];
    if (it.kind === 'grammar') { const e = l.exercises.filter((x) => (x.type === 'fill_gap' || x.type === 'spot_error') && x.item_ids.includes(it.id)); return e.length ? [from(l, e[k % e.length])] : []; }
    return [from(l, it.kind === 'chunk' ? [bank(c, l, it), tapHear(c, l, it), meaning(c, l, it, 'es_en')][k % 3] : meaning(c, l, it, k % 2 ? 'es_en' : 'en_es'))];
  });
}
/** Encuentra un ejercicio por id dentro de su lección, sea escrito o armado aquí. */
export function findExercise(c: PathCourse, lessonId: string, exerciseId: string): Exercise | undefined {
  const l = c.lessonById.get(lessonId);
  if (!l) return;
  const own = l.exercises.find((e) => e.id === exerciseId);
  if (own) return from(l, own);
  for (const it of [...chunksOf(l), ...lessonWords(l)]) {
    for (const e of [meaning(c, l, it, 'en_es'), meaning(c, l, it, 'es_en'), bank(c, l, it), tapHear(c, l, it), speakEx(it)]) if (e.id === exerciseId) return from(l, e);
  }
}
export type PracticeKind = 'escucha' | 'habla' | 'palabras';
/** Práctica suelta con lo que ya se estudió. */
export function buildPractice(kind: PracticeKind, seen: Lesson[], ctx: SessionCtx, rng: Rng = Math.random): Exercise[] {
  const c = ctx.course, ls = shuffled(seen, rng);
  const pairs = ls.flatMap((l) => chunksOf(l).map((i) => [l, i] as const));
  if (kind === 'habla') return shuffled(pairs, rng).slice(0, 8).map(([l, i]) => from(l, speakEx(i)));
  if (kind === 'escucha') {
    return shuffled([
      ...ls.slice(0, 3).flatMap((l) => real(l, 'listen').map((e) => from(l, e))), ...ls.slice(0, 3).flatMap((l) => real(l, 'dictation').map((e) => from(l, e))),
      ...shuffled(pairs, rng).slice(0, 3).map(([l, i]) => from(l, tapHear(c, l, i))),
    ], rng);
  }
  const words = shuffled(ls.flatMap((l) => lessonWords(l).map((i) => [l, i] as const)), rng);
  const m1 = matchEx('practica-1', words.slice(0, 7).map(([, i]) => i)), m2 = matchEx('practica-2', words.slice(7, 14).map(([, i]) => i));
  const l0 = words[0]?.[0];
  return present([m1 && l0 && from(l0, m1), ...words.slice(14, 17).map(([l, i]) => from(l, meaning(c, l, i, 'en_es'))), ...words.slice(0, 3).map(([l, i]) => from(l, meaning(c, l, i, 'es_en'))), m2 && l0 && from(l0, m2)]);
}
