/**
 * Clave de Gemini puesta desde la app (Perfil). Se guarda en D1 y nunca vuelve al navegador:
 * la app solo ve si hay clave y sus últimos 4 caracteres. Si no hay clave en la app,
 * se usa el secreto GEMINI_API_KEY de Cloudflare, si existe.
 */
import type { Env } from './env';

export type KeySource = 'app' | 'cloudflare' | null;

export async function getKey(env: Env): Promise<{ key: string; source: KeySource }> {
  const row = await env.DB.prepare("SELECT value FROM app_secret WHERE name = 'gemini_key'").first<{ value: string }>();
  if (row?.value) return { key: row.value, source: 'app' };
  if (env.GEMINI_API_KEY) return { key: env.GEMINI_API_KEY, source: 'cloudflare' };
  return { key: '', source: null };
}

export async function saveKey(env: Env, key: string) {
  await env.DB.prepare(
    "INSERT INTO app_secret (name, value, updated_at) VALUES ('gemini_key', ?, ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
  ).bind(key, Date.now()).run();
}

export const deleteKey = (env: Env) => env.DB.prepare("DELETE FROM app_secret WHERE name = 'gemini_key'").run();

/** Prueba la clave pidiendo la lista de modelos (no gasta cuota de generación). */
export async function checkKey(env: Env, key: string): Promise<'ok' | 'bad' | 'unreachable'> {
  const base = env.GEMINI_BASE || 'https://generativelanguage.googleapis.com/v1beta';
  try {
    const res = await fetch(`${base}/models?pageSize=1`, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(8_000) });
    if (res.ok) return 'ok';
    if (res.status === 400 || res.status === 401 || res.status === 403) return 'bad';
    return 'unreachable';
  } catch {
    return 'unreachable';
  }
}
