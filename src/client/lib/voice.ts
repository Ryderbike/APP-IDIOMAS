/**
 * Voces de los personajes con la voz del navegador (v1). Cada personaje tiene su velocidad y tono.
 * El texto aparece palabra por palabra al ritmo de la voz; si el navegador no avisa por qué palabra va,
 * un reloj calcula el ritmo. Más adelante se cambiará por audio generado en tu PC (R2).
 */
import type { Character } from '../../shared/types';
import { isMuted } from './sound';

let voices: SpeechSynthesisVoice[] = [];
const loadVoices = () => { try { voices = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang)); } catch { voices = []; } };
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  loadVoices();
  speechSynthesis.onvoiceschanged = loadVoices;
}

const voiceFor = (lang: string) =>
  voices.find((v) => v.lang.replace('_', '-') === lang) ?? voices.find((v) => /en-US/i.test(v.lang)) ?? voices[0];

export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

let token = 0;
let speedFactor = 1;
let slow = false;
export const setSpeed = (f: number) => (speedFactor = f);
export const setSlow = (s: boolean) => (slow = s);
export const isSlow = () => slow;
const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Pinta el texto como palabras animables; las del glosario quedan subrayadas. */
export function wordsHTML(text: string, glossary?: Record<string, string>) {
  const keys = Object.keys(glossary ?? {});
  const low = text.toLowerCase();
  return text.split(' ').map((w) => {
    const c = w.toLowerCase().replace(/[^a-z']/g, '');
    const k = keys.find((k) => k.split(' ').includes(c) && low.includes(k));
    return `<span class="w${k ? ' g' : ''}"${k ? ` data-k="${esc(k)}"` : ''}>${esc(w)}</span>`;
  }).join(' ');
}

export function stopVoice() {
  token++;
  try { speechSynthesis.cancel(); } catch { /* nada */ }
}

export interface SpeakOpts { face?: Element | null; glossary?: Record<string, string>; silent?: boolean }

/** Habla y anima el texto. Resuelve con ok=false si la voz falló (el texto queda visible igual). */
export function speak(el: HTMLElement | null, text: string, who: Character | undefined, opt: SpeakOpts = {}): Promise<{ ok: boolean }> {
  const my = ++token;
  if (el) el.innerHTML = wordsHTML(text, opt.glossary);
  const ws = el ? [...el.querySelectorAll<HTMLElement>('.w')] : [];
  const face = opt.face ?? null;
  return new Promise((resolve) => {
    let n = 0, timer: ReturnType<typeof setInterval> | null = null, fin = false;
    const show = (k: number) => {
      for (; n <= k && n < ws.length; n++) ws[n].classList.add('on');
      ws.forEach((w, i) => w.classList.toggle('now', i === k));
    };
    const end = (ok: boolean) => {
      if (fin) return;
      fin = true;
      if (timer) clearInterval(timer);
      show(ws.length - 1);
      ws.forEach((w) => w.classList.remove('now'));
      face?.classList.remove('talk');
      resolve({ ok });
    };
    if (opt.silent || isMuted() || !canSpeak()) {
      if (reduced()) { show(ws.length - 1); end(!opt.silent && !isMuted() ? canSpeak() : true); return; }
      let k = 0;
      if (!opt.silent) face?.classList.add('talk');
      timer = setInterval(() => { show(k++); if (k > ws.length) end(opt.silent || isMuted() ? true : canSpeak()); }, opt.silent ? 70 : 230);
      return;
    }
    try { speechSynthesis.cancel(); } catch { /* nada */ }
    const v = who?.voice ?? { rate: 1, pitch: 1, lang: 'en-US' };
    const u = new SpeechSynthesisUtterance(text);
    const vv = voiceFor(v.lang);
    if (vv) u.voice = vv;
    u.lang = vv?.lang ?? 'en-US';
    u.rate = v.rate * speedFactor * (slow ? 0.68 : 1);
    u.pitch = v.pitch;
    const starts: number[] = [];
    let p = 0;
    for (const w of text.split(' ')) { starts.push(p); p += w.length + 1; }
    let gotBoundary = false, k = 0;
    const per = 60_000 / (165 * u.rate);
    timer = setInterval(() => { if (!gotBoundary && my === token) show(k++); }, per);
    u.onboundary = (e) => {
      if (my !== token || (e.name && e.name !== 'word')) return;
      gotBoundary = true;
      const i = starts.findIndex((s, j) => e.charIndex >= s && (j === starts.length - 1 || e.charIndex < starts[j + 1]));
      if (i >= 0) show(i);
    };
    u.onstart = () => face?.classList.add('talk');
    u.onend = () => end(true);
    u.onerror = (e) => end(e.error === 'interrupted' || e.error === 'canceled');
    // Algunos navegadores nunca disparan onend: se cierra solo.
    setTimeout(() => { if (!fin && !speechSynthesis.speaking) end(my !== token); }, per * ws.length + 4000);
    try { face?.classList.add('talk'); speechSynthesis.speak(u); } catch { end(false); }
  });
}

/** Animación corta de reacción (salta, se hace la muerta…). */
export function react(el: Element | null | undefined, cls: 'happy' | 'sad') {
  if (!el) return;
  el.classList.remove('happy', 'sad');
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), 1700);
}
