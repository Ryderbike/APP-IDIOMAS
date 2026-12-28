<script lang="ts">
  import { mountMascot, onScreen, type Mascot, type Mood } from '../lib/cast';

  let { size = 56, mood = 'idle', el = $bindable(null) }: { size?: number; mood?: Mood; el?: HTMLSpanElement | null } = $props();
  let box = $state<HTMLSpanElement | null>(null);
  let m = $state.raw<Mascot | null>(null);

  $effect(() => {
    if (!el || !box) return;
    const host = el;
    const now = mountMascot(box, { mood: 'idle', crop: size < 72 ? 'bust' : undefined });
    onScreen.set(host, now);
    m = now;
    // voice.ts pone y quita la clase "talk" mientras suena la voz.
    const talk = () => now.talk(host.classList.contains('talk'));
    const watch = new MutationObserver(talk);
    watch.observe(host, { attributes: true, attributeFilter: ['class'] });
    talk();
    return () => { watch.disconnect(); onScreen.delete(host); now.destroy(); };
  });
  $effect(() => m?.mood(mood));
</script>

<span bind:this={el} class="ch" style="width:{size}px;height:{size}px"><span bind:this={box} class="ch-box"></span></span>
