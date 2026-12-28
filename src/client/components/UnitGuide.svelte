<script lang="ts">
  /** Guía de la unidad: qué vas a poder hacer, reglas y frases con audio. */
  import { chunksOf, lessonWords } from '../../shared/path';
  import type { Item, Lesson, Unit } from '../../shared/types';
  import { app } from '../lib/app.svelte';
  import { I } from '../lib/art';
  import { speak, stopVoice } from '../lib/voice';
  import Modal from './Modal.svelte';

  let { unit, onclose }: { unit: Unit; onclose: () => void } = $props();
  const course = app.course!;
  const ls = $derived(unit.lessons.map((id) => course.lessonById.get(id)!));
  const rules = $derived(ls.filter((l) => l.grammar_es && !/^repaso/i.test(l.grammar_es)));
  let view = $state<'frases' | 'reglas' | 'palabras'>('frases');
  const hear = (l: Lesson, i: Item) => void speak(null, i.text_en, course.cast[l.character]);
</script>

<Modal title={unit.title_es} onclose={() => { stopVoice(); onclose(); }}>
  <div class="seg">
    {#each [['frases', 'Frases'], ['palabras', 'Palabras'], ['reglas', 'Reglas']] as [k, t] (k)}<button class="mini" aria-pressed={view === k} onclick={() => (view = k as typeof view)}>{t}</button>{/each}
  </div>
  {#if view === 'reglas'}
    <ul class="g">{#each rules as l (l.id)}<li><b>{l.grammar_es.charAt(0).toUpperCase() + l.grammar_es.slice(1)}</b><span>{l.can_do_es}</span></li>{/each}</ul>
  {:else}
    <ul class="g">
      {#each ls as l (l.id)}
        {#each view === 'frases' ? chunksOf(l) : lessonWords(l) as i (i.id)}
          <li class="p"><button class="mini" aria-label="Oír: {i.text_en}" onclick={() => hear(l, i)}>{@html I.play}</button><div><b lang="en">{i.text_en}</b><span>{i.meaning_es}</span></div></li>
        {/each}
      {/each}
    </ul>
  {/if}
</Modal>

<style>
  .seg { display: flex; gap: 6px; margin-bottom: 10px; }
  .g { list-style: none; margin: 0; padding: 0; }
  li { display: grid; gap: 1px; padding: 11px 0; border-top: 2px solid var(--line); }
  li:first-child { border: 0; }
  .p { grid-template-columns: 44px 1fr; gap: 12px; align-items: center; }
  .p .mini { width: 44px; height: 44px; padding: 0; color: var(--c1); }
  b { display: block; font-size: 17px; line-height: 1.3; }
  span { color: var(--mute); font-size: 15px; }
</style>
