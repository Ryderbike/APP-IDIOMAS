<script lang="ts">
  import type { Quest } from '../../shared/rewards';
  import { app } from '../lib/app.svelte';
  import { I } from '../lib/art';
  import { progress } from '../lib/progress.svelte';
  import { SND } from '../lib/sound';
  import { nudge } from '../lib/sync.svelte';

  async function claim(q: Quest) {
    const v = await progress.claimQuest(q);
    if (!v) return;
    SND.chest();
    nudge();
    app.notify(`+${v} voltios. Misión cumplida.`);
  }
</script>

<ul class="q">
  {#each progress.quests as q (q.id)}
    {@const taken = progress.wallet.claimed.has(q.id)}
    {@const full = q.have >= q.need}
    <li class:taken>
      <div class="t"><b>{q.text}</b><div class="row"><div class="meter" style="--c:{full ? 'var(--ok)' : 'var(--volt)'}"><i style="width:{(100 * q.have) / q.need}%"></i></div><span class="num">{q.have}/{q.need}</span></div></div>
      {#if taken}<span class="ok" title="Cobrada">{@html I.check}</span>
      {:else if full}<button class="btn gold" onclick={() => claim(q)}>+{q.volts}{@html I.volt}</button>
      {:else}<span class="pz num">{q.volts}{@html I.volt}</span>{/if}
    </li>
  {/each}
</ul>

<style>
  .q { list-style: none; margin: 0; padding: 0; display: grid; gap: 16px; }
  li { display: grid; grid-template-columns: 1fr auto; gap: 14px; align-items: center; }
  .t { display: grid; gap: 6px; }
  .t b { font-size: 15px; line-height: 1.25; }
  .row { display: flex; align-items: center; gap: 10px; font-size: 13px; color: var(--mute); }
  .meter { flex: 1; height: 12px; }
  .taken .t { opacity: 0.6; }
  .pz { display: inline-flex; align-items: center; gap: 3px; font: 800 15px var(--display); color: var(--mute); min-width: 52px; justify-content: flex-end; }
  .pz :global(svg) { width: 18px; height: 18px; }
  .btn { min-height: 40px; padding: 0 12px; font-size: 15px; gap: 4px; animation: pop 0.4s var(--spr); }
  .btn :global(path) { fill: #7A4A00; }
  .ok { width: 32px; height: 32px; border-radius: 50%; background: var(--ok); color: #fff; display: grid; place-items: center; }
  .ok :global(svg) { width: 18px; height: 18px; }
</style>
