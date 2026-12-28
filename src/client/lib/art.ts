/** Íconos propios, macizos y de trazo grueso. Los personajes están en cast.ts. */
const s = (d: string, w = 2.4) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const f = (d: string) => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${d}</svg>`;

export const I = {
  flame: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.5 1.5c.6 4.2 6.5 6.3 6.5 12.7a7 7 0 0 1-14 0c0-3.1 1.6-5.3 3.3-6.7.2 1.7.9 2.7 1.9 3.2-.3-3.4.4-6.7 2.3-9.2z" fill="var(--flame)"/><path d="M12 21a3.7 3.7 0 0 1-3.7-3.7c0-2.3 2-3.3 3.2-5.3 1.7 1.7 4.2 2.9 4.2 5.3A3.7 3.7 0 0 1 12 21z" fill="var(--volt-hi)"/></svg>',
  volt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 1.5 3.5 13.7a.8.8 0 0 0 .6 1.3h5.7l-1.6 7.2c-.2.8.8 1.3 1.3.7L20.3 10.5a.8.8 0 0 0-.6-1.3h-6l1.5-7c.2-.8-.7-1.3-1.2-.7z" fill="var(--volt)"/></svg>',
  xp: f('<path d="M12 1.8 14.9 8l6.7.8-5 4.6 1.3 6.7L12 16.8l-5.9 3.3 1.3-6.7-5-4.6L9.1 8z"/>'),
  star: f('<path d="M12 1.8 14.9 8l6.7.8-5 4.6 1.3 6.7L12 16.8l-5.9 3.3 1.3-6.7-5-4.6L9.1 8z"/>'),
  heart: f('<path d="M12 21C5 16 2 12.5 2 8.4A5.3 5.3 0 0 1 12 6a5.3 5.3 0 0 1 10 2.4C22 12.5 19 16 12 21z"/>'),
  play: s('<path d="M4 9v6h3.5L13 19.5v-15L7.5 9z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19.3 5.7a9 9 0 0 1 0 12.6"/>'),
  mute: s('<path d="M4 9v6h3.5L13 19.5v-15L7.5 9z" fill="currentColor"/><path d="m17 9.5 5 5m0-5-5 5"/>'),
  slow: s('<path d="M3 16a7.5 7.5 0 0 1 15 0zM18 13.5h1.5a2 2 0 0 0 0-4H18.7M6.5 16 5.5 19M14.5 16l1 3" fill="none"/>'),
  eye: s('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/>'),
  close: s('<path d="M5 5l14 14M19 5 5 19"/>', 3),
  check: s('<path d="m4.5 12.5 5 5 10-11"/>', 4),
  cross: s('<path d="M6 6l12 12M18 6 6 18"/>', 4),
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 11V8a4.5 4.5 0 0 1 9 0v3" fill="none" stroke="currentColor" stroke-width="2.6"/><rect x="4.5" y="10.5" width="15" height="10.5" rx="3" fill="currentColor"/></svg>',
  arrow: s('<path d="M4 12h15M13 6l6 6-6 6"/>', 3),
  back: s('<path d="M20 12H5M11 6l-6 6 6 6"/>', 3),
  book: f('<path d="M11 5.5C9 4 6 3.5 2.5 3.7A1 1 0 0 0 1.5 4.7v13a1 1 0 0 0 1 1c3.5-.1 6.3.4 8.5 1.9zM13 5.5c2-1.5 5-2 8.5-1.8a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1c-3.5-.1-6.3.4-8.5 1.9z"/>'),
  flask: f('<path d="M8 1.8h8a1.2 1.2 0 0 1 0 2.4h-.6V9l5.7 9.3A2.6 2.6 0 0 1 18.9 22H5.1a2.6 2.6 0 0 1-2.2-3.7L8.6 9V4.2H8a1.2 1.2 0 0 1 0-2.4zM8 14.5h8L13.5 10V4.2h-3V10z" fill-rule="evenodd"/>'),
  blocks: f('<rect x="2" y="4" width="9" height="7" rx="2"/><rect x="13" y="4" width="9" height="7" rx="2"/><rect x="6" y="13" width="12" height="7" rx="2"/>'),
  chat: f('<path d="M4 3h16a2.5 2.5 0 0 1 2.5 2.5v9A2.5 2.5 0 0 1 20 17h-7l-5.3 4.5c-.6.5-1.5.1-1.5-.7V17H4a2.5 2.5 0 0 1-2.5-2.5v-9A2.5 2.5 0 0 1 4 3z"/>'),
  search: s('<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5.5 5.5"/>', 3.4),
  pen: f('<path d="M3 21.5c-.5 0-.8-.4-.7-.9l1-4.6a2 2 0 0 1 .5-1L15.5 3.3a2.5 2.5 0 0 1 3.6 0l1.6 1.6a2.5 2.5 0 0 1 0 3.6L9 20.2a2 2 0 0 1-1 .5l-4.6 1z"/>'),
  trophy: f('<path d="M6 2h12v2h3.5a1 1 0 0 1 1 1c0 4-2 6.5-5.2 7A6.5 6.5 0 0 1 13.5 15v3H17a1 1 0 0 1 1 1v3H6v-3a1 1 0 0 1 1-1h3.5v-3a6.5 6.5 0 0 1-3.8-3C3.5 11.5 1.5 9 1.5 5a1 1 0 0 1 1-1H6zm0 4H3.8c.2 1.8.9 3 2.3 3.6zm12 0v3.6c1.4-.6 2.1-1.8 2.3-3.6z" fill-rule="evenodd"/>'),
  shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5 3.5 4.7v6.6c0 5.3 3.4 9.2 8.5 11.2 5.1-2 8.5-5.9 8.5-11.2V4.7z" fill="#3A7BE0"/><path d="M12 1.5v21c5.1-2 8.5-5.9 8.5-11.2V4.7z" fill="#2A62BD"/><path d="M13 6 8.5 12.5h3L10.7 18l5-7h-3.2z" fill="#fff"/></svg>',
  double: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="1.5" y="4" width="21" height="16" rx="5" fill="#0B7F74"/><text x="12" y="16.5" text-anchor="middle" font-size="11.5" font-weight="800" fill="#fff" font-family="Archivo Variable, sans-serif">2×</text></svg>',
  mic: s('<rect x="8.5" y="2.5" width="7" height="12" rx="3.5" fill="currentColor"/><path d="M5 11.5a7 7 0 0 0 14 0M12 18.5v3"/>'),
  ear: s('<path d="M6 9.5a6 6 0 0 1 12 0c0 4-4 4.8-4 8.3a3.2 3.2 0 0 1-6 1.4M9.5 9.5a2.5 2.5 0 0 1 5 0c0 1.7-2 2-2 4"/>'),
  target: s('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>'),
  repeat: s('<path d="M4 11a8 8 0 0 1 14-4.5L20.5 9M20.5 3.5V9H15M20 13a8 8 0 0 1-14 4.5L3.5 15M3.5 20.5V15H9"/>', 2.8),
  words: s('<path d="M3 18 7.5 6 12 18M4.7 14h5.6"/><path d="M20.5 11v7"/><circle cx="17.5" cy="14.5" r="3.2"/>', 2.8),
  jump: s('<path d="m4 6 7 6-7 6zM13 6l7 6-7 6z" fill="currentColor"/>', 2),
  sky: s('<path d="m12 2.5 2.3 5.8 6.2.4-4.8 4 1.6 6L12 15.3l-5.3 3.4 1.6-6-4.8-4 6.2-.4z"/>'),
  cloud: s('<path d="M7 18.5h10.5a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.4 9.9 4.4 4.4 0 0 0 7 18.5z"/>'),
  cloudOff: s('<path d="M7 18.5h10.5a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.4 9.9 4.4 4.4 0 0 0 7 18.5zM3.5 3.5l17 17"/>'),
  // Logros
  clock: s('<circle cx="12" cy="12" r="9"/><path d="M12 6.8V12l3.6 2.4"/>', 2.8),
  week: f('<path d="M7 1.8a1.3 1.3 0 0 1 1.3 1.3V4h7.4v-.9a1.3 1.3 0 0 1 2.6 0V4H19a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h.7v-.9A1.3 1.3 0 0 1 7 1.8zM4.6 10v8.7c0 .4.3.7.7.7h13.4c.4 0 .7-.3.7-.7V10zm12.3 1.6a1.2 1.2 0 0 1 .1 1.7l-4.8 5a1.2 1.2 0 0 1-1.8 0l-2.4-2.6a1.2 1.2 0 1 1 1.8-1.6l1.5 1.6 3.9-4a1.2 1.2 0 0 1 1.7-.1z" fill-rule="evenodd"/>'),
  home: s('<path d="M8.5 4.5 4 9l4.5 4.5M4.5 9H14a5.5 5.5 0 0 1 0 11H8"/>', 3),
  rules: s('<path d="M3.5 6.5 5 8l3-3.5M3.5 17 5 18.5 8 15M12 6.5h8.5M12 17h8.5"/>', 2.8),
  ink: f('<path d="M12 1.5c4 5 7.5 8.7 7.5 13.2a7.5 7.5 0 0 1-15 0C4.5 10.2 8 6.5 12 1.5zM8 13.8a1.2 1.2 0 0 0-1.2 1.2 5 5 0 0 0 4.200 4.6 1.2 1.2 0 1 0 .4-2.4A2.6 2.6 0 0 1 9.2 15 1.2 1.2 0 0 0 8 13.8z" fill-rule="evenodd"/>'),
  waves: s('<path d="M4 10v4M8 6.5v11M12 3v18M16 7.5v9M20 10.5v3"/>', 3),
  // Navegación
  n_ruta: f('<path d="M6.5 14.5a4 4 0 1 0 0 7.5H16a4.7 4.7 0 0 0 0-9.4H8.5a2 2 0 0 1 0-4h6.3a3.8 3.8 0 1 0 0-3H8.5a5 5 0 0 0 0 10H16a1.7 1.7 0 0 1 0 3.4h-5.7a4 4 0 0 0-3.8-4.5z"/>'),
  n_practica: f('<path d="M2 9.5A1.5 1.5 0 0 1 3.5 8H4V6.5A1.5 1.5 0 0 1 5.5 5h1A1.5 1.5 0 0 1 8 6.5v4h8v-4A1.5 1.5 0 0 1 17.5 5h1A1.5 1.5 0 0 1 20 6.5V8h.5A1.5 1.5 0 0 1 22 9.5v5a1.5 1.5 0 0 1-1.5 1.5H20v1.5a1.5 1.5 0 0 1-1.5 1.5h-1a1.5 1.5 0 0 1-1.5-1.5v-4H8v4A1.5 1.5 0 0 1 6.5 19h-1A1.5 1.5 0 0 1 4 17.5V16h-.5A1.5 1.5 0 0 1 2 14.5z"/>'),
  n_misiones: f('<path d="M5 2a1.3 1.3 0 0 1 1.3 1.3V4c5-2.5 7.5 2 13.3 0a1 1 0 0 1 1.4 1v9a1.3 1.3 0 0 1-.9 1.2c-6 2-8.3-2.2-13.8-.2v5.7a1.3 1.3 0 0 1-2.6 0V3.3A1.3 1.3 0 0 1 5 2z"/>'),
  n_tienda: f('<path d="M4.5 3h15a1 1 0 0 1 1 .8l1.4 5.4a3.2 3.2 0 0 1-1.4 3.3V20a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 20v-7.5a3.2 3.2 0 0 1-1.4-3.3l1.4-5.4a1 1 0 0 1 1-.8zM9 14.5v4.5h6v-4.5z" fill-rule="evenodd"/>'),
  n_progreso: f('<rect x="2.5" y="12" width="5" height="9.5" rx="1.7"/><rect x="9.5" y="2.5" width="5" height="19" rx="1.7"/><rect x="16.5" y="7.5" width="5" height="14" rx="1.7"/>'),
  n_perfil: f('<circle cx="12" cy="7.5" r="5"/><path d="M12 14c5.3 0 8.7 2.7 9.4 6.8a1 1 0 0 1-1 1.2H3.6a1 1 0 0 1-1-1.2C3.3 16.7 6.7 14 12 14z"/>'),
} as const;

/** Cofre: cerrado, listo para abrir o vacío. */
export const chestSVG = (state: 'locked' | 'ready' | 'open') => {
  const [a, b, c] = state === 'ready' ? ['#FFB81F', '#E08E00', '#7A4A12'] : state === 'open' ? ['#C9A25A', '#A8843F', '#6F5526'] : ['var(--node)', 'var(--node-edge)', 'var(--node-ink)'];
  const lid = state === 'open' ? '<path d="M12 22 18 6a5 5 0 0 1 4.7-3h18.6A5 5 0 0 1 46 6l6 16z" fill="' + b + '"/><path d="M13 22h38v6H13z" fill="#3B2C12"/>' : `<path d="M10 27v-7A11 11 0 0 1 21 9h22a11 11 0 0 1 11 11v7z" fill="${a}"/>`;
  return `<svg viewBox="0 0 64 56" aria-hidden="true">${lid}<path d="M8 27h48v20a5 5 0 0 1-5 5H13a5 5 0 0 1-5-5z" fill="${state === 'open' ? a : b}"/><path d="M8 27h48v5H8z" fill="${c}" opacity=".35"/><rect x="25" y="22" width="14" height="17" rx="4" fill="${c}"/><path d="M33.5 25 28.5 31.5h3l-1 4.5 5-6.5h-3z" fill="${a}"/></svg>`;
};
