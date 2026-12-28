/** Carga el curso (content/ empaquetado en public/content/course.json). Sin conexión usa la copia del service worker. */
import { lessonWords, sections, type Section } from '../../shared/path';
import type { Character, CharacterId, Course, Item, Lesson } from '../../shared/types';

export interface LoadedCourse extends Course {
  lessonById: Map<string, Lesson>;
  itemById: Map<string, Item & { lesson_id: string }>;
  cast: Record<CharacterId, Character>;
  order: Lesson[];
  sections: Section[];
}

export async function loadCourse(): Promise<LoadedCourse> {
  const res = await fetch('/content/course.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('No se pudo cargar el curso');
  const c = (await res.json()) as Course;
  const lessonById = new Map(c.lessons.map((l) => [l.id, l]));
  const itemById = new Map(c.lessons.flatMap((l) => [...l.items, ...lessonWords(l)].map((i) => [i.id, { ...i, lesson_id: l.id }] as const)));
  const cast = Object.fromEntries(c.characters.map((ch) => [ch.id, ch])) as Record<CharacterId, Character>;
  const order = c.units.flatMap((u) => u.lessons.map((id) => lessonById.get(id)!).filter((l) => l && l.status === 'active'));
  return { ...c, lessonById, itemById, cast, order, sections: sections(c) };
}
