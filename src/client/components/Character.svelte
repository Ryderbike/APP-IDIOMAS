<script lang="ts">
  import type { CharacterId } from '../../shared/types';
  import { charSvg } from '../lib/art';

  let { id, size = 56, cls = '', el = $bindable(null) }: { id: CharacterId; size?: number; cls?: string; el?: HTMLSpanElement | null } = $props();
</script>

<span bind:this={el} class="ch ch-{id} {cls}" data-who={id} style="width:{size}px;height:{size}px">{@html charSvg(id)}</span>
