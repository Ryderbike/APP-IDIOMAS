/** Audios de los personajes (public/audio). Si una frase no tiene audio, voice.ts usa la voz del navegador. */
import { clipId } from '../../shared/clip';

let index: Promise<Record<string, Set<string>>> | null = null;
const urls = new Map<string, Promise<string | null>>();
const MAX = 60;

function loadIndex() {
  index ??= fetch('/audio/index.json')
    .then((r) => (r.ok && (r.headers.get('content-type') ?? '').includes('json') ? r.json() : {}))
    .then((j: Record<string, string[]>) => Object.fromEntries(Object.entries(j).map(([c, ids]) => [c, new Set(ids)])))
    .catch(() => { index = null; return {}; });
  return index;
}

/** Dirección local del audio de esa frase, o null si no existe o no se pudo bajar. */
export async function clipUrl(who: string, text: string): Promise<string | null> {
  const id = clipId(text);
  if (!(await loadIndex())[who]?.has(id)) return null;
  const path = `/audio/${who}/${id}.mp3`;
  let hit = urls.get(path);
  if (!hit) {
    hit = fetch(path)
      .then(async (r) => (r.ok && (r.headers.get('content-type') ?? '').startsWith('audio') ? URL.createObjectURL(await r.blob()) : null))
      .catch(() => null)
      .then((u) => { if (!u) urls.delete(path); return u; });
    urls.set(path, hit);
    if (urls.size > MAX) {
      const [old, u] = urls.entries().next().value!;
      urls.delete(old);
      void u.then((x) => x && URL.revokeObjectURL(x));
    }
  }
  return hit;
}
