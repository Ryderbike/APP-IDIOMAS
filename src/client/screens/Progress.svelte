<script lang="ts">
  /** Progreso: racha con calendario, tabla semanal (tú contra tus semanas, sin rivales) y números claros. */
  import { addDays, weekday, weekStart } from '../../shared/dates';
  import Character from '../components/Character.svelte';
  import { app } from '../lib/app.svelte';
  import { I } from '../lib/art';
  import { progress } from '../lib/progress.svelte';
  import { SND } from '../lib/sound';

  const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  let month = $state(progress.today.slice(0, 7));

  const first = $derived(month + '-01');
  const daysIn = $derived(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate());
  const cells = $derived(Array.from({ length: daysIn }, (_, k) => {
    const day = addDays(first, k);
    const row = progress.days.get(Number(day.replaceAll('-', '')));
    return { day, n: k + 1, met: row?.goal_met === 1, some: !!row && !row.goal_met };
  }));
  const offset = $derived(weekday(first) - 1);
  function shift(n: number) {
    SND.tap();
    const d = new Date(first + 'T12:00:00Z');
    d.setUTCMonth(d.getUTCMonth() + n);
    month = d.toISOString().slice(0, 7);
  }

  const thisWeek = $derived(weekStart(progress.today));
  const weekRows = $derived(progress.weeks.slice(0, 8));
  const current = $derived(progress.weeks.find((w) => w.week_start === thisWeek));
  const best = $derived(progress.weeks[0]);
  const lastWeek = $derived(progress.weeks.find((w) => w.week_start === addDays(thisWeek, -7)));
  const fmtWeek = (ws: string) => `${Number(ws.slice(8, 10))} ${MONTHS[Number(ws.slice(5, 7)) - 1].slice(0, 3)}`;

  const course = app.course!;
  const completed = $derived([...progress.lessons.values()].filter((l) => l.status === 'completed').length);
  const learned = $derived([...progress.cards.values()].filter((c) => course.itemById.get(c.item_id)?.kind === 'chunk' && c.step >= 2).length);
  const seenChunks = $derived([...progress.cards.values()].filter((c) => course.itemById.get(c.item_id)?.kind === 'chunk').length);
  const acc = $derived.by(() => {
    const recent = progress.answers.slice(-200);
    return recent.length ? Math.round((100 * recent.reduce((n, a) => n + a.is_correct, 0)) / recent.length) : 0;
  });
  const minutesTotal = $derived(Math.round(progress.answers.reduce((n, a) => n + a.ms_share, 0) / 60_000));
</script>

<section class="streak card rise">
  <Character id="chispa" size={64} cls={progress.streak.todayMet ? 'happy' : ''} />
  <div>
    <h2>{progress.streak.current} {progress.streak.current === 1 ? 'día' : 'días'} de racha</h2>
    <p class="muted">Mejor racha: {progress.streak.best}. {progress.streak.todayMet ? 'Hoy ya cuenta.' : `Hoy cuenta al llegar a ${progress.goal} XP (repasar también suma).`}</p>
  </div>
</section>

<div class="cal-head">
  <button class="mini" onclick={() => shift(-1)} aria-label="Mes anterior">‹</button>
  <span class="hand">{MONTHS[Number(month.slice(5, 7)) - 1]} {month.slice(0, 4)}</span>
  <button class="mini" onclick={() => shift(1)} aria-label="Mes siguiente" disabled={month >= progress.today.slice(0, 7)}>›</button>
</div>
<div class="cal" role="grid" aria-label="Días con la meta cumplida">
  {#each ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as d (d)}<b>{d}</b>{/each}
  {#each Array(offset) as _, k (k)}<i></i>{/each}
  {#each cells as c (c.day)}
    <span class:on={c.met} class:some={c.some} class:today={c.day === progress.today} title={c.met ? 'Meta cumplida' : c.some ? 'Estudiaste, sin llegar a la meta' : ''}>{c.n}</span>
  {/each}
</div>
<p class="legend"><span class="sw on"></span>meta cumplida <span class="sw some"></span>estudiaste un poco</p>

<h3 class="section-title">Tabla semanal</h3>
<p class="muted small">Sin rivales: compites contra tus propias semanas.</p>
{#if current}
  <p class="hand big">
    {#if best && current.week_start === best.week_start && progress.weeks.length > 1}¡esta es tu mejor semana hasta ahora!
    {:else if lastWeek && current.xp > lastWeek.xp}vas {current.xp - lastWeek.xp} XP por encima de la semana pasada
    {:else if lastWeek}te faltan {lastWeek.xp - current.xp + 1} XP para superar la semana pasada
    {:else}primera semana registrada: a marcar la vara{/if}
  </p>
{/if}
{#if weekRows.length}
  <ol class="lg">
    {#each weekRows as w (w.week_start)}
      <li class:me={w.week_start === thisWeek}>
        <b>{w.rank}</b>
        <span class="wk">{w.week_start === thisWeek ? 'Esta semana' : `Semana del ${fmtWeek(w.week_start)}`}</span>
        <span class="meta">{w.days_goal_met}/7 {@html I.flame}</span>
        <span class="xp">{w.xp} XP</span>
      </li>
    {/each}
  </ol>
{:else}
  <p class="muted">Aún no hay semanas. Tu primera lección abre la tabla.</p>
{/if}

<h3 class="section-title">En números</h3>
<div class="nums">
  <div><b>{completed}</b><span>lecciones selladas</span></div>
  <div><b>{learned}/{seenChunks}</b><span>frases que ya se quedan</span></div>
  <div><b>{acc}%</b><span>aciertos recientes</span></div>
  <div><b>{minutesTotal}</b><span>minutos practicando</span></div>
</div>

<style>
  .streak { display: flex; gap: 12px; align-items: center; margin-bottom: 14px; }
  .streak h2 { font-size: 22px; }
  .streak p { margin: 2px 0 0; font-size: 14px; }
  .cal-head { display: flex; align-items: center; justify-content: space-between; margin: 6px 0 8px; }
  .cal-head .hand { font-size: 22px; }
  .cal { display: grid; grid-template-columns: repeat(7, 1fr); gap: 5px; font-size: 13px; text-align: center; }
  .cal b { color: var(--mute); }
  .cal span { aspect-ratio: 1; display: grid; place-items: center; border-radius: 50%; border: 1.5px solid var(--rule-2); background: #fff; animation: pop 0.35s var(--spr) both; }
  .cal span.on { background: var(--flame); border-color: #C9671A; color: #fff; font-weight: 700; }
  .cal span.some { background: #FDE6CF; border-color: #F2B77E; }
  .cal span.today { outline: 2px solid var(--pen); outline-offset: 1px; }
  .legend { font-size: 13px; color: var(--mute); display: flex; gap: 6px; align-items: center; margin: 8px 0 0; }
  .sw { display: inline-block; width: 12px; height: 12px; border-radius: 50%; border: 1.5px solid var(--rule-2); }
  .sw.on { background: var(--flame); border-color: #C9671A; } .sw.some { background: #FDE6CF; border-color: #F2B77E; margin-left: 8px; }
  .small { font-size: 14px; margin: -4px 0 6px; }
  .big { font-size: 21px; margin: 0 0 8px; }
  .lg { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  .lg li { display: flex; align-items: center; gap: 10px; background: #fff; border: 1.5px solid var(--ink); border-radius: 12px; padding: 8px 10px; animation: rise 0.4s var(--spr) both; }
  .lg li.me { background: var(--pen-soft); border-color: var(--pen); }
  .lg b { width: 20px; text-align: center; font-family: var(--display); }
  .wk { flex: 1; }
  .meta { display: inline-flex; align-items: center; gap: 2px; font-size: 13px; color: var(--mute); }
  .meta :global(svg) { width: 14px; height: 14px; }
  .xp { font-weight: 700; min-width: 64px; text-align: right; }
  .nums { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .nums div { border: 1.5px solid var(--ink); border-radius: 12px; padding: 10px; background: #fff; }
  .nums b { display: block; font: 700 24px var(--display); }
  .nums span { font-size: 13px; color: var(--mute); }
</style>
