<script lang="ts">
  /** Perfil: elenco, ajustes, frases revisadas por la IA, aparatos, código, copia de seguridad y panel técnico. */
  import { onMount } from 'svelte';
  import type { CharacterId } from '../../shared/types';
  import { cleanAnswer, cleanSession, cleanSetting } from '../../shared/validate';
  import Character from '../components/Character.svelte';
  import { forgetReview, listReviews, processQueue } from '../lib/ai';
  import { api, type Device } from '../lib/api';
  import { app } from '../lib/app.svelte';
  import { I } from '../lib/art';
  import type { PendingReview } from '../lib/db';
  import { canHear } from '../lib/hear';
  import { memoryOnly } from '../lib/db';
  import { MSG } from '../lib/messages';
  import { progress } from '../lib/progress.svelte';
  import { SND } from '../lib/sound';
  import { syncNow, syncState } from '../lib/sync.svelte';
  import { react, setSpeed, speak } from '../lib/voice';

  const course = app.course!;
  const cast = Object.values(course.cast);

  // ---------- elenco ----------
  const faces: Record<string, HTMLSpanElement | null> = $state(Object.fromEntries(cast.map((c) => [c.id, null])));
  const lines: Record<string, HTMLParagraphElement | null> = $state({});
  function hello(id: CharacterId) {
    SND.tap();
    react(faces[id], 'happy');
    void speak(lines[id], `“${course.cast[id].hello}”`, course.cast[id], { face: faces[id] });
  }

  // ---------- ajustes ----------
  const TZS = ['America/Santiago', 'America/Argentina/Buenos_Aires', 'America/Bogota', 'America/Lima', 'America/Mexico_City', 'Europe/Madrid', 'Europe/Dublin', 'Europe/London', 'America/New_York', 'America/Chicago', 'America/Los_Angeles'];
  const tzList = $derived([...new Set([progress.tz, ...TZS])]);
  function set(key: string, value: string) {
    SND.tap();
    void progress.setSetting(key, value);
    if (key === 'voice_speed') setSpeed(Number(value));
    app.applySettings();
  }

  // ---------- frases revisadas ----------
  let reviews = $state<PendingReview[]>([]);
  const loadReviews = async () => { reviews = (await listReviews()).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)); };

  // ---------- aparatos ----------
  let devices = $state<Device[] | null>(null);
  let devError = $state('');
  async function loadDevices() {
    try { devices = (await api.get<{ devices: Device[] }>('/api/devices')).devices; devError = ''; }
    catch { devError = 'Sin conexión: la lista de aparatos se ve cuando vuelva la señal.'; }
  }
  async function revoke(d: Device) {
    SND.tap();
    try { await api.del(`/api/devices/${d.id}`); app.notify(`Listo. ${d.device_name} tendrá que volver a entrar con el código.`); await loadDevices(); }
    catch (e) { app.notify((e as Error).message === 'offline' ? 'Necesitas conexión para cerrar otra sesión.' : (e as Error).message, 'warn'); }
  }
  const ago = (ms: number) => {
    const m = Math.round((Date.now() - ms) / 60_000);
    if (m < 2) return 'ahora';
    if (m < 60) return `hace ${m} min`;
    const h = Math.round(m / 60);
    if (h < 36) return `hace ${h} h`;
    return `hace ${Math.round(h / 24)} días`;
  };

  // ---------- código ----------
  let cur = $state(''), next = $state(''), next2 = $state(''), closeOthers = $state(true), codeMsg = $state(''), codeBusy = $state(false);
  async function changeCode(e: SubmitEvent) {
    e.preventDefault();
    if (next !== next2) { codeMsg = 'Los dos códigos nuevos no coinciden.'; return; }
    codeBusy = true;
    try {
      await api.post('/api/code', { current: cur, next, closeOthers });
      cur = next = next2 = '';
      codeMsg = '';
      app.notify(closeOthers ? 'Código cambiado. Los demás aparatos tendrán que entrar con el nuevo.' : 'Código cambiado.');
      void loadDevices();
    } catch (err) {
      codeMsg = (err as Error).message === 'offline' ? 'Necesitas conexión para cambiar el código.' : (err as Error).message;
    } finally { codeBusy = false; }
  }

  // ---------- clave de la IA ----------
  let keyInfo = $state<null | { enabled: boolean; source: 'app' | 'cloudflare' | null; hint: string }>(null);
  let keyInput = $state(''), keyMsg = $state(''), keyBusy = $state(false);
  async function loadKey() {
    try { const s = await api.get<{ enabled: boolean; source: 'app' | 'cloudflare' | null; hint: string }>('/api/ai/status'); keyInfo = { enabled: s.enabled, source: s.source, hint: s.hint }; }
    catch { keyInfo = null; }
  }
  async function saveKey(e: SubmitEvent) {
    e.preventDefault();
    keyBusy = true;
    keyMsg = '';
    try {
      await api.post('/api/ai/key', { key: keyInput.trim() }, 15_000);
      keyInput = '';
      SND.ok();
      app.notify('Listo. La corrección con IA quedó activa en todos tus aparatos.', 'ok');
      await loadKey();
    } catch (err) {
      const m = (err as Error).message;
      keyMsg = m === 'offline' || m === 'timeout' ? 'Necesitas conexión para guardar la clave.' : m;
    } finally { keyBusy = false; }
  }
  async function removeKey() {
    keyBusy = true;
    try { await api.del('/api/ai/key'); app.notify('Quité la clave de la app.'); await loadKey(); }
    catch { keyMsg = 'No pude quitarla ahora. Intenta de nuevo.'; }
    finally { keyBusy = false; }
  }

  // ---------- copia ----------
  function download() {
    const blob = new Blob([JSON.stringify(progress.backup())], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `triolingo-copia-${progress.today}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5_000);
    if (app.banner === 'saveFailed') app.banner = '';
  }
  async function importFile(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    (e.currentTarget as HTMLInputElement).value = '';
    if (!f) return;
    try {
      if (f.size > 20_000_000) throw new Error();
      const data = JSON.parse(await f.text());
      if (data?.app !== 'puente' || data?.kind !== 'backup' || !Array.isArray(data.answers)) throw new Error();
      const uid = progress.userId;
      const a = data.answers.map((x: unknown) => cleanAnswer(x, uid)).filter(Boolean);
      const s = (data.sessions ?? []).map((x: unknown) => cleanSession(x, uid)).filter(Boolean);
      const c = (data.settings ?? []).map(cleanSetting).filter(Boolean);
      if (!a.length && !s.length && !c.length) throw new Error();
      const added = await progress.merge(a, s, c, 0);
      app.notify(added ? `Importé ${added} registros. Se suben solos a la nube.` : 'Esa copia ya estaba toda aquí. No cambié nada.');
      void syncNow();
    } catch {
      app.notify(MSG.badBackup, 'warn');
    }
  }

  // ---------- técnico ----------
  let ai = $state<null | { enabled: boolean; day: string; models: { model: string; used: number; limit: number; paused: boolean }[] }>(null);
  async function loadAi() { try { ai = await api.get('/api/ai/status'); } catch { ai = null; } }
  async function recalc() {
    SND.tap();
    await progress.load();
    app.notify('Recalculé racha, repaso y tablas desde tus respuestas.');
  }

  onMount(() => { void loadReviews(); void loadDevices(); void loadKey(); });
</script>

<div class="head"><h1>Perfil</h1></div>

<h2 class="section-title">Ajustes</h2>
<div class="card settings">
  <label>Meta diaria
    <select value={progress.settings.daily_xp_goal} onchange={(e) => set('daily_xp_goal', e.currentTarget.value)}>
      {#each ['10', '20', '30', '50', '100', '150'] as g (g)}<option value={g}>{g} XP {g === '10' ? '(suave)' : g === '30' ? '(una sesión corta)' : g === '100' ? '(intensa)' : g === '150' ? '(modo examen)' : ''}</option>{/each}
    </select>
  </label>
  <label>Velocidad de las voces
    <select value={progress.settings.voice_speed} onchange={(e) => set('voice_speed', e.currentTarget.value)}>
      <option value="0.85">Más lenta</option><option value="1">Normal</option><option value="1.15">Más rápida</option>
    </select>
  </label>
  <label>Sonidos
    <select value={progress.settings.sound} onchange={(e) => set('sound', e.currentTarget.value)}>
      <option value="1">Activados</option><option value="0">Silencio</option>
    </select>
  </label>
  <label>Apariencia
    <select value={progress.settings.theme} onchange={(e) => set('theme', e.currentTarget.value)}>
      <option value="auto">Igual que el aparato</option><option value="light">Clara</option><option value="dark">Oscura</option>
    </select>
  </label>
  {#if canHear()}
    <label>Ejercicios de hablar
      <select value={progress.settings.speaking} onchange={(e) => set('speaking', e.currentTarget.value)}>
        <option value="1">Activados</option><option value="0">Apagados</option>
      </select>
      <small class="muted">Usan el reconocimiento de voz de tu navegador. La app no guarda el audio.</small>
    </label>
  {/if}
  <label>Zona horaria (define cuándo empieza tu día)
    <select value={progress.tz} onchange={(e) => set('timezone', e.currentTarget.value)}>
      {#each tzList as tz (tz)}<option value={tz}>{tz.replace(/_/g, ' ')}</option>{/each}
    </select>
  </label>
  <p class="muted small">Los ajustes se copian a todos tus aparatos.</p>
</div>

<h2 class="section-title">Frases revisadas por la IA</h2>
{#if !reviews.length}
  <p class="muted">Aquí aparecen las frases que revisé más tarde (cuando no había conexión o se acabó la cuota del día).</p>
{:else}
  <ul class="list">
    {#each reviews as r (r.id)}
      <li class="card rv">
        <p class="mine">“{r.text}”</p>
        {#if r.result}
          <p class:ok={r.result.ok}><b>{r.result.ok ? 'Bien dicho.' : 'Versión natural:'}</b> {r.result.ok ? '' : r.result.corrected}</p>
          <p class="muted">{r.result.explanation_es}</p>
          <button class="mini" onclick={async () => { await forgetReview(r.id); await loadReviews(); }}>Listo, borrar</button>
        {:else}
          <p class="muted">Pendiente{r.depth === 'deep' ? ' (revisión a fondo)' : ''}. La reviso sola en cuanto se pueda.</p>
        {/if}
      </li>
    {/each}
  </ul>
  {#if reviews.some((r) => !r.result)}<button class="mini" onclick={async () => { await processQueue(); await loadReviews(); }}>Revisar pendientes ahora</button>{/if}
{/if}

<h2 class="section-title">Corrección con IA</h2>
<form class="card settings" onsubmit={saveKey}>
  {#if keyInfo?.enabled}
    <p class="small ok">Activa, con la clave que termina en <b>{keyInfo.hint}</b>{keyInfo.source === 'cloudflare' ? ' (puesta en Cloudflare)' : ''}.</p>
  {:else}
    <p class="small">Para que la IA revise lo que escribes, pega aquí tu clave de Gemini. La sacas gratis en <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">Google AI Studio</a>.</p>
  {/if}
  <input type="text" autocomplete="username" value="puente-gemini" hidden readonly />
  <label>{keyInfo?.enabled ? 'Cambiar por otra clave' : 'Clave de Gemini'}<input class="input" type="password" autocomplete="off" spellcheck="false" bind:value={keyInput} placeholder="AIza… o AQ.…" /></label>
  <p class="muted small">Queda guardada en tu servidor y no vuelve a mostrarse completa. La pruebo con Google antes de guardarla.</p>
  <p class="error-text" role="alert">{keyMsg}</p>
  <div class="two">
    <button class="btn" disabled={keyBusy || keyInput.trim().length < 20}>{keyBusy ? 'Probando…' : 'Guardar clave'}</button>
    {#if keyInfo?.source === 'app'}<button type="button" class="btn ghost" disabled={keyBusy} onclick={removeKey}>Quitar clave</button>{/if}
  </div>
</form>

<h2 class="section-title">Tus aparatos</h2>
{#if devError}<p class="muted">{devError}</p>{/if}
{#if devices}
  <ul class="list">
    {#each devices as d (d.id)}
      <li class="dev card">
        <span><b>{d.device_name}</b>{#if d.current} · este{/if}<br /><small class="muted">usado {ago(d.last_seen_at)}</small></span>
        {#if !d.current}<button class="mini" onclick={() => revoke(d)}>Cerrar sesión ahí</button>{/if}
      </li>
    {/each}
  </ul>
{/if}

<h2 class="section-title">Cambiar el código</h2>
<form class="card settings" onsubmit={changeCode}>
  <input type="text" autocomplete="username" value="puente" hidden readonly />
  <label>Código actual<input class="input" type="password" autocomplete="current-password" bind:value={cur} required /></label>
  <label>Código nuevo (8 o más)<input class="input" type="password" autocomplete="new-password" bind:value={next} minlength="8" required /></label>
  <label>Repite el nuevo<input class="input" type="password" autocomplete="new-password" bind:value={next2} minlength="8" required /></label>
  <label class="row"><input type="checkbox" bind:checked={closeOthers} /> Cerrar la sesión en los demás aparatos</label>
  <p class="error-text" role="alert">{codeMsg}</p>
  <button class="btn" disabled={codeBusy || !cur || next.length < 8}>Cambiar código</button>
</form>

<h2 class="section-title">Copia de seguridad</h2>
<div class="card settings">
  <p class="small">Tu progreso ya se guarda en la nube. Igual puedes bajar una copia en un archivo, por si acaso.</p>
  <div class="two">
    <button class="btn ghost" onclick={download}>Descargar copia</button>
    <label class="btn ghost file">Importar copia<input type="file" accept="application/json,.json" onchange={importFile} hidden /></label>
  </div>
</div>

<h2 class="section-title">El elenco</h2>
<div class="cast">
  {#each cast as c (c.id)}
    <article class="cc">
      <div class="art"><Character id={c.id} size={128} bind:el={faces[c.id]} /></div>
      <h3>{c.name}</h3>
      <p class="role">{c.role_es}</p>
      <p>{c.personality_es}</p>
      <p><b>Enseña:</b> {c.teaches_es}</p>
      <p class="line" bind:this={lines[c.id]}>“{c.hello}”</p>
      <button class="mini" onclick={() => hello(c.id)}>{@html I.play}Escuchar</button>
    </article>
  {/each}
</div>


<details class="tech">
  <summary>Panel técnico</summary>
  <ul class="list small">
    <li>Pendiente de subir: {progress.pending} {progress.pending === 1 ? 'registro' : 'registros'}</li>
    <li>Última sincronización: {syncState.lastOk ? new Date(syncState.lastOk).toLocaleString('es-CL') : 'todavía no'}</li>
    {#if syncState.lastError}<li>Último error: {syncState.lastError}</li>{/if}
    <li>Guardado local: {memoryOnly ? 'solo en memoria (descarga una copia)' : 'IndexedDB'}</li>
    <li>Curso: {course.version} · {course.order.length} lecciones · respuestas guardadas: {progress.answers.length}</li>
  </ul>
  <div class="two">
    <button class="mini" onclick={() => void syncNow().then((ok) => app.notify(ok ? 'Todo sincronizado.' : 'No se pudo ahora; lo reintento solo.', ok ? 'ok' : 'warn'))}>Sincronizar ahora</button>
    <button class="mini" onclick={recalc}>Recalcular tablas</button>
    <button class="mini" onclick={loadAi}>Ver uso de la IA</button>
  </div>
  {#if ai}
    <p class="small">{ai.enabled ? `Corrección con IA activa. Día de cuota (hora del Pacífico): ${ai.day}.` : 'Corrección con IA apagada: falta la clave (ponla arriba, en Corrección con IA).'}</p>
    <ul class="list small">
      {#each ai.models as m (m.model)}<li>{m.model}: {m.used}/{m.limit}{m.paused ? ' · en pausa' : ''}</li>{/each}
    </ul>
  {/if}
</details>

<button class="btn ghost block out" onclick={() => app.logout()}>Cerrar sesión en este aparato</button>

<style>
  .cast { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); }
  .cc { background: var(--surface); border: 2px solid var(--line); border-radius: var(--r); padding: 14px 16px 16px; display: grid; gap: 5px; align-content: start; }
  .cc .art { display: grid; place-items: center; padding: 6px 0 4px; }
  .cc h3 { font-size: 21px; }
  .cc .role { font-weight: 700; color: var(--pri-ink); }
  .cc p { margin: 0; font-size: 15px; line-height: 1.4; }
  .cc .line { color: var(--mute); min-height: 1.4em; }
  .cc .mini { justify-self: start; margin-top: 4px; }
  .settings { display: grid; gap: 14px; }
  .settings label { display: grid; gap: 5px; font-weight: 700; font-size: 15px; }
  .settings label small { font-weight: 400; }
  .settings label.row { display: flex; gap: 10px; align-items: center; font-weight: 400; }
  .settings label.row input { width: 20px; height: 20px; accent-color: var(--pri); }
  .settings a { color: var(--c1); font-weight: 700; }
  :global([data-theme='dark']) .settings a { color: #8DB4FF; }
  .rv { display: grid; gap: 4px; }
  .rv p { margin: 0; font-size: 15px; }
  .rv .mine { font-weight: 700; }
  .rv .ok b, p.ok b { color: var(--ok-ink); }
  .rv .mini { justify-self: start; }
  .dev { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 12px 16px; }
  .two { display: flex; gap: 10px; flex-wrap: wrap; }
  .settings label.file { cursor: pointer; display: inline-flex; font: 800 16px var(--display); }
  .tech { margin: 28px 0 18px; border-top: 2px solid var(--line); padding: 14px 2px; }
  .tech summary { font-weight: 700; cursor: pointer; min-height: 32px; }
  .tech .list { margin: 8px 0 12px; gap: 4px; }
  @media (min-width: 600px) { .settings:first-of-type { grid-template-columns: 1fr 1fr; align-items: start; } .settings:first-of-type > p { grid-column: 1 / -1; } }
</style>
