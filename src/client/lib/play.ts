/** Prepara cada tipo de sesión: qué ejercicios lleva, con qué reglas y cómo se guarda. */
import {
  buildControl, buildGold, buildJump, buildPractice, buildReview, buildSession, CONTROL_PASS, controlKey, findExercise, goldKey, jumpKey, JUMP_PASS,
  LIVES, pathNodes, reviewQueue, SESSION_NAMES, SESSIONS, sessionKey, type PracticeKind, type SessionCtx,
} from '../../shared/path';
import type { CharacterId, Exercise, StudySession } from '../../shared/types';
import type { LoadedCourse } from './course';
import { canHear } from './hear';
import { progress } from './progress.svelte';

export type Play =
  | { kind: 'nodo'; lessonId: string; n: number } | { kind: 'oro'; lessonId: string } | { kind: 'control'; sectionId: string }
  | { kind: 'salto'; unitId: string } | { kind: 'repaso' } | { kind: 'errores' } | { kind: 'practica'; what: PracticeKind };

export interface Prepared {
  title: string; sub: string; exercises: Exercise[]; character: CharacterId;
  /** Cómo queda guardada la sesión. */
  save: { kind: StudySession['kind']; lesson_id: string };
  /** Lección a la que pertenecen los ejercicios sin lesson_id propio. */
  lessonId: string;
  /** Sin correcciones hasta el final; aprueba con este porcentaje. */
  exam: number | null;
  lives: number | null;
  bonus: number;
  /** Termina el nivel. */
  last?: boolean;
}

let quietUntil = { hear: 0, speak: 0 };
/** "Ahora no puedo": quita esos ejercicios durante 15 minutos. */
export const pause = (what: 'hear' | 'speak') => (quietUntil = { ...quietUntil, [what]: Date.now() + 15 * 60_000 });
export const HEAR_TYPES: Exercise['type'][] = ['listen', 'tap_hear', 'dictation'];

/** Ejercicios cuya última respuesta fue un error, del más reciente al más antiguo. */
export function mistakes(course: LoadedCourse, max = 40): Exercise[] {
  const last = new Map<string, { ok: boolean; at: string; lesson: string }>();
  for (const a of progress.answers) {
    if (a.exercise_id === 'review') continue;
    const cur = last.get(a.exercise_id);
    if (!cur || a.answered_at >= cur.at) last.set(a.exercise_id, { ok: a.is_correct === 1, at: a.answered_at, lesson: a.lesson_id });
  }
  const out: Exercise[] = [];
  for (const [id, r] of [...last].filter(([, r]) => !r.ok).sort((a, b) => (a[1].at < b[1].at ? 1 : -1))) {
    const e = findExercise(course, r.lesson, id);
    if (e && e.type !== 'story' && e.type !== 'write' && e.type !== 'match') out.push(e);
    if (out.length >= max) break;
  }
  return out;
}
/** Lecciones con al menos una sesión hecha o empezada. */
export const seenLessons = (course: LoadedCourse) => {
  const ids = new Set(progress.answers.map((a) => a.lesson_id));
  return course.order.filter((l) => ids.has(l.id));
};
export const dueItems = (course: LoadedCourse) => reviewQueue(progress.cards.values(), course.itemById, progress.today);

export function prepare(p: Play, course: LoadedCourse): Prepared {
  const ctx: SessionCtx = { course, review: dueItems(course) };
  const base = { exam: null, lives: null, bonus: 5, lessonId: '', character: 'chispa' as CharacterId };
  const out = ((): Prepared => {
    switch (p.kind) {
      case 'nodo': {
        const l = course.lessonById.get(p.lessonId)!;
        return {
          ...base, title: l.title_es, sub: SESSION_NAMES[p.n - 1], exercises: buildSession(l, p.n, ctx), character: l.character, lessonId: l.id, bonus: 10,
          save: { kind: 'lesson', lesson_id: sessionKey(l.id, p.n) }, last: p.n === SESSIONS,
        };
      }
      case 'oro': {
        const l = course.lessonById.get(p.lessonId)!;
        return { ...base, title: l.title_es, sub: 'Reto dorado', exercises: buildGold(l, ctx), character: l.character, lessonId: l.id, lives: LIVES, bonus: 30, save: { kind: 'lesson', lesson_id: goldKey(l.id) } };
      }
      case 'control': {
        const s = course.sections.find((x) => x.id === p.sectionId)!;
        return { ...base, title: course.controls?.find((c) => c.section_id === s.id)?.title_es ?? `Control ${s.code}`, sub: s.title_es, exercises: buildControl(s, ctx), character: 'tuerca', exam: CONTROL_PASS, bonus: 40, save: { kind: 'lesson', lesson_id: controlKey(s.id) } };
      }
      case 'salto': {
        const nodes = pathNodes(course.sections, progress.lessons);
        const cur = [...nodes.values()].find((x) => x.state === 'current');
        const u = course.units.find((x) => x.id === p.unitId)!;
        return {
          ...base, title: u.title_es, sub: 'Prueba para saltar', exercises: buildJump(u.id, course.lessonById.get(cur?.lessonId ?? '')?.unit_id ?? null, ctx),
          exam: JUMP_PASS, bonus: 20, save: { kind: 'lesson', lesson_id: jumpKey(u.id) },
        };
      }
      case 'repaso': return { ...base, title: 'Repaso de hoy', sub: 'Repaso', exercises: buildReview(ctx, 12), save: { kind: 'review', lesson_id: '' } };
      case 'errores': return { ...base, title: 'Tus errores', sub: 'Práctica', exercises: mistakes(course, 10), save: { kind: 'practice', lesson_id: '' } };
      case 'practica':
        return {
          ...base, title: { escucha: 'Oído', habla: 'Pronunciación', palabras: 'Vocabulario' }[p.what], sub: 'Práctica', character: ({ escucha: 'kiko', habla: 'pastor', palabras: 'lia' } as const)[p.what],
          exercises: buildPractice(p.what, seenLessons(course), ctx), save: { kind: 'practice', lesson_id: '' },
        };
    }
  })();
  const now = Date.now();
  const noSpeak = !canHear() || progress.settings.speaking === '0' || quietUntil.speak > now;
  const noHear = quietUntil.hear > now;
  out.exercises = out.exercises.filter((e) => !(noSpeak && e.type === 'speak') && !(noHear && HEAR_TYPES.includes(e.type)));
  return out;
}
