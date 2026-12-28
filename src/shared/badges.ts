/**
 * Logros. Se calculan desde lo que ya se guarda (respuestas y sesiones). Al ganar un escalón se anota un "premio"
 * con id "logro-<id>-<escalón>": da voltios una sola vez entre aparatos y hace que un logro ganado no se pierda
 * aunque después baje el dato (por ejemplo, si olvidas una frase).
 */
import { localDay, diffDays } from './dates';
import { SESSIONS, controlKey, goldKey, sessionsDone, type Section } from './path';
import type { LessonRow, SrsCard, WeekRow } from './stats';
import type { Course, Exercise, FactAnswer, Item, StudySession } from './types';

export type BadgeGroup = 'constancia' | 'memoria' | 'habilidades' | 'ruta';
export const BADGE_GROUPS: [BadgeGroup, string][] = [
  ['constancia', 'Constancia'], ['memoria', 'Memoria'], ['habilidades', 'Habilidades'], ['ruta', 'Tu ruta'],
];

const many = (n: number, one: string, more: string) => `${n.toLocaleString('es-CL')} ${n === 1 ? one : more}`;

interface Def {
  id: string; group: BadgeGroup; title: string; steps: number[];
  /** Qué hay que hacer. */
  goal: (n: number) => string;
  /** Lo que dice el aviso en cada escalón: qué significa haberlo logrado. */
  won: string[];
}

const DEFS = [
  // ---------- constancia ----------
  { id: 'racha', group: 'constancia', title: 'Corriente continua', steps: [3, 7, 14, 30, 100, 365], goal: (n) => `Llega a ${n} días de racha`,
    won: ['Tres días seguidos. Lo difícil era partir.', 'Una semana entera sin fallar.', 'Dos semanas. Ya tienes un hábito.', 'Un mes completo, día tras día.', 'Cien días seguidos. Muy poca gente llega aquí.', 'Un año entero estudiando todos los días.'] },
  { id: 'semana', group: 'constancia', title: 'Semana sólida', steps: [1, 4, 12, 26, 52], goal: (n) => `Cumple tu meta 5 días en ${n === 1 ? 'una misma semana' : `${n} semanas`}`,
    won: ['Cinco días con la meta cumplida en una semana.', 'Cuatro semanas sólidas. Así es como se avanza.', 'Doce semanas buenas. Se tiene que notar al leer.', 'Medio año de semanas bien trabajadas.', 'Cincuenta y dos semanas sólidas.'] },
  { id: 'horas', group: 'constancia', title: 'Kilometraje', steps: [1, 5, 20, 60, 150], goal: (n) => `Practica ${many(n, 'hora', 'horas')} en total`,
    won: ['Tu primera hora de inglés ya está hecha.', 'Cinco horas de práctica real.', 'Veinte horas. Vas tomando velocidad.', 'Sesenta horas de inglés encima.', 'Ciento cincuenta horas. Eso es oficio.'] },
  { id: 'sesiones', group: 'constancia', title: 'Constancia pura', steps: [5, 25, 100, 250, 480], goal: (n) => `Termina ${n} sesiones`,
    won: ['Cinco sesiones terminadas. Buen arranque.', 'Veinticinco sesiones en el cuerpo.', 'Cien sesiones terminadas.', 'Doscientas cincuenta sesiones. Imparable.', 'Cuatrocientas ochenta sesiones. Es casi toda la ruta.'] },
  { id: 'xp', group: 'constancia', title: 'Alto voltaje', steps: [250, 1000, 3000, 10000, 25000], goal: (n) => `Junta ${many(n, 'XP', 'XP')}`,
    won: ['Tus primeros 250 XP.', 'Mil XP, todos ganados respondiendo.', 'Tres mil XP. El motor está caliente.', 'Diez mil XP acumulados.', 'Veinticinco mil XP. Alto voltaje de verdad.'] },
  { id: 'misiones', group: 'constancia', title: 'Misión cumplida', steps: [5, 30, 100, 300], goal: (n) => `Cobra ${n} misiones`,
    won: ['Cinco misiones cobradas.', 'Treinta misiones cumplidas.', 'Cien misiones. No se te escapa una.', 'Trescientas misiones cumplidas.'] },
  { id: 'regreso', group: 'constancia', title: 'De vuelta al triciclo', steps: [1], goal: () => 'Vuelve a estudiar después de 3 días o más de pausa',
    won: ['Paraste unos días y volviste. Eso vale más que no parar nunca.'] },
  // ---------- memoria ----------
  { id: 'repaso', group: 'memoria', title: 'Contra el olvido', steps: [1, 10, 30, 80, 200], goal: (n) => `Termina ${many(n, 'repaso', 'repasos')}`,
    won: ['Primer repaso. Es lo que más ayuda a recordar.', 'Diez repasos hechos a tiempo.', 'Treinta repasos. Tu memoria lo agradece.', 'Ochenta repasos terminados.', 'Doscientos repasos. Aquí no se olvida nada.'] },
  { id: 'frases', group: 'memoria', title: 'Memoria de largo plazo', steps: [10, 50, 150, 400, 900], goal: (n) => `Fija ${n} frases o palabras`,
    won: ['Diez frases y palabras ya están firmes.', 'Cincuenta firmes. Ya puedes usarlas sin pensar.', 'Ciento cincuenta firmes en tu memoria.', 'Cuatrocientas firmes. Con eso se conversa.', 'Novecientas firmes. Es casi todo el curso.'] },
  { id: 'mes', group: 'memoria', title: 'Tinta permanente', steps: [5, 40, 150, 400], goal: (n) => `Ten ${n} frases o palabras que solo repasas una vez al mes`,
    won: ['Cinco ya aguantan un mes sin repaso.', 'Cuarenta que recuerdas de un mes a otro.', 'Ciento cincuenta grabadas a largo plazo.', 'Cuatrocientas grabadas. Ya son tuyas.'] },
  { id: 'rescate', group: 'memoria', title: 'Revancha', steps: [1, 10, 40, 120], goal: (n) => `Domina ${many(n, 'cosa que antes fallaste', 'cosas que antes fallaste')}`,
    won: ['Algo que antes fallabas ahora te sale.', 'Diez errores convertidos en aciertos.', 'Cuarenta revanchas ganadas.', 'Ciento veinte errores que ya no cometes.'] },
  { id: 'gramatica', group: 'memoria', title: 'Reglas claras', steps: [5, 25, 75, 150], goal: (n) => `Fija ${n} reglas de gramática`,
    won: ['Cinco reglas que ya aplicas bien.', 'Veinticinco reglas firmes.', 'Setenta y cinco reglas. Tus frases ya suenan mejor.', 'Ciento cincuenta reglas dominadas.'] },
  // ---------- habilidades ----------
  { id: 'oido', group: 'habilidades', title: 'Oído fino', steps: [10, 60, 200, 600, 1500], goal: (n) => `Acierta ${many(n, 'ejercicio', 'ejercicios')} de escuchar`,
    won: ['Diez veces entendiste lo que oías.', 'Sesenta aciertos de oído. Ya separas las palabras.', 'Doscientos aciertos de puro oído.', 'Seiscientos. Las series te van a costar menos.', 'Mil quinientos aciertos escuchando inglés.'] },
  { id: 'primera', group: 'habilidades', title: 'A la primera', steps: [5, 40, 150, 500], goal: (n) => `Entiende ${n} audios sin repetirlos`,
    won: ['Cinco audios entendidos sin repetir.', 'Cuarenta a la primera. Como en una conversación real.', 'Ciento cincuenta audios sin pedir que repitan.', 'Quinientos a la primera.'] },
  { id: 'habla', group: 'habilidades', title: 'Sin vergüenza', steps: [1, 15, 60, 200], goal: (n) => `Di bien ${many(n, 'frase', 'frases')} en voz alta`,
    won: ['Dijiste tu primera frase y se entendió.', 'Quince frases dichas en voz alta.', 'Sesenta frases. La boca también se entrena.', 'Doscientas frases bien dichas.'] },
  { id: 'escritura', group: 'habilidades', title: 'De tu puño y letra', steps: [1, 10, 40, 120], goal: (n) => `Escribe bien ${many(n, 'texto propio', 'textos propios')}`,
    won: ['Tu primer texto propio en inglés.', 'Diez textos escritos por ti.', 'Cuarenta textos. Ya tienes tu propio estilo.', 'Ciento veinte textos escritos en inglés.'] },
  { id: 'charla', group: 'habilidades', title: 'Buena conversación', steps: [1, 15, 50, 150], goal: (n) => `Completa ${many(n, 'conversación', 'conversaciones')}`,
    won: ['Primera conversación completa en inglés.', 'Quince conversaciones llevadas hasta el final.', 'Cincuenta conversaciones. Ya sabes qué responder.', 'Ciento cincuenta conversaciones completas.'] },
  { id: 'seguidas', group: 'habilidades', title: 'Sin soltar el manubrio', steps: [10, 25, 50, 100], goal: (n) => `Acierta ${n} respuestas seguidas`,
    won: ['Diez aciertos seguidos.', 'Veinticinco seguidas sin fallar.', 'Cincuenta seguidas. Pulso de piloto.', 'Cien respuestas correctas, una tras otra.'] },
  { id: 'perfecto', group: 'habilidades', title: 'Sin margen de error', steps: [1, 10, 40, 120], goal: (n) => `Termina ${many(n, 'sesión', 'sesiones')} sin errores`,
    won: ['Una sesión completa sin un solo error.', 'Diez sesiones perfectas.', 'Cuarenta sesiones sin errores.', 'Ciento veinte sesiones perfectas.'] },
  // ---------- ruta ----------
  { id: 'unidades', group: 'ruta', title: 'Unidad completa', steps: [1, 4, 8, 12, 16], goal: (n) => `Completa ${many(n, 'unidad', 'unidades')}`,
    won: ['Tu primera unidad, de principio a fin.', 'Cuatro unidades completas.', 'Ocho unidades. Vas por la mitad de la ruta.', 'Doce unidades completas.', 'Las dieciséis unidades. Hiciste la ruta entera.'] },
  { id: 'control', group: 'ruta', title: 'Bandera a cuadros', steps: [1, 2, 3, 4], goal: (n) => `Aprueba ${many(n, 'control de tramo', 'controles de tramo')}`,
    won: ['Aprobaste tu primer control. Un tramo menos.', 'Dos tramos aprobados.', 'Tres controles aprobados. Queda uno.', 'Aprobaste los cuatro tramos, hasta B2.2.'] },
  { id: 'oro', group: 'ruta', title: 'Nivel dorado', steps: [1, 5, 20, 80, 160], goal: (n) => `Supera ${many(n, 'reto dorado', 'retos dorados')}`,
    won: ['Primer reto dorado, con solo tres vidas.', 'Cinco retos dorados superados.', 'Veinte niveles en dorado.', 'Ochenta niveles dorados.', 'Ciento sesenta niveles dorados.'] },
] as const satisfies readonly Def[];

export type BadgeId = (typeof DEFS)[number]['id'];
export type BadgeValues = Record<BadgeId, number>;
export interface Badge {
  id: BadgeId; group: BadgeGroup; title: string; text: string; have: number; need: number;
  /** Escalones ganados y cuántos hay. */
  tier: number; tiers: number; steps: { n: number; text: string; won: string }[];
}

const claimId = (id: string, tier: number) => `logro-${id}-${tier}`;
/** Voltios de cada escalón: 10, 15, 20… */
export const badgeVolts = (tier: number) => 5 + 5 * tier;

export function badges(v: BadgeValues, claimed: ReadonlySet<string> = new Set()): Badge[] {
  return (DEFS as readonly Def[]).map((d) => {
    const id = d.id as BadgeId;
    let tier = 0;
    d.steps.forEach((s, k) => { if (v[id] >= s || claimed.has(claimId(id, k + 1))) tier = k + 1; });
    const need = d.steps[Math.min(tier, d.steps.length - 1)];
    return {
      id, group: d.group, title: d.title, text: d.goal(need), have: tier === d.steps.length ? need : Math.min(v[id], need), need, tier, tiers: d.steps.length,
      steps: d.steps.map((n, k) => ({ n, text: d.goal(n), won: d.won[k] })),
    };
  });
}

export interface NewBadge { badge: Badge; /** Escalones que faltaba anotar: id del premio y voltios. */ claims: { id: string; volts: number }[]; volts: number }
/** Logros ganados que todavía no se anotan ni se avisan. Uno por logro, aunque suba varios escalones de golpe. */
export function newBadges(list: Badge[], claimed: ReadonlySet<string>): NewBadge[] {
  return list.flatMap((badge) => {
    const claims = Array.from({ length: badge.tier }, (_, k) => ({ id: claimId(badge.id, k + 1), volts: badgeVolts(k + 1) })).filter((c) => !claimed.has(c.id));
    return claims.length ? [{ badge, claims, volts: claims.reduce((n, c) => n + c.volts, 0) }] : [];
  });
}
export const hasBadgeClaims = (claimed: ReadonlySet<string>) => [...claimed].some((c) => c.startsWith('logro-'));

/** Los que están más cerca de subir de escalón, sin contar los que aún no empiezas. */
export const nearest = (list: Badge[], n = 3) =>
  list.filter((b) => b.tier < b.tiers && b.have > 0).sort((a, b) => b.have / b.need - a.have / a.need).slice(0, n);

// ---------- de dónde sale cada número ----------
/** Tipo de cada ejercicio por su id. Los que arma path.ts llevan el tipo en el prefijo. */
export function exerciseTypes(course: Pick<Course, 'lessons' | 'controls'>): (id: string) => Exercise['type'] | undefined {
  const map = new Map<string, Exercise['type']>();
  for (const l of course.lessons) for (const e of l.exercises) map.set(e.id, e.type);
  for (const c of course.controls ?? []) for (const e of c.exercises) map.set(e.id, e.type);
  return (id) => map.get(id) ?? (id.startsWith('x-hear-') ? 'tap_hear' : id.startsWith('x-dict-') ? 'dictation' : id.startsWith('x-say-') ? 'speak' : id.startsWith('x-match-') ? 'match' : undefined);
}

export interface BadgeInput {
  answers: FactAnswer[]; sessions: StudySession[]; cards: Map<string, SrsCard>; weeks: WeekRow[]; lessons: Map<string, LessonRow>;
  bestStreak: number; totalXp: number; claimed: ReadonlySet<string>; tz: string;
  kindOf: (itemId: string) => Item['kind'] | undefined; typeOf: (exerciseId: string) => Exercise['type'] | undefined; sections: Section[];
}

const PAUSE_DAYS = 3;
const FIRM = 2, MONTHLY = 4;

export function badgeValues(d: BadgeInput): BadgeValues {
  // Una respuesta puede tener varias filas (una por ítem): aquí se cuenta una vez.
  const seen = new Map<string, { a: FactAnswer; ok: boolean }>();
  const missedItems = new Set<string>(), missedSessions = new Set<string>();
  let ms = 0;
  for (const a of d.answers) {
    ms += a.ms_share;
    if (!a.is_correct) { missedItems.add(a.item_id); missedSessions.add(a.session_id); }
    const cur = seen.get(a.answer_id);
    if (cur) cur.ok &&= a.is_correct === 1; else seen.set(a.answer_id, { a, ok: a.is_correct === 1 });
  }
  let oido = 0, primera = 0, habla = 0, escritura = 0, run = 0, seguidas = 0;
  const chats = new Set<string>();
  for (const { a, ok } of [...seen.values()].sort((x, y) => (x.a.answered_at < y.a.answered_at ? -1 : x.a.answered_at > y.a.answered_at ? 1 : 0))) {
    const type = d.typeOf(a.exercise_id);
    // Las parejas guardan cinco respuestas de una vez: no cuentan para los aciertos seguidos.
    if (type !== 'match') { run = ok ? run + 1 : 0; seguidas = Math.max(seguidas, run); }
    if (type === 'conversation') chats.add(a.session_id + a.exercise_id);
    if (!ok) continue;
    if (type === 'listen' || type === 'tap_hear' || type === 'dictation') { oido++; if (!a.audio_replays) primera++; }
    else if (type === 'speak') habla++;
    else if (type === 'write') escritura++;
  }

  let frases = 0, mes = 0, gramatica = 0, rescate = 0;
  for (const c of d.cards.values()) {
    const kind = d.kindOf(c.item_id);
    if (!kind || c.step < FIRM) continue;
    if (missedItems.has(c.item_id)) rescate++;
    if (kind === 'grammar') { gramatica++; continue; }
    frases++;
    if (c.step >= MONTHLY) mes++;
  }

  const done = d.sessions.filter((s) => s.completed && s.kind !== 'review');
  const studied = [...new Set(d.answers.map((a) => localDay(a.answered_at, d.tz)))].sort();
  const passed = (key: string) => d.lessons.get(key)?.status === 'completed';
  const units = d.sections.flatMap((s) => s.units);
  return {
    racha: d.bestStreak, xp: d.totalXp, sesiones: done.length, horas: Math.floor(ms / 3_600_000),
    semana: d.weeks.filter((w) => w.days_goal_met >= 5).length,
    misiones: [...d.claimed].filter((c) => c.startsWith('mision-')).length,
    regreso: studied.some((day, k) => k > 0 && diffDays(studied[k - 1], day) > PAUSE_DAYS) ? 1 : 0,
    repaso: d.sessions.filter((s) => s.completed && s.kind === 'review').length,
    frases, mes, rescate, gramatica, oido, primera, habla, escritura, charla: chats.size, seguidas,
    perfecto: done.filter((s) => !missedSessions.has(s.session_id)).length,
    unidades: units.filter((u) => u.lessons.length > 0 && u.lessons.every((id) => sessionsDone(d.lessons, id) === SESSIONS)).length,
    control: d.sections.filter((s) => passed(controlKey(s.id))).length,
    oro: units.flatMap((u) => u.lessons).filter((id) => passed(goldKey(id))).length,
  };
}
