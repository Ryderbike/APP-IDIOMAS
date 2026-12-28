<script lang="ts">
  /** Ventana sobre la app: hoja desde abajo en el teléfono, centrada en el PC. Se cierra con Esc o tocando fuera. */
  import { onMount, type Snippet } from 'svelte';
  import { I } from '../lib/art';

  let { title, onclose, children }: { title: string; onclose: () => void; children: Snippet } = $props();
  let el = $state<HTMLDialogElement | null>(null);
  onMount(() => el?.showModal());
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog bind:this={el} aria-label={title} {onclose} onclick={(e) => { if (e.target === el) el?.close(); }}>
  <div class="in">
    <header><h2>{title}</h2><button class="mini" aria-label="Cerrar" onclick={() => el?.close()}>{@html I.close}</button></header>
    {@render children()}
  </div>
</dialog>

<style>
  dialog { border: 0; padding: 0; background: var(--surface); color: var(--ink); width: min(560px, 100%); max-width: none; max-height: min(84dvh, 780px); border-radius: 22px; animation: rise 0.35s var(--out); overflow: auto; overscroll-behavior: contain; }
  dialog::backdrop { background: #0A0F16A6; animation: fade 0.25s; }
  .in { padding: 20px 22px calc(env(safe-area-inset-bottom) + 24px); }
  header { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
  header h2 { font-size: 22px; }
  header .mini { padding: 0; width: 40px; flex: none; }
  @media (max-width: 699px) { dialog { margin: auto auto 0; border-radius: 22px 22px 0 0; } }
  @keyframes fade { from { opacity: 0; } }
</style>
