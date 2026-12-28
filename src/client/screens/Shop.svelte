<script lang="ts">
  import { MAX_FREEZES, SHOP, type ShopId } from '../../shared/rewards';
  import { app } from '../lib/app.svelte';
  import { I } from '../lib/art';
  import { clock } from '../lib/format';
  import { progress } from '../lib/progress.svelte';
  import { SND } from '../lib/sound';
  import { nudge } from '../lib/sync.svelte';

  const w = $derived(progress.wallet);
  let clockNow = $state(Date.now());
  $effect(() => { const t = setInterval(() => (clockNow = Date.now()), 1_000); return () => clearInterval(t); });
  const boostLeft = $derived(w.boostUntil - clockNow);

  async function buy(id: ShopId) {
    if (!(await progress.buy(id))) { SND.bad(); app.notify(`Te faltan ${SHOP[id].cost - w.volts} voltios. Se ganan con sesiones, misiones y cofres.`, 'warn'); return; }
    SND.chest();
    nudge();
    if (id === 'protector') app.notify('Protector listo. Se usa solo el día que te haga falta.');
    else app.notify('XP doble encendido. Tienes 15 minutos.');
  }
</script>

<div class="head"><h1>Tienda</h1><p>Los voltios se ganan estudiando. Aquí no se paga con dinero.</p></div>

<div class="card bal"><span class="v num">{@html I.volt}{w.volts}</span><span class="muted small">5 por sesión, más misiones y cofres</span></div>

<h2 class="section-title">Ayudas</h2>
<ul class="list">
  <li class="card it">
    <span class="ic">{@html I.shield}</span>
    <div><b>{SHOP.protector.title}</b><p>{SHOP.protector.text}</p><small class="num">Tienes {progress.streak.freezes} de {MAX_FREEZES}</small></div>
    <button class="btn gold num" disabled={progress.streak.freezes >= MAX_FREEZES} onclick={() => buy('protector')}>{#if progress.streak.freezes >= MAX_FREEZES}Lleno{:else}{SHOP.protector.cost}{@html I.volt}{/if}</button>
  </li>
  <li class="card it">
    <span class="ic">{@html I.double}</span>
    <div><b>{SHOP.doble.title}</b><p>{SHOP.doble.text}</p></div>
    <button class="btn gold num" disabled={boostLeft > 0} onclick={() => buy('doble')}>{#if boostLeft > 0}{clock(boostLeft)}{:else}{SHOP.doble.cost}{@html I.volt}{/if}</button>
  </li>
</ul>

<style>
  .bal { display: flex; align-items: center; gap: 6px 16px; flex-wrap: wrap; padding: 12px 18px; }
  .v { display: inline-flex; align-items: center; gap: 6px; font: 850 28px var(--display); }
  .v :global(svg) { width: 30px; height: 30px; }
  .it { display: grid; grid-template-columns: 52px 1fr auto; gap: 14px; align-items: center; }
  .ic :global(svg) { width: 52px; height: 52px; }
  b { font: 800 17px var(--display); }
  p { margin: 2px 0 0; font-size: 14px; line-height: 1.35; color: var(--mute); }
  small { font-weight: 700; font-size: 13px; }
  .gold { gap: 4px; padding: 0 14px; min-width: 84px; }
  .gold:not(:disabled) :global(path) { fill: #7A4A00; }
</style>
