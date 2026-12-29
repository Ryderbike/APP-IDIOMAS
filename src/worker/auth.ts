/**
 * Acceso con un código de seguridad por persona (adaptado de App pololos).
 * El código se guarda solo como hash PBKDF2; cada aparato recibe su propia sesión en una cookie
 * HttpOnly + Secure + SameSite=Strict, guardada en la base solo como hash.
 */
import { fromB64, toB64 } from '../shared/b64';
import { ulid } from '../shared/ids';
import type { Env, Owner } from './env';
import { HttpError } from './http';

/** Prefijo __Host-: el navegador exige Secure, Path=/ y sin Domain. */
export const COOKIE = '__Host-puente';
export const SESSION_DAYS = 365;
const SESSION_MS = SESSION_DAYS * 86_400_000;
/** Se renueva cuando le quedan menos de 300 días: una escritura cada ~2 meses por aparato. */
const RENEW_BELOW_MS = 300 * 86_400_000;
export const CODE_ITERATIONS = 100_000; // máximo que permite Cloudflare Workers
export const CODE_MIN = 8;
export const CODE_MAX = 64;
export const WINDOW_MS = 15 * 60_000;
/** Intentos fallidos permitidos cada 15 minutos: por IP y en total (cambiar de IP no da más oportunidades). */
export const LIMITS = { ip: 5, all: 20 } as const;

const enc = new TextEncoder();

export const randomB64 = (bytes = 32) => toB64(crypto.getRandomValues(new Uint8Array(bytes)));
export const sha256 = async (text: string) => toB64(await crypto.subtle.digest('SHA-256', enc.encode(text)));

export async function hashCode(code: string, saltB64: string, iterations = CODE_ITERATIONS) {
  const base = await crypto.subtle.importKey('raw', enc.encode(code.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(saltB64), iterations }, base, 256);
  return toB64(bits);
}

/** Comparación en tiempo constante. */
export async function safeEqual(a: string, b: string) {
  const [ha, hb] = await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', enc.encode(s))));
  const x = new Uint8Array(ha), y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export function validateCode(code: unknown): string {
  if (typeof code !== 'string' || code.length < CODE_MIN || code.length > CODE_MAX) {
    throw new HttpError(400, `El código debe tener entre ${CODE_MIN} y ${CODE_MAX} caracteres`);
  }
  if (/^(.)\1+$/.test(code) || /^(0123456789|1234567890|12345678|87654321|password|contraseña)/i.test(code)) {
    throw new HttpError(400, 'Ese código es muy fácil de adivinar. Prueba con otro.');
  }
  return code;
}

// ---------- Sesiones ----------

export function readCookie(req: Request, name = COOKIE): string | null {
  const header = req.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim() || null;
  }
  return null;
}

const cookieHeader = (value: string, maxAge: number) => `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
export const clearCookie = () => cookieHeader('', 0);

export async function createSession(env: Env, userId: string, deviceId: string, deviceName: string) {
  const token = randomB64(32).replace(/[+/=]/g, (c) => ({ '+': '-', '/': '_', '=': '' })[c]!);
  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO sessions (id, token_hash, user_id, device_id, device_name, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(ulid(), await sha256(token), userId, deviceId, deviceName, now, now, now + SESSION_MS).run();
  return cookieHeader(token, SESSION_MS / 1000);
}

/** Devuelve la sesión y, si conviene renovarla, el nuevo Set-Cookie. */
export async function sessionOwner(env: Env, req: Request): Promise<{ owner: Owner; token: string; renew?: string } | null> {
  const token = readCookie(req);
  if (!token || token.length > 100 || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
  const hash = await sha256(token);
  const row = await env.DB.prepare('SELECT s.id, s.user_id, s.device_id, s.expires_at, a.role FROM sessions s JOIN account a ON a.user_id = s.user_id WHERE s.token_hash = ?')
    .bind(hash).first<{ id: string; user_id: string; device_id: string; expires_at: number; role: Owner['role'] }>();
  if (!row) return null;
  const now = Date.now();
  if (row.expires_at <= now) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(hash).run();
    return null;
  }
  const owner: Owner = { user_id: row.user_id, device_id: row.device_id, session_id: row.id, role: row.role };
  if (row.expires_at - now < RENEW_BELOW_MS) {
    await env.DB.prepare('UPDATE sessions SET expires_at = ?, last_seen_at = ? WHERE token_hash = ?').bind(now + SESSION_MS, now, hash).run();
    return { owner, token, renew: cookieHeader(token, SESSION_MS / 1000) };
  }
  return { owner, token };
}

export async function destroySession(env: Env, token: string) {
  await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
}

// ---------- Límite de intentos ----------

/**
 * Reserva un intento antes de revisar el código. Como queda anotado primero, ni pedidos en paralelo
 * superan el límite. Devuelve los ids anotados para borrarlos si el intento resulta correcto.
 */
export async function reserveAttempt(env: Env, keys: { key: string; max: number }[]): Promise<number[]> {
  const now = Date.now();
  const since = now - WINDOW_MS;
  const inserted = await env.DB.batch<{ id: number }>(
    keys.map((k) => env.DB.prepare('INSERT INTO attempts (key, at) VALUES (?, ?) RETURNING rowid AS id').bind(k.key, now)),
  );
  const ids = inserted.map((r) => r.results[0].id);
  const counts = await env.DB.batch<{ n: number }>(
    keys.map((k) => env.DB.prepare('SELECT COUNT(*) AS n FROM attempts WHERE key = ? AND at > ?').bind(k.key, since)),
  );
  if (counts.some((r, i) => (r.results[0]?.n ?? 0) > keys[i].max)) {
    await releaseAttempt(env, ids);
    throw new HttpError(429, 'Demasiados intentos. Espera 15 minutos y vuelve a probar.');
  }
  return ids;
}

export async function releaseAttempt(env: Env, ids: number[]) {
  if (ids.length) await env.DB.prepare(`DELETE FROM attempts WHERE rowid IN (${ids.map(() => '?').join(',')})`).bind(...ids).run();
}

export const clientIp = (req: Request) => req.headers.get('cf-connecting-ip') || 'local';
