<script lang="ts">
  import { app } from '../lib/app.svelte';
</script>

<div class="wrap" class:play={!!app.play} aria-live="polite">
  {#if app.toast}
    {#key app.toast.id}
      <div class="toast {app.toast.kind}" role="status">{app.toast.text}</div>
    {/key}
  {/if}
</div>

<style>
  .wrap { position: fixed; left: 0; right: 0; bottom: calc(env(safe-area-inset-bottom) + 82px); display: grid; place-items: center; pointer-events: none; z-index: 100; padding: 0 16px; }
  .wrap.play { bottom: auto; top: calc(env(safe-area-inset-top) + 66px); }
  .toast { max-width: 460px; padding: 12px 18px; border-radius: 14px; background: #17202C; color: #fff; font-size: 15px; line-height: 1.4; box-shadow: 0 12px 32px -12px #000a, 0 0 0 1px #ffffff1f; animation: drop 0.4s var(--out) both; text-align: center; }
  .toast.warn { background: #4A3300; color: #FFE9B8; }
  @keyframes drop { from { opacity: 0; transform: translateY(-14px); } }
</style>
