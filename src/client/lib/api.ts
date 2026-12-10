/** Cliente de la API (adaptado de App pololos). Todas las rutas son del mismo origen y usan la cookie de sesión. */
export class ApiError extends Error {
  /** status 0 = sin conexión o sin respuesta a tiempo. */
  constructor(public status: number, message: string, public code = '') { super(message); }
}

async function request<T>(method: string, path: string, body?: unknown, timeoutMs = 12_000): Promise<T> {
  const headers: Record<string, string> = { 'x-puente': '1' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(path, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    const timeout = (e as Error)?.name === 'TimeoutError';
    throw new ApiError(0, timeout ? 'timeout' : 'offline', timeout ? 'timeout' : 'offline');
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = (data as { error?: string }).error || 'Algo falló. Intenta de nuevo.';
    if (res.status === 401 && path !== '/api/login') window.dispatchEvent(new CustomEvent('puente:signed-out'));
    // Los errores de la IA llegan como un código corto (ai_off, quota_short…).
    throw new ApiError(res.status, err, /^[a-z_]+$/.test(err) ? err : '');
  }
  return data as T;
}

export const api = {
  get: <T>(path: string, timeoutMs?: number) => request<T>('GET', path, undefined, timeoutMs),
  post: <T>(path: string, body: unknown = {}, timeoutMs?: number) => request<T>('POST', path, body, timeoutMs),
  del: <T>(path: string) => request<T>('DELETE', path),
};

export interface Status { needsSetup: boolean; setupNeedsKey: boolean; signedIn: boolean; userId: string | null; deviceId: string | null; ai: boolean }
export interface Device { id: string; device_id: string; device_name: string; created_at: number; last_seen_at: number; current: boolean }
