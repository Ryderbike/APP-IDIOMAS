import { mount } from 'svelte';
import App from './App.svelte';
import { app } from './lib/app.svelte';
import { MSG } from './lib/messages';
import './styles/app.css';

mount(App, { target: document.getElementById('app')! });

// Error inesperado en cualquier pantalla: se vuelve a la ruta sin perder nada (todo ya está guardado).
let lastCrash = 0;
function crashed(e: unknown) {
  console.error(e);
  if (Date.now() - lastCrash < 2_000) return;
  lastCrash = Date.now();
  if (app.phase === 'app') {
    app.lessonId = null;
    app.tab = 'ruta';
    app.notify(MSG.crashed, 'warn');
  }
}
window.addEventListener('error', (e) => crashed(e.error ?? e.message));
window.addEventListener('unhandledrejection', (e) => crashed(e.reason));

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', async () => {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    const watch = (w: ServiceWorker | null) => w?.addEventListener('statechange', () => {
      if (w.state === 'installed' && navigator.serviceWorker.controller) {
        app.updateReady = true;
        if (app.lessonId) app.notify(MSG.newVersion, 'ok', 'update');
        else app.applyUpdateIfReady();
      }
    });
    if (reg.waiting && navigator.serviceWorker.controller) { app.updateReady = true; if (!app.lessonId) app.applyUpdateIfReady(); }
    reg.addEventListener('updatefound', () => watch(reg.installing));
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded && !app.lessonId) { reloaded = true; location.reload(); } });
  });
}
