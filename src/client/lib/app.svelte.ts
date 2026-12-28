/** Estado general de la app: qué pantalla se ve, sesión, avisos. */
import { ulid } from '../../shared/ids';
import { processQueue } from './ai';
import { api, ApiError, type Status } from './api';
import { clearAll, getMeta, memoryOnly, setMeta } from './db';
import { loadCourse, type LoadedCourse } from './course';
import { MSG } from './messages';
import { progress } from './progress.svelte';
import { setMuted } from './sound';
import { startSync, syncNow, syncState, syncStuck } from './sync.svelte';
import type { Play } from './play';
import { applyTheme } from './theme';
import { setSpeed } from './voice';

export type Tab = 'ruta' | 'practica' | 'misiones' | 'tienda' | 'progreso' | 'perfil';
export type Phase = 'cargando' | 'error' | 'crear' | 'entrar' | 'app';

/** Nombre del aparato para la lista de sesiones ("iPhone · Safari"). */
export function guessDeviceName() {
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Aparato';
  const br = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Navegador';
  return `${os} · ${br}`;
}

class App {
  phase = $state<Phase>('cargando');
  errorText = $state('');
  /** Causa técnica, en chico, para saber qué pasó si alguien manda una captura. */
  errorDetail = $state('');
  status = $state<Status | null>(null);
  course = $state.raw<LoadedCourse | null>(null);
  tab = $state<Tab>('ruta');
  /** Sesión abierta (lección, control, repaso…). */
  play = $state.raw<Play | null>(null);
  /** El botón atrás del teléfono pide salir de la sesión. */
  askLeave = $state(false);
  online = $state(typeof navigator === 'undefined' ? true : navigator.onLine);
  toast = $state<{ text: string; kind: 'ok' | 'warn'; id: number } | null>(null);
  /** Avisos importantes (riesgo de perder datos): quedan fijos hasta que se atienden. */
  banner = $state<'' | 'saveFailed' | 'signedOut' | 'syncStuck'>('');
  updateReady = $state(false);
  private shown = new Set<string>();

  async boot() {
    try {
      let deviceId = await getMeta<string>('deviceId');
      if (!deviceId) { deviceId = ulid(); await setMeta('deviceId', deviceId); }
      progress.deviceId = deviceId;
      progress.userId = (await getMeta<string>('userId')) ?? '';
      try {
        this.course = await loadCourse();
        progress.version = this.course.version;
      } catch {
        this.fail('No pude cargar las lecciones. Revisa tu internet y vuelve a intentar.');
        return;
      }
      await progress.load();
      this.applySettings();

      let status: Status | null = null;
      let down = '';
      try {
        status = await api.get<Status>('/api/status', 6_000);
      } catch (e) {
        if (!(e instanceof ApiError)) throw e;
        if (e.status) down = `servidor ${e.status}`;
      }
      this.status = status;
      if (!status) {
        // Sin conexión o con el servidor fallando: si este aparato ya entró antes, se sigue estudiando con lo guardado.
        if (progress.userId) { this.enter(); this.notify(down ? MSG.serverDown : MSG.offlineOpen, 'warn', 'offline'); return; }
        if (down) { this.fail('El servidor no respondió bien. Espera un momento y vuelve a intentar.', down); return; }
        this.fail('La primera vez necesitas internet para entrar. Después Triolingo funciona sin conexión.');
        return;
      }
      if (status.needsSetup) { this.phase = 'crear'; return; }
      if (!status.signedIn) {
        // Si ya habías entrado en este aparato, puedes seguir estudiando; el aviso pide el código para volver a guardar en la nube.
        if (progress.userId) { syncState.signedIn = false; this.banner = 'signedOut'; this.enter(); return; }
        this.phase = 'entrar';
        return;
      }
      await this.signedIn(status.userId!);
    } catch (e) {
      console.error(e);
      this.fail('Algo falló al abrir Triolingo. Vuelve a intentar.', String(e).slice(0, 160));
    }
  }

  private fail(text: string, detail = '') {
    this.errorText = text;
    this.errorDetail = detail;
    this.phase = 'error';
  }

  /** Después de crear el código o entrar con él. */
  async signedIn(userId: string) {
    if (progress.userId && progress.userId !== userId) {
      // El código se volvió a crear desde cero (base nueva): este aparato empieza limpio.
      await clearAll();
      await setMeta('deviceId', progress.deviceId);
      await progress.load();
    }
    progress.userId = userId;
    await setMeta('userId', userId);
    syncState.signedIn = true;
    if (this.banner === 'signedOut') this.banner = '';
    this.enter();
    void this.askPersistence();
  }

  private started = false;
  private enter() {
    this.phase = 'app';
    if (this.started) { void syncNow(); return; }
    this.started = true;
    void startSync();
    void processQueue().then((n) => n && this.notify(n === 1 ? 'Revisé tu frase pendiente. Está en Perfil › Frases revisadas.' : `Revisé ${n} frases pendientes. Están en Perfil › Frases revisadas.`));
    setInterval(() => {
      void processQueue();
      if (progress.saveError || memoryOnly) this.banner ||= 'saveFailed';
      else if (syncStuck() && !this.shown.has('syncStuck')) { this.shown.add('syncStuck'); this.banner ||= 'syncStuck'; }
    }, 60_000);
  }

  applySettings() {
    setMuted(progress.settings.sound === '0');
    setSpeed(Number(progress.settings.voice_speed) || 1);
    applyTheme(progress.settings.theme);
  }

  /** Pide al navegador no borrar los datos. Si se niega no se molesta con un aviso: todo está también en la nube. */
  private async askPersistence() {
    try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch { /* nada */ }
  }

  /** Aviso suave abajo. Un mismo aviso no se repite en la misma sesión (si se le da una clave). */
  notify(text: string, kind: 'ok' | 'warn' = 'ok', onceKey?: string) {
    if (onceKey) {
      if (this.shown.has(onceKey)) return;
      this.shown.add(onceKey);
    }
    const id = Date.now() + Math.random();
    this.toast = { text, kind, id };
    setTimeout(() => { if (this.toast?.id === id) this.toast = null; }, Math.max(3_000, text.length * 55));
  }

  go(tab: Tab, push = true) {
    if (tab === this.tab) return;
    if (push) history.pushState({ tab }, '');
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (doc.startViewTransition && !reduce) doc.startViewTransition(() => { this.tab = tab; });
    else this.tab = tab;
  }

  start(play: Play) {
    history.pushState({ tab: this.tab, play: true }, '');
    this.askLeave = false;
    this.play = play;
  }
  close() {
    this.play = null;
    this.askLeave = false;
    history.replaceState({ tab: this.tab }, '');
    this.applyUpdateIfReady();
  }
  /** Botón atrás del navegador o del teléfono. */
  onBack(state: { tab?: Tab } | null) {
    if (this.play) {
      history.pushState({ tab: this.tab, play: true }, '');
      this.askLeave = true;
    } else this.go(state?.tab ?? 'ruta', false);
  }

  /** Al terminar una lección, si había una versión nueva esperando, se instala ahora. */
  applyUpdateIfReady() {
    if (!this.updateReady) return;
    void navigator.serviceWorker?.getRegistration().then((r) => r?.waiting?.postMessage('SKIP_WAITING'));
  }

  async logout() {
    try { await api.post('/api/logout'); } catch { /* sin red: igual se cierra aquí */ }
    await clearAll();
    location.reload();
  }
}

export const app = new App();

if (typeof window !== 'undefined') {
  window.addEventListener('puente:signed-out', () => {
    if (app.phase === 'app') { syncState.signedIn = false; app.banner = 'signedOut'; }
  });
  window.addEventListener('popstate', (e) => app.onBack(e.state));
  window.addEventListener('online', () => (app.online = true));
  window.addEventListener('offline', () => (app.online = false));
}
