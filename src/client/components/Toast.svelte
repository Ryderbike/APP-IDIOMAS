<script lang="ts">
  import { app } from '../lib/app.svelte';
</script>

<div class="wrap" aria-live="polite">
  {#if app.toast}
    {#key app.toast.id}
      <div class="toast {app.toast.kind}" role="status">{app.toast.text}</div>
    {/key}
  {/if}
</div>

<style>
  .wrap { position: fixed; left: 0; right: 0; bottom: calc(env(safe-area-inset-bottom) + 76px); display: grid; place-items: center; pointer-events: none; z-index: 100; padding: 0 16px; }
  .toast {
    max-width: 440px; padding: 11px 16px; border-radius: 14px; background: var(--ink); color: #fff; font-size: 15px; line-height: 1.4;
    box-shadow: 0 10px 30px -10px #1e2a3a99; animation: drop 0.5s var(--spr) both; text-align: center;
  }
  .toast.warn { background: #3B2F14; color: #FFF3C4; }
  @keyframes drop { from { opacity: 0; transform: translateY(16px) scale(0.95); } }
</style>
