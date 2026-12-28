/**
 * Escuchar lo que dices, con el reconocimiento de voz del navegador (Chrome, Edge, Safari). Donde no existe,
 * los ejercicios de hablar no aparecen. El navegador puede mandar el audio a su propio servicio; la app no lo guarda.
 */
import { norm } from '../../shared/text';

interface Rec {
  lang: string; interimResults: boolean; maxAlternatives: number; start(): void; stop(): void; abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
}
type W = Window & { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
const Ctor = typeof window === 'undefined' ? undefined : (window as W).SpeechRecognition ?? (window as W).webkitSpeechRecognition;
export const canHear = () => !!Ctor;

let active: Rec | null = null;
export const stopHearing = () => { active?.abort(); active = null; };

export type Heard = { text: string } | { error: 'denied' | 'silence' | 'failed' };

/** Escucha una frase. onPartial recibe lo que va entendiendo. */
export function hear(lang: string, onPartial: (t: string) => void): Promise<Heard> {
  stopHearing();
  return new Promise((resolve) => {
    if (!Ctor) return resolve({ error: 'failed' });
    const r = new Ctor();
    active = r;
    let text = '', error: 'denied' | 'silence' | 'failed' | '' = '';
    r.lang = lang;
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.onresult = (e) => {
      text = Array.from({ length: e.results.length }, (_, i) => e.results[i][0].transcript).join(' ');
      onPartial(text);
    };
    r.onerror = (e) => { error = e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'denied' : e.error === 'no-speech' ? 'silence' : 'failed'; };
    r.onend = () => { if (active === r) active = null; resolve(text ? { text } : { error: error || 'silence' }); };
    try { r.start(); } catch { resolve({ error: 'failed' }); }
  });
}

/** Qué palabras de la frase se entendieron, en orden de la frase. */
export function wordHits(said: string, expected: string): boolean[] {
  const got = new Map<string, number>();
  for (const w of norm(said).split(' ')) got.set(w, (got.get(w) ?? 0) + 1);
  return expected.split(' ').map((raw) => norm(raw).split(' ').every((w) => {
    const n = got.get(w) ?? 0;
    if (!w) return true;
    if (!n) return false;
    got.set(w, n - 1);
    return true;
  }));
}
export const speakScore = (hits: boolean[]) => (hits.length ? hits.filter(Boolean).length / hits.length : 0);
/** Con esto se da por buena. El reconocimiento se equivoca con nombres y palabras cortas, así que no pide perfección. */
export const SPEAK_PASS = 0.7;
