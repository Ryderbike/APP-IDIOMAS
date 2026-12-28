import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { finishHearing, hear, stopHearing, WAIT, type Heard } from '../src/client/lib/hear';

/** Reconocimiento de mentira: cada prueba decide qué avisa y qué se calla. */
class Fake {
  static last: Fake;
  static made = 0;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  onspeechstart: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();
  constructor() { Fake.last = this; Fake.made++; }
  say(t: string) { this.onresult?.({ results: [Object.assign([{ transcript: t }], { isFinal: false })] }); }
}
let utter: { onend: (() => void) | null };

beforeEach(() => {
  vi.useFakeTimers();
  Fake.made = 0;
  vi.stubGlobal('window', { webkitSpeechRecognition: Fake, speechSynthesis: {} });
  vi.stubGlobal('SpeechSynthesisUtterance', class { onend = null; });
  vi.stubGlobal('speechSynthesis', { speak: (u: typeof utter) => { utter = u; } });
});
afterEach(() => { stopHearing(); vi.useRealTimers(); vi.unstubAllGlobals(); });

/** Resultado de la escucha, o null si sigue abierta. */
function listen(cue?: string) {
  const box: { out: Heard | null; partial: string } = { out: null, partial: '' };
  void hear('en-US', (t) => (box.partial = t), { cue }).then((r) => (box.out = r));
  return box;
}

describe('escuchar', () => {
  it('si el navegador nunca contesta, termina y suelta el micrófono', async () => {
    const b = listen();
    await vi.advanceTimersByTimeAsync(WAIT.deaf - 1);
    expect(b.out).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(b.out).toEqual({ error: 'deaf' });
    expect(Fake.last.abort).toHaveBeenCalled();
  });

  it('si entendió palabras pero no avisa el fin, se queda con ellas', async () => {
    const b = listen();
    Fake.last.say('welcome to the workshop');
    expect(b.partial).toBe('welcome to the workshop');
    await vi.advanceTimersByTimeAsync(WAIT.afterWords);
    expect(b.out).toEqual({ text: 'welcome to the workshop' });
  });

  it('no corta a quien sigue hablando, pero tampoco pasa del máximo', async () => {
    const b = listen();
    for (let t = 0; t < WAIT.total - 2_000; t += 2_000) { Fake.last.say('still talking'); await vi.advanceTimersByTimeAsync(2_000); expect(b.out).toBeNull(); }
    Fake.last.say('still talking');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(b.out).toEqual({ text: 'still talking' });
  });

  it('fin normal del navegador, con texto y sin texto', async () => {
    const a = listen();
    Fake.last.say('hello');
    Fake.last.onend?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(a.out).toEqual({ text: 'hello' });
    const b = listen();
    Fake.last.onerror?.({ error: 'no-speech' });
    Fake.last.onend?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(b.out).toEqual({ error: 'silence' });
  });

  it('un error sin fin también termina, y distingue permiso de dictado apagado', async () => {
    const a = listen();
    Fake.last.onerror?.({ error: 'not-allowed' });
    await vi.advanceTimersByTimeAsync(WAIT.stop);
    expect(a.out).toEqual({ error: 'denied' });
    const b = listen();
    Fake.last.onerror?.({ error: 'service-not-allowed' });
    await vi.advanceTimersByTimeAsync(WAIT.stop);
    expect(b.out).toEqual({ error: 'blocked' });
  });

  it('al tocar para terminar responde aunque el navegador no conteste', async () => {
    const a = listen();
    finishHearing();
    expect(Fake.last.stop).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(WAIT.stop);
    expect(a.out).toEqual({ error: 'stopped' });
    const b = listen();
    finishHearing();
    Fake.last.say('good morning');
    await vi.advanceTimersByTimeAsync(WAIT.stop);
    expect(b.out).toEqual({ text: 'good morning' });
  });

  it('con señal hablada, abre el micrófono al terminar la señal o si la señal no avisa', async () => {
    listen('Your turn.');
    expect(Fake.made).toBe(0);
    utter.onend?.();
    expect(Fake.made).toBe(1);
    listen('Your turn.');
    await vi.advanceTimersByTimeAsync(WAIT.cue);
    expect(Fake.made).toBe(2);
  });

  it('si se sale durante la señal, el micrófono no se abre', async () => {
    const b = listen('Your turn.');
    stopHearing();
    utter.onend?.();
    await vi.advanceTimersByTimeAsync(WAIT.cue);
    expect(Fake.made).toBe(0);
    expect(b.out).toEqual({ error: 'stopped' });
  });

  // Va al final: deja anotado que la señal no sirve en este aparato.
  it('si no dejan abrir después de la señal, el intento siguiente abre directo', async () => {
    const a = listen('Your turn.');
    utter.onend?.();
    Fake.last.onerror?.({ error: 'not-allowed' });
    Fake.last.onend?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(a.out).toEqual({ error: 'failed' });
    listen('Your turn.');
    expect(Fake.made).toBe(2);
    expect(Fake.last.start).toHaveBeenCalled();
  });
});
