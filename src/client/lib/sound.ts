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
  drop: () => tone(1200, 600, 0.12, 'sine', 0.08),
};
