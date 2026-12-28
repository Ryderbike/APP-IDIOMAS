/**
 * Personajes en SVG, por piezas para animarlas desde app.css:
 * .bd cuerpo, .ar brazo que saluda, .tl cola, .ea orejas, .mo boca, .ey ojos (parpadean);
 * .e-ok / .e-joy / .e-out son los ojos normales, contentos y "hacerse la muerta".
 */
import type { OutfitId } from '../../shared/rewards';
import type { CharacterId } from '../../shared/types';

const K = '#1B212B';
const eye = (x: number, y: number, r = 4.6) =>
  `<g class="ey"><ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 1.18}" fill="${K}"/><circle cx="${x + r * 0.32}" cy="${y - r * 0.45}" r="${r * 0.34}" fill="#fff"/></g>`;
/** Los tres juegos de ojos en el mismo sitio. */
const eyes = (x1: number, x2: number, y: number, r = 4.6, c = K) => {
  const joy = (x: number) => `<path d="M${x - r} ${y + 1.5}q${r} ${-r * 1.7} ${r * 2} 0"/>`;
  const out = (x: number) => `<path d="M${x - r * 0.8} ${y - r * 0.8}l${r * 1.6} ${r * 1.6}m0 ${-r * 1.6}l${-r * 1.6} ${r * 1.6}"/>`;
  return `<g class="e-ok">${eye(x1, y, r)}${eye(x2, y, r)}</g><g fill="none" stroke="${c}" stroke-width="3" stroke-linecap="round"><g class="e-joy">${joy(x1)}${joy(x2)}</g><g class="e-out">${out(x1)}${out(x2)}</g></g>`;
};

const goggles = (y: number, band = '#E8590C') =>
  `<path d="M32 ${y + 5}Q60 ${y - 9} 88 ${y + 5}" stroke="${band}" stroke-width="6" fill="none"/><g><rect x="38" y="${y - 9}" width="21" height="16" rx="7.5" fill="${K}"/><rect x="61" y="${y - 9}" width="21" height="16" rx="7.5" fill="${K}"/><rect x="41" y="${y - 6}" width="15" height="10" rx="5" fill="#58D6C4"/><rect x="64" y="${y - 6}" width="15" height="10" rx="5" fill="#58D6C4"/><path d="M44 ${y - 1}l4-4M67 ${y - 1}l4-4" stroke="#fff" stroke-width="2.2" stroke-linecap="round" opacity=".85"/></g>`;

const HEADWEAR: Record<OutfitId, string> = {
  lab: goggles(28),
  casco: `<path d="M31 32C31 10 89 10 89 32Z" fill="#FFB81F"/><path d="M54 13h12v19H54z" fill="#FFD05C"/><rect x="26" y="29" width="68" height="6.5" rx="3.2" fill="#E89A00"/>`,
  gorra: `<path d="M33 31C33 9 87 9 87 31Z" fill="#23407A"/><path d="M46 31C50 23 88 24 101 32C98 37 62 35 46 31Z" fill="#16294F"/><circle cx="60" cy="14.5" r="2.6" fill="#16294F"/><path d="M61 19l-6 7h4l-1.5 5 6-7h-4z" fill="#FFB81F"/>`,
  audifonos: `<path d="M31 42C28 8 92 8 89 42" stroke="${K}" stroke-width="6" fill="none"/><rect x="22" y="34" width="13" height="22" rx="6" fill="#E8590C"/><rect x="85" y="34" width="13" height="22" rx="6" fill="#E8590C"/>`,
  piloto: `<path d="M30 45C26 8 94 8 90 45C86 34 80 30 60 30S34 34 30 45Z" fill="#7A4A2B"/><path d="M60 14v16" stroke="#5E371F" stroke-width="2"/>${goggles(27, '#5E371F')}`,
};

function chispa(o: OutfitId) {
  const coat = o === 'piloto' ? '#8A5633' : o === 'casco' ? '#E8590C' : '#FFFFFF';
  const coat2 = o === 'piloto' ? '#6E4226' : o === 'casco' ? '#C2470A' : '#DCE2EA';
  const shirt = o === 'casco' ? '#2F3A4A' : o === 'piloto' ? '#F3EFE6' : '#E8590C';
  return `<g class="bd">
<g class="tl"><path d="M76 104C98 108 110 94 104 80C100 71 90 74 92 82" stroke="#E79AA6" stroke-width="6" fill="none" stroke-linecap="round"/></g>
<path d="M50 104v9M70 104v9" stroke="#454E5C" stroke-width="8" stroke-linecap="round"/><path d="M43 116h11M66 116h11" stroke="#2F3642" stroke-width="6" stroke-linecap="round"/>
<path d="M40 82C40 72 80 72 80 82L83 107Q60 112 37 107Z" fill="${coat}"/><path d="M51 74L60 92L69 74Z" fill="${shirt}"/><path d="M60 92V109" stroke="${coat2}" stroke-width="2.4"/><path d="M50 74L45 87L60 93L75 87L70 74" fill="none" stroke="${coat2}" stroke-width="2.6" stroke-linejoin="round"/>${o === 'lab' ? '<rect x="66" y="95" width="10" height="7" rx="1.5" fill="#DCE2EA"/><path d="M69 95v-4" stroke="#E8590C" stroke-width="2.2" stroke-linecap="round"/>' : ''}
<path d="M42 82Q31 88 36 98" stroke="${coat2}" stroke-width="8" fill="none" stroke-linecap="round"/><circle cx="37" cy="100" r="4.6" fill="#E79AA6"/>
<g class="ar"><path d="M78 82Q90 86 94 74" stroke="${coat2}" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M93 55v7l-8 13a3 3 0 0 0 3 4h16a3 3 0 0 0 3-4l-8-13v-7z" fill="#CFF3EC"/><path d="M89.5 68h13l4.5 7a3 3 0 0 1-3 4H88a3 3 0 0 1-3-4z" fill="#19B5A0"/><rect x="90.5" y="52" width="11" height="4" rx="2" fill="#9FB3BD"/><circle cx="94" cy="73" r="1.5" fill="#fff"/><circle cx="99" cy="70" r="1.2" fill="#fff"/><circle cx="95" cy="80" r="4.6" fill="#E79AA6"/></g>
<g class="hd"><g class="ea"><circle cx="33" cy="21" r="12.5" fill="#2F3642"/><circle cx="34" cy="22" r="6.5" fill="#E79AA6"/></g><g class="ea"><circle cx="87" cy="21" r="12.5" fill="#2F3642"/><circle cx="86" cy="22" r="6.5" fill="#E79AA6"/></g>
<path d="M60 80C47 80 27 66 27 45C27 26 42 15 60 15S93 26 93 45C93 66 73 80 60 80Z" fill="#6B7585"/><path d="M53 17Q56 5 68 7Q62 10 66 17Z" fill="#454E5C"/>
<path d="M60 37C54 28 34 30 33 47C33 63 49 79 60 79S87 63 87 47C86 30 66 28 60 37Z" fill="#F7F4EE"/>
<ellipse cx="46" cy="49" rx="9" ry="9.5" fill="#C9CFD8"/><ellipse cx="74" cy="49" rx="9" ry="9.5" fill="#C9CFD8"/>
${eyes(47, 73, 50, 5.2)}
<path class="br" d="M38 39.5Q45 35 53 39M67 37.5Q76 32.5 83 37" stroke="#2F3642" stroke-width="3.6" fill="none" stroke-linecap="round"/>
<path d="M54 60Q60 56 66 60Q65 66 60 66.5Q55 66 54 60Z" fill="#EE7188"/><path d="M51 69.5Q60 75 70 68" stroke="#2F3642" stroke-width="2.6" fill="none" stroke-linecap="round" class="ms"/><path class="fg" d="M66 70.5l1.2 4 2.3-5z" fill="#fff" stroke="#2F3642" stroke-width="1"/><g class="mo"><path d="M51.5 68.5H68.5Q67 77 60 77T51.5 68.5Z" fill="#5A2230"/><path d="M55 74.5Q60 71.5 65 74.5Q60 78.5 55 74.5Z" fill="#EE7188"/></g>
${HEADWEAR[o]}</g></g>`;
}

const mouth = (x: number, y: number, w: number, smile: string, c = K) =>
  `<path class="ms" d="${smile}" stroke="${c}" stroke-width="2.6" fill="none" stroke-linecap="round"/><path class="mo" d="M${x - w} ${y}H${x + w}Q${x + w - 1} ${y + w * 1.15} ${x} ${y + w * 1.15}T${x - w} ${y}Z" fill="#5A2230"/>`;

const lia = () => `<g class="bd"><g stroke="#1E6B47" stroke-width="5.5" stroke-linecap="round" fill="none"><path d="M50 92v18h-6M70 92v18h6"/><path d="M27 66Q14 70 17 82"/><g class="ar"><path d="M93 66Q107 62 104 47"/></g></g>
<path d="M60 8L69 25L80 20L79 37L97 32L93 45L107 52L91 64L95 76L76 77L73 90L60 86L47 90L44 77L25 76L29 64L13 52L27 45L23 32L41 37L40 20L51 25Z" fill="#2FA36B" stroke="#2FA36B" stroke-width="7" stroke-linejoin="round"/>
<path d="M60 20V38M60 78V88M36 44L46 50M84 44L74 50M32 68L44 68M88 68L76 68" stroke="#1E8555" stroke-width="3" stroke-linecap="round"/>
<path d="M36 80Q60 93 84 80L83 88Q60 99 37 88Z" fill="#FFB81F"/><path d="M71 90l3 15 8-3-4-14z" fill="#E89A00"/>
<circle cx="48" cy="55" r="9.5" fill="#fff"/><circle cx="72" cy="55" r="9.5" fill="#fff"/>${eyes(49, 71, 56, 5)}<path class="br" d="M40 42Q47 37 54 41M66 41Q73 37 80 42" stroke="#14563A" stroke-width="3.2" fill="none" stroke-linecap="round"/>
${mouth(60, 68, 7, 'M52 69Q60 76 68 69', '#14563A')}</g>`;

const pastor = () => `<g class="bd"><g stroke="#8F5A1E" stroke-width="5.5" stroke-linecap="round" fill="none"><path d="M47 96v14h-6M73 96v14h6"/><path d="M19 82Q9 84 12 94"/><g class="ar"><path d="M101 82Q113 77 109 63"/></g></g>
<path d="M12 90A48 46 0 0 1 108 90Z" fill="#46A758"/><g fill="#5DC26F"><circle cx="20" cy="66" r="7"/><circle cx="32" cy="53" r="7"/><circle cx="88" cy="53" r="7"/><circle cx="100" cy="66" r="7"/></g><circle cx="26" cy="59" r="4.5" fill="#E5484D"/><circle cx="94" cy="59" r="4.5" fill="#E5484D"/>
<path d="M16 96A44 45 0 0 1 104 96Q104 99 100 99H20Q16 99 16 96Z" fill="#F4B740"/><path d="M27 92A33 35 0 0 1 40 66" stroke="#FFD479" stroke-width="4" fill="none" stroke-linecap="round"/><g fill="#D9942A"><circle cx="88" cy="87" r="2"/><circle cx="80" cy="92" r="1.6"/><circle cx="35" cy="90" r="1.8"/></g>
<g class="hat"><path d="M42 45C44 12 76 12 78 45Z" fill="#C8372D"/><path d="M42.5 38h35l1 7h-37z" fill="#FFD479"/><path d="M14 40Q18 52 60 52T106 40Q102 58 60 58T14 40Z" fill="#A92A22"/></g>
${eyes(47, 73, 70, 5)}<path class="br" d="M39 62Q46 58 53 62M67 62Q74 58 81 62" stroke="#5B3413" stroke-width="3.4" fill="none" stroke-linecap="round"/>
<g>${mouth(60, 85, 6.5, 'M54 87Q60 91 66 87', '#5B3413')}<path d="M60 78C54 73 42 77 39 85C47 86 55 86 60 82C65 86 73 86 81 85C78 77 66 73 60 78Z" fill="#5B3413"/></g></g>`;

const kiko = () => `<g class="bd"><g stroke="#A6794A" stroke-width="5.5" stroke-linecap="round" fill="none"><path d="M48 94l-5 16h-6M72 94l5 16h6"/><path d="M28 72Q14 76 20 90"/><g class="ar"><path d="M92 72Q108 70 106 54"/></g></g>
<path d="M66 36L77 9L88 6" stroke="#19B5A0" stroke-width="4.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M60 28C84 28 94 46 94 66S80 100 60 100S26 86 26 66S36 28 60 28Z" fill="#7B4B2C"/><path d="M34 84Q42 94 54 96M80 44Q88 54 88 66M31 60Q32 50 38 43" stroke="#5F371E" stroke-width="3" fill="none" stroke-linecap="round"/>
<ellipse cx="60" cy="34" rx="25" ry="8" fill="#F7EFE0"/><ellipse cx="60" cy="35" rx="19" ry="5" fill="#DDF3F0"/>
<path d="M45 20C38 12 27 15 25 22C33 20 38 24 44 32C48 28 47 24 45 20Z" fill="#46A758"/>
<g class="sg"><path d="M32 53H88" stroke="${K}" stroke-width="4"/><path d="M34 52H57V59Q57 68 46 68T34 59ZM63 52H86V59Q86 68 74 68T63 59Z" fill="${K}"/><path d="M39 62l7-7M68 62l7-7" stroke="#6E7C8F" stroke-width="2.6" stroke-linecap="round"/></g>
${mouth(61, 78, 6.5, 'M52 80Q61 86 71 77', '#2E1709')}</g>`;

const tuerca = () => `<g class="bd"><g stroke="#5B6B80" stroke-width="5.5" stroke-linecap="round" fill="none"><path d="M48 96v14h-6M72 96v14h6"/><path d="M22 74Q10 78 14 90"/><g class="ar"><path d="M98 72Q109 70 108 56"/><path d="M108 58V46" stroke="#8595AA" stroke-width="6"/><path d="M101 33v8q7 8 14 0v-8" stroke="#8595AA" stroke-width="5"/></g></g>
<path d="M39 32H81L102 66L81 100H39L18 66Z" fill="#A9B8CC" stroke="#A9B8CC" stroke-width="7" stroke-linejoin="round"/><path d="M18 66L39 100H81L102 66" fill="none" stroke="#8C9DB4" stroke-width="6" stroke-linejoin="round"/><path d="M28 60L40 41" stroke="#D3DDEA" stroke-width="5" stroke-linecap="round"/>
<path d="M29 37C29 6 91 6 91 37Z" fill="#FFB81F"/><path d="M53 11h14v26H53z" fill="#FFD05C"/><rect x="21" y="33" width="78" height="8" rx="4" fill="#E89A00"/>
<circle cx="46" cy="60" r="10" fill="#fff"/><circle cx="74" cy="60" r="10" fill="#fff"/><path d="M36 60h-6M84 60h6M56 60h8" stroke="#3C4858" stroke-width="3"/><circle cx="46" cy="60" r="10" fill="none" stroke="#3C4858" stroke-width="3"/><circle cx="74" cy="60" r="10" fill="none" stroke="#3C4858" stroke-width="3"/>${eyes(47, 73, 60, 4.4)}
<circle cx="60" cy="83" r="11" fill="#5B6B80"/><g class="mo2"><rect x="53" y="81" width="14" height="4" rx="2" fill="#DDE5EF"/></g></g>`;

export const charSvg = (id: CharacterId, outfit: OutfitId = 'lab') =>
  `<svg viewBox="0 0 120 120" aria-hidden="true">${id === 'chispa' ? chispa(outfit) : { lia, pastor, kiko, tuerca }[id]()}</svg>`;
