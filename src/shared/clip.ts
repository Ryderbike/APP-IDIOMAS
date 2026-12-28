/** Nombre del archivo de voz de una frase: lo usan la app y el script que genera los audios. */
export const clipText = (text: string) => text.trim().replace(/^[“"]+|[”"]+$/g, '').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();

/** Huella corta y estable de la frase (cyrb53). El punto final no cuenta: la app muestra algunas frases sin él. */
export function clipId(text: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const ch of clipText(text).replace(/[.!?…]+$/, '')) {
    const c = ch.codePointAt(0)!;
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16).padStart(14, '0');
}

/** En qué momento (0 a 1) empieza cada palabra: las largas y las que cierran frase ocupan más. */
export function wordStarts(text: string): number[] {
  const w = text.split(' ').map((x) => 2 + x.length + (/[.!?…]["”']?$/.test(x) ? 7 : /[,;:]$/.test(x) ? 3 : 0));
  const total = w.reduce((s, x) => s + x, 0) || 1;
  let p = 0;
  return w.map((x) => { const at = p / total; p += x; return at; });
}
