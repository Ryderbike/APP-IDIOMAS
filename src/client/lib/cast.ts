/** El personaje de la app. Este es el único lugar donde se decide qué dibujo se monta; Character.svelte lo muestra. */
import { mountRider, type Act, type Mood } from './rider';

export type { Act, Mood };
export interface Mascot { mood(m: Mood): void; play(a: Act): void; talk(on: boolean): void; destroy(): void }

/** Monta a Peralta dentro de `el`. `crop: 'bust'` muestra solo la cara, para tamaños chicos. */
export const mountMascot = (el: HTMLElement, opt: { mood: Mood; crop?: 'bust' }): Mascot => mountRider(el, { ...opt, follow: true });

/** Personajes en pantalla, para pedirles un gesto desde su elemento. */
export const onScreen = new WeakMap<Element, Mascot>();
export const act = (el: Element | null | undefined, a: Act) => { if (el) onScreen.get(el)?.play(a); };
