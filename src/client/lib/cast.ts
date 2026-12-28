/**
 * El personaje de la app. Este es el único lugar donde vive su dibujo; Character.svelte lo muestra y
 * styles/mascot.css lo anima con las clases happy, sad, think, talk y ride del contenedor .ch.
 * Por ahora es una marca provisional mientras llega el personaje definitivo.
 */
export const mascotSvg = () =>
  `<svg viewBox="0 0 120 120" aria-hidden="true"><g class="bd"><rect x="22" y="26" width="76" height="76" rx="20" fill="#A93705"/><rect x="22" y="20" width="76" height="76" rx="20" fill="#D9480F"/><path d="M66 32L42 62h15l-5 24 26-33H62z" fill="#FFB81C"/></g></svg>`;
