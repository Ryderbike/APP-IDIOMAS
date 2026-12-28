<script lang="ts">
  /**
   * La ruta: un subnivel a la vez (B1.1 → B2.2). Cada unidad es un tramo de cable que se enciende al avanzar;
   * cada nivel tiene tres sesiones cortas y un anillo que las cuenta.
   */
  import { onMount, tick } from 'svelte';
  import { controlKey, pathNodes, SESSION_NAMES, SESSIONS, sessionsDone, type PathNode, type Section } from '../../shared/path';
  import type { Lesson, Unit } from '../../shared/types';
  import Character from '../components/Character.svelte';
  import Goal from '../components/Goal.svelte';
  import UnitGuide from '../components/UnitGuide.svelte';
  import { app } from '../lib/app.svelte';
  import { chestSVG, I } from '../lib/art';
  import { progress } from '../lib/progress.svelte';
  import { SND } from '../lib/sound';
  import { nudge } from '../lib/sync.svelte';

  const course = app.course!;
  const secs = course.sections;
  const nodes = $derived(pathNodes(secs, progress.lessons));
  const current = $derived([...nodes.values()].find((n) => n.state === 'current')?.lessonId ?? null);
  const sectionOf = (lessonId: string | null) => secs.find((s) => s.units.some((u) => u.lessons.includes(lessonId ?? ''))) ?? secs[0];
  // svelte-ignore state_referenced_locally
  let secId = $state(sectionOf(current).id);
  const sec = $derived(secs.find((s) => s.id === secId)!);
  const next = $derived(secs[secs.indexOf(sec) + 1] as Section | undefined);
  const passed = (s: Section) => progress.lessons.get(controlKey(s.id))?.status === 'completed';
  const control = (s: Section) => course.controls?.find((c) => c.section_id === s.id);
  const secPct = (s: Section) => {
    const ids = s.units.flatMap((u) => u.lessons);
    return Math.round((100 * ids.reduce((n, id) => n + sessionsDone(progress.lessons, id), 0)) / (ids.length * SESSIONS));
  };

  // ---------- dibujo ----------
  const STEP = 116, AMP = 82, TOP = 62;
  const X = [0, 0.72, 1, 0.72, 0, -0.72, -1, -0.72];
  type Stop = { kind: 'node'; id: string; i: number } | { kind: 'chest'; id: string; volts: number; after: string[] };
  /** Paradas de una unidad: sus niveles, un cofre a la mitad y otro al final. */
  function stops(u: Unit): Stop[] {
    const half = Math.ceil(u.lessons.length / 2);
    const chest = (n: number, volts: number): Stop => ({ kind: 'chest', id: `cofre-${u.id}-${n}`, volts, after: u.lessons.slice(0, n) });
    return u.lessons.flatMap((id, i): Stop[] => [
      { kind: 'node', id, i }, ...(i + 1 === half ? [chest(half, 20)] : []), ...(i + 1 === u.lessons.length ? [chest(u.lessons.length + 1, 40)] : []),
    ]);
  }
  const px = (k: number, flip: boolean) => X[k % 8] * AMP * (flip ? -1 : 1);
  const py = (k: number) => TOP + k * STEP;
  const wire = (from: number, to: number, flip: boolean) => {
    let d = `M${px(from, flip)} ${py(from)}`;
    for (let k = from; k < to; k++) d += `C${px(k, flip)} ${py(k) + STEP * 0.5} ${px(k + 1, flip)} ${py(k + 1) - STEP * 0.5} ${px(k + 1, flip)} ${py(k + 1)}`;
    return d;
  };
  const ready = (after: string[]) => after.every((id) => nodes.get(id)?.done === SESSIONS);
  /** Hasta qué parada llega la corriente. */
  const litTo = (st: Stop[]) => {
    let k = -1;
    for (const s of st) { if (s.kind === 'node' ? nodes.get(s.id)!.done === SESSIONS || nodes.get(s.id)!.state === 'current' : ready(s.after)) k++; else break; }
    return k;
  };
  const ICON: Record<string, string> = {
    episodio: I.book, 'adivinar la regla': I.flask, 'laboratorio de frases': I.blocks, 'conversación': I.chat, 'cazar el error': I.search, escribir: I.pen, 'constelación': I.star, 'misión real': I.trophy,
  };
  const TYPE: Record<string, string> = {
    episodio: 'Historia', 'adivinar la regla': 'Descubre la regla', 'laboratorio de frases': 'Frases útiles', 'conversación': 'Conversación', 'cazar el error': 'Caza errores', escribir: 'Escritura', 'constelación': 'Repaso de la unidad', 'misión real': 'Misión real',
  };

  // ---------- acciones ----------
  let sel = $state<string | null>(null);
  let guide = $state<Unit | null>(null);
  async function tap(id: string, btn: HTMLElement) {
    SND.tap();
    sel = sel === id ? null : id;
    if (!sel) return;
    await tick();
    btn.closest('.stop')?.querySelector('.pop')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  const begin = (l: Lesson, n: PathNode) => { SND.tap(); app.start({ kind: 'nodo', lessonId: l.id, n: Math.min(n.done + 1, SESSIONS) }); };
  async function openChest(s: Stop & { kind: 'chest' }) {
    if (progress.wallet.claimed.has(s.id)) return;
    if (!ready(s.after)) { SND.drop(); app.notify('Este cofre se abre cuando termines los niveles de arriba.'); return; }
    await progress.claim(s.id, s.volts);
    SND.chest();
    nudge();
    app.notify(`Cofre abierto: +${s.volts} voltios.`);
  }
  function show(s: Section) {
    if (s.id === secId) return;
    SND.tap();
    sel = null;
    secId = s.id;
    document.querySelector('.scroll')?.scrollTo({ top: 0 });
  }
  const toCurrent = () => {
    const el = document.querySelector<HTMLElement>('.node.current');
    // Al abrir por primera vez se ve el comienzo; después, justo donde quedaste.
    if (el && current !== course.order[0].id) el.scrollIntoView({ block: 'center' });
  };
  onMount(toCurrent);
  // En un aparato nuevo el progreso llega de la nube unos segundos después de abrir.
  const opened = Date.now();
  // svelte-ignore state_referenced_locally
  let shown = current;
  $effect(() => {
    if (current === shown) return;
    shown = current;
    if (Date.now() - opened > 8_000 || sel) return;
    secId = sectionOf(current).id;
    void tick().then(toCurrent);
  });
  const unitDone = (u: Unit) => u.lessons.filter((id) => nodes.get(id)!.done === SESSIONS).length;
</script>

<svelte:window onclick={(e) => { if (sel && !(e.target as HTMLElement).closest('.stop')) sel = null; }} onkeydown={(e) => { if (e.key === 'Escape') sel = null; }} />

<div class="secs" role="tablist" aria-label="Subniveles">
  {#each secs as s (s.id)}
    <button role="tab" aria-selected={s.id === secId} onclick={() => show(s)}>
      <span>{s.code}{#if passed(s)}<i>{@html I.check}</i>{/if}</span>
      <span class="meter" style="--c:var(--ok)"><i style="width:{secPct(s)}%"></i></span>
    </button>
  {/each}
</div>
<div class="phone-goal"><Goal /></div>
<div class="intro"><h1>{sec.title_es}</h1><p class="muted">{sec.goal_es}</p></div>

{#each sec.units as u, ui (u.id)}
  {@const flip = ui % 2 === 1}
  {@const st = stops(u)}
  {@const lit = litTo(st)}
  {@const host = course.lessonById.get(u.lessons[0])!.character}
  {@const locked = u.lessons.every((id) => nodes.get(id)!.state === 'locked')}
  <section class="unit" style="--u:var(--c{(u.position - 1) % 4});--ue:var(--c{(u.position - 1) % 4}e)">
    <header>
      <div><small>{sec.code} · Unidad {u.position} · {unitDone(u)}/{u.lessons.length}</small><h2>{u.title_es}</h2></div>
      <button onclick={() => { SND.tap(); guide = u; }} aria-label="Guía de la unidad {u.title_es}">{@html I.book}<span>Guía</span></button>
    </header>
    {#if locked}
      <p class="skip">¿Ya dominas lo anterior? <button class="mini" onclick={() => { SND.tap(); app.start({ kind: 'salto', unitId: u.id }); }}>{@html I.jump}Saltar hasta aquí</button></p>
    {/if}
    <div class="track" style="height:{st.length * STEP + 8}px">
      <svg class="wire" viewBox="-170 0 340 {st.length * STEP}" width="340" height={st.length * STEP} aria-hidden="true">
        <path d={wire(0, st.length - 1, flip)} class="base" />
        {#if lit > 0}<path d={wire(0, lit, flip)} class="lit" /><path d={wire(0, lit, flip)} class="pulse" />{/if}
      </svg>
      {#each st as s, k (s.id)}
        <div class="stop" class:sel={sel === s.id} style="top:{py(k)}px;--x:{px(k, flip)}px">
          {#if s.kind === 'node'}
            {@const l = course.lessonById.get(s.id)!}
            {@const n = nodes.get(s.id)!}
            <button class="node {n.state}" class:gold={n.gold} aria-expanded={sel === s.id} aria-label="Nivel {s.i + 1}: {l.title_es}. {n.state === 'locked' ? 'Cerrado' : `${n.done} de ${SESSIONS} sesiones`}" onclick={(e) => tap(s.id, e.currentTarget)}>
              {#if n.done < SESSIONS && n.state !== 'locked'}
                <svg class="ring" viewBox="0 0 104 104" aria-hidden="true">
                  {#each Array(SESSIONS) as _, r (r)}<circle cx="52" cy="52" r="47" pathLength="360" stroke-dasharray="100 260" transform="rotate({-80 + r * 120} 52 52)" class:on={r < n.done} />{/each}
                </svg>
              {/if}
              <span class="face">{@html n.state === 'locked' ? I.lock : n.gold ? I.trophy : n.done === SESSIONS ? I.check : ICON[l.experiment_type] ?? I.star}</span>
              {#if n.state === 'current' && sel !== s.id}<span class="bubble">{n.done ? 'Sigue' : 'Empieza'}</span>{/if}
            </button>
            {#if sel === s.id}
              <div class="pop {n.state}">
                <small>Nivel {s.i + 1} · {TYPE[l.experiment_type] ?? 'Lección'}</small>
                <h3>{l.title_es}</h3>
                <p>{n.state === 'locked' ? 'Termina los niveles de arriba para abrir este.' : l.can_do_es}</p>
                {#if n.state !== 'locked' && n.done < SESSIONS}
                  <button class="btn white block" onclick={() => begin(l, n)}>Sesión {n.done + 1} de {SESSIONS}: {SESSION_NAMES[n.done]}</button>
                {:else if n.done === SESSIONS}
                  {#if !n.gold}<button class="btn gold block" onclick={() => { SND.tap(); app.start({ kind: 'oro', lessonId: l.id }); }}>Reto dorado: 3 vidas</button>{/if}
                  <div class="again">
                    {#each SESSION_NAMES as name, r (name)}<button class="mini" onclick={() => { SND.tap(); app.start({ kind: 'nodo', lessonId: l.id, n: r + 1 }); }}>{name}</button>{/each}
                  </div>
                {/if}
              </div>
            {/if}
          {:else}
            {@const open = progress.wallet.claimed.has(s.id)}
            {@const can = ready(s.after)}
            <button class="chest" class:can={can && !open} aria-label={open ? 'Cofre abierto' : can ? `Abrir cofre: ${s.volts} voltios` : 'Cofre cerrado'} disabled={open} onclick={() => openChest(s)}>{@html chestSVG(open ? 'open' : can ? 'ready' : 'locked')}</button>
          {/if}
        </div>
      {/each}
      {#each [2, 6, 10] as k (k)}
        {#if k < st.length - 1}
          {@const who = k === 6 ? 'chispa' : host}
          {#if k !== 10 || st.length > 12}<div class="mate" class:off={locked} style="top:{py(k)}px;--x:{px(k, flip) > 0 ? -104 : 104}px"><Character id={who === 'chispa' && host === 'chispa' && k === 6 ? 'tuerca' : who} size={112} /></div>{/if}
        {/if}
      {/each}
    </div>
  </section>
{/each}

<section class="gate card">
  <span class="medal-ic" class:on={passed(sec)}>{@html passed(sec) ? I.check : I.trophy}</span>
  <div>
    <h2>Control {sec.code}</h2>
    <p class="muted">{passed(sec) ? 'Aprobado. Puedes repetirlo cuando quieras.' : `${control(sec)?.intro_es ?? 'Preguntas de todas las unidades, sin pistas.'} Si ya dominas este subnivel, puedes hacerlo ahora y pasar al siguiente.`}</p>
  </div>
  <button class="btn" class:ghost={passed(sec)} onclick={() => { SND.tap(); app.start({ kind: 'control', sectionId: sec.id }); }}>{passed(sec) ? 'Repetir control' : 'Hacer el control'}</button>
</section>
{#if next}
  <button class="next card" onclick={() => show(next)}><span><small>Después viene</small><b>{next.code} · {next.title_es}</b></span>{@html I.arrow}</button>
{/if}

{#if guide}<UnitGuide unit={guide} onclose={() => (guide = null)} />{/if}

<style>
  .secs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; background: var(--surface); border: 2px solid var(--line); border-radius: var(--r); padding: 6px; }
  .secs button { background: none; border: 0; border-radius: 11px; padding: 8px 10px 10px; display: grid; gap: 7px; font: 800 16px var(--display); color: var(--mute); }
  .secs button > span:first-child { display: flex; justify-content: center; align-items: center; gap: 5px; }
  .secs button > span:first-child i { width: 16px; height: 16px; color: var(--ok); }
  .secs button[aria-selected='true'] { background: var(--ink); color: var(--bg); }
  .secs .meter { height: 6px; }
  .secs [aria-selected='true'] .meter { background: color-mix(in srgb, var(--bg) 28%, transparent); }
  .phone-goal { margin-top: 12px; }
  .intro { margin: 22px 2px 18px; }
  .intro p { margin: 5px 0 0; max-width: 52ch; }

  .unit { margin-bottom: 26px; }
  .unit header { position: sticky; top: 0; z-index: 5; display: flex; align-items: stretch; background: var(--u); color: #fff; border-radius: var(--r); box-shadow: 0 4px 0 var(--ue), 0 -16px 0 8px var(--bg); }
  .unit header > div { flex: 1; padding: 13px 16px 14px; }
  .unit header small { font: 700 13px var(--body); opacity: 0.92; }
  .unit header h2 { font-size: 20px; margin-top: 2px; }
  .unit header button { border: 0; background: #0002; color: #fff; padding: 0 18px; border-radius: 0 var(--r) var(--r) 0; display: flex; align-items: center; gap: 8px; font: 800 15px var(--display); }
  .unit header button :global(svg) { width: 22px; height: 22px; }
  .skip { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 6px 12px; margin: 16px 0 0; font-size: 15px; color: var(--mute); }
  .skip .mini { background: var(--surface); box-shadow: inset 0 0 0 2px var(--line); }
  .skip .mini :global(svg) { width: 14px; }

  .track { position: relative; margin-top: 24px; }
  .wire { position: absolute; left: 50%; top: 0; margin-left: -170px; overflow: visible; }
  .wire path { fill: none; stroke-width: 12; stroke-linecap: round; }
  .base { stroke: var(--node); }
  .lit { stroke: var(--volt); }
  .wire .pulse { stroke: var(--volt-hi); stroke-width: 5; stroke-dasharray: 2 70; animation: flow 2.6s linear infinite; }
  @keyframes flow { to { stroke-dashoffset: -72; } }

  .stop { position: absolute; left: 50%; width: 0; height: 0; }
  .stop.sel { z-index: 4; }
  .node { position: absolute; left: var(--x); transform: translate(-50%, -50%); width: 104px; height: 104px; border: 0; background: none; padding: 0; display: grid; place-items: center; border-radius: 50%; }
  .face { width: 74px; height: 68px; border-radius: 50%; display: grid; place-items: center; background: var(--u); color: #fff; box-shadow: 0 8px 0 var(--ue); margin-top: -8px; transition: transform 0.1s, box-shadow 0.1s; position: relative; overflow: hidden; }
  .face::after { content: ''; position: absolute; inset: 0; border-radius: 50%; background: linear-gradient(118deg, transparent 32%, #ffffff26 32% 48%, transparent 48% 55%, #ffffff26 55% 61%, transparent 61%); }
  .face :global(svg) { width: 34px; height: 34px; z-index: 1; }
  .node:active .face { transform: translateY(6px); box-shadow: 0 2px 0 var(--ue); }
  .node.locked .face { background: var(--node); color: var(--node-ink); box-shadow: 0 8px 0 var(--node-edge); }
  .node.locked .face :global(svg) { width: 28px; height: 28px; }
  .node.gold .face { background: var(--volt); color: #5E3D00; box-shadow: 0 8px 0 var(--volt-edge); }
  .node:focus-visible { outline-offset: -4px; }
  .ring { position: absolute; inset: 0; }
  .ring circle { fill: none; stroke: var(--node); stroke-width: 7; stroke-linecap: round; }
  .ring circle.on { stroke: var(--volt); }
  .bubble { position: absolute; bottom: calc(100% - 8px); left: 50%; background: var(--surface); color: var(--u); border: 2px solid var(--line); border-radius: 12px; padding: 7px 14px; font: 850 15px var(--display); white-space: nowrap; animation: hop 1.8s ease-in-out infinite; transform: translateX(-50%); z-index: 2; }
  :global([data-theme='dark']) .bubble { color: var(--ink); }
  .bubble::after { content: ''; position: absolute; left: 50%; bottom: -8px; width: 12px; height: 12px; background: inherit; border: solid var(--line); border-width: 0 2px 2px 0; transform: translateX(-50%) rotate(45deg); }
  @keyframes hop { 50% { transform: translate(-50%, -5px); } }

  .pop { position: absolute; top: 58px; left: 0; transform: translateX(-50%); width: min(330px, calc(100vw - 32px)); background: var(--u); color: #fff; border-radius: 18px; padding: 16px; display: grid; gap: 4px; animation: open 0.28s var(--spr); box-shadow: 0 14px 34px -14px #0009; }
  .pop::before { content: ''; position: absolute; top: -8px; left: calc(50% + var(--x)); width: 20px; height: 20px; background: inherit; border-radius: 4px; transform: translateX(-50%) rotate(45deg); }
  .pop.locked { background: var(--surface); color: var(--ink); box-shadow: inset 0 0 0 2px var(--line), 0 14px 34px -14px #0009; }
  .pop.locked::before { box-shadow: inset 2px 2px 0 var(--line); }
  .pop small { font-weight: 700; opacity: 0.9; }
  .pop h3 { font-size: 20px; }
  .pop p { margin: 2px 0 12px; font-size: 15px; line-height: 1.4; }
  .pop.locked p { margin-bottom: 0; color: var(--mute); }
  .again { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: 6px; }
  .again .mini { background: #ffffff26; color: #fff; padding: 6px 4px; }
  .again .mini:hover { background: #ffffff3d; }
  @keyframes open { from { opacity: 0; transform: translateX(-50%) scale(0.92) translateY(-8px); } }

  .chest { position: absolute; left: var(--x); transform: translate(-50%, -50%); width: 78px; height: 68px; border: 0; background: none; padding: 0; }
  .chest.can { animation: ready 1.5s ease-in-out infinite; }
  @keyframes ready { 0%, 60%, 100% { transform: translate(-50%, -50%); } 70% { transform: translate(-50%, -58%) rotate(-5deg); } 80% { transform: translate(-50%, -58%) rotate(5deg); } }
  .mate { position: absolute; left: calc(50% + var(--x)); transform: translate(-50%, -50%); pointer-events: none; }
  .mate.off { filter: grayscale(1); opacity: 0.45; }

  .gate { display: grid; grid-template-columns: auto 1fr; gap: 6px 16px; align-items: center; margin-top: 8px; }
  .gate h2 { font-size: 21px; }
  .gate p { margin: 4px 0 0; font-size: 15px; }
  .gate .btn { grid-column: 1 / -1; margin-top: 8px; }
  .medal-ic { width: 58px; height: 58px; border-radius: 17px; display: grid; place-items: center; background: var(--volt); color: #5E3D00; }
  .medal-ic.on { background: var(--ok); color: #fff; }
  .medal-ic :global(svg) { width: 32px; height: 32px; }
  .next { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 12px; text-align: left; margin-top: 12px; }
  .next small { display: block; color: var(--mute); font-size: 14px; }
  .next b { font: 800 18px var(--display); }
  .next :global(svg) { width: 24px; height: 24px; flex: none; }
  @media (max-width: 420px) { .unit header button span { display: none; } }
  @media (min-width: 1080px) { .phone-goal { display: none; } .unit header { top: 0; } .secs { margin-top: 2px; } }
</style>
