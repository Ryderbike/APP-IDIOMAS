/**
 * Sonidos sintetizados en el momento (Web Audio, sin archivos): limpios, de agua y celestiales.
 * Los mismos de la maqueta. iOS exige desbloquear el audio con un toque.
 */
let ctx: AudioContext | null = null;
let muted = false;
export const setMuted = (m: boolean) => (muted = m);
export const isMuted = () => muted;

/** true si el navegador aún no deja sonar (hace falta un toque). */
export const audioLocked = () => !ctx || ctx.state !== 'running';

export function unlockAudio() {
  try {
    ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state !== 'running') void ctx.resume();
  } catch { ctx = null; }
}

if (typeof document !== 'undefined') {
  for (const ev of ['touchend', 'click', 'keydown'] as const) document.addEventListener(ev, unlockAudio, { capture: true, passive: true });
}

function tone(f1: number, f2: number, d: number, type: OscillatorType = 'sine', g = 0.18, t0 = 0) {
  if (muted) return;
  unlockAudio();
  if (!ctx) return;
  const t = ctx.currentTime + t0;
  const o = ctx.createOscillator(), v = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f1, t);
  o.frequency.exponentialRampToValueAtTime(f2, t + d * 0.8);
  v.gain.setValueAtTime(0, t);
  v.gain.linearRampToValueAtTime(g, t + 0.012);
  v.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(v).connect(ctx.destination);
  o.start(t);
  o.stop(t + d + 0.05);
}

export const SND = {
  /** Gota al tocar. */
  tap: () => tone(520, 880, 0.09, 'sine', 0.12),
  /** Campanita de agua al acertar. */
  ok: () => { tone(880, 1320, 0.16, 'sine', 0.16); tone(1320, 1980, 0.22, 'sine', 0.12, 0.09); tone(2637, 2637, 0.6, 'triangle', 0.04, 0.18); },
  /** Tono suave al fallar. */
  bad: () => { tone(260, 190, 0.28, 'sine', 0.16); tone(196, 150, 0.3, 'triangle', 0.06, 0.05); },
  /** Arpegio celestial con el sello. */
  done: () => [523, 659, 784, 1047, 1319].forEach((f, i) => { tone(f, f * 1.002, 1.2, 'sine', 0.1, i * 0.11); tone(f * 2, f * 2, 1.4, 'triangle', 0.025, i * 0.11 + 0.05); }),
  /** Racha de aciertos: la campanita sube de tono con cada uno. */
  combo: (n: number) => { const f = 880 * 2 ** (Math.min(n, 12) / 12); tone(f, f * 1.5, 0.16, 'sine', 0.15); tone(f * 1.5, f * 2, 0.3, 'sine', 0.09, 0.08); tone(f * 3, f * 3, 0.7, 'triangle', 0.03, 0.16); },
  /** Pareja encontrada. */
  pair: () => { tone(660, 990, 0.12, 'sine', 0.13); tone(1980, 1980, 0.35, 'triangle', 0.025, 0.06); },
  /** Cofre o misión cobrada: gotas que suben y un brillo largo. */
  chest: () => { [392, 523, 659, 784].forEach((f, i) => tone(f, f * 1.5, 0.14, 'sine', 0.13, i * 0.07)); [1568, 2093, 2637].forEach((f, i) => tone(f, f * 1.003, 1.5, 'triangle', 0.03, 0.3 + i * 0.09)); },
  /** Racha encendida. */
  streak: () => [440, 554, 659, 880, 1109].forEach((f, i) => { tone(f, f * 1.004, 1.1, 'sine', 0.1, i * 0.09); tone(f * 3, f * 3, 0.9, 'triangle', 0.015, i * 0.09 + 0.04); }),
  drop: () => tone(1200, 600, 0.12, 'sine', 0.08),
};
