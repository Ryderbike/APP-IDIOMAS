/**
 * El personaje de la app. Este es el único lugar donde se decide qué dibujo se monta; Character.svelte lo muestra.
 * Por ahora es una marca provisional con la misma interfaz que tendrá el definitivo.
 */
/** Estado en el que se queda. */
export type Mood = 'idle' | 'ride' | 'think' | 'listen' | 'sad' | 'sleep';
/** Gesto corto: al terminar vuelve a su estado. */
export type Act = 'ok' | 'bad' | 'win' | 'hi';
export interface Mascot { mood(m: Mood): void; play(a: Act): void; talk(on: boolean): void; destroy(): void }

const SVG = `<svg viewBox="0 0 120 120" aria-hidden="true"><g class="bd"><rect x="22" y="26" width="76" height="76" rx="20" fill="#A93705"/><rect x="22" y="20" width="76" height="76" rx="20" fill="#D9480F"/><path d="M66 32L42 62h15l-5 24 26-33H62z" fill="#FFB81C"/></g></svg>`;

/** Monta el dibujo dentro de `el`. `crop: 'bust'` muestra solo la cara, para tamaños chicos. */
export function mountMascot(el: HTMLElement, opt: { mood: Mood; crop?: 'bust' }): Mascot {
  el.innerHTML = SVG;
  let timer = 0;
  const m: Mascot = {
    mood: (x) => { el.dataset.mood = x; },
    talk: (on) => { el.toggleAttribute('data-talk', on); },
    play(a) {
      clearTimeout(timer);
      delete el.dataset.act;
      void el.offsetWidth; // reinicia la animación si se repite el gesto
      el.dataset.act = a;
      timer = window.setTimeout(() => delete el.dataset.act, 1_700);
    },
    destroy() { clearTimeout(timer); el.innerHTML = ''; },
  };
  m.mood(opt.mood);
  return m;
}

/** Personajes en pantalla, para pedirles un gesto desde su elemento. */
export const onScreen = new WeakMap<Element, Mascot>();
export const act = (el: Element | null | undefined, a: Act) => { if (el) onScreen.get(el)?.play(a); };
