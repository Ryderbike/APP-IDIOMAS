<script lang="ts">
  /** Progreso: racha con calendario, tabla semanal (tú contra tus semanas, sin rivales) y números claros. */
  import { addDays, weekday, weekStart } from '../../shared/dates';
  import { badges } from '../../shared/rewards';
  import { SESSIONS, sessionsDone } from '../../shared/path';
  import { app } from '../lib/app.svelte';
  import { I, medalSVG } from '../lib/art';
  import { MONTHS } from '../lib/format';
  import { progress } from '../lib/progress.svelte';
  import { SND } from '../lib/sound';

  let month = $state(progress.today.slice(0, 7));

  const first = $derived(month + '-01');
  const daysIn = $derived(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate());
  const cells = $derived(Array.from({ length: daysIn }, (_, k) => {
    const day = addDays(first, k);
    const row = progress.days.get(Number(day.replaceAll('-', '')));
    return { day, n: k + 1, met: row?.goal_met === 1, some: !!row && !row.goal_met, frozen: progress.streak.frozen.has(day) };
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
  const review = $derived([...progress.cards.values()].filter((c) => { const k = course.itemById.get(c.item_id)?.kind; return !!k && k !== 'grammar'; }));
  const learned = $derived(review.filter((c) => c.step >= 2).length);
  const doneSessions = $derived(progress.sessions.filter((s) => s.completed && s.kind !== 'review'));
  const secs = $derived(course.sections.map((s) => {
    const ids = s.units.flatMap((u) => u.lessons);
    const n = ids.reduce((t, id) => t + sessionsDone(progress.lessons, id), 0);
    return { s, n, of: ids.length * SESSIONS };
  }));
  const medals = $derived.by(() => {
    const wrong = new Set(progress.answers.filter((a) => !a.is_correct).map((a) => a.session_id));
    return badges({
      streak: progress.streak.best, xp: progress.totalXp, sessions: doneSessions.length, phrases: learned,
      perfect: doneSessions.filter((s) => !wrong.has(s.session_id)).length, gold: [...progress.lessons.values()].filter((l) => l.status === 'completed' && l.lesson_id.endsWith('-oro')).length,
    });
  });
  const acc = $derived.by(() => {
    const recent = progress.answers.slice(-200);
    return recent.length ? Math.round((100 * recent.reduce((n, a) => n + a.is_correct, 0)) / recent.length) : 0;
  });
  const minutesTotal = $derived(Math.round(progress.answers.reduce((n, a) => n + a.ms_share, 0) / 60_000));
</script>

<section class="streak" class:lit={progress.streak.todayMet}>
  <span class="fl">{@html I.flame}</span>
  <div>
    <h1 class="num">{progress.streak.current} {progress.streak.current === 1 ? 'día' : 'días'} de racha</h1>
    <p>{progress.streak.todayMet ? 'Hoy ya cuenta.' : `Hoy cuenta al llegar a ${progress.goal} XP.`} Tu mejor racha: {progress.streak.best}.{#if progress.streak.freezes}&nbsp;Protectores: {progress.streak.freezes}.{/if}</p>
  </div>
</section>

<section class="card">
  <div class="cal-head">
    <button class="mini" onclick={() => shift(-1)} aria-label="Mes anterior">{@html I.back}</button>
    <h2>{MONTHS[Number(month.slice(5, 7)) - 1]} {month.slice(0, 4)}</h2>
    <button class="mini fw" onclick={() => shift(1)} aria-label="Mes siguiente" disabled={month >= progress.today.slice(0, 7)}>{@html I.back}</button>
  </div>
  <div class="cal num" role="grid" aria-label="Días con la meta cumplida">
    {#each ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as d (d)}<b>{d}</b>{/each}
    {#each Array(offset) as _, k (k)}<i></i>{/each}
    {#each cells as c (c.day)}
      <span class:on={c.met} class:some={c.some} class:ice={c.frozen} class:today={c.day === progress.today} title={c.met ? 'Meta cumplida' : c.frozen ? 'Racha protegida' : c.some ? 'Estudiaste, sin llegar a la meta' : ''}>{c.n}</span>
    {/each}
  </div>
  <p class="legend"><span class="sw on"></span>meta cumplida <span class="sw some"></span>estudiaste un poco <span class="sw ice"></span>protegido</p>
</section>

<h2 class="section-title">Tu ruta</h2>
<ul class="list">
  {#each secs as { s, n, of } (s.id)}
    <li class="sec"><b>{s.code}</b><span>{s.title_es}</span><div class="meter" style="--c:var(--ok)"><i style="width:{(100 * n) / of}%"></i></div><small class="num">{n}/{of}</small></li>
  {/each}
</ul>

<h2 class="section-title">Esta semana contra las otras</h2>
{#if current}
  <p class="muted lead">
    {#if best && current.week_start === best.week_start && progress.weeks.length > 1}Es tu mejor semana hasta ahora.
    {:else if lastWeek && current.xp > lastWeek.xp}Vas {current.xp - lastWeek.xp} XP por encima de la semana pasada.
    {:else if lastWeek}Te faltan {lastWeek.xp - current.xp + 1} XP para superar la semana pasada.
    {:else}Primera semana registrada: esta es la marca a superar.{/if}
  </p>
{/if}
{#if weekRows.length}
  <ol class="lg num">
    {#each weekRows as w (w.week_start)}
      <li class:me={w.week_start === thisWeek}>
        <b class="p{w.rank}">{w.rank}</b>
        <span class="wk">{w.week_start === thisWeek ? 'Esta semana' : `Semana del ${fmtWeek(w.week_start)}`}<i style="width:{Math.max(2, (100 * w.xp) / Math.max(1, best?.xp ?? 1))}%"></i></span>
        <span class="meta" title="Días con meta cumplida">{w.days_goal_met}/7 {@html I.flame}</span>
        <span class="xp">{w.xp} XP</span>
      </li>
    {/each}
  </ol>
{:else}
  <p class="muted">Aún no hay semanas. Tu primera sesión abre la tabla.</p>
{/if}

<h2 class="section-title">En números</h2>
<div class="nums num">
  <div class="card"><b>{doneSessions.length}</b><span>sesiones terminadas</span></div>
  <div class="card"><b>{learned}<small>/{review.length}</small></b><span>palabras y frases firmes</span></div>
  <div class="card"><b>{acc}%</b><span>aciertos recientes</span></div>
  <div class="card"><b>{minutesTotal}</b><span>minutos practicando</span></div>
</div>

<h2 class="section-title">Logros</h2>
<ul class="list">
  {#each medals as m (m.id)}
    <li class="card md">
      {@html medalSVG({ racha: I.flame, xp: I.volt, sesiones: I.flask, frases: I.words, perfecto: I.target, oro: I.trophy }[m.id] ?? I.star, m.tier > 0)}
      <div><b>{m.title}</b><p>{m.tier === m.tiers ? 'Completo.' : m.text}</p><div class="row num"><div class="meter" style="--c:var(--volt)"><i style="width:{(100 * m.have) / m.need}%"></i></div><small>{m.have}/{m.need}</small></div></div>
    </li>
  {/each}
</ul>

<style>
  .streak { display: flex; gap: 14px; align-items: center; margin-bottom: 16px; background: var(--node); border-radius: 20px; padding: 18px 20px; }
  .streak.lit { background: var(--c0); color: #fff; box-shadow: 0 5px 0 var(--c0e); margin-bottom: 21px; }
  .fl { width: 68px; height: 68px; flex: none; background: var(--surface); border-radius: 50%; display: grid; place-items: center; }
  .fl :global(svg) { width: 48px; height: 48px; }
  .streak:not(.lit) .fl { filter: grayscale(1); }
  .streak h1 { font-size: 27px; }
  .streak p { margin: 4px 0 0; font-size: 15px; line-height: 1.35; }
  .cal-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
  .cal-head h2 { font-size: 18px; }
  .cal-head h2::first-letter { text-transform: uppercase; }
  .cal-head .mini { width: 40px; padding: 0; }
  .fw :global(svg) { transform: scaleX(-1); }
  .cal { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px 0; font-size: 15px; text-align: center; justify-items: center; }
  .cal b { color: var(--mute); font-size: 13px; }
  .cal span { width: 38px; height: 38px; display: grid; place-items: center; border-radius: 50%; }
  .cal span.on { background: var(--c0); color: #fff; font-weight: 700; }
  .cal span.some { background: var(--pri-soft); color: var(--pri-ink); }
  .cal span.ice { background: #3A7BE0; color: #fff; font-weight: 700; }
  .cal span.today { box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--ink); }
  .legend { font-size: 13px; color: var(--mute); display: flex; flex-wrap: wrap; gap: 4px 6px; align-items: center; margin: 14px 0 0; }
  .sw { display: inline-block; width: 12px; height: 12px; border-radius: 50%; }
  .sw:not(:first-child) { margin-left: 8px; }
  .sw.on { background: var(--c0); } .sw.some { background: var(--pri-soft); box-shadow: inset 0 0 0 1.5px var(--pri-ink); } .sw.ice { background: #3A7BE0; }
  .sec { display: grid; grid-template-columns: 46px 1fr 34% 58px; gap: 10px; align-items: center; }
  .sec b { font: 800 17px var(--display); }
  .sec small { text-align: right; color: var(--mute); font-size: 14px; }
  .lead { margin: -4px 0 10px; }
  .lg { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  .lg li { display: flex; align-items: center; gap: 12px; background: var(--surface); border: 2px solid var(--line); border-radius: 14px; padding: 9px 14px; }
  .lg li.me { border-color: var(--c1); }
  .lg b { width: 28px; height: 28px; line-height: 28px; border-radius: 50%; text-align: center; font: 800 15px/28px var(--display); background: var(--node); flex: none; }
  .lg b.p1 { background: var(--volt); color: #3A2600; }
  .wk { flex: 1; font-size: 15px; }
  .wk i { display: block; height: 6px; border-radius: 9px; background: var(--c1); margin-top: 4px; }
  .meta { display: inline-flex; align-items: center; gap: 3px; font-size: 14px; color: var(--mute); }
  .meta :global(svg) { width: 16px; height: 16px; }
  .xp { font: 800 15px var(--display); min-width: 66px; text-align: right; }
  .nums { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .nums b { display: block; font: 850 30px/1.1 var(--display); font-stretch: 112%; }
  .nums small { font-size: 17px; color: var(--mute); }
  .nums span { font-size: 14px; color: var(--mute); }
  .md { display: grid; grid-template-columns: 64px 1fr; gap: 14px; align-items: center; }
  .md b { font: 800 17px var(--display); }
  .md p { margin: 1px 0 7px; font-size: 14px; color: var(--mute); }
  .row { display: flex; align-items: center; gap: 10px; }
  .row .meter { flex: 1; height: 10px; }
  .row small { color: var(--mute); }
  .md :global(.medal) { position: relative; display: grid; place-items: center; width: 64px; height: 64px; color: var(--node-ink); }
  .md :global(.medal.on) { color: #5E3D00; }
  .md :global(.medal > svg) { grid-area: 1 / 1; width: 64px; height: 64px; }
  .md :global(.medal > svg + svg) { width: 30px; height: 30px; }
  .md :global(.medal:not(.on) > svg + svg) { filter: grayscale(1); opacity: 0.6; }
  .md :global(.medal.on > svg + svg path) { fill: #5E3D00; }
</style>
