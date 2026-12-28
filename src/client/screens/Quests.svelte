<script lang="ts">
  import { MONTH_GOAL, monthQuests } from '../../shared/rewards';
  import Character from '../components/Character.svelte';
  import QuestList from '../components/QuestList.svelte';
  import { app } from '../lib/app.svelte';
  import { I } from '../lib/art';
  import { MONTHS } from '../lib/format';
  import { progress } from '../lib/progress.svelte';
  import { SND } from '../lib/sound';

  const month = $derived(progress.today.slice(0, 7));
  const n = $derived(monthQuests(progress.wallet.claimed, month));
  const prize = $derived(`mes-${month}`);
  const left = $derived.by(() => {
    const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: progress.tz, hour: 'numeric', hour12: false }).format(progress.now));
    return Math.max(1, 24 - (h % 24));
  });
  async function claim() {
    if (await progress.claim(prize, 100)) { SND.chest(); app.notify('+100 voltios. Reto del mes superado.'); }
  }
</script>

<section class="month">
  <div>
    <small>Reto de {MONTHS[Number(month.slice(5)) - 1]}</small>
    <h1>Completa {MONTH_GOAL} misiones</h1>
    <div class="row"><div class="meter" style="--c:var(--volt)"><i style="width:{Math.min(100, (100 * n) / MONTH_GOAL)}%"></i></div><b class="num">{n}/{MONTH_GOAL}</b></div>
    {#if n >= MONTH_GOAL}<button class="btn gold" disabled={progress.wallet.claimed.has(prize)} onclick={claim}>{progress.wallet.claimed.has(prize) ? 'Cobrado' : 'Cobrar 100 voltios'}</button>{/if}
  </div>
  <Character id="chispa" size={124} cls={progress.claimable.length ? 'happy' : ''} />
</section>

<div class="ttl"><h2>Misiones de hoy</h2><span class="muted small num">Quedan {left} h</span></div>
<section class="card"><QuestList /></section>

<button class="card shop" onclick={() => { SND.tap(); app.go('tienda'); }}><span class="ic">{@html I.n_tienda}</span><span><b>Tienda</b><small>Tienes {progress.wallet.volts} voltios. Protege tu racha o viste a Chispa.</small></span>{@html I.arrow}</button>

<style>
  .month { display: flex; align-items: center; gap: 10px; background: var(--c2); color: #fff; border-radius: 20px; box-shadow: 0 5px 0 var(--c2e); padding: 18px 14px 18px 22px; }
  .month > div:first-child { flex: 1; }
  .month small { font-weight: 700; font-size: 15px; }
  .month h1 { font-size: 25px; margin: 2px 0 14px; }
  .month .meter { flex: 1; background: #00000040; }
  .month .btn { margin-top: 14px; }
  .row { display: flex; align-items: center; gap: 12px; }
  .ttl { display: flex; align-items: baseline; justify-content: space-between; margin: 28px 2px 10px; }
  .ttl h2 { font-size: 22px; }
  .card { padding: 20px; }
  .shop { width: 100%; display: flex; align-items: center; gap: 14px; text-align: left; margin-top: 16px; padding: 14px 16px; }
  .shop > span:nth-child(2) { flex: 1; }
  .shop b { display: block; font: 800 17px var(--display); }
  .shop small { color: var(--mute); font-size: 14px; }
  .shop > :global(svg) { width: 22px; color: var(--mute); }
  .ic { width: 46px; height: 46px; border-radius: 14px; background: var(--volt); color: #4A3000; display: grid; place-items: center; flex: none; }
  .ic :global(svg) { width: 26px; }
</style>
