import { ULID_RE, ulid } from '../../shared/ids';
import {
  clearCookie, clientIp, createSession, destroySession, hashCode, LIMITS, randomB64, readCookie,
  releaseAttempt, reserveAttempt, safeEqual, validateCode,
} from '../auth';
import { getKey } from '../aikey';
import type { Ctx } from '../env';
import { HttpError, json, noContent, readJson, str } from '../http';
import type { Router } from '../router';

const DUMMY_SALT = 'AAAAAAAAAAAAAAAAAAAAAA==';

interface AccountRow { user_id: string; code_hash: string; code_salt: string }
const hasAccount = async (c: Ctx) => !!(await c.env.DB.prepare('SELECT 1 AS n FROM account LIMIT 1').first());

/** Busca de quién es un código. El salt es común a todas las cuentas, así que basta un hash. */
async function findByCode(c: Ctx, code: string) {
  const { results } = await c.env.DB.prepare('SELECT user_id, code_hash, code_salt FROM account ORDER BY created_at').all<AccountRow>();
  // Siempre se calcula un hash para que la respuesta tarde lo mismo haya o no código creado.
  const hash = await hashCode(code, results[0]?.code_salt ?? DUMMY_SALT);
  let found: AccountRow | null = null;
  for (const a of results) if (await safeEqual(hash, a.code_hash)) found = a;
  return found;
}

function device(body: Record<string, unknown>) {
  const id = typeof body.deviceId === 'string' && ULID_RE.test(body.deviceId) ? body.deviceId : ulid();
  const name = typeof body.deviceName === 'string' && body.deviceName.trim() ? str(body.deviceName, 'el nombre del aparato', { max: 60 }) : 'Aparato sin nombre';
  return { id, name };
}

export function accountRoutes(r: Router) {
  r.open('GET', '/api/status', async (c) => {
    const needsSetup = !(await hasAccount(c));
    return json({
      needsSetup,
      setupNeedsKey: needsSetup && !!c.env.SETUP_CODE,
      signedIn: !!c.user,
      userId: c.user?.user_id ?? null,
      deviceId: c.user?.device_id ?? null,
      ai: !!(await getKey(c.env)).key,
    });
  });

  /** Crea la cuenta del dueño con su código. Solo funciona mientras no exista uno. */
  r.open('POST', '/api/setup', async (c) => {
    const body = await readJson(c.req);
    if (await hasAccount(c)) throw new HttpError(409, 'El código ya está creado. Entra con él.');
    if (c.env.SETUP_CODE) {
      const reserved = await reserveAttempt(c.env, [{ key: `setup:${clientIp(c.req)}`, max: LIMITS.ip }, { key: 'setup:all', max: LIMITS.all }]);
      if (typeof body.setupKey !== 'string' || !(await safeEqual(body.setupKey, c.env.SETUP_CODE))) {
        throw new HttpError(403, 'La clave de instalación no coincide');
      }
      await releaseAttempt(c.env, reserved);
    }
    const code = validateCode(body.code);
    const dev = device(body);
    const salt = randomB64(16);
    const userId = ulid();
    const now = Date.now();
    // La condición en el INSERT evita un segundo código aunque lleguen dos pedidos a la vez.
    const res = await c.env.DB.prepare(
      `INSERT INTO account (user_id, role, code_hash, code_salt, created_at, updated_at)
       SELECT ?, 'owner', ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM account)`,
    ).bind(userId, await hashCode(code, salt), salt, now, now).run().catch(() => ({ meta: { changes: 0 } }));
    if (!res.meta.changes) throw new HttpError(409, 'El código ya está creado. Entra con él.');
    return json({ userId, deviceId: dev.id }, 201, { 'set-cookie': await createSession(c.env, userId, dev.id, dev.name) });
  });

  r.open('POST', '/api/login', async (c) => {
    const body = await readJson(c.req);
    const reserved = await reserveAttempt(c.env, [{ key: `login:${clientIp(c.req)}`, max: LIMITS.ip }, { key: 'login:all', max: LIMITS.all }]);
    const code = typeof body.code === 'string' ? body.code.slice(0, 200) : '';
    const account = await findByCode(c, code);
    if (!account) throw new HttpError(401, 'Ese no es el código. Revisa mayúsculas y espacios.');
    await releaseAttempt(c.env, reserved);
    const dev = device(body);
    return json({ userId: account.user_id, deviceId: dev.id }, 200, { 'set-cookie': await createSession(c.env, account.user_id, dev.id, dev.name) });
  });

  r.open('POST', '/api/logout', async (c) => {
    const token = readCookie(c.req);
    if (token) await destroySession(c.env, token);
    return noContent({ 'set-cookie': clearCookie() });
  });

  /** Cambiar el código propio. Puede cerrar la sesión en los demás aparatos de esa misma persona. */
  r.on('POST', '/api/code', async (c) => {
    const body = await readJson(c.req);
    const next = validateCode(body.next);
    const reserved = await reserveAttempt(c.env, [{ key: `code:${c.user!.user_id}`, max: LIMITS.ip }]);
    const account = await c.env.DB.prepare('SELECT user_id, code_hash, code_salt FROM account WHERE user_id = ?').bind(c.user!.user_id).first<AccountRow>();
    const current = typeof body.current === 'string' ? body.current.slice(0, 200) : '';
    if (!account || !(await safeEqual(await hashCode(current, account.code_salt), account.code_hash))) {
      throw new HttpError(403, 'El código actual no es correcto');
    }
    await releaseAttempt(c.env, reserved);
    // Se conserva el salt porque es común a todas las cuentas.
    const stmts = [c.env.DB.prepare('UPDATE account SET code_hash = ?, updated_at = ? WHERE user_id = ?').bind(await hashCode(next, account.code_salt), Date.now(), account.user_id)];
    if (body.closeOthers === true) stmts.push(c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').bind(account.user_id, c.user!.session_id));
    try {
      await c.env.DB.batch(stmts);
    } catch (e) {
      if (String(e).includes('UNIQUE')) throw new HttpError(409, 'Ese código no se puede usar. Prueba con otro.');
      throw e;
    }
    return noContent();
  });

  r.on('GET', '/api/devices', async (c) => {
    const { results } = await c.env.DB.prepare(
      'SELECT id, device_id, device_name, created_at, last_seen_at FROM sessions WHERE user_id = ? ORDER BY last_seen_at DESC',
    ).bind(c.user!.user_id).all<{ id: string; device_id: string; device_name: string; created_at: number; last_seen_at: number }>();
    return json({ devices: results.map((d) => ({ ...d, current: d.id === c.user!.session_id })) });
  });

  /** Cerrar la sesión de otro aparato (por ejemplo, uno perdido). */
  r.on('DELETE', '/api/devices/:id', async (c) => {
    const id = c.params.id;
    if (id === c.user!.session_id) throw new HttpError(400, 'Para salir de este aparato usa "Cerrar sesión"');
    await c.env.DB.prepare('DELETE FROM sessions WHERE id = ? AND user_id = ?').bind(id, c.user!.user_id).run();
    return noContent();
  });
}
