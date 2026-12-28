<script lang="ts">
  /**
   * Motor de sesiones. Sirve para los niveles de la ruta, el reto dorado, los controles, las pruebas para saltar y
   * la práctica: lib/play.ts decide qué ejercicios lleva cada una y con qué reglas.
   * Los fallos vuelven al final. Cada respuesta se guarda al instante en el aparato y se sube a la nube.
   */
  import { onDestroy, onMount, tick } from 'svelte';
  import { addDays, weekStart } from '../../shared/dates';
  import { ulid } from '../../shared/ids';
  import { XP } from '../../shared/stats';
  import { VOLT_SESSION } from '../../shared/rewards';
  import { matches, missingWords, norm, offlineWriteCheck } from '../../shared/text';
  import type { Exercise, MatchEx, WriteEx } from '../../shared/types';
  import Character from '../components/Character.svelte';
  import { act } from '../lib/cast';
  import Modal from '../components/Modal.svelte';
  import { correctWrite, enqueue, type Outcome } from '../lib/ai';
  import { app } from '../lib/app.svelte';
  import { I } from '../lib/art';
  import { medals } from '../lib/badges.svelte';
  import { getMeta, setMeta } from '../lib/db';
  import { clock } from '../lib/format';
  import { finishHearing, hear, type HearError, isIOS, SPEAK_PASS, speakScore, stopHearing, wordHits } from '../lib/hear';
  import { MSG } from '../lib/messages';
  import { HEAR_TYPES, pause, prepare, type Play } from '../lib/play';
  import { progress } from '../lib/progress.svelte';
  import { isMuted, SND } from '../lib/sound';
  import { nudge } from '../lib/sync.svelte';
  import { isSlow, setSlow, speak, stopVoice } from '../lib/voice';

  let { play }: { play: Play } = $props();

  const course = app.course!;
  // La sesión no cambia mientras esta pantalla vive (App la monta con {#key}).
  // svelte-ignore state_referenced_locally
  const run = prepare(play, course);
  const exam = run.exam !== null;
  const sessionId = ulid();
  const startedAt = new Date().toISOString();
  const readyBefore = new Set(progress.claimable.map((q) => q.id));
  const metBefore = progress.streak.todayMet;

  type Q = Exercise & { _retry?: boolean };
  let queue = $state<Q[]>(run.exercises.map((e) => ({ ...e })));
  let i = $state(0);
  let right = $state(0);
  let miss = $state(0);
  let xp = $state(0);
  let recorded = 0;
  let finished = $state(false);
  let stage = $state<'fin' | 'racha'>('fin');
  let passed = $state(true);
  let lives = $state(run.lives ?? 0);
  let combo = $state(0);
  let bestCombo = $state(0);
  /** Fallos de un control: se muestran al final. */
  let review = $state<{ q: string; mine: string; ans: string; why: string }[]>([]);
  let confirming = $state(false);
  let tookMs = $state(0);
  let stepStart = Date.now();
  let replays = 0;

  const ex = $derived(queue[i] as Q | undefined);
  const lessonOf = (e: Exercise | undefined) => course.lessonById.get(e?.lesson_id ?? run.lessonId);
  const guide = course.guide;
  const pct = $derived(finished ? 100 : Math.min(100, (i / Math.max(1, queue.length)) * 100));

  // Estado por ejercicio
  let canCheck = $state(false);
  let checking = $state(false);
  let sheet = $state<null | { ok: boolean; ans: string; why: string; extra?: string; tip?: string; ai?: boolean; queued?: boolean; offerQuick?: boolean }>(null);
  let face = $state<HTMLSpanElement | null>(null);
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
  // match
  let left = $state<{ id: string; t: string; st: '' | 'on' | 'ok' | 'no' }[]>([]);
  let rightCol = $state<{ id: string; t: string; st: '' | 'on' | 'ok' | 'no' }[]>([]);
  let missed = new Set<string>();
  // speak
  let mic = $state<'idle' | 'wait' | 'on' | 'done'>('idle');
  let micNote = $state('');
  let deaf = 0;
  let heard = $state('');
  let tries = $state(0);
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

  const choices = (e: { answers: string[]; distractors: string[] }) => shuffle([{ t: e.answers[0], ok: true }, ...e.distractors.map((t) => ({ t, ok: false }))]);
  const tiles = (text: string, extra: string[]) => shuffle([...text.split(' '), ...extra]).map((w, k) => ({ w, k, used: false }));

  async function step() {
    stopVoice();
    stopHearing();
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
    mic = 'idle';
    micNote = '';
    heard = '';
    tries = 0;
    stepStart = Date.now();
    const e = queue[i];
    if (!e) return finish();
    await tick();
    body?.scrollTo({ top: 0 });
    switch (e.type) {
      case 'story': canCheck = true; void runStory(); break;
      case 'listen': options = choices(e); await tick(); void say(); break;
      case 'fill_gap': case 'read': options = choices(e); break;
      case 'meaning': options = choices(e); if (e.dir === 'en_es' || e.say) { hidden = false; await tick(); void say(); } break;
      case 'match': {
        missed = new Set();
        left = shuffle(e.pairs.map((p) => ({ id: p.item_id, t: p.en, st: '' as const })));
        rightCol = shuffle(e.pairs.map((p) => ({ id: p.item_id, t: p.es, st: '' as const })));
        break;
      }
      case 'speak': hidden = false; await tick(); void say(); break;
      case 'tap_hear': pool = tiles(e.answers[0] ?? e.text, e.distractors); built = []; setTimeout(() => void say(), 350); break;
      case 'word_bank': pool = tiles(e.answers[0], e.distractors); built = []; break;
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
      const r = await speak(sayEl, e.say, guide, { face });
      if (!r.ok && hidden) { hidden = false; app.notify(MSG.audioFailed, 'warn', 'audio'); }
    } else if (e.type === 'meaning') { await speak(e.dir === 'en_es' ? sayEl : null, e.say ?? e.prompt, guide, { face }); }
    else if (e.type === 'speak') { await speak(sayEl, e.text, guide, { face }); }
    else if (e.type === 'dictation' || e.type === 'tap_hear') {
      const r = await speak(null, e.text, guide, { face });
      if (!r.ok) { app.notify(MSG.audioFailed, 'warn', 'audio'); }
    }
  }
  async function runStory() {
    const e = ex;
    if (!e || e.type !== 'story') return;
    for (const p of storyEls) if (p) p.innerHTML = '';
    for (let k = 0; k < e.lines.length; k++) {
      if (ex !== e) return;
      const r = await speak(storyEls[k], e.lines[k], guide, { face, glossary: e.glossary });
      if (!r.ok && ex === e) { for (let j = k + 1; j < e.lines.length; j++) await speak(storyEls[j], e.lines[j], guide, { silent: true, glossary: e.glossary }); return; }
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

  /** "Ahora no puedo": saca esos ejercicios de esta sesión y de las que siguen por 15 minutos. */
  function cannot(what: 'hear' | 'speak', why = '') {
    SND.tap();
    pause(what);
    const drop = (t: Exercise['type']) => (what === 'speak' ? t === 'speak' : HEAR_TYPES.includes(t));
    queue = [...queue.slice(0, i), ...queue.slice(i).filter((e) => !drop(e.type))];
    if (why) app.notify(why, 'warn');
    else app.notify(what === 'speak' ? 'Sin ejercicios de hablar por 15 minutos.' : 'Sin ejercicios de escuchar por 15 minutos.');
    void step();
  }

  // ---------- parejas ----------
  async function tapPair(side: 'l' | 'r', k: number) {
    const e = ex;
    if (!e || e.type !== 'match' || checking) return;
    const col = side === 'l' ? left : rightCol, other = side === 'l' ? rightCol : left;
    const me = col[k];
    if (me.st === 'ok' || me.st === 'no') return;
    for (const x of col) if (x.st === 'on') x.st = '';
    me.st = 'on';
    if (side === 'l') void speak(null, me.t, guide, { face });
    const mate = other.find((x) => x.st === 'on');
    if (!mate) { SND.tap(); return; }
    if (mate.id === me.id) {
      me.st = mate.st = 'ok';
      SND.pair();
      if (left.every((x) => x.st === 'ok')) await matchDone(e);
    } else {
      me.st = mate.st = 'no';
      missed.add(side === 'l' ? me.id : mate.id);
      SND.bad();
      setTimeout(() => { if (me.st === 'no') me.st = ''; if (mate.st === 'no') mate.st = ''; }, 450);
    }
  }
  async function matchDone(e: MatchEx & Q) {
    checking = true;
    const clean = missed.size === 0;
    const gain = XP.match * (progress.boosted ? 2 : 1);
    if (clean) right++; else miss++;
    xp += gain;
    recorded++;
    const ms = (Date.now() - stepStart) / e.pairs.length;
    // Una respuesta por pareja: así cada palabra entra al repaso por separado.
    for (const p of e.pairs) {
      const l = lessonOf(e);
      await progress.record({
        itemIds: [p.item_id], exerciseId: e.id, lessonId: l?.id ?? '', unitId: l?.unit_id ?? '', sessionId, characterId: guide.id, text: p.es,
        correct: !missed.has(p.item_id), ms, xp: XP.match / e.pairs.length,
      });
    }
    nudge();
    if (exam) return next();
    showSheet({ ok: true, ans: '', why: clean ? 'Todas a la primera.' : `${e.pairs.length - missed.size} de ${e.pairs.length} a la primera. Las otras vuelven en el repaso.` });
  }

  // ---------- hablar ----------
  const hits = $derived(ex?.type === 'speak' && heard ? wordHits(heard, ex.text) : []);
  async function record() {
    const e = ex;
    if (!e || e.type !== 'speak' || checking) return;
    if (mic === 'on' || mic === 'wait') { finishHearing(); return; }
    stopVoice();
    SND.drop();
    heard = '';
    micNote = '';
    canCheck = false;
    mic = 'wait';
    const r = await hear(guide.voice.lang, (t) => (heard = t), { cue: isIOS() ? 'Your turn.' : undefined, muted: isMuted(), onOpen: () => (mic = 'on') });
    if (ex !== e || checking) return;
    mic = 'done';
    if ('error' in r) {
      mic = 'idle';
      if (r.error === 'denied') cannot('speak', 'El navegador no me deja usar el micrófono. Quité los ejercicios de hablar por 15 minutos.');
      else if (r.error === 'blocked') cannot('speak', isIOS()
        ? 'Tu aparato tiene apagado el reconocimiento de voz. Revisa Ajustes › General › Teclado › Dictado. Mientras tanto quité los ejercicios de hablar.'
        : 'Este navegador tiene apagado el reconocimiento de voz. Quité los ejercicios de hablar por 15 minutos.');
      else micNote = micHelp(r.error);
      return;
    }
    deaf = 0;
    heard = r.text;
    tries++;
    canCheck = true;
    if (speakScore(wordHits(heard, e.text)) >= SPEAK_PASS) void check();
  }

  /** Qué pasó con el micrófono y qué hacer. Queda escrito bajo el botón hasta el próximo intento. */
  function micHelp(error: HearError) {
    if (error === 'stopped') return '';
    if (error === 'silence') return 'No alcancé a oír nada. Toca otra vez y habla más cerca del micrófono.';
    if (error === 'failed') return 'El reconocimiento de voz falló. Prueba otra vez.';
    if (++deaf < 2) return 'El micrófono se abrió, pero no me llegó tu voz. Toca y prueba otra vez.';
    return isIOS()
      ? 'Sigue sin llegarme tu voz. Es una falla conocida del iPhone. Espera un minuto, o cierra la app por completo al terminar y vuelve a abrirla. Para seguir ahora, toca “Ahora no puedo hablar”.'
      : 'Sigue sin llegarme tu voz. Revisa qué micrófono usa el navegador. Para seguir ahora, toca “Ahora no puedo hablar”.';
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
      case 'meaning': case 'read': ok = !!options[picked!]?.ok; ans = e.answers[0]; why = e.why_es; text = options[picked!]?.t ?? ''; break;
      case 'speak': ok = speakScore(wordHits(heard, e.text)) >= SPEAK_PASS; ans = e.text; why = e.meaning_es; text = heard; break;
      case 'tap_hear': {
        text = built.map((b) => b.w).join(' ');
        ok = [e.text, ...e.answers].some((a) => norm(a) === norm(text));
        ans = e.text;
        why = e.meaning_es ?? '';
        break;
      }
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
    if (exam) {
      if (!ok) review = [...review, { q: ask(e), mine: text, ans, why }];
      SND.tap();
      return next();
    }
    if (!ok && run.lives !== null) lives--;
    showSheet({ ok, ans, why });
    if (!ok && !e._retry && run.lives === null) queue = [...queue, { ...e, _retry: true }];
  }

  const ask = (e: Exercise) => (e.type === 'listen' || e.type === 'read' ? e.question_es : e.type === 'fill_gap' || e.type === 'spot_error' ? e.sentence.replace('___', '…') : e.type === 'word_bank' ? e.prompt_es : e.type === 'dictation' || e.type === 'tap_hear' ? 'Lo que oíste' : e.type === 'meaning' ? e.prompt : '');

  async function save(e: Q, text: string, ok: boolean, gain: number, answerId?: string) {
    if (ok) { right++; combo++; bestCombo = Math.max(bestCombo, combo); } else { miss++; combo = 0; }
    xp += gain * (progress.boosted ? 2 : 1);
    const l = lessonOf(e);
    recorded++;
    await progress.record({
      itemIds: e.item_ids, exerciseId: e.id, lessonId: l?.id ?? '', unitId: l?.unit_id ?? '', sessionId, characterId: guide.id,
      text, correct: ok, ms: Date.now() - stepStart, xp: gain, replays: Math.max(0, replays - 1), answerId,
    });
    nudge();
  }

  function showSheet(s: NonNullable<typeof sheet>, speakAnswer = true) {
    sheet = s;
    if (s.ok) { if (combo >= 3) SND.combo(combo); else SND.ok(); act(face, 'ok'); } else { SND.bad(); act(face, 'bad'); }
    void tick().then(async () => {
      const title = document.getElementById('sheet-title');
      await speak(title, pick(s.ok ? guide.praise : guide.oops), guide, { silent: true });
      if (speakAnswer && sheet === s && s.ans) void speak(null, s.ans, guide, { face });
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
    if (exam) {
      // En un control la escritura también se corrige, pero se ve al final.
      const local = offlineWriteCheck(text, e.must, e.answers);
      const ok = outcome.kind === 'ai' ? outcome.result.ok : local.ok;
      await save(e, text, ok, ok ? XP.write : 0, writeAnswerId);
      review = [...review, outcome.kind === 'ai' ? { q: e.task_es, mine: text, ans: outcome.result.corrected, why: outcome.result.explanation_es } : { q: e.task_es, mine: text, ans: e.answers[0], why: outcome.message }];
      return next();
    }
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
    if (el) await speak(el, text, guide, { face: f });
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
      act(f, 'ok');
      turn++;
      if (turn < e.turns.length) void npcTurn();
      else { canCheck = true; SND.drop(); }
    } else {
      SND.bad();
      o.no = true;
      turnOpts = [...turnOpts];
      const f = await bubble(o.reply, true);
      act(f, 'bad');
    }
  }

  function next() {
    if (!exam) SND.tap();
    stopVoice();
    i++;
    if (run.lives !== null && lives <= 0) return void finish();
    void step();
  }

  // ---------- final ----------
  let bonus = $state(0);
  const total = $derived(right + miss);
  const score = $derived(total ? right / total : 0);
  async function finish() {
    if (finished) return;
    passed = exam ? score >= run.exam! : run.lives === null || lives > 0;
    tookMs = Date.now() - Date.parse(startedAt);
    bonus = passed ? run.bonus + (miss === 0 ? 5 : 0) : 0;
    finished = true;
    sheet = null;
    await progress.endSession({ session_id: sessionId, ...run.save, started_at: startedAt, completed: passed ? 1 : 0, xp: bonus });
    medals.quiet = false;
    nudge();
    if (passed) SND.done(); else SND.bad();
    await tick();
    act(face, passed ? 'win' : 'bad');
    void speak(null, !passed ? 'Not this time. Now we know what to practice.' : miss === 0 ? 'Perfect run. Not a single mistake.' : 'Done! Mistakes became data. Great work.', guide, { face });
  }
  /** Al cerrar el resumen: si hoy se encendió la racha, se celebra; si no, de vuelta a la app. */
  function goOn() {
    if (stage === 'fin' && !metBefore && progress.streak.todayMet) { stopVoice(); stage = 'racha'; SND.streak(); return; }
    exit();
  }
  function exit() {
    stopVoice();
    stopHearing();
    if (!finished && recorded > 0) void progress.endSession({ session_id: sessionId, ...run.save, started_at: startedAt, completed: 0, xp: 0 });
    app.close();
  }
  function leave() {
    if (finished || !recorded) return exit();
    stopVoice();
    confirming = true;
  }
  $effect(() => { if (app.askLeave) { app.askLeave = false; leave(); } });
  const again = () => { stopVoice(); const p = play; app.play = null; void tick().then(() => (app.play = { ...p })); };
  const week = $derived(Array.from({ length: 7 }, (_, k) => {
    const day = addDays(weekStart(progress.today), k);
    return { d: 'LMXJVSD'[k], on: progress.days.get(Number(day.replaceAll('-', '')))?.goal_met === 1, ice: progress.streak.frozen.has(day), today: day === progress.today };
  }));

  function onKey(e: KeyboardEvent) {
    if (confirming || e.repeat) return;
    const t = e.target as HTMLElement;
    if (t.closest('.x') && e.key === 'Enter') return;
    if (e.key === 'Enter' && !e.shiftKey) {
      if (!finished && !queue.length) return exit();
      if (t.tagName === 'TEXTAREA' && !canCheck && !sheet) return;
      e.preventDefault();
      if (finished) return goOn();
      if (ex?.type === 'match') return;
      if (ex?.type === 'speak' && !canCheck) return void record();
      if (sheet) return next();
      if (ex?.type === 'conversation') { if (canCheck) next(); return; }
      void check();
      return;
    }
    if (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT') return;
    if (e.key === 'Backspace' && built.length && !checking) { untap(built[built.length - 1]); return; }
    if (e.key === ' ' && ex && !sheet && t.tagName !== 'BUTTON' && ex.type !== 'story') { e.preventDefault(); void say(); return; }
    const n = Number(e.key);
    if (n >= 1 && n <= 4 && !sheet) {
      if (ex?.type === 'listen' || ex?.type === 'fill_gap' || ex?.type === 'meaning' || ex?.type === 'read') { if (options[n - 1]) choose(n - 1); }
      else if (ex?.type === 'conversation' && turnOpts[n - 1]) void answerTurn(turnOpts[n - 1]);
    }
  }

  // Los avisos de logro esperan al final: a mitad de un ejercicio distraen y tapan la voz.
  onMount(() => { medals.quiet = true; void step(); });
  onDestroy(() => { medals.quiet = false; stopVoice(); stopHearing(); });

  const goLabel = $derived(ex?.type === 'story' || ex?.type === 'conversation' || exam ? 'Continuar' : 'Comprobar');
  const writeHasMust = (e: WriteEx) => e.must.filter((m) => !norm(typed).includes(norm(m)));
</script>

<svelte:window onkeydown={onKey} />

{#snippet opts(grid = false)}
  <div class="opts" class:grid>
    {#each options as o, k (o.t)}
      <button class="opt" class:center={grid} class:good={!!sheet && o.ok} class:wrong={!!sheet && picked === k && !o.ok} aria-pressed={picked === k} disabled={checking} style="animation-delay:{k * 50}ms" onclick={() => choose(k)}><i>{k + 1}</i><span>{o.t}</span></button>
    {/each}
  </div>
{/snippet}
{#snippet board()}
  <div class="ans tiles" aria-label="Tu frase">
    {#each built as b (b.k)}<button class="tile" disabled={checking} onclick={() => untap(b)}>{b.w}</button>{/each}
  </div>
  <div class="tiles pool">
    {#each pool as t (t.k)}<span class="slot" class:used={t.used}><button class="tile" disabled={checking || t.used} style="animation-delay:{t.k * 30}ms" onclick={() => tapTile(t)}>{t.w}</button></span>{/each}
  </div>
{/snippet}
{#snippet sound(what: 'text' | 'big')}
  {#if what === 'big'}
    <div class="scene big-s">
      <Character size={110} bind:el={face} />
      <div class="big">
        <button class="play" aria-label="Escuchar" onclick={() => { setSlow(false); slowOn = false; void say(); }}>{@html I.play}</button>
        <button class="play s" aria-label="Escuchar lento" onclick={() => { setSlow(true); void say().then(() => setSlow(slowOn)); }}>{@html I.slow}</button>
      </div>
    </div>
  {:else}
    <button class="mini" onclick={() => { SND.tap(); void say(); }}>{@html I.play}Otra vez</button>
    <button class="mini" aria-pressed={slowOn} onclick={toggleSlow}>{@html I.slow}Lento</button>
  {/if}
{/snippet}

<main class="lesson">
  <div class="ltop">
    <button class="x" onclick={leave} aria-label="Salir de la sesión">{@html I.close}</button>
    <div class="bar" role="progressbar" aria-label="Avance" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(pct)}><i style="width:{pct}%"></i></div>
    {#if run.lives !== null}<span class="lives num" aria-label="{lives} vidas">{@html I.heart}{Math.max(0, lives)}</span>
    {:else if exam && !finished}<span class="cnt num">{Math.min(i + 1, queue.length)}/{queue.length}</span>
    {:else if combo >= 3 && !finished}{#key combo}<span class="combo num">{combo} seguidas</span>{/key}{/if}
  </div>

  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="body" bind:this={body} onclick={storyClick}>
    <div class="in" class:mid={finished}>
    {#if !run.exercises.length}
      <div class="done"><Character size={150} /><h1>Nada por aquí todavía</h1><p class="muted">Haz un par de sesiones de la ruta y vuelve.</p></div>
    {:else if finished && stage === 'racha'}
      <div class="done streak">
        <span class="flame">{@html I.flame}</span>
        <h1 class="num">{progress.streak.current} {progress.streak.current === 1 ? 'día' : 'días'} de racha</h1>
        <div class="week">{#each week as w, k (k)}<span class:on={w.on} class:ice={w.ice} class:today={w.today}><b>{w.d}</b><i>{#if w.on}{@html I.check}{/if}</i></span>{/each}</div>
        <p class="muted">{progress.streak.current === 1 ? 'Así empieza. Vuelve mañana y ya son dos.' : 'Meta cumplida. Mañana seguimos.'}</p>
      </div>
    {:else if finished}
      <div class="done" class:won={passed}>
        {#if passed}<div class="sparks" aria-hidden="true">{#each Array(14) as _, k (k)}<i style="--a:{k * 25.7}deg;--d:{90 + (k % 3) * 34}px;--h:var(--{['volt', 'c0', 'c1', 'c2'][k % 4]})"></i>{/each}</div>{/if}
        <Character size={170} bind:el={face} />
        <h1>{#if !passed}{exam ? `${Math.round(score * 100)}%: ${score >= run.exam! - 0.15 ? 'te faltó poco' : 'todavía no'}` : 'Se acabaron las vidas'}{:else if exam}{play.kind === 'salto' ? 'Salto logrado' : 'Control aprobado'}{:else if play.kind === 'oro'}Nivel dorado{:else if run.last}Nivel completo{:else if miss === 0}Sin un solo error{:else}Sesión terminada{/if}</h1>
        <p class="muted">{#if !passed}{exam ? `Se aprueba con ${Math.round(run.exam! * 100)}%. Mira abajo qué repasar y vuelve a intentarlo cuando quieras.` : 'Repasa el nivel y vuelve por el oro.'}{:else}{run.title}{/if}</p>
        <div class="stats num">
          <div style="--c:var(--c1)"><span>XP</span><b>+{xp + bonus}</b></div>
          <div style="--c:var(--ok)"><span>Aciertos</span><b>{Math.round(100 * score)}%</b></div>
          <div style="--c:var(--c3)"><span>Tiempo</span><b>{clock(tookMs)}</b></div>
        </div>
        {#if passed}<p class="gain num">{@html I.volt}+{VOLT_SESSION} voltios{#if bestCombo >= 5}<span>· {bestCombo} aciertos seguidos</span>{/if}</p>{/if}
        {#each progress.claimable.filter((q) => !readyBefore.has(q.id)) as q (q.id)}<p class="quest">{@html I.n_misiones}<span>Misión lista: {q.text}</span></p>{/each}
        {#if review.length}
          <div class="rev"><h2>Para repasar</h2>
            {#each review as r, k (k)}<div><small>{r.q}</small><b lang="en">{r.ans}</b><p>{r.why}</p></div>{/each}
          </div>
        {/if}
      </div>
    {:else if ex}
      {#key `${i}-${ex.id}`}
      <div class="step">
        {#if ex._retry}<span class="tag re">Otra oportunidad</span>{:else if ex._review}<span class="tag">Repaso</span>{/if}
        {#if ex.type === 'story'}
          <h1>Escucha a {guide.name}</h1>
          <div class="scene tall">
            <Character size={110} bind:el={face} />
            <div class="bub story" lang="en">
              {#each ex.lines as _, k (k)}<p bind:this={storyEls[k]}></p>{/each}
              <div class="ctl" lang="es"><button class="mini" onclick={() => { SND.tap(); void runStory(); }}>{@html I.play}Otra vez</button><button class="mini" aria-pressed={slowOn} onclick={toggleSlow}>{@html I.slow}Lento</button></div>
            </div>
          </div>
          {#if Object.keys(ex.glossary).length}<p class="muted small">Toca las palabras subrayadas para ver qué significan.</p>{/if}
        {:else if ex.type === 'listen'}
          <h1>{ex.question_es}</h1>
          <div class="scene">
            <Character size={110} bind:el={face} />
            <div class="bub">
              <div class:hide={hidden} bind:this={sayEl} lang="en"></div>
              <div class="ctl">{@render sound('text')}{#if hidden && !exam}<button class="mini" onclick={() => (hidden = false)}>{@html I.eye}Ver texto</button>{/if}</div>
            </div>
          </div>
          {@render opts()}
        {:else if ex.type === 'meaning'}
          <h1>{ex.dir === 'en_es' ? '¿Qué significa?' : '¿Cómo se dice?'}</h1>
          <div class="scene">
            <Character size={110} bind:el={face} />
            <div class="bub big-t">{#if ex.dir === 'en_es'}<div bind:this={sayEl} lang="en"></div><div class="ctl">{@render sound('text')}</div>{:else}{ex.prompt}{/if}</div>
          </div>
          {@render opts()}
        {:else if ex.type === 'read'}
          <h1>{ex.question_es}</h1>
          <article class="read" lang="en"><h2>{ex.title}</h2>{#each ex.text.split('\n').filter(Boolean) as p, k (k)}<p>{p}</p>{/each}</article>
          {@render opts()}
        {:else if ex.type === 'fill_gap'}
          {@const parts = ex.sentence.split('___')}
          {@const tail = parts[1].match(/^(\S*)([\s\S]*)$/)!}
          <h1>Completa la frase</h1>
          <div class="scene">
            <Character size={110} bind:el={face} />
            <div class="bub big-t" lang="en">{parts[0]}<span class="nb"><span class="blank" class:fill={picked !== null}>{picked !== null ? options[picked].t : '\u00a0'}</span>{tail[1]}</span>{tail[2]}{#if ex.hint_es}<p class="tr" lang="es">{ex.hint_es}</p>{/if}</div>
          </div>
          {@render opts(true)}
        {:else if ex.type === 'match'}
          <h1>Encuentra las parejas</h1>
          <div class="pairs">
            {#each left as l, k (l.id)}
              {@const m = rightCol[k]}
              <button class="opt center {l.st}" lang="en" disabled={l.st === 'ok'} onclick={() => void tapPair('l', k)}>{l.t}</button>
              <button class="opt center {m.st}" disabled={m.st === 'ok'} onclick={() => void tapPair('r', k)}>{m.t}</button>
            {/each}
          </div>
        {:else if ex.type === 'word_bank'}
          <h1>Dilo en inglés</h1>
          <div class="scene"><Character size={110} bind:el={face} /><div class="bub big-t">{ex.prompt_es}</div></div>
          {@render board()}
        {:else if ex.type === 'tap_hear'}
          <h1>Arma lo que oyes</h1>
          {@render sound('big')}
          {@render board()}
        {:else if ex.type === 'dictation'}
          <h1>Escribe lo que oyes</h1>
          {@render sound('big')}
          <label class="sr" for="ta">Lo que oyes</label>
          <textarea id="ta" lang="en" bind:value={typed} disabled={checking} oninput={() => (canCheck = typed.trim().length > 2)} placeholder="Escribe en inglés" autocomplete="off" autocapitalize="off" spellcheck="false"></textarea>
          <p class="muted small">No importan mayúsculas ni puntos. Las contracciones valen igual.</p>
        {:else if ex.type === 'speak'}
          <h1>Dilo en voz alta</h1>
          <div class="scene">
            <Character size={110} mood={mic === 'on' ? 'listen' : 'idle'} bind:el={face} />
            <div class="bub big-t">
              {#if heard}<div lang="en">{#each ex.text.split(' ') as w, k (k)}<span class="sw" class:hit={hits[k]}>{w}</span>{' '}{/each}</div>
              {:else}<div bind:this={sayEl} lang="en"></div>{/if}
              <p class="tr">{ex.meaning_es}</p>
              <div class="ctl"><button class="mini" disabled={mic === 'on' || mic === 'wait'} onclick={() => { SND.tap(); heard = ''; void tick().then(say); }}>{@html I.play}Oír</button></div>
            </div>
          </div>
          <button class="micb" class:live={mic === 'on'} disabled={checking} onclick={record}>{@html I.mic}<span>{mic === 'on' ? 'Te escucho…' : mic === 'wait' ? 'Prepárate…' : tries ? 'Otra vez' : 'Toca y habla'}</span></button>
          <p class="small micn" role="status">{micNote || (mic === 'on' ? 'Toca el botón cuando termines.' : '')}</p>
        {:else if ex.type === 'spot_error'}
          <h1>Toca la palabra que está mal</h1>
          <div class="scene"><Character size={110} bind:el={face} />
            <div class="bub big-t fix" lang="en">{#each ex.sentence.split(' ') as w, k (k)}<button aria-pressed={tapped === k} disabled={checking} onclick={() => { SND.tap(); tapped = k; canCheck = true; }}>{w}</button>{' '}{/each}</div>
          </div>
        {:else if ex.type === 'conversation'}
          <h1>Conversa con {guide.name}</h1>
          <div class="chat" lang="en">
            {#each chat as m (m.id)}
              <div class="msg" class:me={m.me} class:hint={m.hint} data-msg={m.id}>
                {#if m.me}<div class="bub">{m.text}</div>
                {:else}<Character size={54} /><div class="bub"><span class="dots"><i></i><i></i><i></i></span></div>{/if}
              </div>
            {/each}
          </div>
          <div class="opts turn" lang="en">
            {#each turnOpts as o, k (o.k)}
              <button class="opt" class:no={o.no} style="animation-delay:{k * 70}ms" onclick={() => void answerTurn(o)}><i>{k + 1}</i><span>{o.text}</span></button>
            {/each}
          </div>
        {:else if ex.type === 'write'}
          <h1>{ex.task_es}</h1>
          <div class="scene"><Character size={90} mood={thinking ? 'think' : 'idle'} bind:el={face} /><div class="bub">{thinking ? MSG.thinking : 'Escribe como te salga. Después lo pulimos.'}</div></div>
          {#if privacyNote}<p class="privacy">{MSG.privacyOnce}</p>{/if}
          {#if ex.must.length}
            <p class="must">Usa: {#each ex.must as m (m)}<span lang="en" class:have={!writeHasMust(ex).includes(m)}>{m}</span>{/each}</p>
          {/if}
          <label class="sr" for="wr">Tu respuesta</label>
          <textarea id="wr" lang="en" bind:value={typed} disabled={checking} oninput={() => (canCheck = typed.trim().split(/\s+/).length >= 3)} placeholder="Escribe en inglés" autocomplete="off" autocapitalize="sentences" spellcheck="false" maxlength="2000"></textarea>
          <p class="muted small">Te corrijo con IA. Sin conexión, guardo tu frase y la reviso después.</p>
        {/if}
      </div>
      {/key}
      {#if glossTip}<span class="gl" style="left:{glossTip.x}px;top:{glossTip.y}px">{glossTip.text}</span>{/if}
    {/if}
    </div>
  </div>

  <div class="foot" class:ok={sheet?.ok} class:bad={sheet && !sheet.ok}>
    <div class="fin">
      {#if !run.exercises.length}
        <button class="btn main" onclick={exit}>Volver</button>
      {:else if finished}
        {#if !passed}<button class="btn ghost" onclick={again}>Intentar otra vez</button>{/if}
        <button class="btn main" onclick={goOn}>{stage === 'racha' ? 'A mantenerla' : 'Continuar'}</button>
      {:else if sheet}
        <div class="sheet" role="status">
          <span class="mark">{@html sheet.ok ? I.check : I.cross}</span>
          <div class="tx">
            <b id="sheet-title"></b>
            {#if sheet.extra}<p class="extra">{sheet.extra}</p>{/if}
            {#if sheet.ans && (!sheet.ok || ex?.type === 'write')}<p class="corr"><span>{ex?.type === 'write' ? (sheet.ai || sheet.extra === 'Revisión a fondo ✓' ? 'Versión natural:' : 'Ejemplo:') : 'Respuesta:'}</span> <b lang="en">{sheet.ans}</b></p>{/if}
            {#if sheet.why}<p>{sheet.why}</p>{/if}
            {#if sheet.tip}<p>{sheet.tip}</p>{/if}
            {#if sheet.ai}<button class="mini" onclick={deepReview}>{@html I.pen}Revisión a fondo</button>{/if}
            {#if sheet.offerQuick}
              <div class="two"><button class="mini" onclick={deepTomorrow}>Déjala para mañana</button><button class="mini" onclick={() => sheet && (sheet = { ...sheet, offerQuick: false, extra: 'Te quedas con la revisión rápida.' })}>Me basta la rápida</button></div>
            {/if}
          </div>
        </div>
        <button class="btn main {sheet.ok ? 'ok' : 'bad'}" onclick={next}>{sheet.ok ? 'Continuar' : 'Entendido'}</button>
      {:else}
        {#if ex?.type === 'speak'}<button class="link" onclick={() => cannot('speak')}>Ahora no puedo hablar</button>
        {:else if ex && !exam && HEAR_TYPES.includes(ex.type)}<button class="link" onclick={() => cannot('hear')}>Ahora no puedo escuchar</button>{/if}
        {#if ex?.type !== 'match'}<button class="btn main" disabled={!canCheck || checking} onclick={() => (ex?.type === 'conversation' ? next() : void check())}>{thinking ? 'Revisando…' : checking && ex?.type === 'write' ? 'Un segundo…' : goLabel}</button>{/if}
      {/if}
    </div>
  </div>
</main>

{#if confirming}
  <Modal title="¿Salir de la sesión?" onclose={() => (confirming = false)}>
    <div class="out"><Character size={120} />
      <p>Lo que respondiste queda guardado, pero esta sesión empezará desde el principio.</p>
      <!-- svelte-ignore a11y_autofocus -->
      <button class="btn block" autofocus onclick={() => (confirming = false)}>Seguir estudiando</button>
      <button class="link" onclick={exit}>Salir igual</button></div>
  </Modal>
{/if}

<style>
  .lesson { height: var(--full); display: flex; flex-direction: column; background: var(--surface); }
  .ltop { display: flex; align-items: center; gap: 12px; padding: calc(env(safe-area-inset-top) + 10px) 16px 8px 8px; width: 100%; max-width: 1040px; margin: 0 auto; }
  .x { background: none; border: 0; border-radius: 12px; width: 44px; height: 44px; display: grid; place-items: center; color: var(--mute); flex: none; }
  .x :global(svg) { width: 24px; height: 24px; }
  .bar { flex: 1; height: 16px; border-radius: 99px; background: var(--node); overflow: hidden; }
  .bar i { display: block; height: 100%; border-radius: 99px; background: linear-gradient(#ffffff55, #ffffff55) 0 4px / 100% 4px no-repeat, var(--volt); transition: width 0.6s var(--spr); }
  .lives { display: inline-flex; align-items: center; gap: 5px; font: 800 19px var(--display); color: var(--bad-ink); }
  .lives :global(svg) { width: 25px; height: 25px; color: var(--bad); }
  .cnt { font: 800 16px var(--display); color: var(--mute); }
  .combo { font: 850 14px var(--display); background: var(--volt); color: #3A2600; padding: 5px 11px; border-radius: 99px; animation: pop 0.4s var(--spr); white-space: nowrap; }

  .body { flex: 1; overflow: auto; position: relative; overscroll-behavior: contain; scrollbar-width: thin; display: flex; flex-direction: column; }
  .in { width: 100%; max-width: 680px; margin: 0 auto; padding: 14px 18px 28px; }
  .step { animation: slide 0.32s var(--out); }
  h1 { font-size: 24px; margin-bottom: 16px; }
  .tag { margin-bottom: 8px; background: var(--c1); color: #fff; }
  .tag.re { background: var(--volt); color: #3A2600; }
  .scene { display: flex; align-items: flex-end; gap: 14px; margin: 4px 0 22px; }
  .scene > :global(.ch) { width: clamp(84px, 24vw, 124px) !important; height: clamp(84px, 24vw, 124px) !important; }
  .bub { position: relative; border: 2px solid var(--line); background: var(--surface); border-radius: 18px 18px 18px 5px; padding: 13px 16px; font-size: 18px; line-height: 1.45; flex: 1; margin-bottom: 18px; }
  .big-t { font-size: 20px; }
  .ctl { display: flex; gap: 8px; margin-top: 12px; flex-wrap: wrap; }
  /* En historias largas acompaña la lectura en vez de quedarse al final. */
  .scene.tall { align-items: flex-start; }
  .scene.tall > :global(.ch) { position: sticky; top: 8px; }
  .bub.story { border-radius: 5px 18px 18px 18px; }
  .story p { margin: 0 0 9px; font-size: 19px; line-height: 1.5; min-height: 1.5em; }
  .tr { margin: 6px 0 0; font-size: 16px; color: var(--mute); }
  .read { background: var(--bg); border-radius: 18px; padding: 18px 20px; margin-bottom: 20px; font-size: 18px; line-height: 1.6; }
  .read h2 { font-size: 19px; margin-bottom: 8px; }
  .read p { margin: 0 0 10px; max-width: 62ch; }

  .opts { display: grid; gap: 10px; }
  .opts.turn { margin-top: 16px; }
  .opt { display: flex; gap: 14px; align-items: center; text-align: left; background: var(--surface); border: 2px solid var(--line); border-radius: 15px; padding: 12px 14px; box-shadow: 0 4px 0 var(--line); margin-bottom: 4px; min-height: 56px; font-size: 17px; line-height: 1.3; animation: rise 0.35s var(--out) both; transition: transform 0.08s, box-shadow 0.08s, background 0.15s, border-color 0.15s; }
  .opt.center { justify-content: center; text-align: center; }
  .opt i { font: 700 14px var(--display); flex: none; width: 28px; height: 28px; border: 2px solid var(--line); border-radius: 9px; display: grid; place-items: center; color: var(--mute); }
  .opt[aria-pressed='true'], .opt.on { background: color-mix(in srgb, var(--c1) 12%, var(--surface)); border-color: var(--c1); box-shadow: 0 4px 0 var(--c1); }
  .opt:not(:disabled):active { transform: translateY(4px); box-shadow: none; }
  .opt.good, .opt.ok { background: var(--ok-bg); border-color: var(--ok); box-shadow: 0 4px 0 var(--ok); color: var(--ok-ink); }
  .opt.wrong { background: var(--bad-bg); border-color: var(--bad); box-shadow: 0 4px 0 var(--bad); color: var(--bad-ink); }
  .opt.no { animation: shake 0.4s; background: var(--bad-bg); border-color: var(--bad); box-shadow: 0 4px 0 var(--bad); }
  .turn .opt.no { opacity: 0.5; pointer-events: none; }
  .pairs { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 12px; }
  .pairs .opt { min-height: 62px; }
  .pairs .opt.ok { opacity: 0.45; transition: opacity 0.6s 0.35s; }
  @media (hover: hover) { .opt:not(:disabled):not([aria-pressed='true']):not(.on):not(.no):hover, .tile:not(:disabled):hover { background: var(--bg); } }

  .nb { white-space: nowrap; }
  .blank { display: inline-block; min-width: 84px; border-bottom: 3px solid var(--mute); text-align: center; font-weight: 700; line-height: 1.25; padding: 0 6px; margin: 0 2px; }
  .blank.fill { color: var(--c1); border-color: var(--c1); }
  :global([data-theme='dark']) .blank.fill { color: #8DB4FF; }
  .tiles { display: flex; flex-wrap: wrap; gap: 8px; }
  .ans { min-height: 118px; align-content: flex-start; padding: 6px 0; margin-bottom: 22px; background: repeating-linear-gradient(transparent 0 57px, var(--line) 57px 59px); }
  .pool { justify-content: center; }
  .slot { border-radius: 13px; margin-bottom: 4px; }
  .slot.used { background: var(--node); }
  .slot.used .tile { visibility: hidden; }
  .slot .tile { margin: 0; }
  .tile { background: var(--surface); border: 2px solid var(--line); border-radius: 13px; padding: 8px 14px; box-shadow: 0 3px 0 var(--line); font-size: 18px; min-height: 46px; margin-bottom: 5px; animation: pop 0.25s var(--out) both; color: var(--ink); }
  .tile:not(:disabled):active { transform: translateY(3px); box-shadow: none; }
  .fix { line-height: 1.9; }
  .fix button { border: 0; background: none; padding: 1px 5px; border-radius: 8px; color: inherit; box-shadow: inset 0 -2px 0 var(--line); }
  .fix button[aria-pressed='true'] { background: var(--bad-bg); color: var(--bad-ink); box-shadow: inset 0 -3px 0 var(--bad); }
  .big-s { align-items: center; justify-content: center; gap: 26px; }
  .big { display: flex; align-items: flex-end; gap: 14px; }
  .play { width: 88px; height: 82px; border-radius: 24px; border: 0; background: var(--c1); color: #fff; display: grid; place-items: center; box-shadow: 0 6px 0 var(--c1e); }
  .play.s { width: 62px; height: 58px; border-radius: 18px; background: var(--surface-2); color: var(--ink); box-shadow: 0 5px 0 var(--edge); }
  .play:active { transform: translateY(5px); box-shadow: none; }
  .play :global(svg) { width: 42px; height: 42px; } .play.s :global(svg) { width: 30px; height: 30px; }
  .sw { transition: color 0.2s; } .sw.hit { color: var(--ok-ink); font-weight: 700; }
  .micb { width: 100%; min-height: 76px; border-radius: 20px; border: 0; background: var(--c2); color: #fff; box-shadow: 0 5px 0 var(--c2e); display: flex; align-items: center; justify-content: center; gap: 12px; font: 800 19px var(--display); }
  .micb :global(svg) { width: 32px; height: 32px; }
  .micb.live { background: var(--bad); box-shadow: 0 5px 0 var(--bad-edge); animation: live 1.1s ease-in-out infinite; }
  .micb:disabled { opacity: 0.5; }
  .micn { margin-top: 14px; text-align: center; }
  @keyframes live { 50% { filter: brightness(1.18); } }
  .gl { position: absolute; z-index: 5; background: #17202C; color: #fff; font-size: 15px; padding: 7px 12px; border-radius: 11px; pointer-events: none; animation: pop 0.2s var(--out); box-shadow: 0 0 0 1px #ffffff2b; max-width: 240px; }
  textarea { font-size: 19px; }
  .in > .step > .small { margin-top: 10px; }

  .chat { display: flex; flex-direction: column; gap: 10px; }
  .msg { display: flex; gap: 8px; align-items: flex-end; max-width: 88%; animation: rise 0.35s var(--out) both; }
  .msg .bub { margin: 0; flex: 0 1 auto; }
  .msg.me { align-self: flex-end; }
  .msg.me .bub { background: var(--c1); border-color: var(--c1); color: #fff; border-radius: 18px 18px 5px 18px; }
  .msg.hint .bub { background: color-mix(in srgb, var(--volt) 20%, var(--surface)); border-color: var(--volt); }
  .dots { display: inline-flex; gap: 5px; padding: 6px 2px; }
  .dots i { width: 8px; height: 8px; border-radius: 50%; background: var(--node-ink); animation: dt 1s infinite; }
  .dots i:nth-child(2) { animation-delay: 0.15s; } .dots i:nth-child(3) { animation-delay: 0.3s; }
  @keyframes dt { 50% { transform: translateY(-4px); } }
  .privacy { font-size: 14px; background: color-mix(in srgb, var(--volt) 18%, var(--surface)); border-radius: 14px; padding: 10px 14px; margin: 0 0 14px; }
  .must { font-size: 15px; margin: 0 0 10px; display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .must span { background: var(--surface-2); border-radius: 99px; padding: 3px 12px; font-weight: 700; transition: background 0.2s; }
  .must span.have { background: var(--ok); color: #fff; }

  .foot { border-top: 2px solid var(--line); }
  .foot.ok { background: var(--ok-bg); border-color: transparent; } .foot.bad { background: var(--bad-bg); border-color: transparent; }
  .fin { max-width: 1040px; margin: 0 auto; padding: 14px 16px calc(env(safe-area-inset-bottom) + 14px); display: flex; flex-direction: column-reverse; align-items: stretch; gap: 8px; min-height: 80px; justify-content: center; }
  .sheet { display: flex; gap: 14px; max-height: 44dvh; overflow: auto; animation: rise 0.3s var(--out); order: 1; }
  .mark { width: 46px; height: 46px; border-radius: 50%; display: grid; place-items: center; background: var(--ok); color: #fff; flex: none; animation: pop 0.45s var(--spr); }
  .bad .mark { background: var(--bad); }
  .mark :global(svg) { width: 26px; height: 26px; }
  .tx { flex: 1; display: grid; gap: 4px; align-content: center; justify-items: start; min-height: 46px; }
  #sheet-title { font: 850 20px/1.2 var(--display); }
  .ok #sheet-title, .ok .corr { color: var(--ok-ink); } .bad #sheet-title, .bad .corr { color: var(--bad-ink); }
  .tx p { margin: 0; font-size: 16px; line-height: 1.4; max-width: 68ch; }
  .extra { font-weight: 700; }
  .two { display: flex; gap: 8px; flex-wrap: wrap; }
  .tx .mini { background: var(--surface); margin-top: 4px; }

  .in.mid { margin: auto; }
  .done { display: grid; justify-items: center; text-align: center; gap: 8px; position: relative; }
  /* Aire para el mortal del final, que sube casi medio personaje. */
  .done.won { padding-top: 72px; }
  .done h1 { font-size: 32px; margin: 8px 0 0; }
  .done p { margin: 0; max-width: 44ch; }
  .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; width: 100%; max-width: 480px; margin: 18px 0 8px; }
  .stats div { background: var(--c); border-radius: 17px; padding: 3px; animation: pop 0.45s var(--spr) both; }
  .stats div:nth-child(2) { animation-delay: 0.12s; } .stats div:nth-child(3) { animation-delay: 0.24s; }
  .stats span { display: block; color: #fff; font: 700 14px var(--body); padding: 5px 0 6px; }
  .stats b { display: block; background: var(--surface); border-radius: 14px; padding: 15px 4px; font: 850 24px var(--display); }
  .gain { display: flex; align-items: center; gap: 6px; font: 800 17px var(--display); color: var(--volt-ink); }
  .gain :global(svg) { width: 22px; height: 22px; } .gain span { color: var(--mute); font-weight: 600; }
  .quest { display: flex; align-items: center; gap: 10px; background: var(--bg); border-radius: 14px; padding: 11px 16px; font-weight: 700; }
  .quest :global(svg) { width: 22px; height: 22px; color: var(--c2); }
  .rev { width: 100%; text-align: left; margin-top: 18px; display: grid; }
  .rev h2 { font-size: 20px; margin-bottom: 4px; }
  .rev div { padding: 12px 0; border-top: 2px solid var(--line); display: grid; gap: 2px; }
  .rev small { color: var(--mute); font-size: 15px; } .rev p { font-size: 15px; color: var(--mute); max-width: none; }
  .sparks { position: absolute; top: 157px; left: 50%; }
  .sparks i { position: absolute; width: 9px; height: 18px; margin: -9px -4px; border-radius: 4px; background: var(--h); opacity: 0; animation: spark 0.9s 0.1s var(--out); transform: rotate(var(--a)) translateY(calc(-1 * var(--d))); }
  @keyframes spark { 0% { opacity: 1; transform: rotate(var(--a)) translateY(-30px) scale(0.4); } 60% { opacity: 1; } 100% { opacity: 0; transform: rotate(var(--a)) translateY(calc(-1 * var(--d))) scaleY(0.4); } }
  .flame { width: 150px; height: 150px; animation: light 0.9s var(--spr) both; }
  .flame :global(svg) { width: 100%; height: 100%; }
  @keyframes light { 0% { transform: scale(0.3); filter: grayscale(1); } 45% { filter: grayscale(1); } 70% { filter: none; } }
  .week { display: flex; gap: 9px; margin: 16px 0; }
  .week span { display: grid; gap: 6px; justify-items: center; color: var(--mute); font-size: 14px; }
  .week i { width: 36px; height: 36px; border-radius: 50%; background: var(--node); display: grid; place-items: center; color: #fff; }
  .week i :global(svg) { width: 20px; height: 20px; }
  .week .on i { background: var(--c0); } .week .ice i { background: #3A7BE0; } .week .today b { color: var(--pri-ink); }
  .out { display: grid; justify-items: center; text-align: center; gap: 10px; }
  .out p { margin: 0; }

  @media (min-width: 700px) {
    .ltop { padding-top: 26px; }
    .in { margin-block: auto; padding-block: 24px 40px; }
    h1 { font-size: 30px; margin-bottom: 24px; }
    .fin { flex-direction: row; align-items: center; justify-content: space-between; min-height: 116px; padding: 18px 24px; }
    .fin .main { min-width: 190px; min-height: 52px; margin-left: auto; flex: none; }
    .sheet { order: 0; flex: 1; }
    .mark { width: 62px; height: 62px; } .mark :global(svg) { width: 34px; height: 34px; }
    .bub { font-size: 19px; } .big-t { font-size: 23px; }
    .scene { gap: 20px; margin-bottom: 28px; }
  }
</style>
