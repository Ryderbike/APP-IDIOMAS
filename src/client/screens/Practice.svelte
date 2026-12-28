<script lang="ts">
  /** Práctica: repaso del día, errores, oído, pronunciación, vocabulario y el cielo de frases. */
  import { onDestroy } from 'svelte';
  import type { PracticeKind } from '../../shared/path';
  import { app } from '../lib/app.svelte';
  import { I } from '../lib/art';
  import { canHear } from '../lib/hear';
  import { mistakes, seenLessons, type Play } from '../lib/play';
  import { progress } from '../lib/progress.svelte';
  import { SND } from '../lib/sound';
  import { speak, stopVoice } from '../lib/voice';
  import Review from './Review.svelte';

  const course = app.course!;
  let view = $state<'inicio' | 'cielo' | 'palabras'>('inicio');
  const errors = $derived(mistakes(course).length);
  const any = $derived(seenLessons(course).length > 0);
  const go = (p: Play) => { SND.tap(); app.start(p); };
  const practice = (what: PracticeKind) => go({ kind: 'practica', what });
  function see(v: typeof view) { SND.tap(); stopVoice(); view = v; document.querySelector('.scroll')?.scrollTo({ top: 0 }); }

  // ---------- lista de vocabulario ----------
  let q = $state('');
  const known = $derived([...progress.cards.values()].map((c) => ({ c, i: course.itemById.get(c.item_id)! })).filter((x) => x.i && x.i.kind !== 'grammar').sort((a, b) => a.i.text_en.localeCompare(b.i.text_en)));
  const found = $derived(q.trim() ? known.filter((x) => (x.i.text_en + ' ' + x.i.meaning_es).toLowerCase().includes(q.trim().toLowerCase())) : known);
  onDestroy(stopVoice);
</script>

{#if view !== 'inicio'}
  <button class="mini back" onclick={() => see('inicio')}>{@html I.back}Práctica</button>
{/if}

{#if view === 'cielo'}<Review />
{:else if view === 'palabras'}
  <div class="head"><h1>Tus palabras y frases</h1><p>{known.length} hasta ahora. Las barras muestran qué tan firme está cada una.</p></div>
  <label class="sr" for="q">Buscar</label>
  <input id="q" class="input" placeholder="Buscar en inglés o español" bind:value={q} autocomplete="off" />
  <ul class="words">
    {#each found.slice(0, 300) as { c, i } (i.id)}
      <li><button class="mini" aria-label="Oír: {i.text_en}" onclick={() => void speak(null, i.text_en, course.cast[course.lessonById.get(i.lesson_id)?.character ?? 'chispa'])}>{@html I.play}</button>
        <div><b lang="en">{i.text_en}</b><span>{i.meaning_es}</span></div>
        <span class="lvl" role="img" aria-label="Firmeza {Math.min(4, c.step + 1)} de 4">{#each Array(4) as _, k (k)}<i class:on={k < (c.streak_correct ? c.step + 1 : 0)}></i>{/each}</span></li>
    {:else}<li class="none muted">{q ? 'Nada con esa búsqueda.' : 'Termina una sesión y aquí aparecen tus palabras.'}</li>{/each}
  </ul>
{:else}
  <div class="head"><h1>Práctica</h1><p>Lo que ya viste, justo cuando estás por olvidarlo.</p></div>

  <section class="hero">
    <div>
      <h2>Repaso de hoy</h2>
      <p>{#if progress.due.length}{progress.due.length} {progress.due.length === 1 ? 'cosa pide' : 'cosas piden'} una vuelta: palabras, frases y reglas.{:else if any}Estás al día. Vuelve mañana.{:else}Termina tu primera sesión y mañana empieza el repaso.{/if}</p>
      <button class="btn white" disabled={!progress.due.length} onclick={() => go({ kind: 'repaso' })}>Empezar repaso</button>
    </div>
    <span class="big num" aria-hidden="true">{progress.due.length}</span>
  </section>

  <div class="grid">
    <button class="card it" disabled={!errors} onclick={() => go({ kind: 'errores' })}><span class="ic" style="--c:var(--bad)">{@html I.repeat}</span><b>Tus errores</b><small>{errors ? `${errors >= 40 ? '40 o más' : errors} para corregir` : 'Nada pendiente'}</small></button>
    <button class="card it" disabled={!any} onclick={() => practice('escucha')}><span class="ic" style="--c:var(--c1)">{@html I.ear}</span><b>Oído</b><small>Entender a la primera</small></button>
    {#if canHear() && progress.settings.speaking !== '0'}<button class="card it" disabled={!any} onclick={() => practice('habla')}><span class="ic" style="--c:var(--c2)">{@html I.mic}</span><b>Pronunciación</b><small>Dilo en voz alta</small></button>{/if}
    <button class="card it" disabled={!any} onclick={() => practice('palabras')}><span class="ic" style="--c:var(--c3)">{@html I.words}</span><b>Vocabulario</b><small>Parejas y significados</small></button>
  </div>

  <div class="links">
    <button class="card ln" onclick={() => see('cielo')}><span class="ic n">{@html I.sky}</span><span><b>Cielo de frases</b><small>Repasa a tu ritmo, estrella por estrella</small></span>{@html I.arrow}</button>
    <button class="card ln" onclick={() => see('palabras')}><span class="ic" style="--c:var(--ink)">{@html I.book}</span><span><b>Lista de palabras</b><small>Todo lo que has aprendido, con audio</small></span>{@html I.arrow}</button>
  </div>
{/if}

<style>
  .back { margin-bottom: 14px; background: var(--surface); box-shadow: inset 0 0 0 2px var(--line); }
  .hero { display: flex; justify-content: space-between; align-items: center; gap: 12px; background: var(--c1); color: #fff; border-radius: 20px; box-shadow: 0 5px 0 var(--c1e); padding: 20px 22px; margin-bottom: 20px; overflow: hidden; }
  .hero h2 { font-size: 24px; }
  .hero p { margin: 4px 0 14px; max-width: 34ch; line-height: 1.4; }
  .hero .btn:disabled { background: #ffffff30; color: #ffffffc0; box-shadow: none; }
  .big { font: 900 104px/0.8 var(--display); font-stretch: 122%; letter-spacing: -0.05em; opacity: 0.22; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .it { display: grid; justify-items: start; text-align: left; gap: 2px; box-shadow: 0 4px 0 var(--line); transition: transform 0.08s, box-shadow 0.08s; }
  .it:not(:disabled):active { transform: translateY(4px); box-shadow: none; }
  .it:disabled { opacity: 0.55; }
  .it b, .ln b { font: 800 17px var(--display); display: block; }
  small { color: var(--mute); font-size: 14px; line-height: 1.3; }
  .ic { width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center; background: var(--c); color: var(--surface); margin-bottom: 8px; flex: none; }
  :global([data-theme='dark']) .it .ic { color: #fff; }
  .ic.n { background: #17243B; color: #FFB81F; }
  .ic :global(svg) { width: 26px; height: 26px; }
  .links { display: grid; gap: 12px; margin-top: 24px; }
  .ln { display: flex; align-items: center; gap: 14px; text-align: left; padding: 12px 16px; }
  .ln .ic { margin: 0; }
  .ln > span:nth-child(2) { flex: 1; }
  .ln > :global(svg) { width: 22px; height: 22px; color: var(--mute); }
  .words { list-style: none; margin: 14px 0 0; padding: 0; }
  .words li { display: grid; grid-template-columns: 44px 1fr auto; gap: 12px; align-items: center; padding: 10px 0; border-bottom: 2px solid var(--line); }
  .words li.none { display: block; padding: 20px 0; border: 0; }
  .words .mini { width: 44px; height: 44px; padding: 0; color: var(--c1); }
  .words b { display: block; line-height: 1.3; }
  .words div span { color: var(--mute); font-size: 15px; }
  .lvl { display: flex; align-items: flex-end; gap: 3px; }
  .lvl i { width: 6px; border-radius: 3px; background: var(--node); height: 8px; }
  .lvl i:nth-child(2) { height: 13px; } .lvl i:nth-child(3) { height: 18px; } .lvl i:nth-child(4) { height: 23px; }
  .lvl i.on { background: var(--ok); }
</style>
