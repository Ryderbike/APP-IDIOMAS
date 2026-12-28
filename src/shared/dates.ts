/** Fechas: momentos en UTC (ISO) y días en la zona horaria del perfil como date_key (20261209). */
export const DEFAULT_TZ = 'America/Santiago';

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    } catch {
      f = new Intl.DateTimeFormat('en-CA', { timeZone: DEFAULT_TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
    }
    fmtCache.set(tz, f);
  }
  return f;
}

/** Día local "2026-12-09" de un momento. */
export function localDay(at: Date | string | number, tz = DEFAULT_TZ): string {
  const d = at instanceof Date ? at : new Date(at);
  return fmt(tz).format(d);
}

export const dayToKey = (day: string) => Number(day.replaceAll('-', ''));
export const keyToDay = (key: number) => {
  const s = String(key);
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
};
export const dateKey = (at: Date | string | number, tz = DEFAULT_TZ) => dayToKey(localDay(at, tz));

export function addDays(day: string, n: number): string {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Días entre dos fechas "YYYY-MM-DD" (b - a). */
export function diffDays(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86_400_000);
}

/** 1 = lunes … 7 = domingo. */
export function weekday(day: string): number {
  const w = new Date(day + 'T12:00:00Z').getUTCDay();
  return w === 0 ? 7 : w;
}

/** Lunes de la semana de ese día. */
export const weekStart = (day: string) => addDays(day, 1 - weekday(day));
