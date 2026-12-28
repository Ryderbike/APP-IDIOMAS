<script lang="ts">
  import type { OutfitId } from '../../shared/rewards';
  import type { CharacterId } from '../../shared/types';
  import { charSvg } from '../lib/cast';
  import { progress } from '../lib/progress.svelte';

  let { id, size = 56, cls = '', outfit, el = $bindable(null) }: { id: CharacterId; size?: number; cls?: string; /** Para probar un traje en la tienda. */ outfit?: OutfitId; el?: HTMLSpanElement | null } = $props();
  const svg = $derived(charSvg(id, outfit ?? progress.outfit));
</script>

<span bind:this={el} class="ch ch-{id} {cls}" data-who={id} style="width:{size}px;height:{size}px">{@html svg}</span>
