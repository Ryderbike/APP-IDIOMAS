import { AiError, correct, status } from '../gemini';
import type { Ctx } from '../env';
import { json, oneOf, readJson, str } from '../http';
import type { Router } from '../router';

const strList = (v: unknown, max: number) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, max).map((x) => x.slice(0, 300)) : [];

export function aiRoutes(r: Router) {
  /** Corrige una frase libre. A Gemini solo va la frase y el ejercicio: nada de nombre, correo ni historial. */
  r.on('POST', '/api/ai/correct', async (c: Ctx) => {
    const body = await readJson(c.req);
    const req = {
      task_es: str(body.task_es, 'la consigna', { max: 400 }),
      text: str(body.text, 'tu frase', { max: 800 }),
      expected: strList(body.expected, 5),
      must: strList(body.must, 5),
      depth: oneOf(body.depth ?? 'short', 'el tipo de revisión', ['short', 'deep'] as const),
    };
    // Limpieza ocasional del registro técnico (30 días).
    if (Math.random() < 0.05) c.waitUntil(c.env.DB.prepare('DELETE FROM ai_log WHERE at < ?').bind(Date.now() - 30 * 86_400_000).run());
    try {
      const result = await correct(c.env, req, c.waitUntil);
      return json({ result });
    } catch (e) {
      if (e instanceof AiError) return json({ error: e.code }, e.code === 'ai_off' ? 503 : 502);
      throw e;
    }
  });

  r.on('GET', '/api/ai/status', async (c: Ctx) => json(await status(c.env)));
}
