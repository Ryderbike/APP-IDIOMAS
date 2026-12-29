import { checkKey, deleteKey, saveKey } from '../aikey';
import { AiError, correct, status } from '../gemini';
import type { Ctx } from '../env';
import { HttpError, json, noContent, oneOf, readJson, str } from '../http';
import type { Router } from '../router';

const strList = (v: unknown, max: number) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, max).map((x) => x.slice(0, 300)) : [];

/** La clave de Gemini es una sola para toda la app: la administra el dueño. */
function ownerOnly(c: Ctx) {
  if (c.user!.role !== 'owner') throw new HttpError(403, 'Solo el dueño de la app puede cambiar la clave de la IA.');
}

export function aiRoutes(r: Router) {
  /** Corrige una frase libre. A Gemini solo va la frase y el ejercicio: nada de nombre, correo ni historial. */
  r.on('POST', '/api/ai/correct', async (c: Ctx) => {
    const body = await readJson(c.req);
    const req = {
      task_es: str(body.task_es, 'la consigna', { max: 400 }),
      text: str(body.text, 'tu frase', { max: 2000 }),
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

  r.on('GET', '/api/ai/status', async (c: Ctx) => {
    const s = await status(c.env);
    const canEdit = c.user!.role === 'owner';
    return json({ ...s, hint: canEdit ? s.hint : '', canEdit });
  });

  /** Guarda la clave de Gemini desde Perfil, después de comprobar que funciona. */
  r.on('POST', '/api/ai/key', async (c: Ctx) => {
    ownerOnly(c);
    const body = await readJson(c.req);
    const key = typeof body.key === 'string' ? body.key.trim() : '';
    if (!/^[A-Za-z0-9._-]{20,200}$/.test(key)) throw new HttpError(400, 'Esa clave no tiene el formato de una clave de Gemini. Cópiala completa desde Google AI Studio.');
    const check = await checkKey(c.env, key);
    if (check === 'bad') throw new HttpError(400, 'Google no aceptó esa clave. Revisa que esté completa y activa.');
    if (check === 'unreachable') throw new HttpError(502, 'No pude comprobar la clave con Google ahora. Intenta de nuevo en un rato.');
    await saveKey(c.env, key);
    return json({ ok: true, hint: `…${key.slice(-4)}` });
  });

  r.on('DELETE', '/api/ai/key', async (c: Ctx) => {
    ownerOnly(c);
    await deleteKey(c.env);
    return noContent();
  });
}
