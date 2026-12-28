<script lang="ts">
  /** Columna derecha del PC: datos, meta del día, misiones y repaso. */
  import { app } from '../lib/app.svelte';
  import { progress } from '../lib/progress.svelte';
  import { SND } from '../lib/sound';
  import Goal from './Goal.svelte';
  import QuestList from './QuestList.svelte';
  import Stats from './Stats.svelte';
</script>

<div class="r">
  <Stats />
  <Goal />
  {#if app.tab !== 'misiones'}
    <section class="card"><h3>Misiones de hoy</h3><QuestList /></section>
  {/if}
  {#if progress.due.length && app.tab !== 'practica'}
    <section class="card due">
      <h3>{progress.due.length === 1 ? 'Una cosa por repasar' : `${progress.due.length} cosas por repasar`}</h3>
      <p class="muted small">Justo antes de que se te olviden. Toma unos 3 minutos.</p>
      <button class="btn ghost block" onclick={() => { SND.tap(); app.start({ kind: 'repaso' }); }}>Repasar ahora</button>
    </section>
  {/if}
</div>

<style>
  .r { display: grid; gap: 14px; }
  .card { display: grid; gap: 14px; }
  h3 { font-size: 18px; }
  .due { gap: 8px; }
</style>
