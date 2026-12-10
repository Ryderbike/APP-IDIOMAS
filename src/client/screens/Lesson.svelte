<script lang="ts">
  /**
   * Motor de lección (portado de la maqueta). Pasos: historia, escuchar y responder, armar la frase,
   * completar, conversación, dictado, cazar el error y escribir con corrección de la IA.
   * Los fallos vuelven al final. Cada respuesta se guarda al instante en el aparato y se sube a la nube.
   */
  import { onDestroy, onMount, tick } from 'svelte';
  import { ulid } from '../../shared/ids';
  import { XP } from '../../shared/stats';
  import { matches, missingWords, norm, offlineWriteCheck } from '../../shared/text';
  import type { CharacterId, Exercise, WriteEx } from '../../shared/types';
  import Character from '../components/Character.svelte';
  import { correctWrite, enqueue, type Outcome } from '../lib/ai';
  import { app } from '../lib/app.svelte';
  import { I, stampSVG } from '../lib/art';
  import { getMeta, setMeta } from '../lib/db';
  import { MSG } from '../lib/messages';
  import { progress } from '../lib/progress.svelte';
  import { SND } from '../lib/sound';
  import { nudge } from '../lib/sync.svelte';
  import { isSlow, react, setSlow, speak, stopVoice } from '../lib/voice';

  let { id }: { id: string } = $props();

  const course = app.course!;
  // La lección no cambia mientras esta pantalla vive (App la monta con {#key}).
  // svelte-ignore state_referenced_locally
  const lesson = course.lessonById.get(id)!;
  const sessionId = ulid();
  const startedAt = new Date().toISOString();

  type Q = Exercise & { _retry?: boolean };
  let queue = $state<Q[]>(lesson.exercises.map((e) => ({ ...e })));
  let i = $state(0);
  let right = $state(0);
  let miss = $state(0);
  let xp = $state(0);
  let recorded = 0;
  let finished = $state(false);
  let stepStart = Date.now();
  let replays = 0;

  const ex = $derived(queue[i] as Q | undefined);
  const who = $derived<CharacterId>(ex?.character ?? lesson.character);
  const cast = $derived(course.cast[who]);
  const pct = $derived(finished ? 100 : Math.min(100, (i / queue.length) * 100));

  // Estado por ejercicio
  let canCheck = $state(false);
  let checking = $state(false);
  let sheet = $state<null | { ok: boolean; ans: string; why: string; extra?: string; tip?: string; ai?: boolean; queued?: boolean; offerQuick?: boolean }>(null);
  let face = $state<HTMLSpanElement | null>(null);
  let sheetFace = $state<HTMLSpanElement | null>(null);
  let body = $state<HTMLDivElement | null>(null);
  let slowOn = $state(isSlow());

  // listen / fill_gap
  let options = $state<{ t: string; ok: boolean }[]>([]);
  let picked = $state<number | null>(null);
  let hidden = $state(true);
  let sayEl = $state<HTMLDivElement | null>(null);
  // word_bank
  let pool = $state<{ w: string; k: number; used: boolean }[]>([]);
  let built = $state<{ w: string; k: number }[]>([]);
  // dictation / write
  let typed = $state('');
  // spot_error
  let tapped = $state<number | null>(null);
  // story
  let storyEls = $state<HTMLParagraphElement[]>([]);
  let glossTip = $state<{ text: string; x: number; y: number } | null>(null);
  // conversation
  let chat = $state<{ me: boolean; text: string; hint?: boolean; id: number }[]>([]);
  let turn = $state(0);
  let turnOpts = $state<{ text: string; ok: boolean; reply: string; k: number; no?: boolean }[]>([]);
  let firstTry = true;
  // write
  let thinking = $state(false);
  let privacyNote = $state(false);
  let lastOutcome: Outcome | null = null;
  let writeAnswerId = '';

  const shuffle = <T,>(a: T[]) => { a = a.slice(); for (let j = a.length - 1; j > 0; j--) { const k = (Math.random() * (j + 1)) | 0; [a[j], a[k]] = [a[k], a[j]]; } return a; };
  const pick = <T,>(a: T[]) => a[(Math.random() * a.length) | 0];

  async function step() {
    stopVoice();
    sheet = null;
    canCheck = false;
    checking = false;
    picked = null;
    tapped = null;
    typed = '';
    hidden = true;
    thinking = false;
    glossTip = null;
    replays = 0;
    stepStart = Date.now();
    const e = queue[i];
    if (!e) return finish();
    await tick();
    body?.scrollTo({ top: 0 });
    switch (e.type) {
      case 'story': canCheck = true; void runStory(); break;
      case 'listen': options = shuffle([...e.answers.slice(0, 1).map((t) => ({ t, ok: true })), ...e.distractors.map((t) => ({ t, ok: false }))]); await tick(); void say(); break;
      case 'fill_gap': options = shuffle([...e.answers.slice(0, 1).map((t) => ({ t, ok: true })), ...e.distractors.map((t) => ({ t, ok: false }))]); break;
      case 'word_bank': pool = shuffle([...e.answers[0].split(' '), ...e.distractors]).map((w, k) => ({ w, k, used: false })); built = []; break;
      case 'dictation': setTimeout(() => void say(), 350); break;
      case 'conversation': chat = []; turn = 0; turnOpts = []; void npcTurn(); break;
      case 'write': privacyNote = !(await getMeta('privacyShown')); writeAnswerId = ulid(); break;
    }
  }

  // ---------- voz ----------
  async function say() {
    const e = ex;
    if (!e) return;
    replays++;
    if (e.type === 'listen') {
      const r = await speak(sayEl, e.say, cast, { face });
      if (!r.ok && hidden) { hidden = false; app.notify(MSG.audioFailed, 'warn', 'audio'); }
    } else if (e.type === 'dictation') {
      const r = await speak(null, e.text, cast, { face });
      if (!r.ok) { app.notify(MSG.audioFailed, 'warn', 'audio'); }
    }
  }
  async function runStory() {
    const e = ex;
    if (!e || e.type !== 'story') return;
    for (const p of storyEls) if (p) p.innerHTML = '';
    for (let k = 0; k < e.lines.length; k++) {
      if (ex !== e) return;
      const r = await speak(storyEls[k], e.lines[k], cast, { face, glossary: e.glossary });
      if (!r.ok && ex === e) { for (let j = k + 1; j < e.lines.length; j++) await speak(storyEls[j], e.lines[j], cast, { silent: true, glossary: e.glossary }); return; }
    }
  }
  function toggleSlow() {
    slowOn = !slowOn;
    setSlow(slowOn);
    SND.tap();
    if (ex?.type === 'story') void runStory(); else void say();
  }
  function storyClick(e: MouseEvent) {
    const w = (e.target as HTMLElement).closest<HTMLElement>('.w.g');
    if (!w || ex?.type !== 'story' || !body) return;
    const k = w.dataset.k!;
    const r = w.getBoundingClientRect(), br = body.getBoundingClientRect();
    glossTip = { text: `${k} = ${ex.glossary[k]}`, x: Math.max(4, r.left - br.left), y: r.top - br.top + body.scrollTop - 32 };
    SND.drop();
    const mine = glossTip;
    setTimeout(() => { if (glossTip === mine) glossTip = null; }, 2200);
  }

  // ---------- comprobar ----------
  function choose(k: number) {
    if (checking) return;
    SND.tap();
    picked = k;
    canCheck = true;
  }
  function tapTile(t: { w: string; k: number; used: boolean }) {
    if (t.used || checking) return;
    SND.tap();
    t.used = true;
    built = [...built, { w: t.w, k: t.k }];
    canCheck = true;
  }
  function untap(b: { w: string; k: number }) {
    if (checking) return;
    SND.drop();
    built = built.filter((x) => x !== b);
    const p = pool.find((x) => x.k === b.k);
    if (p) p.used = false;
    canCheck = built.length > 0;
  }

  async function check() {
    const e = ex;
    if (!e || !canCheck || checking || sheet) return;
    if (e.type === 'story') return next();
    if (e.type === 'write') return checkWrite(e);
    checking = true;
    let ok = false, ans = '', why = '', text = '';
    switch (e.type) {
      case 'listen': ok = !!options[picked!]?.ok; ans = e.answers[0]; why = e.why_es; text = options[picked!]?.t ?? ''; break;
      case 'fill_gap': ok = !!options[picked!]?.ok; ans = e.sentence.replace('___', e.answers[0]).replace(' / ', ' '); why = e.why_es; text = options[picked!]?.t ?? ''; break;
      case 'word_bank': {
        text = built.map((b) => b.w).join(' ');
        ok = e.answers.some((a) => norm(a) === norm(text));
        ans = e.answers[0] + (/[?¿]/.test(e.prompt_es) ? '?' : '.');
        why = e.why_es ?? 'Fíjate en el orden: sujeto, verbo y lo demás.';
        break;
      }
      case 'dictation': {
        text = typed;
        ok = matches(typed, [e.text], true);
        const miss2 = missingWords(typed, e.text);
        ans = e.text;
        why = ok ? (miss2.length ? 'Casi perfecto. Revisa: ' + miss2.join(', ') : 'Oído fino.') : 'Te faltó: ' + (miss2.join(', ') || 'el orden');
        break;
      }
      case 'spot_error': ok = tapped !== null && e.wrong.includes(tapped); ans = e.fixed; why = e.why_es; text = e.sentence.split(' ')[tapped ?? 0] ?? ''; break;
    }
    const gain = ok && !e._retry ? XP[e.type as keyof typeof XP] ?? 10 : 0;
    await save(e, text, ok, gain);
    showSheet({ ok, ans, why });
    if (!ok && !e._retry) queue = [...queue, { ...e, _retry: true }];
  }

  async function save(e: Q, text: string, ok: boolean, gain: number, answerId?: string) {
    if (ok) right++; else miss++;
    xp += gain;
    recorded++;
    await progress.record({
      itemIds: e.item_ids, exerciseId: e.id, lessonId: lesson.id, unitId: lesson.unit_id, sessionId, characterId: who,
      text, correct: ok, ms: Date.now() - stepStart, xp: gain, replays: Math.max(0, replays - 1), answerId,
    });
    nudge();
  }

  function showSheet(s: NonNullable<typeof sheet>, speakAnswer = true) {
    sheet = s;
    if (s.ok) { SND.ok(); react(face, 'happy'); } else { SND.bad(); react(face, 'sad'); }
    void tick().then(async () => {
      react(sheetFace, s.ok ? 'happy' : 'sad');
      const title = document.getElementById('sheet-title');
      await speak(title, pick(s.ok ? cast.praise : cast.oops), cast, { silent: true });
      if (speakAnswer && sheet === s && s.ans) void speak(null, s.ans, cast, { face: sheetFace });
    });
  }

  // ---------- escribir con IA ----------
  async function checkWrite(e: WriteEx) {
    checking = true;
    if (privacyNote) { privacyNote = false; void setMeta('privacyShown', true); }
    thinking = false;
    const text = typed.trim();
    const outcome = await correctWrite(e, text, writeAnswerId, 'short', () => (thinking = true));
    thinking = false;
    lastOutcome = outcome;
    if (outcome.kind === 'ai') {
      const r = outcome.result;
      await save(e, text, r.ok, r.ok ? XP.write : 0, writeAnswerId);
      showSheet({ ok: r.ok, ans: r.corrected, why: r.explanation_es, tip: r.tip_es, ai: true });
    } else {
      // Sin IA: revisión básica en el aparato y la respuesta esperada para comparar.
      const local = offlineWriteCheck(text, e.must, e.answers);
      await save(e, text, local.ok, local.ok ? XP.write : 0, writeAnswerId);
      const why = local.missing.length ? `Te faltó usar: ${local.missing.join(', ')}.` : local.ok ? 'Se ve bien a simple vista.' : 'Escribe una frase un poco más larga.';
      showSheet({ ok: local.ok, ans: e.answers[0], why, extra: outcome.message, queued: outcome.kind === 'queued' }, false);
    }
  }

  async function deepReview() {
    const e = ex;
    if (!e || e.type !== 'write' || !sheet) return;
    SND.tap();
    const prev = sheet;
    sheet = { ...prev, extra: MSG.thinking };
    const o = await correctWrite(e, typed.trim(), writeAnswerId, 'deep', () => {});
    if (o.kind === 'ai') sheet = { ...prev, ok: o.result.ok, ans: o.result.corrected, why: o.result.explanation_es, tip: o.result.tip_es, extra: 'Revisión a fondo ✓', ai: false };
    else sheet = { ...prev, extra: o.message, offerQuick: o.kind === 'queued' && !!o.offerQuick, ai: false };
  }
  async function deepTomorrow() {
    const e = ex as WriteEx;
    const d = new Date(Date.now() + 86_400_000);
    d.setUTCHours(9, 0, 0, 0);
    await enqueue({ answer_id: writeAnswerId, exercise_id: e.id, task_es: e.task_es, text: typed.trim(), expected: e.answers, must: e.must, depth: 'deep', not_before: d.toISOString() });
    if (sheet) sheet = { ...sheet, extra: 'Listo, mañana la reviso a fondo. La verás en Perfil › Frases revisadas.', offerQuick: false };
  }

  // ---------- conversación ----------
  async function npcTurn() {
    const e = ex;
    if (!e || e.type !== 'conversation') return;
    const t = e.turns[turn];
    await bubble(t.say);
    if (ex !== e) return;
    firstTry = true;
    turnOpts = shuffle(t.options.map((o, k) => ({ ...o, k })));
    await tick();
    body?.scrollTo({ top: body.scrollHeight, behavior: 'smooth' });
  }
  let chatId = 0;
  async function bubble(text: string, hint = false) {
    const m = { me: false, text: '', hint, id: ++chatId };
    chat = [...chat, m];
    await tick();
    body?.scrollTo({ top: body.scrollHeight, behavior: 'smooth' });
    await new Promise((r) => setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? 50 : 650));
    const el = document.querySelector<HTMLElement>(`[data-msg="${m.id}"] .bub`);
    const f = document.querySelector<HTMLElement>(`[data-msg="${m.id}"] .ch`);
    if (el) await speak(el, text, cast, { face: f });
    body?.scrollTo({ top: body.scrollHeight, behavior: 'smooth' });
    return f;
  }
  async function answerTurn(o: { text: string; ok: boolean; reply: string; k: number; no?: boolean }) {
    const e = ex;
    if (!e || e.type !== 'conversation' || o.no) return;
    stopVoice();
    const was = firstTry;
    firstTry = false;
    if (was) {
      // Se guarda el primer intento de cada turno.
      await save(e, o.text, o.ok, o.ok && !e._retry ? XP.conversation : 0);
    }
    if (o.ok) {
      SND.ok();
      turnOpts = [];
      chat = [...chat, { me: true, text: o.text, id: ++chatId }];
      const f = await bubble(o.reply);
      react(f, 'happy');
      turn++;
      if (turn < e.turns.length) void npcTurn();
      else { canCheck = true; SND.drop(); }
    } else {
      SND.bad();
      o.no = true;
      turnOpts = [...turnOpts];
      const f = await bubble(o.reply, true);
      react(f, 'sad');
    }
  }

  function next() {
    SND.tap();
    stopVoice();
    i++;
    void step();
  }

  // ---------- final ----------
  let bonus = $state(0);
  async function finish() {
    finished = true;
    bonus = lesson.xp_base + (miss === 0 ? XP.perfect_bonus : 0);
    await progress.endSession({ session_id: sessionId, kind: 'lesson', lesson_id: lesson.id, started_at: startedAt, completed: 1, xp: bonus });
    nudge();
    SND.done();
    await tick();
    void speak(document.getElementById('done-line'), miss === 0 ? 'Perfect run. Not a single explosion.' : 'Done! Mistakes became data. Great work.', cast, { face });
  }
  function leave() {
    stopVoice();
    if (!finished && recorded > 0) void progress.endSession({ session_id: sessionId, kind: 'lesson', lesson_id: lesson.id, started_at: startedAt, completed: 0, xp: 0 });
    app.lessonId = null;
    app.applyUpdateIfReady();
  }

  function onKey(e: KeyboardEvent) {
    const t = e.target as HTMLElement;
    if (e.key === 'Enter' && !e.shiftKey) {
      if (t.tagName === 'TEXTAREA' && !canCheck && !sheet) return;
      e.preventDefault();
      if (finished) return leave();
      if (sheet) return next();
      if (ex?.type === 'conversation') { if (canCheck) next(); return; }
      void check();
      return;
    }
    if (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT') return;
    const n = Number(e.key);
    if (n >= 1 && n <= 4 && !sheet) {
      if (ex?.type === 'listen' || ex?.type === 'fill_gap') { if (options[n - 1]) choose(n - 1); }
      else if (ex?.type === 'conversation' && turnOpts[n - 1]) void answerTurn(turnOpts[n - 1]);
    }
  }

  onMount(() => { void step(); });
  onDestroy(() => stopVoice());

  const goLabel = $derived(ex?.type === 'story' || ex?.type === 'conversation' ? 'Continuar' : 'Comprobar');
  const writeHasMust = (e: WriteEx) => e.must.filter((m) => !norm(typed).includes(norm(m)));
</script>

<svelte:window onkeydown={onKey} />

<main class="page lesson">
  <div class="ltop">
    <button class="x" onclick={leave} aria-label="Salir de la lección (tu avance queda guardado)">{@html I.close}</button>
    <div class="bar"><i style="width:{pct}%"></i></div>
  </div>

  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="body" bind:this={body} onclick={storyClick}>
    {#if finished}
      <div class="done">
        <div class="stamp">{@html stampSVG(`${lesson.cefr} · ${lesson.position}`, 'SELLADO', '#E0523F', 150)}</div>
        <Character id={lesson.character} size={90} cls="happy" bind:el={face} />
        <p class="prm" id="done-line"></p>
        <div class="stats">
          <div><b>+{xp + bonus}</b><span>XP</span></div>
          <div><b>{Math.round((100 * right) / Math.max(1, right + miss))}%</b><span>precisión</span></div>
          <div><b>{lesson.items.filter((x) => x.kind === 'chunk').length}</b><span>frases al cielo</span></div>
        </div>
        <p class="muted small">Mañana te pregunto: “{lesson.items.find((x) => x.kind === 'chunk')?.text_en}”</p>
      </div>
    {:else if ex}
      {#key i}
        {#if ex.type === 'story'}
          <p class="kind">Historia corta</p>
          <p class="prm">Escucha a {cast.name}. Toca las palabras subrayadas.</p>
          <div class="scene">
            <Character id={who} size={72} bind:el={face} />
            <div class="bub story">
              {#each ex.lines as _, k (k)}<p bind:this={storyEls[k]}></p>{/each}
              <div class="ctl"><button class="mini" onclick={() => { SND.tap(); void runStory(); }}>{@html I.play}Otra vez</button><button class="mini" aria-pressed={slowOn} onclick={toggleSlow}>{@html I.slow}Lento</button></div>
            </div>
          </div>
        {:else if ex.type === 'listen'}
          <p class="kind">Escucha y responde</p>
          <p class="prm">{ex.question_es}</p>
          <div class="scene">
            <Character id={who} size={72} bind:el={face} />
            <div class="bub">
              <div class:hide={hidden} bind:this={sayEl}></div>
              <div class="ctl">
                <button class="mini" onclick={() => { SND.tap(); void say(); }}>{@html I.play}Otra vez</button>
                <button class="mini" aria-pressed={slowOn} onclick={toggleSlow}>{@html I.slow}Lento</button>
                {#if hidden}<button class="mini" onclick={() => (hidden = false)}>{@html I.eye}Ver texto</button>{/if}
              </div>
            </div>
          </div>
          <div class="opts">
            {#each options as o, k (o.t)}
              <button class="opt" aria-pressed={picked === k} disabled={checking} style="animation-delay:{300 + k * 70}ms" onclick={() => choose(k)}><i>{k + 1}</i><span>{o.t}</span></button>
            {/each}
          </div>
        {:else if ex.type === 'fill_gap'}
          {@const parts = ex.sentence.split('___')}
          <p class="kind">Completa la frase</p>
          <p class="prm">Elige lo que suena natural.</p>
          <div class="scene">
            <Character id={who} size={56} bind:el={face} />
            <div class="sent">{parts[0]}<span class="blank" class:fill={picked !== null}>{picked !== null ? options[picked].t : ' '}</span>{parts[1]}</div>
          </div>
          <div class="opts grid">
            {#each options as o, k (o.t)}
              <button class="opt center" aria-pressed={picked === k} disabled={checking} style="animation-delay:{k * 70}ms" onclick={() => choose(k)}><i>{k + 1}</i><span>{o.t}</span></button>
            {/each}
          </div>
        {:else if ex.type === 'word_bank'}
          <p class="kind">Arma la frase</p>
          <p class="prm">Tradúcela con las fichas.</p>
          <div class="scene"><Character id={who} size={56} bind:el={face} /><div class="bub">{ex.prompt_es}</div></div>
          <div class="ans tiles" aria-label="Tu frase">
            {#each built as b (b.k)}<button class="tile" disabled={checking} onclick={() => untap(b)}>{b.w}</button>{/each}
          </div>
          <div class="tiles">
            {#each pool as t (t.k)}<button class="tile" class:ghost={t.used} disabled={checking} style="animation-delay:{t.k * 40}ms" onclick={() => tapTile(t)}>{t.w}</button>{/each}
          </div>
        {:else if ex.type === 'dictation'}
          <p class="kind">Dictado</p>
          <p class="prm">Escribe lo que oyes.</p>
          <div class="big">
            <button class="play" aria-label="Escuchar" onclick={() => { setSlow(false); slowOn = false; void say(); }}>{@html I.play}</button>
            <button class="play s" aria-label="Escuchar lento" onclick={() => { setSlow(true); void say().then(() => setSlow(slowOn)); }}>{@html I.slow}</button>
          </div>
          <div class="scene center"><Character id={who} size={64} bind:el={face} /></div>
          <label class="sr" for="ta">Lo que oyes</label>
          <textarea id="ta" bind:value={typed} disabled={checking} oninput={() => (canCheck = typed.trim().length > 2)} placeholder="Escribe en inglés…" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
          <p class="muted small">No importan mayúsculas ni puntos. Las contracciones valen igual.</p>
        {:else if ex.type === 'spot_error'}
          <p class="kind">Caza el error</p>
          <p class="prm">Toca la palabra que está mal.</p>
          <div class="scene"><Character id={who} size={56} bind:el={face} /><div class="bub"><span class="hand note">alguien escribió esto…</span></div></div>
          <div class="sent">
            {#each ex.sentence.split(' ') as w, k (k)}<button class="fixw" aria-pressed={tapped === k} disabled={checking} onclick={() => { SND.tap(); tapped = k; canCheck = true; }}>{w}</button>{' '}{/each}
          </div>
        {:else if ex.type === 'conversation'}
          <p class="kind">Conversación</p>
          <p class="prm">Responde a {cast.name} como lo harías tú.</p>
          <div class="chat">
            {#each chat as m (m.id)}
              <div class="msg" class:me={m.me} class:hint={m.hint} data-msg={m.id}>
                {#if m.me}<div class="bub">{m.text}</div>
                {:else}<Character id={who} size={40} /><div class="bub"><span class="dots"><i></i><i></i><i></i></span></div>{/if}
              </div>
            {/each}
          </div>
          <div class="opts" style="margin-top:12px">
            {#each turnOpts as o, k (o.k)}
              <button class="opt" class:no={o.no} style="animation-delay:{k * 80}ms" onclick={() => void answerTurn(o)}><i>{k + 1}</i><span>{o.text}</span></button>
            {/each}
          </div>
        {:else if ex.type === 'write'}
          <p class="kind">Escribe tú</p>
          <p class="prm">{ex.task_es}</p>
          <div class="scene"><Character id={who} size={56} cls={thinking ? 'think' : ''} bind:el={face} /><div class="bub"><span class="hand note">{thinking ? MSG.thinking : 'sin miedo: los errores son datos'}</span></div></div>
          {#if privacyNote}<p class="privacy">{MSG.privacyOnce}</p>{/if}
          {#if ex.must.length}
            <p class="must">Usa: {#each ex.must as m (m)}<span class:have={!writeHasMust(ex).includes(m)}>{m}</span>{/each}</p>
          {/if}
          <label class="sr" for="wr">Tu respuesta</label>
          <textarea id="wr" bind:value={typed} disabled={checking} oninput={() => (canCheck = typed.trim().split(/\s+/).length >= 3)} placeholder="Escribe en inglés…" autocomplete="off" autocapitalize="sentences" spellcheck="false" maxlength="2000"></textarea>
          <p class="muted small">Chispa te corrige con IA. Si no hay conexión, guardo tu frase y la reviso después.</p>
        {/if}
      {/key}
      {#if glossTip}<span class="gl" style="left:{glossTip.x}px;top:{glossTip.y}px">{glossTip.text}</span>{/if}
    {/if}
  </div>

  <div class="foot">
    {#if finished}
      <button class="btn block" onclick={leave}>Volver a la ruta</button>
    {:else}
      <button class="btn block" disabled={!canCheck || checking} onclick={() => (ex?.type === 'conversation' ? next() : void check())}>{thinking ? 'Revisando…' : checking && ex?.type === 'write' && !sheet ? 'Un segundo…' : goLabel}</button>
    {/if}
    <div class="sheet" class:show={!!sheet} class:ok={sheet?.ok} class:bad={sheet && !sheet.ok} role="status">
      {#if sheet}
        <div class="hd"><Character id={who} size={48} bind:el={sheetFace} /><b id="sheet-title"></b></div>
        {#if sheet.extra}<p class="extra">{sheet.extra}</p>{/if}
        <p>
          {#if !sheet.ok || ex?.type === 'write'}<span class="corr">{ex?.type === 'write' ? (sheet.ai || sheet.extra === 'Revisión a fondo ✓' ? 'Versión natural: ' : 'Ejemplo: ') : 'Así: '}{sheet.ans}</span><br />{/if}
          {sheet.why}
          {#if sheet.tip}<br /><span class="tip">{sheet.tip}</span>{/if}
        </p>
        {#if sheet.ai}<button class="mini deep" onclick={deepReview}>{@html I.pen}Revisión a fondo</button>{/if}
        {#if sheet.offerQuick}
          <div class="two"><button class="mini" onclick={deepTomorrow}>Déjala para mañana</button><button class="mini" onclick={() => sheet && (sheet = { ...sheet, offerQuick: false, extra: 'Te quedas con la revisión rápida.' })}>Me basta la rápida</button></div>
        {/if}
        <button class="btn block {sheet.ok ? 'ok' : 'bad'}" onclick={next}>{sheet.ok ? 'Seguir' : 'Entendido'}</button>
      {/if}
    </div>
  </div>
</main>

<style>
  .lesson .ltop { display: flex; align-items: center; gap: 10px; padding: calc(env(safe-area-inset-top) + 12px) 16px 10px; background: var(--paper); }
  .x { background: none; border: 0; padding: 6px; border-radius: 6px; min-width: 44px; min-height: 44px; display: grid; place-items: center; }
  .bar { flex: 1; height: 12px; border: 2px solid var(--ink); border-radius: 3px; overflow: hidden; background: #fff; }
  .bar i { display: block; height: 100%; width: 0; background: repeating-linear-gradient(-45deg, var(--pen) 0 6px, #F06A2A 6px 12px); transition: width 0.6s var(--spr); }
  .body { position: relative; }
  .kind { font: 700 12px var(--hand); text-transform: uppercase; letter-spacing: 0.08em; color: var(--pen); margin: 0 0 2px; }
  .prm { font: 700 19px/1.25 var(--display); margin: 0 0 12px; }
  .scene { display: flex; align-items: flex-end; gap: 10px; margin: 6px 0 14px; }
  .scene.center { justify-content: center; }
  .bub { position: relative; background: #fff; border: 1.5px solid var(--ink); border-radius: 6px 6px 6px 0; padding: 10px 12px; font-size: 17px; line-height: 1.4; box-shadow: 0 2px 0 var(--ink); flex: 1; }
  .ctl { display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; }
  .story p { margin: 0 0 8px; font-size: 17px; line-height: 1.5; min-height: 1em; }
  .note { font-size: 18px; }
  .opts { display: grid; gap: 9px; }
  .opts.grid { grid-template-columns: repeat(auto-fit, minmax(96px, 1fr)); }
  .opt { display: flex; gap: 10px; align-items: center; text-align: left; background: #fff; border: 1.5px solid var(--ink); border-radius: 6px; padding: 10px 12px; box-shadow: 0 3px 0 var(--ink); min-height: 50px; font-size: 16px; line-height: 1.3; animation: rise 0.45s var(--spr) both; transition: transform 0.15s, background 0.2s; }
  .opt.center { justify-content: center; }
  .opt i { font-style: normal; flex: none; width: 22px; height: 22px; border: 1.5px solid #9AA0AE; border-radius: 6px; display: grid; place-items: center; font-size: 12px; color: var(--mute); }
  .opt[aria-pressed='true'] { background: var(--pen-soft); border-color: var(--pen); box-shadow: 0 3px 0 var(--pen); }
  .opt:active { transform: translateY(2px); }
  .opt.no { animation: shake 0.4s; opacity: 0.45; pointer-events: none; }
  .sent { font-size: 19px; line-height: 1.6; background: #fff; border: 1.5px solid var(--ink); border-radius: 6px; padding: 12px; margin-bottom: 12px; flex: 1; }
  .scene .sent { margin: 0; }
  .blank { display: inline-block; min-width: 70px; border-bottom: 2.5px solid var(--pen); text-align: center; color: var(--pen); font-weight: 700; transition: all 0.3s var(--spr); }
  .blank.fill { background: var(--pen-soft); border-radius: 6px 6px 0 0; padding: 0 4px; }
  .tiles { display: flex; flex-wrap: wrap; gap: 8px; min-height: 50px; }
  .ans { min-height: 100px; border-bottom: 1.5px solid #9AA0AE; padding-bottom: 8px; margin-bottom: 14px; background: repeating-linear-gradient(transparent 0 46px, #C9C3B3 46px 47px); align-content: flex-start; }
  .tile { background: #fff; border: 1.5px solid var(--ink); border-radius: 6px; padding: 7px 11px; box-shadow: 0 2.5px 0 var(--ink); font-size: 16px; min-height: 42px; animation: pop 0.35s var(--spr) both; }
  .tile.ghost { visibility: hidden; }
  .fixw { border: 0; background: none; padding: 2px 3px; border-radius: 6px; font-size: 19px; line-height: 1.6; border-bottom: 2px dotted #9AA0AE; color: var(--ink); }
  .fixw[aria-pressed='true'] { background: #FFD6CF; border-bottom-color: var(--bad); }
  .big { display: flex; justify-content: center; gap: 12px; margin: 8px 0 14px; }
  .play { width: 72px; height: 72px; border-radius: 50%; border: 2px solid var(--ink); background: var(--pen); color: #fff; display: grid; place-items: center; box-shadow: 0 4px 0 var(--ink); }
  .play.s { width: 56px; height: 56px; background: var(--hl); color: var(--ink); align-self: end; }
  .play :global(svg) { width: 30px; height: 30px; }
  .small { font-size: 13px; margin: 6px 0 0; }
  .gl { position: absolute; z-index: 5; background: var(--ink); color: #fff; font-size: 13px; padding: 5px 9px; border-radius: 8px; pointer-events: none; animation: pop 0.25s var(--spr); white-space: nowrap; }
  .chat { display: flex; flex-direction: column; gap: 8px; }
  .msg { display: flex; gap: 6px; align-items: flex-end; max-width: 92%; animation: rise 0.4s var(--spr) both; }
  .msg .bub { font-size: 16px; }
  .msg.me { align-self: flex-end; }
  .msg.me .bub { background: var(--pen); color: #fff; border-radius: 6px 6px 0 6px; }
  .msg.hint .bub { background: #FFF6D6; }
  .dots { display: inline-flex; gap: 4px; padding: 4px 2px; }
  .dots i { width: 7px; height: 7px; border-radius: 50%; background: #9AA0AE; animation: dt 1s infinite; }
  .dots i:nth-child(2) { animation-delay: 0.15s; } .dots i:nth-child(3) { animation-delay: 0.3s; }
  @keyframes dt { 50% { transform: translateY(-4px); background: var(--pen); } }
  .privacy { font-size: 14px; background: #FFF6D6; border: 1.5px dashed #C9A52A; border-radius: 6px; padding: 8px 10px; margin: 0 0 10px; }
  .must { font-size: 14px; margin: 0 0 8px; display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
  .must span { border: 1.5px dashed var(--pen); border-radius: 99px; padding: 1px 9px; color: var(--pen); font-weight: 700; transition: background 0.3s; }
  .must span.have { background: var(--ok-bg); border-style: solid; border-color: var(--ok); color: var(--ok-ink); }
  .foot { padding: 12px 16px calc(env(safe-area-inset-bottom) + 16px); border-top: 1.5px solid var(--ink); background: var(--paper); position: relative; }
  .sheet { position: absolute; left: 0; right: 0; bottom: 0; padding: 14px 16px calc(env(safe-area-inset-bottom) + 16px); border-top: 2px solid var(--ink); transform: translateY(105%); transition: transform 0.45s var(--spr); z-index: 4; background: var(--paper); max-height: 70dvh; overflow: auto; }
  .sheet.show { transform: none; }
  .sheet.ok { background: var(--ok-bg); } .sheet.bad { background: var(--bad-bg); }
  .sheet .hd { display: flex; gap: 10px; align-items: center; margin-bottom: 6px; }
  .sheet .hd b { font: 700 19px var(--display); }
  .sheet.ok .hd b { color: var(--ok-ink); } .sheet.bad .hd b { color: var(--bad-ink); }
  .sheet p { margin: 0 0 10px; font-size: 15px; line-height: 1.45; }
  .sheet .extra { background: #ffffffaa; border-radius: 6px; padding: 6px 10px; }
  .corr { font-weight: 700; }
  .tip { color: var(--mute); font-style: italic; }
  .deep { margin: 0 0 10px; }
  .two { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
  .done { display: grid; justify-items: center; text-align: center; gap: 8px; padding-top: 10px; }
  .done .stamp { animation: stamp 0.7s var(--spr) both 0.2s; }
  .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; width: 100%; }
  .stats div { border: 1.5px solid var(--ink); border-radius: 6px; padding: 8px; background: #fff; }
  .stats b { display: block; font: 700 22px var(--display); }
  .stats span { font-size: 12px; color: var(--mute); }
</style>
