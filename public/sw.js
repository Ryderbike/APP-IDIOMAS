/* Service worker de Triolingo: la app y las lecciones funcionan sin internet. Basado en el de App pololos. */
const VERSION = 'puente-v6';
const SHELL = ['/', '/content/course.json', '/manifest.webmanifest', '/icon.svg', '/apple-touch-icon.png'];
// Las voces pesan más y no cambian: van aparte y sobreviven a las actualizaciones de la app.
const AUDIO = 'puente-voces-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)));
  // La primera instalación se activa de inmediato; una actualización espera a que la app la pida
  // (nunca en mitad de una lección).
  if (!self.registration.active) self.skipWaiting();
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== AUDIO).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const save = (req, res) => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); } return res; };

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  // La API nunca se guarda aquí (datos privados y siempre frescos).
  if (req.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  // Archivos con huella en el nombre (código, estilos, fuentes): se guardan para siempre.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => save(req, res))));
    return;
  }

  // Voces: el nombre del archivo depende de la frase; una vez bajada, sirve sin internet.
  if (url.pathname.startsWith('/audio/') && url.pathname.endsWith('.mp3')) {
    // Si el teléfono no deja usar el almacén o está lleno, la voz igual suena desde internet.
    event.respondWith((async () => {
      const box = await caches.open(AUDIO).catch(() => null);
      const hit = await box?.match(req).catch(() => null);
      if (hit) return hit;
      const res = await fetch(req);
      if (box && res.ok && (res.headers.get('content-type') || '').startsWith('audio')) event.waitUntil(box.put(req, res.clone()).catch(() => {}));
      return res;
    })());
    return;
  }

  // Lecciones: primero internet (por si hay nuevas); sin conexión, la última copia.
  if (url.pathname.startsWith('/content/')) {
    event.respondWith(fetch(req, { cache: 'no-cache' }).then((res) => save(req, res)).catch(() => caches.match(req, { ignoreSearch: true })));
    return;
  }

  // Páginas: primero internet; sin conexión, la última versión guardada de la app.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then((res) => {
        if (res.ok && (res.headers.get('content-type') || '').includes('text/html')) {
          const copy = res.clone(); caches.open(VERSION).then((c) => c.put('/', copy));
        }
        return res;
      }).catch(() => caches.match('/')),
    );
    return;
  }

  event.respondWith(fetch(req).then((res) => save(req, res)).catch(() => caches.match(req)));
});
