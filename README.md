# Triolingo

App web privada para aprender inglés de B1 a B2, con interfaz en español. Un solo personaje te acompaña por una ruta de sesiones cortas. Tiene un diseño para PC, tableta y teléfono, en claro y oscuro. Funciona sin internet y junta tu progreso entre todos tus aparatos.

Uso personal, sin fines comerciales. Personajes, dibujos, sonidos y frases son originales.

La app se llamaba Puente. Los nombres técnicos siguen siendo `puente` (Worker, base D1, cookie, IndexedDB, copias de seguridad) para no perder la dirección, las sesiones ni el progreso. En las lecciones de B2, "Puente" es el proyecto que construyen los personajes.

## Qué trae
- **Entrar con un código de seguridad** que eliges tú la primera vez. Se guarda solo como hash (PBKDF2). Cada aparato queda recordado un año; desde Perfil ves tus aparatos y puedes cerrar la sesión de uno perdido o cambiar el código. Puede haber más de una cuenta en la misma base (tabla `account`): cada código entra a la suya, con su progreso aparte.
- **384 palabras** con ejemplo, 24 por unidad (`content/vocab.json`).
- **176 lecciones** en 16 unidades (8 de B1, temporada "Primer año fuera", y 8 de B2, "El proyecto Puente") con historia, escuchar y responder, armar la frase, completar, conversación con ramas, dictado, cazar el error y **escribir tú**, corregido con la IA gratis de Gemini. Los fallos vuelven al final de la lección.
- **Ruta** por subniveles (B1.1, B1.2, B2.1, B2.2). Cada nivel tiene tres sesiones de unos 4 minutos (Descubre, Practica, Úsalo) que empiezan repasando algo anterior, y un reto dorado opcional con tres vidas. Hay una prueba para saltar a cada unidad y un control al final de cada subnivel (`src/shared/path.ts`).
- **Práctica**: repaso del día, tus errores, oído, pronunciación, vocabulario y lista de palabras.
- **Misiones diarias, cofres y tienda** con voltios, que solo se ganan estudiando: protector de racha y XP doble (`src/shared/rewards.ts`). Todo se calcula desde las respuestas, las sesiones y dos registros en `setting_log` (`premio` y `compra`).
- **Logros** de constancia, memoria, habilidades y ruta (`src/shared/badges.ts`). Al ganar uno aparece un aviso con su sonido y se va solo; durante una sesión espera hasta el final. Cada escalón da voltios una sola vez, como `premio` con id `logro-…`.
- **Hablar**: usa el reconocimiento de voz del navegador (Chrome, Edge, Safari). Donde no existe, esos ejercicios no aparecen. Se apaga en Perfil.
- **Voces** del navegador, una por personaje, con el texto apareciendo palabra por palabra. **Sonidos** de agua y campanitas sintetizados (sin archivos).
- **Repaso espaciado** (cielo de frases, modo noche): intervalos de 1, 3, 7, 16, 35 y 90 días.
- **Racha** con calendario, **meta diaria** de XP y **tabla semanal** sin rivales (te comparas con tus propias semanas).
- **Sin internet**: la app y las lecciones quedan guardadas; las respuestas se guardan en el aparato y se suben solas cuando vuelve la señal. Las frases escritas sin conexión se corrigen después (Perfil › Frases revisadas).
- **Copia de seguridad** descargable e importable, y un panel técnico en Perfil.

## Cómo está hecha
Basada en la estructura de App pololos.
- **Pantallas:** Svelte 5 + TypeScript (`src/client`).
- **Servidor:** un Cloudflare Worker (`src/worker`) que sirve la app y la API, con base D1.
- **Datos:** local primero. Cada aparato guarda todo en IndexedDB; D1 une los aparatos. Esquema en estrella con `fact_answer` al centro: solo se añaden filas, así dos aparatos nunca chocan. Racha, repaso y tablas se recalculan desde las respuestas (`src/shared/stats.ts`). Para analizar hay un modelo estrella con una tabla maestra: ver [docs/base-de-datos.md](docs/base-de-datos.md).
- **IA:** el Worker guarda la clave de Gemini como secreto, rota modelos al agotarse la cuota (3.5/3.1 Flash Lite → Gemma 4 26B/31B; revisión a fondo con 3.8 Flash → 3.6 Flash → 3 Flash) y lleva la cuenta del día en D1. A Gemini solo va la frase y el ejercicio.
- **Contenido:** `content/` (un JSON por lección). `npm run content` lo valida y genera `public/content/course.json`.
- **Seguridad:** cookie `HttpOnly` + `Secure` + `SameSite=Strict`, defensa CSRF, 5 intentos por IP y 20 en total cada 15 minutos, CSP estricta sin scripts externos (las fuentes van incluidas).

## Comandos
| Comando | Qué hace |
| --- | --- |
| `npm i --legacy-peer-deps` | Instala dependencias |
| `npm run dev` | App y servidor en local (crea una D1 local) |
| `npm test` | Pruebas de reglas, API, sincronización, IA y ataques (dentro del motor de Cloudflare) |
| `npm run check` | Revisión de tipos |
| `npm run build` | Valida el contenido y compila para publicar |

Para probar la IA en local crea `.dev.vars` con `GEMINI_API_KEY=tu-clave`.

## Publicar en Cloudflare (plan gratis)
1. En Cloudflare › Workers y Pages › Crear › Importar un repositorio, elige este repo. Comando de compilación: `npm run build`. Comando de publicación: `npx wrangler deploy`.
2. La base D1 se crea sola en el primer deploy.
3. Abre la app, entra y pega tu clave de Gemini en Perfil › Corrección con IA (se prueba con Google y queda en D1, sin volver al navegador). También sirve el secreto `GEMINI_API_KEY` en Cloudflare; la clave de la app tiene prioridad. Sin clave todo funciona menos la corrección con IA.
4. Opcional: agrega el secreto `SETUP_CODE` si quieres que crear el código la primera vez pida además esa clave (útil si tardarás en entrar después de publicar).
5. Abre la dirección del Worker y crea tu código de seguridad. En el teléfono, agrégala a la pantalla de inicio.

Si Google cambia el nombre de un modelo, se edita `MODELS_SHORT` o `MODELS_DEEP` en `wrangler.jsonc`.

## Pendiente para próximas versiones
- Voces generadas en tu PC y guardadas en R2 (hoy se usa la voz del navegador).
- Conversación hablada con Gemini Live.
