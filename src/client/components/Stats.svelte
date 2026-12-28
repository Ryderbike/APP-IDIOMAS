<script lang="ts">
  /** Racha, voltios y XP. En el teléfono va arriba; en el PC, en la columna derecha. */
  import { app } from '../lib/app.svelte';
  import { I } from '../lib/art';
  import { progress } from '../lib/progress.svelte';
  import { setMuted, SND } from '../lib/sound';
  import { stopVoice } from '../lib/voice';

  const muted = $derived(progress.settings.sound === '0');
  function toggleMute() {
    const m = !muted;
    setMuted(m);
    stopVoice();
    void progress.setSetting('sound', m ? '0' : '1');
    if (!m) SND.tap();
  }
  const go = (t: 'progreso' | 'tienda') => { SND.tap(); app.go(t); };
</script>

<div class="st num">
  <button class:dim={!progress.streak.todayMet} onclick={() => go('progreso')} aria-label="Racha: {progress.streak.current} días">{@html I.flame}<b class="f">{progress.streak.current}</b></button>
  <button onclick={() => go('tienda')} aria-label="{progress.wallet.volts} voltios. Abrir la tienda">{@html I.volt}<b class="v">{progress.wallet.volts}</b></button>
  <button onclick={() => go('progreso')} aria-label="{progress.totalXp} XP en total"><span class="xp">XP</span><b>{progress.totalXp.toLocaleString('es')}</b></button>
  {#if progress.boosted}<span class="boost" title="XP doble activo">{@html I.double}</span>{/if}
  <button class="snd" onclick={toggleMute} aria-label={muted ? 'Activar sonido' : 'Silenciar'}>{@html muted ? I.mute : I.play}</button>
</div>

<style>
  .st { display: flex; align-items: center; gap: 2px; max-width: 632px; margin: 0 auto; }
  button { background: none; border: 0; border-radius: 12px; min-height: 44px; padding: 0 10px; display: inline-flex; align-items: center; gap: 6px; }
  b { font: 800 17px var(--display); }
  button :global(svg) { width: 25px; height: 25px; }
  .f { color: var(--pri-ink); } .v { color: var(--volt-ink); }
  .dim { filter: grayscale(1); opacity: 0.75; }
  .xp { font: 850 12px var(--display); color: #fff; background: var(--c1); border-radius: 7px; padding: 4px 6px; line-height: 1; }
  .snd { margin-left: auto; color: var(--mute); }
  .snd :global(svg) { width: 22px; height: 22px; }
  .boost :global(svg) { width: 28px; height: 28px; }
  @media (hover: hover) { button:hover { background: var(--surface-2); } }
</style>
