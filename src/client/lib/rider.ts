/**
 * Peralta: una pera en triciclo. Todo el personaje sale de una pose hecha de números; cada número persigue su
 * objetivo con un resorte, así que cualquier gesto se encadena con otro sin cortes.
 *
 *   const p = mountRider(el, { mood: 'idle' });
 *   p.mood('think');  p.play('ok');  p.talk(true);  p.destroy();
 */
export type Mood = 'idle' | 'ride' | 'think' | 'listen' | 'sad' | 'sleep';
export type Act = 'ok' | 'bad' | 'win' | 'hi';
export interface RiderOptions { mood?: Mood; /** 'bust' solo muestra la cara, para tamaños de menos de 72 px. */ crop?: 'full' | 'bust'; /** Sigue el puntero con la mirada. */ follow?: boolean; /** Sin reloj propio: se avanza con step(). */ manual?: boolean }
export interface Rider { mood(m: Mood): void; play(a: Act): void; talk(on: boolean): void; step(dt: number): void; destroy(): void }

const C = {
  skin: '#C9D63F', shade: '#A9B92B', light: '#E2EA7E', limb: '#8FA31B', far: '#75841B', dot: '#9BAA27',
  brow: '#39420F', ink: '#1B212B', stem: '#7A4E2A', leaf: '#2F9152', leaf2: '#23733F',
  bike: '#E8590C', bike2: '#B23F05', tyre: '#465365', tyre2: '#364152', rim: '#F4F1E8', steel: '#A9B6C6',
  shoe: '#FFB81F', shoe2: '#C98A06', sole: '#FFFFFF', mouth: '#5A1F1B', tongue: '#EE6C5E',
};

const REST = {
  speed: 0, rot: 0, lean: 0, squash: 0, slide: 0,
  lid: 0.3, low: 0, gx: 0.25, gy: 0.1, pupil: 1, wide: 0,
  bl: 0, br: -3, bla: 4, bra: -8,
  smile: 0.75, open: 0, mw: 13, skew: 3,
  nx: 123, ny: 100, fx: 138, fy: 92, thumb: 0, palm: 0, fpalm: 0, nb: 1,
  leaf: 0, zzz: 0,
};
type Pose = typeof REST;
type Key = keyof Pose;
const KEYS = Object.keys(REST) as Key[];
/** Rigidez y freno de cada resorte; lo que no está usa el valor común. */
const SPRING: Partial<Record<Key, [number, number]>> = {
  speed: [30, 11], rot: [150, 13], lean: [130, 12], squash: [420, 15], leaf: [90, 6], lid: [420, 36], open: [700, 42],
  gx: [260, 26], gy: [260, 26], bl: [320, 20], br: [320, 20], zzz: [20, 9], pupil: [300, 20],
};

const MOODS: Record<Mood, Partial<Pose>> = {
  idle: {},
  ride: { speed: 7, lean: 7, lid: 0.36, gx: 0.6, gy: 0, smile: 0.9, bla: 9, bra: -3, bl: 2, br: 1 },
  think: { nx: 105, ny: 99, nb: 0.9, lean: -4, gx: 0.45, gy: -0.8, lid: 0.12, smile: -0.12, mw: 8, skew: 1, bl: 3, br: -8, bla: 9, bra: -12 },
  listen: { fx: 122, fy: 62, fpalm: 1, lean: 8, gx: 0.7, gy: -0.1, lid: 0.08, smile: 0.35, mw: 9, br: -6, bl: -4 },
  sad: { lean: 9, squash: -0.05, lid: 0.45, gy: 0.75, gx: 0.3, smile: -0.7, mw: 9, skew: 0, bl: -2, br: -2, bla: -17, bra: 17, leaf: -52 },
  sleep: { lean: 11, squash: -0.06, lid: 1, smile: 0.2, mw: 7, skew: 0, bl: 3, br: 3, bla: -3, bra: 3, leaf: -34, zzz: 1 },
};

type Cue = [at: number, pose: Partial<Pose>, fx?: 'hopLow' | 'flip' | 'dust' | 'confetti' | 'skid'];
const ACTS: Record<Act, { end: number; cues: Cue[] }> = {
  // Caballito con el pulgar arriba.
  ok: { end: 1.75, cues: [
    [0, { squash: -0.13, lean: 9, lid: 0.5, bla: 10, bra: -10, rot: 2 }],
    [0.13, { rot: -27, lean: -3, squash: 0.07, speed: 9, nx: 141, ny: 50, thumb: 1, lid: 0, low: 0.55, smile: 1.1, open: 0.75, mw: 16, bl: -7, br: -9, bla: -2, bra: 2, gx: 0.1, gy: 0 }, 'dust'],
    [1.1, { rot: 0, speed: 2, nx: 141, ny: 58, thumb: 1, low: 0.45, smile: 1.05, open: 0.4, mw: 15, bl: -3, br: -6 }],
  ] },
  // Frena en seco, casi vuela, cae... y hace como si lo hubiera planeado.
  bad: { end: 3, cues: [
    [0, { speed: 11, lean: 12, lid: 0.3, gx: 0.7 }],
    [0.16, { speed: 0, rot: 25, lean: 15, squash: 0.08, lid: 0, wide: 1, pupil: 0.6, smile: -0.5, open: 0.95, mw: 9, skew: 0, bl: -12, br: -12, bla: -9, bra: 9, gx: 0.5, gy: 0.5, leaf: 45 }, 'skid'],
    [0.78, { rot: 0, lean: -7, squash: -0.1, lid: 0, wide: 0.6, pupil: 0.7, smile: -0.2, open: 0.15, mw: 10, skew: 0, bl: -9, br: -9, gx: 0.2, gy: 0 }, 'dust'],
    [1.3, { lean: 0, gx: 1, gy: 0.1, lid: 0.25, smile: -0.15, mw: 11, skew: 0, bl: -2, br: -2, bla: 0, bra: 0 }],
    [1.75, { lean: -4, nx: 146, ny: 66, palm: 1, nb: 1, gx: -0.1, gy: 0, lid: 0.42, smile: 0.7, mw: 13, skew: 5, bl: 1, br: -9, bla: 4, bra: -12 }],
  ] },
  // Mortal hacia atrás en triciclo.
  win: { end: 3, cues: [
    [0, { squash: -0.2, lean: 11, lid: 0.55, bla: 11, bra: -11, smile: 0.6 }],
    [0.3, { squash: 0.14, lean: -4, lid: 0, low: 0.3, open: 1, smile: 1.1, mw: 16, bl: -9, br: -9, speed: 14 }, 'flip'],
    [1.22, { squash: -0.1, lean: -2, nx: 132, ny: 38, fx: 160, fy: 60, low: 0.75, lid: 0, open: 1, smile: 1.15, mw: 17, bl: -8, br: -8, bla: -4, bra: 4, speed: 0 }, 'confetti'],
    [1.6, { nx: 128, ny: 33, fx: 157, fy: 52, low: 0.75, lid: 0, open: 0.9, smile: 1.15, mw: 17, bl: -8, br: -8, bla: -4, bra: 4 }, 'hopLow'],
    [2.05, { nx: 132, ny: 38, fx: 160, fy: 60, low: 0.75, lid: 0, open: 0.9, smile: 1.15, mw: 17, bl: -8, br: -8 }, 'hopLow'],
    [2.55, { low: 0.35, smile: 1, open: 0.3, mw: 15 }],
  ] },
  hi: { end: 1.9, cues: [
    [0, { nx: 130, ny: 46, palm: 1, lean: -5, smile: 1, open: 0.45, mw: 14, br: -9, bl: -4, gx: 0, gy: 0, lid: 0.12 }],
    [0.3, { nx: 148, ny: 52, palm: 1, lean: -3, smile: 1, open: 0.6, mw: 14, br: -9, bl: -4, gx: 0, gy: 0, lid: 0.12 }],
    [0.55, { nx: 128, ny: 46, palm: 1, lean: -6, smile: 1, open: 0.45, mw: 14, br: -9, bl: -4, gx: 0, gy: 0, lid: 0.12 }],
    [0.8, { nx: 148, ny: 52, palm: 1, lean: -3, smile: 1, open: 0.3, mw: 14, br: -9, bl: -4, gx: 0, gy: 0, lid: 0.12 }],
    [1.05, { nx: 130, ny: 46, palm: 1, lean: -5, smile: 1, open: 0.1, mw: 14, br: -9, bl: -4, gx: 0, gy: 0, lid: 0.4 }],
  ] },
};

const FRONT = { x: 146, y: 159, r: 27 }, REAR = { x: 45, y: 170, r: 16 }, GROUND = 186, SEAT = { x: 77, y: 143 };
const BODY = 'M0 0C-27 0-43-14-43-37C-43-60-26-67-24-86C-22-103-12-111 0-111S22-103 24-86C26-67 43-60 43-37C43-14 27 0 0 0Z';
const EYES = [{ x: -5, y: -79, rx: 11.5, ry: 13.5 }, { x: 19, y: -79, rx: 10.5, ry: 13 }];
const TINT = ['#E8590C', '#FFB81F', '#2159C9', '#2F9152', '#E5484D'];

let serial = 0;
const spokes = (r: number, n: number) => Array.from({ length: n }, (_, i) => { const a = (i * Math.PI) / n; const x = +(Math.cos(a) * r).toFixed(2), y = +(Math.sin(a) * r).toFixed(2); return `M${-x} ${-y}L${x} ${y}`; }).join('');
const wheel = (name: string, x: number, y: number, r: number, far = false) =>
  `<g transform="translate(${x} ${y})"><circle r="${r}" fill="${far ? C.tyre2 : C.tyre}"/><circle r="${r * 0.7}" fill="${far ? '#C9C6BC' : C.rim}"/><g data-p="${name}"><path d="${spokes(r * 0.68, 3)}" stroke="${far ? '#8E99A8' : C.steel}" stroke-width="${r * 0.1}"/></g><circle r="${r * 0.22}" fill="${C.bike}"/></g>`;
const shoe = (name: string, c: string, s: string) => `<g data-p="${name}"><path d="M-8-9Q-8-12-4-12H1Q3-7 9-6Q14-5 14 0V1H-8Z" fill="${c}"/><rect x="-9" y="0" width="24" height="4.6" rx="2.3" fill="${s}"/><path d="M2-7.5l3-2M5-6l2.6-2" stroke="${C.ink}" stroke-width="1.7" stroke-linecap="round"/></g>`;
const hand = (name: string, c: string) => `<g data-p="${name}"><g data-p="${name}f" stroke="${c}" stroke-width="5" stroke-linecap="round"><path d="M-4-4L-8-12M1-5V-14M5-4L10-11"/></g><circle r="7.6" fill="${c}"/><g data-p="${name}t"><path d="M-6-3Q-3-9-5-16" stroke="${c}" stroke-width="7.5" fill="none" stroke-linecap="round"/><rect x="-10" y="-7.5" width="21" height="17" rx="6.5" fill="${c}"/><path d="M4-2.6h5M3.4 1.4h6M4 5.4h4.6" stroke="${C.far}" stroke-width="1.8" stroke-linecap="round"/></g></g>`;

function markup(u: string, bust: boolean) {
  return `<svg viewBox="${bust ? '33 11 88 88' : '0 0 200 200'}" width="100%" height="100%" style="display:block;overflow:${bust ? 'hidden' : 'visible'}" aria-hidden="true">
<defs>${EYES.map((e, i) => `<clipPath id="${u}e${i}"><ellipse data-p="ec${i}" cx="${e.x}" cy="${e.y}" rx="${e.rx}" ry="${e.ry}"/></clipPath>`).join('')}<clipPath id="${u}b"><path d="${BODY}"/></clipPath><clipPath id="${u}m"><path data-p="mclip"/></clipPath></defs>
<ellipse data-p="shadow" cx="97" cy="188" rx="74" ry="5" fill="#0B1220" opacity=".16"/>
<g data-p="lines" stroke="#93A1B3" stroke-width="4" stroke-linecap="round"><path d="M6 92h24M-8 122h26M4 150h16"/></g>
<g data-p="fx"></g>
<g data-p="root">
<path data-p="farLeg" stroke="${C.far}" stroke-width="9" fill="none" stroke-linecap="round"/><g data-p="farPedal"><rect x="-8" y="-2" width="16" height="4.5" rx="2" fill="${C.steel}"/></g>${shoe('farShoe', C.shoe2, '#C6CFDB')}
${wheel('rf', REAR.x + 17, REAR.y - 4, REAR.r - 1, true)}
<path d="M${REAR.x + 4} ${REAR.y - 2}L74 154H108L128 118" stroke="${C.bike2}" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round" transform="translate(3 3)"/>
<path d="M${REAR.x} ${REAR.y}L72 153H106L128 117" stroke="${C.bike}" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
${wheel('fw', FRONT.x, FRONT.y, FRONT.r)}${wheel('rn', REAR.x, REAR.y, REAR.r)}
<path d="M${FRONT.x} ${FRONT.y}L124 100" stroke="${C.steel}" stroke-width="7" stroke-linecap="round"/><path d="M137 134Q143 122 158 126Q171 130 175 144Q161 133 151 134Z" fill="${C.bike}" stroke="${C.bike}" stroke-width="3" stroke-linejoin="round"/>
<path data-p="farArm" stroke="${C.far}" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M124 100L142 91" stroke="${C.tyre2}" stroke-width="7" stroke-linecap="round"/>${hand('farHand', C.far)}
<path d="M56 141Q78 150 100 142L97 151H60Z" fill="${C.tyre2}" stroke="${C.tyre2}" stroke-width="4" stroke-linejoin="round"/>
<g transform="translate(86 156)"><circle r="9.5" fill="${C.rim}" stroke="${C.bike2}" stroke-width="2.5"/><path d="M-3-4H3L-.2-.8Q4-.8 3.6 2.2Q2.8 5.2-3.2 4.2" stroke="${C.ink}" stroke-width="2.3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>
<g data-p="body"><g data-p="stem"><path d="M0-107Q-1-117 4-125" stroke="${C.stem}" stroke-width="7" fill="none" stroke-linecap="round"/><g transform="translate(2 -117)"><g data-p="leaf"><path d="M0 0C-8-17-28-20-42-8C-31 4-13 8 0 0Z" fill="${C.leaf}"/><path d="M-3-1Q-18-9-32-7" stroke="${C.leaf2}" stroke-width="2.4" fill="none" stroke-linecap="round"/></g></g></g>
<path d="${BODY}" fill="${C.skin}"/><g clip-path="url(#${u}b)"><path d="M-46-120V10H46V-14Q14 2-14-10Q-38-22-30-52Q-26-68-18-78T-10-120Z" fill="${C.shade}"/><path d="M-7-120V-104Q-20-88-17-74Q-30-56-28-40Q-24-8 24-6Q60-14 50-60L30-120Z" fill="${C.skin}"/></g>
<path d="M33-50Q38-42 37-32" stroke="${C.light}" stroke-width="5" stroke-linecap="round" fill="none"/><g fill="${C.dot}"><circle cx="-21" cy="-30" r="1.8"/><circle cx="-14" cy="-19" r="1.5"/><circle cx="-25" cy="-42" r="1.3"/><circle cx="25" cy="-20" r="1.7"/><circle cx="17" cy="-13" r="1.4"/><circle cx="4" cy="-101" r="1.4"/></g>
${EYES.map((e, i) => `<ellipse data-p="ew${i}" cx="${e.x}" cy="${e.y}" rx="${e.rx}" ry="${e.ry}" fill="#fff"/><g clip-path="url(#${u}e${i})"><g data-p="pu${i}"><ellipse rx="6" ry="7" fill="${C.ink}"/><circle cx="2.2" cy="-2.8" r="2.1" fill="#fff"/></g><rect data-p="lid${i}" x="${e.x - 15}" y="-154" width="30" height="60" fill="${C.shade}"/><path data-p="low${i}" d="M${e.x - 16}-62Q${e.x}-70 ${e.x + 16}-62V-40H${e.x - 16}Z" fill="${C.skin}"/></g><path data-p="cl${i}" d="M${e.x - 9} -77Q${e.x} -69 ${e.x + 9} -77" stroke="${C.brow}" stroke-width="3.6" fill="none" stroke-linecap="round" opacity="0"/>`).join('')}
<path data-p="b0" d="M-9 1Q0-4 9 0" stroke="${C.brow}" stroke-width="6" fill="none" stroke-linecap="round"/><path data-p="b1" d="M-8 0Q1-4 9 1" stroke="${C.brow}" stroke-width="6" fill="none" stroke-linecap="round"/>
<g data-p="mg"><path data-p="mfill" fill="${C.mouth}"/><g clip-path="url(#${u}m)"><path data-p="teeth" fill="#fff"/><ellipse data-p="tongue" rx="9" ry="6" fill="${C.tongue}"/></g><path data-p="mline" stroke="${C.brow}" stroke-width="3.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>
</g>
<g data-p="nearPedal"><rect x="-9" y="-2" width="18" height="5" rx="2.2" fill="${C.steel}"/></g><path data-p="crank" stroke="${C.bike2}" stroke-width="5" stroke-linecap="round"/>
<path data-p="nearLeg" stroke="${C.limb}" stroke-width="10" fill="none" stroke-linecap="round"/>${shoe('nearShoe', C.shoe, C.sole)}
<path d="M119 101L128 98" stroke="${C.tyre2}" stroke-width="8" stroke-linecap="round"/><path data-p="nearArm" stroke="${C.limb}" stroke-width="9" fill="none" stroke-linecap="round"/>${hand('nearHand', C.limb)}
</g>
<g data-p="zz" fill="#7F8DA0" font-family="Archivo Variable,Archivo,system-ui,sans-serif" font-weight="800"><text data-p="z0" font-size="18">z</text><text data-p="z1" font-size="24">z</text></g></svg>`;
}

const n = (v: number) => v.toFixed(2), n4 = (v: number) => v.toFixed(4);
/** Brazo o pierna de goma: una curva con largo casi constante. */
function limb(ax: number, ay: number, bx: number, by: number, len: number, side: number) {
  const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1;
  const h = Math.sqrt(Math.max(0, len * len - d * d)) * 0.62 * side;
  return `M${n(ax)} ${n(ay)}Q${n((ax + bx) / 2 + (dy / d) * h)} ${n((ay + by) / 2 - (dx / d) * h)} ${n(bx)} ${n(by)}`;
}

export function mountRider(host: HTMLElement, opt: RiderOptions = {}): Rider {
  const bust = opt.crop === 'bust';
  host.innerHTML = markup(`rd${++serial}`, bust);
  const E: Record<string, SVGElement> = {};
  host.querySelectorAll<SVGElement>('[data-p]').forEach((e) => { E[e.dataset.p!] = e; });
  const set = (k: string, a: string, v: string) => E[k]!.setAttribute(a, v);
  const move = (k: string, v: string) => set(k, 'transform', v);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  let mood: Mood = opt.mood ?? 'idle', act: Act | null = null, actT = 0, cue = 0, held: Partial<Pose> = {};
  const x = { ...REST, ...MOODS[mood] } as Pose, v = Object.fromEntries(KEYS.map((k) => [k, 0])) as Pose;
  let t = Math.random() * 5, wheelA = 0.6, y = 0, vy = 0, flip = -1, airborne = false;
  let blink = 1.5, blinkT = 9, talking = false, syl = 0, sylT = 0, look = { x: 0, y: 0, on: 0 };
  const G = 820;
  interface Bit { el: SVGElement; x: number; y: number; vx: number; vy: number; g: number; a: number; va: number; life: number; age: number; grow: number }
  let bits: Bit[] = [];

  function spawn(kind: 'dust' | 'confetti' | 'skid') {
    if (bust || calm.matches) return;
    const add = (tag: string, attrs: Record<string, string | number>, b: Omit<Bit, 'el' | 'age'>) => {
      const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const k in attrs) el.setAttribute(k, String(attrs[k]));
      E.fx!.append(el); bits.push({ ...b, el, age: 0 });
    };
    if (kind === 'confetti') for (let i = 0; i < 26; i++) add('rect', { x: -4, y: -2.5, width: 8, height: 5, rx: 1.2, fill: TINT[i % 5]! }, { x: 100, y: 70, vx: (i / 25 - 0.5) * 330, vy: -190 - ((i * 53) % 130), g: 430, a: i * 40, va: (i % 2 ? 1 : -1) * (200 + i * 14), life: 1.5, grow: 0 });
    else for (let i = 0; i < 5; i++) add('circle', { r: 4 + (i % 3) * 1.6, fill: '#AEBACA' }, { x: kind === 'skid' ? 120 - i * 6 : 46 + i * 5, y: 183, vx: kind === 'skid' ? 50 + i * 22 : -34 - i * 14, vy: -14 - (i % 3) * 13, g: -5, a: 0, va: 0, life: 0.6 + i * 0.05, grow: 1 });
  }

  function step(dt: number) {
    dt = Math.min(dt, 0.05); t += dt;
    if (act) {
      actT += dt;
      const { cues, end } = ACTS[act];
      while (cue < cues.length && actT >= cues[cue]![0]) {
        const [, pose, fx] = cues[cue++]!;
        held = pose;
        if (fx === 'flip') { vy = -375; airborne = true; flip = 0; spawn('dust'); }
        else if (fx === 'hopLow') { vy = -130; airborne = true; }
        else if (fx) spawn(fx);
      }
      if (actT >= end) { act = null; held = {}; }
    }
    const goal: Pose = { ...REST, ...(act ? held : MOODS[mood]) };
    // La vida entre gestos: respira, mira, parpadea y habla.
    const breathe = Math.sin(t * (mood === 'sleep' ? 1.5 : 2.3));
    goal.squash += breathe * (mood === 'sleep' ? 0.022 : 0.012);
    if (!act && mood === 'idle') { goal.lean += Math.sin(t * 1.15) * 1.8; if (Math.sin(t * 0.43) > 0.82) { goal.gx = -0.6; goal.br -= 3; } }
    if (!act && mood === 'think') { goal.gx += Math.sin(t * 1.3) * 0.35; goal.lean += Math.sin(t * 1.3) * 2; goal.ny += Math.sin(t * 5) * 1.6; }
    if (!act && mood === 'listen') { goal.lean += Math.sin(t * 3.2) * 1.6; }
    if (look.on && !act && mood === 'idle') { goal.gx = look.x; goal.gy = look.y; }
    if (talking) {
      if ((sylT -= dt) <= 0) { sylT = 0.075 + Math.random() * 0.085; syl = syl > 0.35 ? 0.08 + Math.random() * 0.2 : 0.5 + Math.random() * 0.45; }
      goal.open = syl; goal.smile = Math.max(goal.smile, 0.55); goal.mw = 11 + syl * 2; goal.br -= syl * 4; goal.bl -= syl * 2.5; goal.lean += Math.sin(t * 5.5) * 1.8; goal.lid = Math.min(goal.lid, 0.2);
    }
    if (calm.matches) goal.speed = 0;
    for (let i = 0, m = Math.max(1, Math.ceil(dt / 0.006)), h = dt / m; i < m; i++) for (const k of KEYS) {
      const [K, D] = SPRING[k] ?? [170, 19];
      v[k] += (K * (goal[k] - x[k]) - D * v[k]) * h; x[k] += v[k] * h;
    }
    if (airborne && !calm.matches) {
      vy += G * dt; y += vy * dt;
      if (flip >= 0) flip = Math.min(1, flip + dt / 0.9);
      if (y >= 0 && vy > 0) { v.squash -= Math.min(3.4, vy * 0.0085); if (flip >= 0) { spawn('dust'); flip = -1; } y = 0; vy = 0; airborne = false; }
    } else { y = 0; airborne = false; flip = -1; }
    wheelA += x.speed * dt;
    if ((blink -= dt) < 0) { blink = 1.8 + Math.random() * 3.4; blinkT = 0; }
    blinkT += dt;
    draw();
  }

  function draw() {
    const rock = act || mood === 'ride' ? 0 : Math.sin(t * 1.15) * 0.1, wa = wheelA + rock, pump = Math.sin(wa * 2);
    const roll = Math.min(1, Math.abs(x.speed) / 7);
    const e = flip < 0 ? 0 : flip < 0.5 ? 2 * flip * flip : 1 - 2 * (1 - flip) * (1 - flip);
    const px = x.rot > 0 ? FRONT.x : REAR.x;
    // En el recorte de cara todo se queda dentro del cuadro: solo cabecea.
    const rot = bust ? x.rot * 0.08 : x.rot, hop = bust ? y * 0.12 : y;
    move('root', `translate(${n(rock * 26 - Math.min(0, rot) * 0.6)} ${n(hop - Math.abs(pump) * roll * 1.2)}) rotate(${n(bust ? 0 : -360 * e)} 97 118) rotate(${n(rot)} ${px} ${GROUND})`);
    set('shadow', 'rx', n(74 * Math.max(0.45, 1 + y / 170))); 
    move('fw', `rotate(${n((wa * 180) / Math.PI)})`); move('rf', `rotate(${n((wa * 27 * 180) / (16 * Math.PI))})`);
    move('rn', `rotate(${n((wa * 27 * 180) / (16 * Math.PI))})`);

    // Cuerpo: se estira y se aplasta sin cambiar de volumen.
    const sq = Math.max(-0.28, Math.min(0.28, x.squash + pump * roll * 0.018)), sy = 1 + sq, sx = 1 - sq * 0.75, lean = x.lean * (bust ? 0.15 : 1) + Math.cos(wa) * roll * 2.6;
    move('body', `translate(${SEAT.x} ${SEAT.y}) rotate(${n(lean)}) scale(${n4(sx)} ${n4(sy)})`);
    const r = (lean * Math.PI) / 180, at = (bx: number, by: number) => { const X = bx * sx, Y = by * sy; return [SEAT.x + X * Math.cos(r) - Y * Math.sin(r), SEAT.y + X * Math.sin(r) + Y * Math.cos(r)] as const; };
    move('leaf', `rotate(${n(x.leaf + roll * 6 + Math.sin(t * 17) * roll * 5 + Math.sin(t * 1.9) * 2.5 - v.lean * 0.16 + v.rot * 0.05 - vy * 0.05)})`);

    // Cara
    const shut = blinkT < 0.16 ? Math.sin((blinkT / 0.16) * Math.PI) : 0, lid = Math.max(x.lid, shut);
    EYES.forEach((o, i) => {
      const k = 1 + x.wide * 0.13;
      for (const p of [`ec${i}`, `ew${i}`]) { set(p, 'rx', n(o.rx * k)); set(p, 'ry', n(o.ry * k)); }
      move(`pu${i}`, `translate(${n(o.x + x.gx * 4.4)} ${n(o.y + 0.6 + x.gy * 4.6)}) scale(${n4(x.pupil)})`);
      const tilt = (i ? x.bra : x.bla) * 0.55;
      move(`lid${i}`, `translate(0 ${n(-7 + lid * 46)}) rotate(${n(lid > 0.03 ? tilt : 0)} ${o.x} -94)`);
      move(`low${i}`, `translate(0 ${n(4 - x.low * 17 - Math.max(0, lid - 0.9) * 10)})`);
      const shutNow = lid > 0.9;
      set(`ew${i}`, 'opacity', shutNow ? '0' : '1'); set(`lid${i}`, 'opacity', shutNow ? '0' : '1'); set(`pu${i}`, 'opacity', shutNow ? '0' : '1'); set(`cl${i}`, 'opacity', shutNow ? '1' : '0');
    });
    move('b0', `translate(-7 ${n(-96 + x.bl * 0.8)}) rotate(${n(x.bla)})`); move('b1', `translate(20 ${n(-95 + x.br * 0.8)}) rotate(${n(x.bra)})`);
    const w = x.mw, s = x.smile * 8, o = Math.max(0, x.open), l = x.skew;
    const top = `M${n(-w)} ${n(-s * 0.35)}Q0 ${n(s * 0.85 - o * 3)} ${n(w)} ${n(-s * 0.35 - l)}`;
    const shape = `${top}C${n(w * 0.95)} ${n(s * 0.6 + o * 21)} ${n(-w * 0.95)} ${n(s * 0.6 + o * 21 + l * 0.3)} ${n(-w)} ${n(-s * 0.35)}Z`;
    move('mg', 'translate(9 -53)');
    const op = o > 0.13;
    set('mfill', 'd', op ? shape : ''); set('mclip', 'd', op ? shape : 'M0 0'); set('teeth', 'd', op && o > 0.25 ? `M${n(-w)} -14H${n(w)}V${n(s * 0.45 + 2.2 + o)}H${n(-w)}Z` : '');
    move('tongue', `translate(1 ${n(s * 0.5 + o * 16)}) scale(${op ? n4(w / 13) : 0})`);
    set('mline', 'd', op ? '' : `M${n(-w)} ${n(-s * 0.35)}Q${n(l * 0.6)} ${n(s * 1.15)} ${n(w)} ${n(-s * 0.35 - l)}`);

    // Piernas sobre los pedales
    for (const [side, ph, hx] of [['near', 0, 14], ['far', Math.PI, 22]] as const) {
      const qx = FRONT.x + Math.cos(wa + ph) * 12, qy = FRONT.y + Math.sin(wa + ph) * 12, tilt = Math.sin(wa + ph) * 9;
      const [ax, ay] = at(hx, -13);
      move(`${side}Pedal`, `translate(${n(qx)} ${n(qy)})`);
      move(`${side}Shoe`, `translate(${n(qx - 1)} ${n(qy - 6)}) rotate(${n(tilt)})`);
      set(`${side}Leg`, 'd', limb(ax, ay, qx - 3, qy - 14, 71, 1));
      if (side === 'near') set('crank', 'd', `M${FRONT.x} ${FRONT.y}L${n(qx)} ${n(qy)}`);
    }
    // Brazos
    const away = bust ? 0 : Math.max(0, Math.min(1, (92 - x.ny) / 26));
    const [nx, ny] = at(12 + away * 19, -36 - away * 10), [fx, fy] = at(34, -50);
    set('nearArm', 'd', limb(nx, ny, x.nx, x.ny, 60, -x.nb)); set('farArm', 'd', limb(fx, fy, x.fx, x.fy, 50, -1));
    move('nearHand', `translate(${n(x.nx)} ${n(x.ny)}) rotate(${n(x.palm * 14 * away)})`); move('farHand', `translate(${n(x.fx)} ${n(x.fy)}) scale(.92)`);
    move('nearHandt', `scale(${n4(Math.max(0, x.thumb))})`); set('nearHandt', 'opacity', x.thumb > 0.05 ? '1' : '0');
    move('nearHandf', `scale(${n4(Math.max(0, x.palm))})`); move('farHandt', 'scale(0)'); move('farHandf', `scale(${n4(Math.max(0, x.fpalm))})`);

    // Efectos
    const go = Math.max(0, Math.min(1, (x.speed - 4.5) / 2)) * (act === 'win' ? 0 : 1);
    set('lines', 'opacity', n(go * 0.75)); set('lines', 'stroke-dasharray', '26 14'); set('lines', 'stroke-dashoffset', n((t * 150) % 40));
    set('zz', 'opacity', n(x.zzz));
    for (const i of [0, 1]) { const p = (t * 0.42 + i * 0.5) % 1; move(`z${i}`, `translate(${n(122 + p * 26 + i * 4)} ${n(50 - p * 40)})`); set(`z${i}`, 'opacity', n(Math.sin(p * Math.PI))); }
  }
  function fx(dt: number) {
    bits = bits.filter((b) => {
      b.age += dt; b.vy += b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.va * dt;
      const p = b.age / b.life;
      if (p >= 1) { b.el.remove(); return false; }
      b.el.setAttribute('transform', `translate(${n(b.x)} ${n(b.y)}) rotate(${n(b.a)}) scale(${n4(b.grow ? 0.6 + p : 1)})`);
      b.el.setAttribute('opacity', n(b.grow ? 0.75 * (1 - p) : Math.min(1, (1 - p) * 3)));
      return true;
    });
  }
  const tick = (dt: number) => { step(dt); fx(Math.min(dt, 0.05)); };

  let raf = 0, last = 0, seen = true;
  const loop = (now: number) => { raf = 0; tick(last ? (now - last) / 1000 : 0.016); last = now; wake(); };
  function wake() { if (!raf && seen && !opt.manual) raf = requestAnimationFrame(loop); }
  // Fuera de la pantalla no gasta batería.
  const io = opt.manual ? null : new IntersectionObserver(([en]) => { seen = !!en?.isIntersecting; if (seen) { last = 0; wake(); } }, { rootMargin: '80px' });
  io?.observe(host);
  const onMove = (ev: PointerEvent) => {
    if (!seen) return;
    const b = host.getBoundingClientRect(), dx = ev.clientX - (b.left + b.width * 0.45), dy = ev.clientY - (b.top + b.height * 0.32), d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / (b.width * 0.6));
    look = { x: (dx / d) * k, y: (dy / d) * k, on: 1 };
  };
  if (opt.follow) addEventListener('pointermove', onMove, { passive: true });
  if (bust) for (const k of ['nearArm', 'nearHand', 'farArm', 'farHand', 'lines', 'zz']) E[k]!.style.display = 'none';
  draw(); wake();

  return {
    mood(m) { mood = m; },
    play(a) { act = a; actT = 0; cue = 0; held = {}; if (a === 'win') { y = 0; vy = 0; flip = -1; } },
    talk(on) { talking = on; syl = 0; sylT = 0; },
    step: tick,
    destroy() { cancelAnimationFrame(raf); raf = -1; io?.disconnect(); removeEventListener('pointermove', onMove); host.innerHTML = ''; },
  };
}
