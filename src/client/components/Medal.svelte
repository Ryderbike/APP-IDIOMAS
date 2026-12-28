<script lang="ts">
  /** Medalla de un logro: gris sin ganar, amarilla ganada y naranja con todos los escalones. */
  import type { Badge } from '../../shared/badges';
  import { BADGE_ICON } from '../lib/badges.svelte';

  let { badge, size = 64 }: { badge: Pick<Badge, 'id' | 'tier' | 'tiers'>; size?: number } = $props();
</script>

<span class="medal" class:on={badge.tier > 0} class:full={badge.tier === badge.tiers} style="--s:{size}px">
  <svg viewBox="0 0 64 64" aria-hidden="true"><path class="edge" d="M32 6 55 19.5v28L32 61 9 47.5v-28z" /><path class="face" d="M32 3 55 16.5v28L32 58 9 44.5v-28z" /><path class="glint" d="M32 3 55 16.5v5L32 8 9 21.5v-5z" /></svg>
  <span class="ic">{@html BADGE_ICON[badge.id]}</span>
</span>

<style>
  .medal { position: relative; display: inline-grid; place-items: center; width: var(--s); height: var(--s); flex: none; color: var(--node-ink); --face: var(--node); --edge-c: var(--node-edge); --glint: #ffffff2e; }
  .medal.on { color: #4A3000; --face: var(--volt); --edge-c: var(--volt-edge); --glint: var(--volt-hi); }
  .medal.full { color: #fff; --face: var(--pri); --edge-c: var(--pri-edge); --glint: #FF9A66; }
  .medal > svg, .ic { grid-area: 1 / 1; }
  .medal > svg { width: 100%; height: 100%; }
  .edge { fill: var(--edge-c); stroke: var(--edge-c); stroke-width: 4; stroke-linejoin: round; }
  .face { fill: var(--face); stroke: var(--face); stroke-width: 4; stroke-linejoin: round; }
  .glint { fill: var(--glint); }
  .ic { margin-top: -5%; }
  .ic :global(svg) { width: calc(var(--s) * 0.42); height: calc(var(--s) * 0.42); }
  /* La llama, el rayo y el escudo traen colores propios: aquí van de un solo color. */
  .ic :global(path[fill^='var']), .ic :global(path[fill='#3A7BE0']), .ic :global(path[fill='#2A62BD']) { fill: currentColor; }
  .ic :global(path[fill='var(--volt-hi)']), .ic :global(path[fill='#fff']) { fill: var(--face); }
</style>
