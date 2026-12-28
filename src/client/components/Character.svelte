<script lang="ts">
  import { mascotSvg } from '../lib/cast';

  let { size = 56, cls = '', el = $bindable(null) }: { size?: number; cls?: string; el?: HTMLSpanElement | null } = $props();
</script>

<span bind:this={el} class="ch {cls}" style="width:{size}px;height:{size}px">{@html mascotSvg()}</span>
