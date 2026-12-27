// The desktop background wheel: the twelve rashis on the outer band, the 27 nakshatra
// divisions as ticks, and the nine grahas on the inner band. Line art in currentColor,
// drawn as paths (not font glyphs) so it looks the same on every computer.

// Each glyph is drawn in a 24 x 24 box, centred on (12, 12).
const RASHI: string[] = [
  /* Mesha, Aries */ 'M4 10C4 4 11 4 12 11V20M20 10C20 4 13 4 12 11',
  /* Vrishabha, Taurus */ 'M5 4C6 9 9 10 12 10C15 10 18 9 19 4M17 15A5 5 0 1 1 7 15A5 5 0 1 1 17 15',
  /* Mithuna, Gemini */ 'M5 5C9 7 15 7 19 5M5 19C9 17 15 17 19 19M9 6.5V17.5M15 6.5V17.5',
  /* Karka, Cancer */ 'M9.5 9A2.5 2.5 0 1 1 4.5 9A2.5 2.5 0 1 1 9.5 9M4.5 9C6 4 15 3 20 7M19.5 15A2.5 2.5 0 1 1 14.5 15A2.5 2.5 0 1 1 19.5 15M19.5 15C18 20 9 21 4 17',
  /* Simha, Leo */ 'M11 14A3 3 0 1 1 5 14A3 3 0 1 1 11 14M11 14C11 10 8 9 8 7C8 3 16 3 16 8C16 12 14 15 15 18C15.5 20 18 20 19 18',
  /* Kanya, Virgo */ 'M4 6V18M4 8C4 5 8 5 8 8V18M8 8C8 5 12 5 12 8V18M12 8C12 5 16 5 16 9V15C16 19 14 21 12 21M16 11C19 9 21 12 19 15C18 17 15 18 13 19',
  /* Tula, Libra */ 'M4 19H20M4 15H9C7 13 7 7 12 7C17 7 17 13 15 15H20',
  /* Vrishchika, Scorpio */ 'M4 6V18M4 8C4 5 8 5 8 8V18M8 8C8 5 12 5 12 8V16C12 19 16 19 19.5 16M19.5 16V19.5M19.5 16L16 15.8',
  /* Dhanu, Sagittarius */ 'M5 19L19 5M12 5H19V12M7 11L13 17',
  /* Makara, Capricorn */ 'M4 6C6 6 7 8 7 11V17M7 10C8 6 12 6 12 10V17C12 20 10 21 9 21M12 15C12 12 17 12 17 15.5C17 19 12 19 12 16',
  /* Kumbha, Aquarius */ 'M3 10L6 7L9 10L12 7L15 10L18 7L21 10M3 16L6 13L9 16L12 13L15 16L18 13L21 16',
  /* Meena, Pisces */ 'M6 4C10 8 10 16 6 20M18 4C14 8 14 16 18 20M5 12H19',
];

const GRAHA: string[] = [
  /* Surya */ 'M18 12A6 6 0 1 1 6 12A6 6 0 1 1 18 12M12.8 12A.8 .8 0 1 1 11.2 12A.8 .8 0 1 1 12.8 12',
  /* Chandra */ 'M15 4A8 8 0 1 0 15 20A6.5 6.5 0 1 1 15 4Z',
  /* Mangala */ 'M15 14A5 5 0 1 1 5 14A5 5 0 1 1 15 14M13.5 10.5L19 5M14.5 5H19V9.5',
  /* Budha */ 'M16 11A4 4 0 1 1 8 11A4 4 0 1 1 16 11M12 15V21M9 18H15M8 3C8 7 16 7 16 3',
  /* Guru */ 'M6 7C8 4 13 5 12 9C11 12 8 14 6 16H18M15 5V20',
  /* Shukra */ 'M17 9A5 5 0 1 1 7 9A5 5 0 1 1 17 9M12 14V21M8.5 17.5H15.5',
  /* Shani */ 'M8 4V17M5 7H11M8 11C10 8 15 8 15 12C15 15 13 16 13 18C13 20 15 20 16 19',
  /* Rahu */ 'M8.5 18A2 2 0 1 1 4.5 18A2 2 0 1 1 8.5 18M19.5 18A2 2 0 1 1 15.5 18A2 2 0 1 1 19.5 18M8 16.5C4 12 6 5 12 5C18 5 20 12 16 16.5',
  /* Ketu */ 'M8.5 6A2 2 0 1 1 4.5 6A2 2 0 1 1 8.5 6M19.5 6A2 2 0 1 1 15.5 6A2 2 0 1 1 19.5 6M8 7.5C4 12 6 19 12 19C18 19 20 12 16 7.5',
];

const C = 120; // centre of the 240 x 240 drawing
const n = (v: number) => Number(v.toFixed(2));
const at = (r: number, deg: number): [number, number] => { const a = (deg - 90) * Math.PI / 180; return [n(C + r * Math.cos(a)), n(C + r * Math.sin(a))]; };
const spoke = (r1: number, r2: number, deg: number) => { const [x1, y1] = at(r1, deg), [x2, y2] = at(r2, deg); return `M${x1} ${y1}L${x2} ${y2}`; };

/** Glyphs placed round a ring, tops pointing outward, going anticlockwise like a chart. */
function band(glyphs: string[], r: number, scale: number, strokeWidth: number): string {
  const step = 360 / glyphs.length;
  return glyphs.map((d, i) => {
    const deg = -(i + 0.5) * step;
    const [x, y] = at(r, deg);
    return `<path transform="translate(${x} ${y}) rotate(${n(deg)}) scale(${scale}) translate(-12 -12)" stroke-width="${strokeWidth}" d="${d}"/>`;
  }).join('');
}

export function skyWheel(cls: string): string {
  const rings = [114, 88, 81, 46, 14].map(r => `<circle cx="${C}" cy="${C}" r="${r}"/>`).join('');
  const rashiSpokes = Array.from({ length: 12 }, (_, i) => spoke(88, 114, i * 30)).join('');
  const nakshatraTicks = Array.from({ length: 27 }, (_, i) => spoke(81, 88, i * 360 / 27)).join('');
  const grahaSpokes = Array.from({ length: 9 }, (_, i) => spoke(46, 81, i * 40)).join('');
  // Centre: a twelve-rayed sun.
  const rays = Array.from({ length: 12 }, (_, i) => spoke(i % 2 ? 18 : 17, i % 2 ? 30 : 40, i * 30)).join('');
  return `<svg class="desk-mandala ${cls}" viewBox="0 0 240 240" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round">${rings}<path d="${rashiSpokes}${nakshatraTicks}${grahaSpokes}${rays}"/>${band(RASHI, 101, 0.92, 1.6)}${band(GRAHA, 63.5, 0.86, 1.6)}</g></svg>`;
}
