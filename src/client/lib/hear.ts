/**
 * Escuchar lo que dices, con el reconocimiento de voz del navegador (Chrome, Edge, Safari). Donde no existe,
 * los ejercicios de hablar no aparecen. El navegador puede mandar el audio a su propio servicio; la app no lo guarda.
 */
import { norm } from '../../shared/text';

interface Rec {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number; start(): void; stop(): void; abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null; onspeechstart: (() => void) | null;
}
type W = Window & { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
const recognizer = () => (typeof window === 'undefined' ? undefined : (window as W).SpeechRecognition ?? (window as W).webkitSpeechRecognition);
export const canHear = () => !!recognizer();
export const isIOS = () => typeof navigator !== 'undefined'
  && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

/**
 * denied: sin permiso de micrófono. blocked: el aparato tiene apagado el reconocimiento de voz.
 * silence: el navegador escuchó y avisó que no oyó nada. deaf: el navegador nunca contestó.
 * stopped: lo cortó la persona antes de que se entendiera algo.
 */
export type HearError = 'denied' | 'blocked' | 'silence' | 'deaf' | 'failed' | 'stopped';
export type Heard = { text: string } | { error: HearError };

/** Tiempos máximos, en ms. Ninguna escucha puede durar más que CUE + TOTAL. */
export const WAIT = { cue: 2_500, deaf: 8_000, afterSpeech: 6_000, afterWords: 2_500, stop: 1_000, total: 20_000 };

let active: { finish(): void; cancel(): void } | null = null;
/** Suelta el micrófono ya, sin esperar resultado (al cambiar de ejercicio o salir). */
export const stopHearing = () => active?.cancel();
/** La persona terminó de hablar: se queda con lo que se haya entendido. */
export const finishHearing = () => active?.finish();

// Si iOS no deja abrir el micrófono después de la señal hablada, los intentos que siguen lo abren directo con el toque.
let cueRefused = false;

export interface HearOpts {
  /**
   * Frase corta que dice la voz del navegador antes de abrir el micrófono. En iOS 26 y 27 el reconocimiento puede
   * quedarse mudo (sin resultado, error ni fin), y hablar antes de cada escucha lo evita: https://bugs.webkit.org/show_bug.cgi?id=321436
   */
  cue?: string;
  muted?: boolean;
  /** El micrófono ya está abierto. */
  onOpen?: () => void;
}

/** Escucha una frase. onPartial recibe lo que va entendiendo. Siempre termina, aunque el navegador no conteste. */
export function hear(lang: string, onPartial: (t: string) => void, opt: HearOpts = {}): Promise<Heard> {
  stopHearing();
  return new Promise((resolve) => {
    const Ctor = recognizer();
    if (!Ctor) return resolve({ error: 'failed' });
    let r: Rec | null = null, text = '', error: HearError | '' = '', done = false;
    let timer: ReturnType<typeof setTimeout> | undefined, cap: ReturnType<typeof setTimeout> | undefined;
    const cued = !!opt.cue && !cueRefused && 'speechSynthesis' in window;

    const settle = (out: Heard) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearTimeout(cap);
      if (active === me) active = null;
      resolve(out);
    };
    const result = (none: HearError): Heard => (text ? { text } : { error: error || none });
    /** Cierra sin esperar al navegador y suelta el micrófono. */
    const force = (none: HearError) => { settle(result(none)); try { r?.abort(); } catch { /* ya estaba cerrado */ } };
    const within = (ms: number, none: HearError) => { clearTimeout(timer); timer = setTimeout(() => force(none), ms); };
    const me = {
      finish() {
        if (!r) return force('stopped');
        within(WAIT.stop, 'stopped');
        error ||= 'stopped';
        try { r.stop(); } catch { force('stopped'); }
      },
      cancel: () => force('stopped'),
    };
    active = me;

    const open = () => {
      if (done || r) return;
      clearTimeout(timer);
      try {
        const rec = r = new Ctor();
        rec.lang = lang;
        rec.interimResults = true;
        rec.continuous = false;
        rec.maxAlternatives = 1;
        rec.onspeechstart = () => { if (!done && !text && !error) within(WAIT.afterSpeech, 'deaf'); };
        rec.onresult = (e) => {
          if (done) return;
          text = Array.from({ length: e.results.length }, (_, i) => e.results[i][0].transcript).join(' ').trim();
          if (!text) return;
          onPartial(text);
          // iOS a veces entiende la frase y no avisa que terminó.
          if (!error) within(WAIT.afterWords, 'deaf');
        };
        rec.onerror = (e) => {
          if (done || error) return;
          if (e.error === 'not-allowed' && cued) { cueRefused = true; error = 'failed'; }
          else error = e.error === 'not-allowed' ? 'denied' : e.error === 'service-not-allowed' ? 'blocked' : e.error === 'no-speech' ? 'silence' : 'failed';
          within(WAIT.stop, error);
        };
        rec.onend = () => settle(result('silence'));
        within(WAIT.deaf, 'deaf');
        cap = setTimeout(() => force('deaf'), WAIT.total);
        rec.start();
      } catch { return force('failed'); }
      opt.onOpen?.();
    };

    if (!cued) return open();
    const u = new SpeechSynthesisUtterance(opt.cue);
    u.lang = lang;
    if (opt.muted) u.volume = 0;
    u.onend = u.onerror = open;
    timer = setTimeout(open, WAIT.cue);
    try { speechSynthesis.speak(u); } catch { open(); }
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
