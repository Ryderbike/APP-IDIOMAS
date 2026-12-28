<script lang="ts">
  /** Aviso de logro: baja desde arriba con su sonido y se va solo. Un toque lo cierra; deslizar hacia arriba también. */
  import { untrack } from 'svelte';
  import { app } from '../lib/app.svelte';
  import { I } from '../lib/art';
  import { medals } from '../lib/badges.svelte';
  import { syncState } from '../lib/sync.svelte';
  import Medal from './Medal.svelte';

  // Antes de avisar se espera la primera sincronización: puede traer logros ya avisados en otro aparato.
  let ran = false;
  let ready = $state(false);
  $effect(() => {
    if (app.phase !== 'app' || ready) return;
    if (!syncState.signedIn) { ready = true; return; }
    if (syncState.running) ran = true;
    else if (ran) ready = true;
  });
  $effect(() => { medals.course = app.course; });
  $effect(() => {
    if (!ready || app.phase !== 'app' || medals.quiet || syncState.running) return;
    const fresh = medals.fresh;
    if (fresh.length) untrack(() => medals.award(fresh));
  });

  let y0 = 0, swiped = false;
  function up(e: PointerEvent) {
    if (e.clientY - y0 < -16) { swiped = true; medals.close(); }
  }
  function tap() {
    if (swiped) return;
    medals.close();
    // En una sesión solo se cierra: no te saca de donde estás.
    if (!app.play) app.go('progreso');
  }
  /** Sale hacia arriba, más rápido de lo que entró. */
  const leave = (_: Element) => ({ duration: 240, css: (t: number) => `opacity:${t};transform:translateY(${(t - 1) * 40}px)` });
</script>

<div class="wrap" role="status">
  {#if medals.pop}
    {@const p = medals.pop}
    {#key p.id}
      <button class="pop s{p.size}" out:leave onpointerdown={(e) => { y0 = e.clientY; swiped = false; e.currentTarget.setPointerCapture(e.pointerId); }} onpointerup={up} onclick={tap}>
        <span class="md"><i class="ring"></i><Medal badge={p.badge} size={66} /></span>
        <span class="tx"><small>{p.label}</small><b>{p.title}</b><span>{p.text}</span></span>
        <span class="v num" aria-label="Más {p.volts} voltios">{@html I.volt}+{p.volts}</span>
      </button>
    {/key}
  {/if}
</div>

<style>
  .wrap { position: fixed; left: 0; right: 0; top: calc(env(safe-area-inset-top) + 10px); display: grid; justify-items: center; padding: 0 10px; pointer-events: none; z-index: 120; }
  .pop {
    grid-area: 1 / 1; pointer-events: auto; touch-action: none; user-select: none; -webkit-user-select: none; position: relative; overflow: hidden; width: min(460px, 100%); display: flex; align-items: center; gap: 12px; text-align: left;
    padding: 12px 14px 12px 12px; border: 0; border-radius: 20px; background: #17202C; color: #fff; box-shadow: 0 5px 0 #0A0E14, 0 0 0 2px #FFFFFF24, 0 22px 44px -14px #000B; animation: down 0.62s var(--spr) both;
  }
  :global(:root[data-theme='dark']) .pop { background: #26364A; }
  .tx { flex: 1; display: grid; gap: 1px; animation: in 0.4s 0.16s var(--out) both; }
  small { font: 700 13px var(--body); color: #FFCB57; }
  b { font: 800 19px/1.15 var(--display); font-stretch: 112%; letter-spacing: -0.015em; }
  .tx span { font-size: 15px; line-height: 1.32; color: #D5DEE8; margin-top: 2px; }
  .v { display: inline-flex; align-items: center; gap: 3px; flex: none; font: 800 16px var(--display); color: #FFCB57; animation: in 0.4s 0.42s var(--out) both; }
  .v :global(svg) { width: 18px; height: 18px; }
  .md { position: relative; display: grid; flex: none; animation: stamp 0.7s 0.1s var(--spr) both; }
  /* Onda de agua: sale de la medalla justo con la gota del sonido. */
  .ring { position: absolute; inset: 6px; border-radius: 50%; border: 3px solid #FFB81F; opacity: 0; animation: ripple 0.9s 0.2s ease-out; }
  .s1 .ring { animation-iteration-count: 2; }
  .s2 { box-shadow: 0 5px 0 #0A0E14, 0 0 0 2px #E8590C, 0 22px 44px -14px #000B; }
  .s2 .ring { border-color: #FF9A66; animation-iteration-count: 3; }
  @keyframes down { from { opacity: 0; transform: translateY(-90px); } }
  @keyframes in { from { opacity: 0; transform: translateY(8px); } }
  @keyframes stamp { from { opacity: 0; transform: scale(0.3) rotate(-24deg); } }
  @keyframes ripple { from { opacity: 0.9; transform: scale(0.6); } to { opacity: 0; transform: scale(2.1); } }
</style>
