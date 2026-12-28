export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const API_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-origin',
};

export const json = (data: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(data), { status, headers: { ...API_HEADERS, ...headers } });

export const noContent = (headers: HeadersInit = {}) => new Response(null, { status: 204, headers: { ...API_HEADERS, ...headers } });

const MAX_JSON = 64 * 1024;

/** Lee un cuerpo JSON con límite de tamaño. Siempre devuelve un objeto plano. */
export async function readJson(req: Request, max = MAX_JSON): Promise<Record<string, unknown>> {
  const type = req.headers.get('content-type') || '';
  if (!type.includes('application/json')) throw new HttpError(415, 'Se esperaba JSON');
  const text = new TextDecoder().decode(await readBytes(req, max));
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new HttpError(400, 'JSON inválido'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new HttpError(400, 'JSON inválido');
  return data as Record<string, unknown>;
}

/** Lee un cuerpo binario con límite de tamaño, sin cargar más de lo permitido. */
export async function readBytes(req: Request, max: number): Promise<ArrayBuffer> {
  const declared = Number(req.headers.get('content-length') || 0);
  if (declared > max) throw new HttpError(413, 'Archivo demasiado grande');
  if (!req.body) throw new HttpError(400, 'Falta el archivo');
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel(); throw new HttpError(413, 'Archivo demasiado grande'); }
    chunks.push(value);
  }
  if (size === 0) throw new HttpError(400, 'Archivo vacío');
  const out = new Uint8Array(size);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.byteLength; }
  return out.buffer;
}

// Validadores: lanzan 400 con un mensaje claro.
export function str(v: unknown, field: string, { min = 1, max = 200 } = {}): string {
  if (typeof v !== 'string') throw new HttpError(400, `Falta ${field}`);
  const s = v.trim();
  if (s.length < min || s.length > max) throw new HttpError(400, `${field} debe tener entre ${min} y ${max} caracteres`);
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s)) throw new HttpError(400, `${field} tiene caracteres no permitidos`);
  return s;
}
export function int(v: unknown, field: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw new HttpError(400, `${field} inválido`);
  return v;
}
export function bool(v: unknown, field: string): boolean {
  if (typeof v !== 'boolean') throw new HttpError(400, `${field} inválido`);
  return v;
}
export function day(v: unknown, field: string): string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new HttpError(400, `${field} inválida`);
  const d = new Date(v + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) throw new HttpError(400, `${field} inválida`);
  return v;
}
export function oneOf<T extends string>(v: unknown, field: string, options: readonly T[]): T {
  if (typeof v !== 'string' || !options.includes(v as T)) throw new HttpError(400, `${field} inválido`);
  return v as T;
}
