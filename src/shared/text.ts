/** Comparación de frases en inglés tolerante: sin mayúsculas, puntuación ni contracciones. */
const CONTRACTIONS: Record<string, string> = {
  "i'm": 'i am', "it's": 'it is', "isn't": 'is not', "aren't": 'are not', "don't": 'do not', "doesn't": 'does not',
  "didn't": 'did not', "can't": 'cannot', "won't": 'will not', "i'll": 'i will', "we'll": 'we will', "you'll": 'you will',
  "they'll": 'they will', "you're": 'you are', "i've": 'i have', "we've": 'we have', "you've": 'you have',
  "i'd": 'i would', "wouldn't": 'would not', "haven't": 'have not', "hasn't": 'has not', "hadn't": 'had not',
  "that's": 'that is', "let's": 'let us', "they're": 'they are', "we're": 'we are', "there's": 'there is',
  "what's": 'what is', "he's": 'he is', "she's": 'she is', "couldn't": 'could not', "shouldn't": 'should not',
  "wasn't": 'was not', "weren't": 'were not', wanna: 'want to', gonna: 'going to',
};

export function norm(t: string): string {
  return t
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/[^a-z0-9' ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => CONTRACTIONS[w] ?? w)
    .join(' ')
    .replace(/\bcan not\b/g, 'cannot');
}

/** Distancia de edición (Levenshtein) entre dos textos. */
export function lev(a: string, b: string): number {
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

/** ¿Coincide con alguna respuesta aceptada? Con `typos` se perdonan errores de tecleo pequeños. */
export function matches(answer: string, accepted: string[], typos = false): boolean {
  const a = norm(answer);
  if (!a) return false;
  return accepted.some((x) => {
    const b = norm(x);
    if (a === b) return true;
    return typos && lev(a, b) <= Math.max(2, Math.floor(b.length * 0.06));
  });
}

/** Palabras de la respuesta esperada que faltan en lo escrito (para el dictado). */
export function missingWords(answer: string, expected: string): string[] {
  const got = new Set(norm(answer).split(' '));
  return norm(expected).split(' ').filter((w) => w && !got.has(w));
}

/**
 * Revisión sin IA para la escritura libre: comprueba largo mínimo y las palabras obligatorias.
 * Es el respaldo cuando la IA no está disponible; no juzga gramática fina.
 */
export function offlineWriteCheck(text: string, must: string[], expected: string[]) {
  const n = norm(text);
  const words = n ? n.split(' ').length : 0;
  const missing = must.filter((m) => !n.includes(norm(m)));
  if (matches(text, expected, true)) return { ok: true, missing: [] as string[], words };
  return { ok: words >= 5 && missing.length === 0, missing, words };
}
