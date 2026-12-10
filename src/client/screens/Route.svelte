<script lang="ts">
  import Character from '../components/Character.svelte';
  import { app } from '../lib/app.svelte';
  import { stampSVG } from '../lib/art';
  import { progress } from '../lib/progress.svelte';
  import { SND } from '../lib/sound';

  const course = $derived(app.course!);
  const xpToday = $derived(progress.todayRow?.xp ?? 0);
  const pct = $derived(Math.min(100, Math.round((xpToday / progress.goal) * 100)));
  const next = $derived(course.order.find((l) => progress.lessons.get(l.id)?.status !== 'completed'));

  function open(id: string) {
    SND.tap();
    app.lessonId = id;
  }
</script>

<section class="goal card rise">
  <div class="row">
    <b>Meta de hoy</b>
    <span>{xpToday} / {progress.goal} XP</span>
  </div>
  <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={pct}><i style="width:{pct}%"></i></div>
  <p class="hand">
    {#if progress.streak.todayMet}hoy ya cuenta para la racha ✓
    {:else if progress.streak.current}te faltan {progress.goal - xpToday} XP para no cortar {progress.streak.current} {progress.streak.current === 1 ? 'día' : 'días'}
    {:else}una lección corta y empiezas racha{/if}
  </p>
  {#if progress.due.length}
    <button class="mini" onclick={() => app.go('repaso')}>Tienes {progress.due.length} {progress.due.length === 1 ? 'frase' : 'frases'} para repasar</button>
  {/if}
</section>

{#each course.units as unit (unit.id)}
  <div class="lvl">{unit.cefr} · {unit.title_es}<span class="hand">{unit.note_es}</span></div>
  {#each unit.lessons as lid, i (lid)}
    {@const l = course.lessonById.get(lid)!}
    {@const done = progress.lessons.get(lid)?.status === 'completed'}
    <button class="unit" class:next={next?.id === lid} style="animation-delay:{i * 60}ms" onclick={() => open(lid)}>
      <Character id={l.character} size={56} />
      <span>
        <small>Lección {l.position} · {course.cast[l.character].name}{next?.id === lid ? ' · sigue aquí' : ''}</small>
        <b>{l.title_es}</b>
        <span class="c">{l.can_do_es}</span>
      </span>
      {#if done}<span class="st">{@html stampSVG(l.cefr, 'HECHO', '#0F8B7E', 46)}</span>{/if}
    </button>
  {/each}
{/each}

<p class="more hand">pronto: las 160 lecciones del temario completo</p>

<style>
  .goal { display: grid; gap: 8px; margin-bottom: 18px; }
  .goal .row { display: flex; justify-content: space-between; align-items: baseline; }
  .goal .row b { font: 700 18px var(--display); }
  .goal .hand { font-size: 19px; margin: 0; }
  .goal .mini { justify-self: start; }
  .bar { height: 12px; border: 1.5px solid var(--ink); border-radius: 99px; overflow: hidden; background: #fff; }
  .bar i { display: block; height: 100%; background: repeating-linear-gradient(-45deg, var(--flame) 0 6px, #F6A04A 6px 12px); transition: width 0.6s var(--spr); }
  .lvl { font-weight: 700; font-size: 15px; margin: 6px 0 10px; display: flex; align-items: baseline; gap: 8px; }
  .lvl .hand { font-size: 20px; }
  .unit {
    position: relative; display: grid; grid-template-columns: 56px minmax(0, 1fr); gap: 10px; align-items: center; background: #fff;
    border: 1.5px solid var(--ink); border-radius: 14px 9px 16px 10px / 10px 15px 9px 14px; box-shadow: 0 3px 0 var(--ink);
    padding: 10px 12px; margin: 0 0 22px; text-align: left; width: calc(100% - 22px); animation: rise 0.5s var(--spr) both; transition: transform 0.15s;
  }
  .unit:nth-of-type(even) { margin-left: 22px; }
  .unit::after { content: ''; position: absolute; left: 50%; bottom: -23px; height: 22px; border-left: 2px dashed var(--pen); opacity: 0.5; }
  .unit:has(+ .lvl)::after, .unit:has(+ .more)::after { display: none; }
  .unit:hover { transform: translateY(-2px); }
  .unit:active { transform: translateY(1px); box-shadow: 0 1px 0 var(--ink); }
  .unit.next { box-shadow: 0 3px 0 var(--ink), 0 0 0 4px var(--hl); }
  .unit small { display: block; font-size: 12px; color: var(--mute); font-weight: 700; }
  .unit b { display: block; font: 700 17px/1.15 var(--display); }
  .unit .c { display: block; font-size: 13px; color: var(--mute); line-height: 1.3; margin-top: 2px; }
  .unit .st { position: absolute; right: -8px; top: -10px; transform: rotate(12deg); }
  .more { display: block; text-align: center; font-size: 19px; opacity: 0.8; }
</style>
