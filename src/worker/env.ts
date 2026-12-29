export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  /** Clave de la API de Gemini (secreto en Cloudflare). Sin ella, la corrección con IA queda apagada. */
  GEMINI_API_KEY?: string;
  /**
   * Opcional. Si se define, crear el código de seguridad la primera vez exige también esta clave.
   * Sirve para que nadie más alcance a crearlo entre que publicas y entras tú.
   */
  SETUP_CODE?: string;
  /** Listas de modelos separadas por comas (variables en wrangler.jsonc), por si Google cambia los nombres. */
  MODELS_SHORT?: string;
  MODELS_DEEP?: string;
  /** Solo en pruebas: dirección falsa de Gemini. */
  GEMINI_BASE?: string;
}

/** Quién hace el pedido. */
export interface Owner { user_id: string; device_id: string; session_id: string; role: 'owner' | 'guest' }

export interface Ctx {
  req: Request;
  env: Env;
  url: URL;
  params: Record<string, string>;
  user: Owner | null;
  waitUntil: (p: Promise<unknown>) => void;
}
