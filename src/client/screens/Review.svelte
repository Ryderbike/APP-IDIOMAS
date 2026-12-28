<script lang="ts">
  /**
   * Cielo de repaso (modo noche). Cada frase aprendida es una estrella; las naranjas toca repasarlas hoy.
   * Repaso activo: ves el significado en español, intentas recordarla en inglés y luego la oyes.
   */
  import { onDestroy, tick } from 'svelte';
  import { ulid } from '../../shared/ids';
  import { XP } from '../../shared/stats';
  import type { CharacterId } from '../../shared/types';
  import Character from '../components/Character.svelte';
  import { app } from '../lib/app.svelte';
  import { I } from '../lib/art';
  import { progress } from '../lib/progress.svelte';
  import { SND } from '../lib/sound';
  import { nudge } from '../lib/sync.svelte';
  import { speak, stopVoice } from '../lib/voice';

  const course = app.course!;
  const sessionId = ulid();
  const startedAt = new Date().toISOString();
  let graded = $state(0);
  let gainedXp = 0;

  const chunks = $derived(
    [...progress.cards.values()]
      .filter((c) => { const k = course.itemById.get(c.item_id)?.kind; return !!k && k !== 'grammar'; })
      .sort((a, b) => (a.due_on < b.due_on ? -1 : 1)),
  );
  const dueIds = $derived(new Set(progress.due.map((d) => d.item_id)));
  const dueChunks = $derived(chunks.filter((c) => dueIds.has(c.item_id)));
  const stars = $derived(chunks.slice(0, 24));

  const hash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
  const pos = (id: string, k: number) => {
    const h = hash(id);
    // Rejilla suelta para que no se encimen: 4 columnas, filas alternadas y un desorden pequeño.
    const col = k % 4, row = Math.floor(k / 4);
    return { x: 10.5 + col * 25 + (row % 2) * 4 + (h % 4), y: 7 + row * 16 + ((h >> 8) % 5) };
  };

  // Tarjeta actual
  let current = $state<string | null>(null);
  let revealed = $state(false);
  let sessionQueue = $state<string[]>([]);
  let face = $state<HTMLSpanElement | null>(null);
  let enEl = $state<HTMLDivElement | null>(null);
  let shownAt = 0;
  let replays = 0;

  const item = $derived(current ? course.itemById.get(current) : undefined);
  const who = $derived<CharacterId>(item ? course.lessonById.get(item.lesson_id)?.character ?? 'chispa' : 'chispa');

  function open(id: string) {
    SND.drop();
    stopVoice();
    current = id;
    revealed = false;
    shownAt = Date.now();
    replays = 0;
  }
  function startDue() {
    sessionQueue = dueChunks.map((c) => c.item_id).slice(1);
    if (dueChunks[0]) open(dueChunks[0].item_id);
  }
  async function reveal() {
    revealed = true;
    SND.tap();
    await tick();
    hear();
  }
  function hear() {
    replays++;
    if (item) void speak(enEl, item.text_en, course.cast[who], { face });
  }

  async function grade(g: 0 | 2 | 3) {
    if (!item) return;
    const ok = g > 0;
    if (ok) SND.ok(); else SND.tap();
    const gain = ok ? XP.review_ok : XP.review_miss;
    gainedXp += gain;
    graded++;
    await progress.record({
      itemIds: [item.id], exerciseId: 'review', lessonId: item.lesson_id, unitId: course.lessonById.get(item.lesson_id)?.unit_id ?? '',
      sessionId, characterId: who, text: '', correct: ok, grade: g, ms: Date.now() - shownAt, xp: gain, replays: Math.max(0, replays - 1),
    });
    nudge();
    const nextId = sessionQueue[0];
    sessionQueue = sessionQueue.slice(1);
    if (nextId) open(nextId);
    else {
      current = null;
      stopVoice();
      app.notify(ok ? (g === 3 ? '¡Fácil! Esa vuelve en varios días.' : 'Bien. Esa vuelve más adelante.') : 'Tranqui: mañana vuelve para que se quede.');
    }
  }

  onDestroy(() => {
    stopVoice();
    if (graded) void progress.endSession({ session_id: sessionId, kind: 'review', lesson_id: '', started_at: startedAt, completed: 1, xp: 0 });
    void gainedXp;
  });
</script>

<div class="night">
<h1>Cielo de frases</h1>
<p class="sub">
  {#if !chunks.length}Termina una sesión para encender tus primeras estrellas.
  {:else if dueChunks.length}Las naranjas tocan hoy. Mira el significado, dilo en inglés y comprueba.
  {:else}Todo repasado por hoy. Las estrellas vuelven cuando estén por olvidarse.{/if}
</p>

{#if chunks.length}
  <div class="sky" aria-label="Frases aprendidas">
    {#each stars as c, k (c.item_id)}
      {@const p = pos(c.item_id, k)}
      {@const it = course.itemById.get(c.item_id)}
      <button class="star" class:due={dueIds.has(c.item_id)} class:on={current === c.item_id} style="left:{p.x}%;top:{p.y}%;animation-delay:{k * 60}ms" onclick={() => open(c.item_id)} aria-label={it?.meaning_es}>
        {@html I.star}<span>{it?.text_en.split(' ').slice(0, 3).join(' ')}…</span>
      </button>
    {/each}
  </div>
{:else}
  <div class="empty"><Character id="chispa" size={120} /><button class="btn" onclick={() => app.go('ruta')}>Ir a la ruta</button></div>
{/if}

{#if current && item}
  {#key current}
    <div class="rcard">
      <div class="who"><Character id={who} size={56} bind:el={face} /><span>¿Cómo se dice?</span></div>
      <p class="es">{item.meaning_es}</p>
      {#if revealed}
        <div class="en" lang="en" bind:this={enEl}></div>
        <div class="row">
          <button class="mini" onclick={hear}>{@html I.play}Oír</button>
          <button class="mini" onclick={() => grade(0)}>Otra vez</button>
          <button class="mini good" onclick={() => grade(2)}>Lo recordé</button>
          <button class="mini" onclick={() => grade(3)}>Fácil</button>
        </div>
      {:else}
        <p class="hint">Dila en voz alta o en tu cabeza. Después mira si acertaste.</p>
        <button class="btn block" onclick={reveal}>Ver en inglés</button>
      {/if}
    </div>
  {/key}
{:else if dueChunks.length}
  <button class="btn block go" onclick={startDue}>Repasar las de hoy ({dueChunks.length})</button>
{/if}
</div>

<style>
  .night { background: radial-gradient(120% 70% at 75% 0, #23406B, #101B2D 65%); color: #EAF0F7; border-radius: 22px; padding: 22px 20px; }
  .sub { margin: 6px 0 0; color: #B5C3D6; max-width: 46ch; }
  .sky { position: relative; height: 430px; margin: 10px 0 12px; }
  .star { position: absolute; transform: translate(-50%, -50%); background: none; border: 0; color: var(--volt); display: grid; justify-items: center; gap: 3px; font-size: 13px; min-width: 44px; min-height: 44px; animation: rise 0.6s var(--out) both; }
  .star :global(svg) { width: 20px; height: 20px; transition: transform 0.3s var(--spr); }
  .star.due :global(svg) { color: #FF7A3D; animation: tw 1.6s ease-in-out infinite; }
  .star.on :global(svg) { transform: scale(1.6); }
  .star span { color: #DCE5F0; width: 78px; line-height: 1.15; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  @keyframes tw { 50% { transform: scale(1.35); } }
  .empty { display: grid; justify-items: center; gap: 16px; padding: 40px 0; }
  .rcard { background: #FFFFFF14; border-radius: 18px; padding: 16px; animation: rise 0.35s var(--out); display: grid; gap: 10px; }
  .who { display: flex; align-items: center; gap: 10px; color: #B5C3D6; font-weight: 700; }
  .es { font: 800 21px/1.3 var(--display); margin: 0; }
  .en { font: 800 21px/1.35 var(--display); color: var(--volt); min-height: 1.4em; }
  .hint { margin: 0; font-size: 15px; color: #B5C3D6; }
  .row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
  .row .mini { background: #FFFFFF1F; color: #fff; padding: 6px; }
  .row .mini.good { background: var(--ok); }
  @media (max-width: 420px) { .row { grid-template-columns: 1fr 1fr; } }
</style>
