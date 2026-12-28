<script lang="ts">
  import { progress } from '../lib/progress.svelte';
  const xp = $derived(progress.todayRow?.xp ?? 0);
  const pct = $derived(Math.min(1, xp / progress.goal));
  const C = 2 * Math.PI * 26;
</script>

<section class="card goal">
  <svg viewBox="0 0 64 64" role="img" aria-label="{xp} de {progress.goal} XP hoy"><circle cx="32" cy="32" r="26" stroke="var(--node)" /><circle cx="32" cy="32" r="26" stroke={pct >= 1 ? 'var(--ok)' : 'var(--pri)'} stroke-dasharray="{C * pct} {C}" stroke-linecap="round" transform="rotate(-90 32 32)" opacity={pct ? 1 : 0} class="v" /></svg>
  <div>
    <b class="num">{pct >= 1 ? `${xp} XP hoy` : `${xp} de ${progress.goal} XP hoy`}</b>
    <p>{#if progress.streak.todayMet}Meta de {progress.goal} cumplida. La racha está a salvo.
      {:else if progress.streak.current}Faltan {progress.goal - xp} XP para no cortar {progress.streak.current === 1 ? 'tu racha' : `${progress.streak.current} días de racha`}.
      {:else}Una sesión corta y empiezas racha.{/if}</p>
  </div>
</section>

<style>
  .goal { display: flex; align-items: center; gap: 16px; }
  svg { width: 60px; height: 60px; flex: none; }
  circle { fill: none; stroke-width: 9; }
  .v { transition: stroke-dasharray 0.8s var(--out); }
  b { font: 800 17px var(--display); }
  p { margin: 2px 0 0; font-size: 14px; line-height: 1.35; color: var(--mute); }
</style>
