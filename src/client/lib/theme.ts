/** Tema claro u oscuro. "auto" sigue al aparato. Se recuerda en localStorage para no parpadear al abrir. */
const dark = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-color-scheme: dark)') : null;
let mode = 'auto';

export function applyTheme(m: string) {
  mode = m;
  const on = m === 'dark' || (m !== 'light' && !!dark?.matches);
  document.documentElement.dataset.theme = on ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', on ? '#10161E' : '#F2F5F8');
  try { localStorage.setItem('tema', m); } catch { /* sin permiso: da igual */ }
}
export function bootTheme() {
  let m = 'auto';
  try { m = localStorage.getItem('tema') ?? 'auto'; } catch { /* nada */ }
  applyTheme(m);
}
dark?.addEventListener('change', () => applyTheme(mode));
