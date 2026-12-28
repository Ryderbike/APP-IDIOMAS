import { describe, expect, it } from 'vitest';
import { clipId, clipText, wordStarts } from '../src/shared/clip';

describe('audios de los personajes', () => {
  it('la misma frase da el mismo archivo con comillas o apóstrofos distintos', () => {
    expect(clipId('“I’m Lía.”')).toBe(clipId("I'm Lía."));
    expect(clipId("I'm Lía.")).not.toBe(clipId("I'm Lia."));
    expect(clipId('What do you do?')).toBe(clipId('What do you do'));
    expect(clipId('Hi')).toMatch(/^[0-9a-f]{14}$/);
    expect(clipText('  a   b ')).toBe('a b');
  });
  it('las palabras empiezan en orden, dentro del audio', () => {
    const s = wordStarts('Welcome to my truck, amigo! First lesson is free.');
    expect(s[0]).toBe(0);
    expect(s).toHaveLength(9);
    for (let i = 1; i < s.length; i++) expect(s[i]).toBeGreaterThan(s[i - 1]);
    expect(s.at(-1)!).toBeLessThan(1);
  });
});
