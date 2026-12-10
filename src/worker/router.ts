import type { Ctx } from './env';
import { HttpError } from './http';

export type Handler = (c: Ctx) => Promise<Response> | Response;
interface Route { method: string; parts: string[]; handler: Handler; auth: boolean }

export class Router {
  private routes: Route[] = [];

  /** Ruta que exige sesión (todas, salvo que se use `open`). */
  on(method: string, path: string, handler: Handler) {
    this.routes.push({ method, parts: path.split('/').filter(Boolean), handler, auth: true });
    return this;
  }
  /** Ruta pública (entrar, configuración inicial). */
  open(method: string, path: string, handler: Handler) {
    this.routes.push({ method, parts: path.split('/').filter(Boolean), handler, auth: false });
    return this;
  }

  match(method: string, pathname: string) {
    const segs = pathname.split('/').filter(Boolean);
    let pathMatched = false;
    for (const r of this.routes) {
      if (r.parts.length !== segs.length) continue;
      const params: Record<string, string> = {};
      let ok = true;
      for (let i = 0; i < segs.length; i++) {
        const p = r.parts[i];
        if (p.startsWith(':')) {
          // Solo segmentos simples: evita rutas raras y valores enormes.
          if (!/^[A-Za-z0-9_-]{1,64}$/.test(segs[i])) { ok = false; break; }
          params[p.slice(1)] = segs[i];
        } else if (p !== segs[i]) { ok = false; break; }
      }
      if (!ok) continue;
      pathMatched = true;
      if (r.method === method) return { route: r, params };
    }
    if (pathMatched) throw new HttpError(405, 'Método no permitido');
    throw new HttpError(404, 'No encontrado');
  }
}
