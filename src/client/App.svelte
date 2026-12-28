<script lang="ts">
  import { onMount } from 'svelte';
  import Character from './components/Character.svelte';
  import Toast from './components/Toast.svelte';
  import { app, type Tab } from './lib/app.svelte';
  import { I } from './lib/art';
  import { MSG } from './lib/messages';
  import { progress } from './lib/progress.svelte';
  import { isMuted, setMuted, SND } from './lib/sound';
  import { syncState } from './lib/sync.svelte';
  import { stopVoice } from './lib/voice';
  import Auth from './screens/Auth.svelte';
  import Lesson from './screens/Lesson.svelte';
  import Profile from './screens/Profile.svelte';
  import Progress from './screens/Progress.svelte';
  import Review from './screens/Review.svelte';
  import Route from './screens/Route.svelte';

  onMount(() => void app.boot());

  const TABS: [Tab, string, string][] = [
    ['ruta', 'Ruta', I.t_route],
    ['repaso', 'Repaso', I.t_sky],
    ['progreso', 'Progreso', I.t_me],
    ['perfil', 'Perfil', I.t_user],
  ];
  let muted = $state(isMuted());
  $effect(() => { muted = progress.settings.sound === '0'; });

  function toggleMute() {
    const m = !muted;
    setMuted(m);
    muted = m;
    stopVoice();
    void progress.setSetting('sound', m ? '0' : '1');
    if (!m) SND.tap();
  }
  function goTab(t: Tab) {
    if (t === app.tab) return;
    SND.tap();
    stopVoice();
    app.go(t);
  }
  const night = $derived(app.tab === 'repaso');
</script>

{#if app.phase === 'cargando'}
  <div class="splash" role="status" aria-label="Cargando"><Character id="chispa" size={96} /><p class="hand">abriendo la bitácora…</p></div>
{:else if app.phase === 'error'}
  <div class="splash">
    <Character id="chispa" size={96} cls="sad" />
    <p class="msg">{app.errorText}</p>
    <button class="btn" onclick={() => { app.phase = 'cargando'; void app.boot(); }}>Reintentar</button>
  </div>
{:else if app.phase === 'crear' || app.phase === 'entrar'}
  <Auth />
{:else if app.lessonId}
  {#key app.lessonId}<Lesson id={app.lessonId} />{/key}
{:else}
  <main class="page" class:night>
    <header class="top">
      <span class="logo">Triolingo</span>
      <span class="sync" title={syncState.signedIn ? (progress.pending ? 'Guardando en la nube…' : 'Todo guardado en la nube') : 'Sin guardar en la nube'}>
        {@html syncState.signedIn && app.online ? I.cloud : I.cloudOff}
        {#if progress.pending}<i class="dot"></i>{/if}
      </span>
      <button class="chip snd" onclick={toggleMute} aria-label={muted ? 'Activar sonido' : 'Silenciar'}>{@html muted ? I.mute : I.play}</button>
      <span class="chip" title="Racha">{@html I.flame}{progress.streak.current}</span>
      <span class="chip" title="XP">{@html I.xp}{progress.totalXp}</span>
    </header>
    {#if app.banner}
      <div class="banner" role="alert">
        {#if app.banner === 'signedOut'}
          <span>{MSG.signedOutHere}</span>
          <button class="mini" onclick={() => (app.phase = 'entrar')}>Entrar</button>
        {:else if app.banner === 'saveFailed'}
          <span>{MSG.saveFailed}</span>
          <button class="mini" onclick={() => app.go('perfil')}>Descargar copia</button>
        {:else if app.banner === 'syncStuck'}
          <span>{MSG.syncStuck}</span>
          <button class="mini" onclick={() => (app.banner = '')}>Entendido</button>
        {/if}
      </div>
    {/if}
    <div class="body">
      {#key app.tab}
        {#if app.tab === 'ruta'}<Route />
        {:else if app.tab === 'repaso'}<Review />
        {:else if app.tab === 'progreso'}<Progress />
        {:else}<Profile />{/if}
      {/key}
    </div>
    <nav class="tabs" aria-label="Secciones">
      {#each TABS as [k, label, icon] (k)}
        <button aria-current={app.tab === k ? 'page' : undefined} onclick={() => goTab(k)}>{@html icon}{label}{#if k === 'repaso' && progress.due.length}<span class="badge">{progress.due.length}</span>{/if}</button>
      {/each}
    </nav>
  </main>
{/if}

<Toast />

<style>
  .splash { height: 100dvh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; padding: 24px; text-align: center; background: var(--paper); }
  .splash .msg { max-width: 34ch; font-size: 17px; margin: 0; }
  .sync { position: relative; display: inline-grid; color: var(--mute); width: 22px; height: 22px; }
  .night .sync { color: #9AA6B6; }
  .sync :global(svg) { width: 22px; height: 22px; }
  .dot { position: absolute; right: -2px; top: -1px; width: 8px; height: 8px; border-radius: 50%; background: var(--flame); }
  .snd { min-height: 30px; padding: 3px 8px; background: transparent; }
  .banner { display: flex; gap: 10px; align-items: center; padding: 10px 14px; background: #FFF3C4; border-bottom: 1.5px solid var(--ink); font-size: 14px; line-height: 1.35; color: var(--ink); }
  .banner span { flex: 1; }
  .tabs button { position: relative; }
  .badge { position: absolute; top: 4px; left: calc(50% + 6px); min-width: 18px; height: 18px; padding: 0 5px; border-radius: 99px; background: #FF8A6B; color: #0E1621; font-size: 11px; display: grid; place-items: center; }
</style>
