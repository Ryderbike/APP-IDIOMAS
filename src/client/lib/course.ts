/** Carga el curso (content/ empaquetado en public/content/course.json). Sin conexión usa la copia del service worker. */
import { sections, type Section } from '../../shared/path';
import type { Character, Course, Item, Lesson } from '../../shared/types';

export interface LoadedCourse extends Course {
  lessonById: Map<string, Lesson>;
  itemById: Map<string, Item & { lesson_id: string }>;
  /** El único personaje: habla en todas las lecciones. */
  guide: Character;
  order: Lesson[];
  sections: Section[];
}

export async function loadCourse(): Promise<LoadedCourse> {
  const res = await fetch('/content/course.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('No se pudo cargar el curso');
  const c = (await res.json()) as Course;
  const lessonById = new Map(c.lessons.map((l) => [l.id, l]));
  const itemById = new Map(c.lessons.flatMap((l) => l.items.map((i) => [i.id, { ...i, lesson_id: l.id }] as const)));
  const order = c.units.flatMap((u) => u.lessons.map((id) => lessonById.get(id)!).filter((l) => l && l.status === 'active'));
  return { ...c, lessonById, itemById, guide: c.characters[0], order, sections: sections(c) };
}
