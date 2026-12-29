import { sessionOwner } from './auth';
import { refreshAnalysis } from './catalog';
import type { Ctx, Env } from './env';
import { HttpError, json } from './http';
import { Router } from './router';
import { accountRoutes } from './routes/account';
import { aiRoutes } from './routes/ai';
import { syncRoutes } from './routes/sync';
import { ensureSchema } from './schema';

const router = new Router();
accountRoutes(router);
syncRoutes(router);
aiRoutes(router);

const SAFE = new Set(['GET', 'HEAD']);

/**
 * Defensa contra pedidos de otros sitios (CSRF): además de la cookie SameSite=Strict,
 * todo cambio exige el encabezado propio X-Puente y que el origen sea esta misma app.
 */
function checkOrigin(req: Request, url: URL) {
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') throw new HttpError(403, 'Origen no permitido');
  if (SAFE.has(req.method)) return;
  if (req.headers.get('x-puente') !== '1') throw new HttpError(403, 'Origen no permitido');
  if (req.headers.get('origin') !== url.origin) throw new HttpError(403, 'Origen no permitido');
}

export async function handleApi(req: Request, env: Env, waitUntil: Ctx['waitUntil']): Promise<Response> {
  const url = new URL(req.url);
  try {
    checkOrigin(req, url);
    const { route, params } = router.match(req.method, url.pathname);
    await ensureSchema(env.DB);
    const session = await sessionOwner(env, req);
    if (route.auth && !session) throw new HttpError(401, 'Inicia sesión');
    if (session) waitUntil(refreshAnalysis(env, url.origin));
    const res = await route.handler({ req, env, url, params, user: session?.owner ?? null, waitUntil });
    if (session?.renew && !res.headers.has('set-cookie')) {
      const out = new Response(res.body, res);
      out.headers.append('set-cookie', session.renew);
      return out;
    }
    return res;
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error('Error inesperado', req.method, url.pathname, e);
    return json({ error: 'Algo falló en el servidor. Intenta de nuevo.' }, 500);
  }
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return handleApi(req, env, (p) => ctx.waitUntil(p));
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;
