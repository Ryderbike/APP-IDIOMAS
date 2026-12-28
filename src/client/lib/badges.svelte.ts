/** Logros en pantalla: detecta los recién ganados, los anota y los muestra de a uno. */
import { badges, badgeValues, exerciseTypes, hasBadgeClaims, newBadges, type Badge, type BadgeId, type NewBadge } from '../../shared/badges';
import type { LoadedCourse } from './course';
import { I } from './art';
import { progress } from './progress.svelte';
import { audioLocked, isMuted, SND, type BadgeSize } from './sound';
import { nudge } from './sync.svelte';

export const BADGE_ICON: Record<BadgeId, string> = {
  racha: I.flame, semana: I.week, horas: I.clock, sesiones: I.n_practica, xp: I.volt, misiones: I.n_misiones, regreso: I.home,
  repaso: I.repeat, frases: I.words, mes: I.ink, rescate: I.shield, gramatica: I.rules,
  oido: I.ear, primera: I.waves, habla: I.mic, escritura: I.pen, charla: I.chat, seguidas: I.jump, perfecto: I.target,
  unidades: I.n_ruta, control: I.trophy, oro: I.star,
};

export interface Pop { id: number; label: string; title: string; text: string; volts: number; size: BadgeSize; badge: Badge }

/** Con más de esta cantidad a la vez, un solo aviso las resume. */
const MAX_IN_A_ROW = 3;
const STAY: Record<BadgeSize, number> = { 0: 5_000, 1: 5_500, 2: 7_000 };
const sizeOf = (b: Badge): BadgeSize => (b.tier === b.tiers && b.tiers > 1 ? 2 : b.tier >= 3 ? 1 : 0);

class Medals {
  /** Hay un ejercicio en curso: los avisos esperan. */
  quiet = $state(false);
  pop = $state.raw<Pop | null>(null);
  course = $state.raw<LoadedCourse | null>(null);
  private typeOf = $derived(this.course ? exerciseTypes(this.course) : null);
  list = $derived.by<Badge[]>(() => {
    const c = this.course, typeOf = this.typeOf;
    if (!c || !typeOf) return [];
    const claimed = progress.wallet.claimed;
    return badges(badgeValues({
      answers: progress.answers, sessions: progress.sessions, cards: progress.cards, weeks: progress.weeks, lessons: progress.lessons,
      bestStreak: progress.streak.best, totalXp: progress.totalXp, claimed, tz: progress.tz,
      kindOf: (id) => c.itemById.get(id)?.kind, typeOf, sections: c.sections,
    }), claimed);
  });
  fresh = $derived(newBadges(this.list, progress.wallet.claimed));

  private queue: Pop[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private n = 0;
  /** Premios ya pedidos: se anotan de a uno y cada anotación vuelve a revisar los logros. */
  private asked = new Set<string>();

  /** Anota los logros nuevos (una vez entre aparatos) y pone sus avisos en la cola. */
  award(all: NewBadge[]) {
    const fresh = all.filter((f) => f.claims.some((c) => !this.asked.has(c.id)));
    if (!fresh.length) return;
    const firstTime = !hasBadgeClaims(progress.wallet.claimed);
    const claims = fresh.flatMap((f) => f.claims);
    for (const c of claims) this.asked.add(c.id);
    void (async () => { for (const c of claims) await progress.claim(c.id, c.volts); nudge(); })();
    if (fresh.length > MAX_IN_A_ROW) {
      const top = fresh.reduce((a, b) => (b.badge.tier > a.badge.tier ? b : a)).badge;
      this.queue.push({
        id: ++this.n, label: 'Logros', title: firstTime ? `Ya tenías ${fresh.length} logros ganados` : `${fresh.length} logros de una vez`,
        text: firstTime ? 'Son por todo lo que has estudiado hasta hoy.' : 'Míralos en Progreso.', volts: fresh.reduce((v, f) => v + f.volts, 0), size: 2, badge: top,
      });
    } else for (const { badge, volts } of fresh) {
      const size = sizeOf(badge);
      this.queue.push({
        id: ++this.n, label: size === 2 ? 'Logro completo' : badge.tier > 1 ? `Logro, escalón ${badge.tier} de ${badge.tiers}` : 'Logro nuevo',
        title: badge.title, text: badge.steps[badge.tier - 1].won, volts, size, badge,
      });
    }
    if (!this.pop && !this.timer) this.wait(900);
  }

  private wait(ms: number, since = Date.now()) {
    this.timer = setTimeout(() => {
      this.timer = null;
      if (!this.queue.length) return;
      const waited = Date.now() - since;
      // Espera a que la app esté a la vista, a que Peralta termine de hablar y al primer toque (iOS no suena antes).
      const busy = document.hidden || this.quiet
        || (waited < 8_000 && !!document.querySelector('.ch.talk'))
        || (waited < 12_000 && !isMuted() && audioLocked());
      if (busy) return this.wait(300, since);
      this.show();
    }, ms);
  }

  private show() {
    const p = this.queue.shift()!;
    this.pop = p;
    SND.badge(p.size);
    this.timer = setTimeout(() => this.close(), STAY[p.size]);
  }

  /** Lo cierra el tiempo, un toque o deslizar hacia arriba. Sigue con el próximo. */
  close() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.pop = null;
    if (this.queue.length) this.wait(500);
  }
}

export const medals = new Medals();
