<script lang="ts">
  import { onMount } from 'svelte';
  import BadgePop from './components/BadgePop.svelte';
  import Character from './components/Character.svelte';
  import Rail from './components/Rail.svelte';
  import Stats from './components/Stats.svelte';
  import Toast from './components/Toast.svelte';
  import { app, type Tab } from './lib/app.svelte';
  import { I } from './lib/art';
  import { MSG } from './lib/messages';
  import { progress } from './lib/progress.svelte';
  import { SND } from './lib/sound';
  import { syncState } from './lib/sync.svelte';
  import { stopVoice } from './lib/voice';
  import Auth from './screens/Auth.svelte';
  import Lesson from './screens/Lesson.svelte';
  import Practice from './screens/Practice.svelte';
  import Profile from './screens/Profile.svelte';
  import Progress from './screens/Progress.svelte';
  import Quests from './screens/Quests.svelte';
  import Route from './screens/Route.svelte';
  import Shop from './screens/Shop.svelte';

  onMount(() => void app.boot());

  const TABS: [Tab, string, string][] = [
    ['ruta', 'Ruta', I.n_ruta],
    ['practica', 'Práctica', I.n_practica],
    ['misiones', 'Misiones', I.n_misiones],
    ['tienda', 'Tienda', I.n_tienda],
    ['progreso', 'Progreso', I.n_progreso],
    ['perfil', 'Perfil', I.n_perfil],
  ];
  const badge = (t: Tab) => (t === 'practica' ? progress.due.length : t === 'misiones' ? progress.claimable.length : 0);
  let scroller = $state<HTMLDivElement | null>(null);

  function goTab(t: Tab) {
    if (t === app.tab) { scroller?.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    SND.tap();
    stopVoice();
    app.go(t);
  }
  $effect(() => { if (app.tab !== 'ruta') scroller?.scrollTo({ top: 0 }); });
</script>

{#if app.phase === 'cargando'}
  <div class="splash" role="status"><Character size={130} mood="ride" /><p>Preparando tu ruta…</p></div>
{:else if app.phase === 'error'}
  <div class="splash">
    <Character size={130} mood="sad" />
    <p>{app.errorText}</p>
    {#if app.errorDetail}<small class="muted">{app.errorDetail}</small>{/if}
    <button class="btn" onclick={() => { app.phase = 'cargando'; void app.boot(); }}>Reintentar</button>
  </div>
{:else if app.phase === 'crear' || app.phase === 'entrar'}
  <Auth />
{:else if app.play}
  {#key app.play}<Lesson play={app.play} />{/key}
{:else}
  <div class="shell">
    <nav aria-label="Secciones">
      <span class="logo" aria-label="Triolingo"><img class="mark" src="/icon.svg" alt="" /><b>triolingo</b></span>
      {#each TABS as [k, label, icon] (k)}
        <button class="t-{k}" aria-current={app.tab === k ? 'page' : undefined} onclick={() => goTab(k)} title={label}>
          <span class="ic">{@html icon}{#if badge(k)}<i class="badge num">{badge(k) > 99 ? '99+' : badge(k)}</i>{/if}</span><span class="lb">{label}</span>
        </button>
      {/each}
      <span class="sync" class:off={!syncState.signedIn || !app.online}>
        {@html syncState.signedIn && app.online ? I.cloud : I.cloudOff}
        <span>{!app.online ? 'Sin conexión: guardo aquí' : !syncState.signedIn ? 'Sin guardar en la nube' : progress.pending ? 'Guardando…' : 'Todo guardado'}</span>
      </span>
    </nav>
    <div class="view">
      <header class="top"><Stats /></header>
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
      <div class="scroll" bind:this={scroller}>
        <div class="cols">
          <main class="main">
            {#key app.tab}
              {#if app.tab === 'ruta'}<Route />
              {:else if app.tab === 'practica'}<Practice />
              {:else if app.tab === 'misiones'}<Quests />
              {:else if app.tab === 'tienda'}<Shop />
              {:else if app.tab === 'progreso'}<Progress />
              {:else}<Profile />{/if}
            {/key}
          </main>
          <aside class="rail" aria-label="Tu día"><Rail /></aside>
        </div>
      </div>
    </div>
  </div>
{/if}

<Toast />
<BadgePop />

<style>
  .splash { height: var(--full); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; padding: 24px; text-align: center; }
  .splash p { max-width: 34ch; font-size: 18px; margin: 0; color: var(--mute); }

  /* Teléfono: barra de datos arriba y pestañas abajo. */
  .shell { height: var(--full); display: flex; flex-direction: column-reverse; }
  .view { flex: 1; display: flex; flex-direction: column; min-height: 0; }
  .top { padding: calc(env(safe-area-inset-top) + 8px) 12px 8px; background: var(--surface); border-bottom: 2px solid var(--line); z-index: 6; }
  .scroll { flex: 1; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: var(--edge) transparent; }
  .main { padding: 16px 16px 40px; max-width: 632px; margin: 0 auto; width: 100%; }
  .rail, .logo, .sync { display: none; }
  nav { display: flex; background: var(--surface); border-top: 2px solid var(--line); padding: 4px 4px max(4px, env(safe-area-inset-bottom) - 12px); }
  nav button { flex: 1; background: none; border: 0; border-radius: 12px; min-height: 54px; display: grid; justify-items: center; align-content: center; gap: 3px; color: var(--node-ink); font: 700 12px var(--body); transition: color 0.15s, background 0.15s; }
  nav button .lb { color: var(--mute); }
  nav button[aria-current='page'], nav button[aria-current='page'] .lb { color: var(--pri-ink); }
  nav .t-tienda { display: none; }
  .ic { position: relative; }
  .ic :global(svg) { width: 25px; height: 25px; }
  .badge { position: absolute; top: -7px; left: 17px; min-width: 19px; height: 19px; padding: 0 5px; border-radius: 99px; background: var(--bad); color: #fff; font: 700 11px/19px var(--body); text-align: center; box-shadow: 0 0 0 2px var(--surface); }
  .banner { display: flex; gap: 12px; align-items: center; padding: 10px 16px; background: var(--volt); color: #2F2000; font-size: 15px; line-height: 1.35; }
  .banner span { flex: 1; }
  .banner .mini { background: #2F2000; color: #fff; flex: none; }

  /* Tableta: el menú pasa al lado, solo íconos. */
  @media (min-width: 700px) {
    .shell { flex-direction: row; }
    nav { flex-direction: column; width: 84px; padding: 18px 10px; border-top: 0; border-right: 2px solid var(--line); gap: 6px; overflow: auto; }
    nav button { flex: none; min-height: 58px; }
    nav .t-tienda { display: grid; }
    nav button[aria-current='page'] { background: var(--pri-soft); }
    .logo { display: grid; justify-items: center; margin-bottom: 12px; }
    .logo b { display: none; }
    .mark { width: 44px; height: 44px; border-radius: 13px; box-shadow: 0 3px 0 var(--c0e); }
    .main { padding: 24px 24px 60px; }
  }
  /* PC: menú con nombres, ruta al centro y tu día a la derecha. */
  @media (min-width: 1080px) {
    nav { width: 248px; padding: 24px 16px 18px; }
    nav button, nav .t-tienda { display: flex; justify-content: flex-start; align-items: center; gap: 16px; padding: 0 16px; min-height: 52px; font: 700 17px var(--display); }
    nav button .lb { color: var(--ink); }
    .logo { display: flex; align-items: center; gap: 12px; padding: 0 8px; margin-bottom: 20px; }
    .logo b { display: block; font: 850 25px var(--display); font-stretch: 116%; letter-spacing: -0.035em; }
    .sync { margin-top: auto; display: flex; align-items: center; gap: 10px; padding: 8px 16px; font-size: 14px; color: var(--mute); }
    .sync :global(svg) { width: 20px; height: 20px; }
    .sync.off { color: var(--volt-ink); }
    .top { display: none; }
    .cols { display: grid; grid-template-columns: minmax(0, 632px) 348px; justify-content: center; gap: 12px; }
    .rail { display: block; position: sticky; top: 0; align-self: start; max-height: var(--full); overflow: auto; scrollbar-width: none; padding: 24px 4px 24px; }
  }
</style>
