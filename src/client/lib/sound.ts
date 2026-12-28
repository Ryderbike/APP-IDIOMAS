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

// ---------- logros: gota, campanas y eco de sala ----------
let echo: { ctx: AudioContext; node: AudioNode } | null = null;
/** Eco largo y suave. La respuesta de la sala también se sintetiza, una sola vez. */
function hall(c: AudioContext): AudioNode {
  if (echo?.ctx === c) return echo.node;
  const n = Math.floor(c.sampleRate * 2.4), buf = c.createBuffer(2, n, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0, low = 0; i < n; i++) { low += ((Math.random() * 2 - 1) - low) * 0.35; d[i] = low * (1 - i / n) ** 3.2; }
  }
  const conv = c.createConvolver(), wet = c.createGain();
  conv.buffer = buf;
  wet.gain.value = 0.5;
  conv.connect(wet).connect(c.destination);
  echo = { ctx: c, node: conv };
  return conv;
}
/** Campana de cristal: los armónicos altos se apagan antes, como en una campana real. */
function bell(f: number, t0: number, g: number, d: number) {
  if (muted || !ctx) return;
  const t = ctx.currentTime + t0, room = hall(ctx);
  for (const [k, amp, len] of [[1, 1, 1], [2.004, 0.32, 0.6], [3.01, 0.12, 0.34], [5.03, 0.045, 0.16]]) {
    const o = ctx.createOscillator(), v = ctx.createGain();
    o.frequency.value = f * k;
    v.gain.setValueAtTime(0, t);
    v.gain.linearRampToValueAtTime(g * amp, t + 0.006);
    v.gain.exponentialRampToValueAtTime(0.0001, t + d * len);
    o.connect(v);
    v.connect(ctx.destination);
    v.connect(room);
    o.start(t);
    o.stop(t + d * len + 0.05);
  }
}
/** Base cálida que entra y sale despacio debajo de las campanas. */
function pad(f: number, t0: number, g: number, d: number) {
  if (muted || !ctx) return;
  const t = ctx.currentTime + t0;
  const o = ctx.createOscillator(), v = ctx.createGain();
  o.frequency.value = f;
  v.gain.setValueAtTime(0, t);
  v.gain.linearRampToValueAtTime(g, t + d * 0.3);
  v.gain.linearRampToValueAtTime(0, t + d);
  o.connect(v);
  v.connect(ctx.destination);
  v.connect(hall(ctx));
  o.start(t);
  o.stop(t + d + 0.05);
}

/** Tamaño del aviso de logro: escalón normal, escalón alto o logro completo. */
export type BadgeSize = 0 | 1 | 2;

export const SND = {
  /** Logro: una gota abre y las campanas suben. Cuanto más alto el escalón, más notas y más cola. */
  badge: (size: BadgeSize) => {
    tone(420, 1150, 0.13, 'sine', 0.16);
    if (size === 0) {
      [784, 1047, 1319].forEach((f, i) => bell(f, 0.1 + i * 0.1, 0.11, 1.3 + i * 0.2));
    } else if (size === 1) {
      tone(560, 1400, 0.12, 'sine', 0.09, 0.1);
      [262, 392].forEach((f) => pad(f, 0.1, 0.045, 1.9));
      [659, 784, 1047, 1175, 1568].forEach((f, i) => bell(f, 0.16 + i * 0.095, 0.095, 1.4 + i * 0.18));
    } else {
      tone(560, 1400, 0.12, 'sine', 0.09, 0.1);
      tone(700, 1700, 0.12, 'sine', 0.07, 0.19);
      [131, 262, 392, 494].forEach((f) => pad(f, 0.15, 0.04, 3));
      [523, 659, 784, 988, 1175, 1568].forEach((f, i) => bell(f, 0.28 + i * 0.1, 0.085, 1.6 + i * 0.15));
      // Acorde final, cuando la subida ya llegó arriba.
      [1047, 1319, 1568, 2093].forEach((f, i) => bell(f, 1.0 + i * 0.018, 0.06, 2.4));
    }
  },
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
