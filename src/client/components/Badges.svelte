<script lang="ts">
  /** Logros en Progreso: los que están más cerca y todas las medallas por grupo. Un toque muestra los escalones. */
  import { BADGE_GROUPS, badgeVolts, nearest, type BadgeId } from '../../shared/badges';
  import { I } from '../lib/art';
  import { medals } from '../lib/badges.svelte';
  import { SND } from '../lib/sound';
  import Medal from './Medal.svelte';
  import Modal from './Modal.svelte';

  const list = $derived(medals.list);
  const near = $derived(nearest(list));
  const won = $derived(list.reduce((n, b) => n + b.tier, 0));
  const all = $derived(list.reduce((n, b) => n + b.tiers, 0));
  let openId = $state<BadgeId | null>(null);
  const open = $derived(list.find((b) => b.id === openId));
  const show = (id: BadgeId) => { SND.tap(); openId = id; };
</script>

<div class="ttl"><h2 class="section-title">Logros</h2><span class="muted small num">{won} de {all} escalones</span></div>

{#if near.length}
  <h3>Estás cerca</h3>
  <ul class="list near">
    {#each near as b (b.id)}
      <li><button class="card row" onclick={() => show(b.id)}>
        <Medal badge={b} size={58} />
        <span class="tx"><b>{b.title}</b><span>{b.text}</span><span class="bar num"><span class="meter" style="--c:var(--volt)"><i style="width:{(100 * b.have) / b.need}%"></i></span><small>{b.have}/{b.need}</small></span></span>
      </button></li>
    {/each}
  </ul>
{/if}

{#each BADGE_GROUPS as [group, name] (group)}
  <h3>{name}</h3>
  <ul class="grid">
    {#each list.filter((b) => b.group === group) as b (b.id)}
      <li><button class="card cell" class:off={!b.tier} onclick={() => show(b.id)}>
        <Medal badge={b} size={62} />
        <b>{b.title}</b>
        <span class="pips" role="img" aria-label="{b.tier} de {b.tiers} escalones">{#each b.steps as s, k (s.n)}<i class:on={k < b.tier}></i>{/each}</span>
      </button></li>
    {/each}
  </ul>
{/each}

{#if open}
  <Modal title={open.title} onclose={() => (openId = null)}>
    <div class="big"><Medal badge={open} size={112} /><p>{open.tier === open.tiers ? 'Logro completo. Ganaste todos los escalones.' : `Vas en ${open.have} de ${open.need}.`}</p></div>
    <ol class="steps">
      {#each open.steps as s, k (s.n)}
        <li class:on={k < open.tier}><i>{#if k < open.tier}{@html I.check}{:else}{k + 1}{/if}</i><span>{k < open.tier ? s.won : s.text}</span><small class="num">{@html I.volt}{badgeVolts(k + 1)}</small></li>
      {/each}
    </ol>
  </Modal>
{/if}

<style>
  .ttl { display: flex; align-items: baseline; justify-content: space-between; }
  h3 { font-size: 16px; color: var(--mute); margin: 18px 0 8px; }
  .ttl + h3 { margin-top: 0; }
  button { width: 100%; }
  .row { display: flex; align-items: center; gap: 14px; text-align: left; padding: 12px 14px; }
  .tx { flex: 1; display: grid; font-size: 14px; color: var(--mute); }
  .tx b { font: 800 17px var(--display); color: var(--ink); }
  .bar { display: flex; align-items: center; gap: 10px; margin-top: 6px; }
  .bar .meter { flex: 1; height: 10px; display: block; }
  .grid { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 8px; }
  .grid li { display: grid; }
  .cell { display: grid; justify-items: center; align-content: start; gap: 6px; padding: 12px 6px; text-align: center; }
  .cell b { font: 750 14px/1.2 var(--display); min-height: 2.4em; display: grid; place-items: center; text-wrap: balance; }
  .cell.off b { color: var(--mute); }
  .pips { display: flex; gap: 4px; }
  .pips i { width: 8px; height: 8px; border-radius: 50%; background: var(--node); }
  .pips i.on { background: var(--volt); box-shadow: 0 0 0 1px var(--volt-edge); }
  .big { display: grid; justify-items: center; gap: 10px; margin: 4px 0 16px; text-align: center; }
  .big p { margin: 0; color: var(--mute); }
  .steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  .steps li { display: flex; align-items: center; gap: 12px; padding: 9px 0; color: var(--mute); border-top: 2px solid var(--line); line-height: 1.35; }
  .steps li.on { color: var(--ink); }
  .steps i { width: 28px; height: 28px; flex: none; border-radius: 50%; display: grid; place-items: center; background: var(--node); font: 800 14px var(--display); }
  .steps li.on i { background: var(--volt); color: #3A2600; }
  .steps i :global(svg) { width: 15px; height: 15px; }
  .steps span { flex: 1; }
  .steps small { display: inline-flex; align-items: center; gap: 2px; font-weight: 700; }
  .steps small :global(svg) { width: 14px; height: 14px; }
</style>
