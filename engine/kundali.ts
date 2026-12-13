// L4 kundali: the natal chart (D1 rashi chart + D9 navamsha) from birth data, plus a few classical yogas and the
// Mangal dosha check. Deterministic tables only, no AI. Positions are checked against Swiss Ephemeris by
// tools/oracle/check-lagna-nodes.mjs (Lagna and mean Rahu within 0.01', planets within 0.5').
//
// Conventions (state them in any report that uses this):
// - Lahiri ayanamsa, geocentric apparent positions, whole-sign houses (Parashara): house 1 = the Lagna's rashi.
// - Rahu/Ketu: mean node by default (switch with opts.nodes = 'true'). Nodes are always shown retrograde.
// - Unknown birth time: positions at local noon, no Lagna, no houses, and `moonAmbiguous` says whether the Moon
//   changed nakshatra or rashi that day (see personal.ts janma(); docs/ENGINE-DESIGN.md §6: never guess).
// - Dignity uses sign rulership, exaltation, moolatrikona and natural (naisargika) friendship with the sign lord
//   (Brihat Parashara Hora Shastra). Rahu/Ketu get no dignity: traditions disagree on their signs.
// - Yogas and doshas: the common textbook definition, with the cancellations most panchang software applies.
//   Definitions vary by tradition; every hit carries a `note` saying how common it is, so copy never alarms.

import type { Place, NodeMode, PlanetName } from './astro.ts';
import { sunSidereal, moonSidereal, planetSidereal, rahuSidereal, ketuSidereal, lagnaSidereal, isRetrograde, ayanamsaAt } from './astro.ts';
import { localTimeUtc, parseIsoDate } from './time.ts';
import { NAKSHATRA_NAMES, RASHI_NAMES } from './names.ts';
import { janma, type Birth } from './personal.ts';

export const GRAHAS = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'] as const;
export type Graha = typeof GRAHAS[number];
export type Dignity = 'exalted' | 'moolatrikona' | 'own' | 'friendly' | 'neutral' | 'enemy' | 'debilitated';

/** Lord of each rashi, index 1..12. */
export const RASHI_LORD: Record<number, Graha> = {
  1: 'Mars', 2: 'Venus', 3: 'Mercury', 4: 'Moon', 5: 'Sun', 6: 'Mercury',
  7: 'Venus', 8: 'Mars', 9: 'Jupiter', 10: 'Saturn', 11: 'Saturn', 12: 'Jupiter',
};
const OWN: Partial<Record<Graha, number[]>> = {
  Sun: [5], Moon: [4], Mars: [1, 8], Mercury: [3, 6], Jupiter: [9, 12], Venus: [2, 7], Saturn: [10, 11],
};
const EXALT: Partial<Record<Graha, number>> = { Sun: 1, Moon: 2, Mars: 10, Mercury: 6, Jupiter: 4, Venus: 12, Saturn: 7 };
/** Moolatrikona sign and degree range within it (BPHS). */
const MOOLA: Partial<Record<Graha, [number, number, number]>> = {
  Sun: [5, 0, 20], Moon: [2, 3, 30], Mars: [1, 0, 12], Mercury: [6, 15, 20], Jupiter: [9, 0, 10], Venus: [7, 0, 15], Saturn: [11, 0, 20],
};
/** Natural friendships (BPHS). Anything not listed as friend or enemy is neutral. */
export const NATURAL: Record<string, { friends: Graha[]; enemies: Graha[] }> = {
  Sun: { friends: ['Moon', 'Mars', 'Jupiter'], enemies: ['Venus', 'Saturn'] },
  Moon: { friends: ['Sun', 'Mercury'], enemies: [] },
  Mars: { friends: ['Sun', 'Moon', 'Jupiter'], enemies: ['Mercury'] },
  Mercury: { friends: ['Sun', 'Venus'], enemies: ['Moon'] },
  Jupiter: { friends: ['Sun', 'Moon', 'Mars'], enemies: ['Mercury', 'Venus'] },
  Venus: { friends: ['Mercury', 'Saturn'], enemies: ['Sun', 'Moon'] },
  Saturn: { friends: ['Mercury', 'Venus'], enemies: ['Sun', 'Moon', 'Mars'] },
};
export function relation(of: Graha, to: Graha): 'friend' | 'neutral' | 'enemy' | 'same' {
  if (of === to) return 'same';
  const n = NATURAL[of]; if (!n) return 'neutral';
  return n.friends.includes(to) ? 'friend' : n.enemies.includes(to) ? 'enemy' : 'neutral';
}
/** Combustion orbs from the Sun in degrees (Surya Siddhanta); Mercury and Venus have a smaller orb when retrograde. */
const COMBUST: Partial<Record<Graha, [number, number]>> = {
  Moon: [12, 12], Mars: [17, 17], Mercury: [14, 12], Jupiter: [11, 11], Venus: [10, 8], Saturn: [15, 15],
};

export const rashiOf = (lon: number) => Math.min(12, Math.floor(lon / 30) + 1);
export const nakshatraOf = (lon: number) => Math.min(27, Math.floor(lon / (360 / 27)) + 1);
export const padaOf = (lon: number) => Math.min(4, Math.floor((lon % (360 / 27)) / (360 / 108)) + 1);
/** D9 navamsha rashi: 108 navamshas of 3°20' counted from 0° Aries, mod 12. */
export const navamshaOf = (lon: number) => (Math.floor(lon / (360 / 108)) % 12) + 1;
/** House of `rashi` counted from `fromRashi` (inclusive, 1..12). */
export const houseFrom = (fromRashi: number, rashi: number) => ((rashi - fromRashi + 12) % 12) + 1;

export function dignity(g: Graha, lon: number): Dignity | null {
  if (g === 'Rahu' || g === 'Ketu') return null;
  const r = rashiOf(lon), deg = lon - (r - 1) * 30;
  const ex = EXALT[g]!;
  const mt = MOOLA[g]!;
  // Mercury in Virgo and the Moon in Taurus: exaltation first, then moolatrikona, then own (BPHS degree split).
  if (r === mt[0] && deg >= mt[1] && deg < mt[2]) return 'moolatrikona';
  if (g === 'Mercury' && r === 6 && deg >= 20) return 'own';
  if (r === ex) return 'exalted';
  if (r === ((ex + 5) % 12) + 1) return 'debilitated';
  if (OWN[g]!.includes(r)) return 'own';
  const rel = relation(g, RASHI_LORD[r]);
  return rel === 'friend' ? 'friendly' : rel === 'enemy' ? 'enemy' : 'neutral';
}

export interface Point {
  siderealLon: number; rashi: number; rashiName: string; degreeInRashi: number;
  nakshatra: number; nakshatraName: string; pada: number; navamshaRashi: number;
}
export interface GrahaPosition extends Point {
  graha: Graha;
  /** whole-sign house from the Lagna, null when the birth time is unknown */
  house: number | null;
  retrograde: boolean;
  /** null for the Sun and the nodes */
  combust: boolean | null;
  dignity: Dignity | null;
}
export interface YogaHit { id: string; name: string; present: boolean; cancelled?: boolean; detail: string; note: string; source: string; }
export interface MangalDosha {
  fromLagna: { house: number; present: boolean } | null;
  fromMoon: { house: number; present: boolean };
  /** present from the Lagna, or from the Moon when the Lagna is unknown */
  present: boolean;
  cancellations: string[];
  note: string;
  source: string;
}
export interface Kundali {
  birthTimeKnown: boolean;
  /** the instant used: the birth moment, or local noon when the time is unknown */
  instant: Date;
  ayanamsa: number;
  nodes: NodeMode;
  lagna: Point | null;
  grahas: GrahaPosition[];
  /** unknown time only: the Moon changed nakshatra or rashi during the birth day */
  moonAmbiguous: boolean;
  yogas: YogaHit[];
  mangalDosha: MangalDosha;
}

function point(lon: number): Point {
  const rashi = rashiOf(lon), nak = nakshatraOf(lon);
  return {
    siderealLon: lon, rashi, rashiName: RASHI_NAMES[rashi - 1], degreeInRashi: lon - (rashi - 1) * 30,
    nakshatra: nak, nakshatraName: NAKSHATRA_NAMES[nak - 1], pada: padaOf(lon), navamshaRashi: navamshaOf(lon),
  };
}
const angDist = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
const KENDRA = [1, 4, 7, 10];
const SRC = 'Brihat Parashara Hora Shastra, Phaladeepika; textbook definition, traditions vary';

/** Birth instant (UTC) from local civil date/time; local noon when the time is unknown. */
export function birthInstant(birth: Birth): Date {
  const { y, m, d } = parseIsoDate(birth.date);
  // the clock time is read with the UTC offset in force at that moment (a DST change day is not one offset all day)
  if (!birth.time) return localTimeUtc(y, m, d, 12, 0, birth.place.tz);
  const [hh, mm] = birth.time.split(':').map(Number);
  return localTimeUtc(y, m, d, hh, mm, birth.place.tz);
}

/** The natal chart. */
export function computeKundali(birth: Birth, opts: { nodes?: NodeMode } = {}): Kundali {
  const nodes = opts.nodes ?? 'mean';
  const known = !!birth.time;
  const t = birthInstant(birth);
  const lagna = known ? point(lagnaSidereal(t, birth.place)) : null;
  const sun = sunSidereal(t);
  const lon: Record<Graha, number> = {
    Sun: sun, Moon: moonSidereal(t),
    Mars: planetSidereal('Mars', t), Mercury: planetSidereal('Mercury', t), Jupiter: planetSidereal('Jupiter', t),
    Venus: planetSidereal('Venus', t), Saturn: planetSidereal('Saturn', t),
    Rahu: rahuSidereal(t, nodes), Ketu: ketuSidereal(t, nodes),
  };
  const grahas: GrahaPosition[] = GRAHAS.map(g => {
    const p = point(lon[g]);
    const retro = g === 'Rahu' || g === 'Ketu' ? true : g === 'Sun' || g === 'Moon' ? false : isRetrograde(g as PlanetName, t);
    const orb = COMBUST[g];
    return {
      graha: g, ...p,
      house: lagna ? houseFrom(lagna.rashi, p.rashi) : null,
      retrograde: retro,
      combust: orb ? angDist(lon[g], sun) < (retro ? orb[1] : orb[0]) : null,
      dignity: dignity(g, lon[g]),
    };
  });
  const moonAmbiguous = known ? false : janma(birth).ambiguous;
  const by = Object.fromEntries(grahas.map(g => [g.graha, g])) as Record<Graha, GrahaPosition>;
  return {
    birthTimeKnown: known, instant: t, ayanamsa: ayanamsaAt(t), nodes, lagna, grahas, moonAmbiguous,
    yogas: yogas(by, lagna), mangalDosha: mangalDosha(by, lagna),
  };
}

/** Does `a` cast a full (classical) aspect on the rashi of `b`? Every graha aspects the 7th; Mars also 4th and 8th,
 *  Jupiter 5th and 9th, Saturn 3rd and 10th. Conjunction (same rashi) is reported separately. */
export function aspects(a: Graha, fromRashi: number, toRashi: number): boolean {
  const h = houseFrom(fromRashi, toRashi);
  if (h === 7) return true;
  if (a === 'Mars') return h === 4 || h === 8;
  if (a === 'Jupiter') return h === 5 || h === 9;
  if (a === 'Saturn') return h === 3 || h === 10;
  return false;
}

function yogas(g: Record<Graha, GrahaPosition>, lagna: Point | null): YogaHit[] {
  const moon = g.Moon.rashi;
  const out: YogaHit[] = [];
  const jFromMoon = houseFrom(moon, g.Jupiter.rashi);
  out.push({
    id: 'gajakesari', name: 'Gajakesari', present: KENDRA.includes(jFromMoon),
    detail: `Jupiter is in house ${jFromMoon} from the Moon (needs 1, 4, 7 or 10).`,
    note: 'Common: roughly one chart in three has it.', source: SRC,
  });
  out.push({
    id: 'budhaditya', name: 'Budhaditya', present: g.Sun.rashi === g.Mercury.rashi,
    detail: `Sun in ${g.Sun.rashiName}, Mercury in ${g.Mercury.rashiName} (needs the same rashi).`,
    note: 'Very common, because Mercury never strays far from the Sun; read it as a mild, not a rare, yoga.', source: SRC,
  });
  out.push({
    id: 'chandra-mangala', name: 'Chandra-Mangala', present: g.Moon.rashi === g.Mars.rashi,
    detail: `Moon in ${g.Moon.rashiName}, Mars in ${g.Mars.rashiName} (needs the same rashi).`,
    note: 'Some texts also count Moon and Mars in mutual 7th aspect; this check uses conjunction only.', source: SRC,
  });
  // Pancha Mahapurusha: Mars, Mercury, Jupiter, Venus or Saturn in own/moolatrikona/exalted sign, in a kendra from the Lagna.
  const DIG_WORDS: Record<Dignity, string> = { exalted: 'exalted', moolatrikona: 'in its moolatrikona sign', own: 'in its own sign', friendly: "in a friend's sign", neutral: 'in a neutral sign', enemy: "in an enemy's sign", debilitated: 'debilitated' };
  const where = (p: Graha) => `${p} is ${DIG_WORDS[g[p].dignity!]} (${g[p].rashiName})`;
  const MPY: [Graha, string, string][] = [['Mars', 'ruchaka', 'Ruchaka'], ['Mercury', 'bhadra', 'Bhadra'], ['Jupiter', 'hamsa', 'Hamsa'], ['Venus', 'malavya', 'Malavya'], ['Saturn', 'shasha', 'Shasha']];
  for (const [p, id, name] of MPY) {
    const strong = g[p].dignity === 'own' || g[p].dignity === 'exalted' || g[p].dignity === 'moolatrikona';
    if (!lagna) {
      out.push({ id, name, present: false, detail: `Needs the birth time (a kendra from the Lagna). ${where(p)}.`, note: 'Not checked without a birth time.', source: SRC });
      continue;
    }
    const h = g[p].house!;
    out.push({
      id, name, present: strong && KENDRA.includes(h),
      detail: `${where(p)}, house ${h} (needs own or exalted sign in house 1, 4, 7 or 10).`,
      note: 'Each one is in about one chart in eleven; about one chart in three has at least one of the five.', source: SRC,
    });
  }
  // Kemadruma: no graha (Sun and nodes excluded) in the 2nd or 12th from the Moon.
  const FIVE: Graha[] = ['Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'];
  const flank = FIVE.filter(p => [2, 12].includes(houseFrom(moon, g[p].rashi)));
  const kemadruma = flank.length === 0;
  const cancelBy = FIVE.filter(p => KENDRA.includes(houseFrom(moon, g[p].rashi)) || (lagna && KENDRA.includes(g[p].house!)));
  out.push({
    id: 'kemadruma', name: 'Kemadruma', present: kemadruma, cancelled: kemadruma && cancelBy.length > 0,
    detail: kemadruma
      ? `No graha in the 2nd or 12th from the Moon.${cancelBy.length ? ` Cancelled: ${cancelBy.join(', ')} in a kendra from the ${lagna ? 'Lagna or Moon' : 'Moon'}.` : ''}`
      : `${flank.join(', ')} flank the Moon, so it does not form.`,
    note: 'Common before the classical exceptions (about four charts in ten); after them it remains in about one chart in seventy. It describes a theme, not a fixed outcome.', source: SRC,
  });
  return out;
}

const MANGAL_HOUSES = [1, 2, 4, 7, 8, 12];
function mangalDosha(g: Record<Graha, GrahaPosition>, lagna: Point | null): MangalDosha {
  const fromMoonH = houseFrom(g.Moon.rashi, g.Mars.rashi);
  const fromLagna = lagna ? { house: g.Mars.house!, present: MANGAL_HOUSES.includes(g.Mars.house!) } : null;
  const fromMoon = { house: fromMoonH, present: MANGAL_HOUSES.includes(fromMoonH) };
  const present = fromLagna ? fromLagna.present : fromMoon.present;
  const cancellations: string[] = [];
  if (present || fromMoon.present) {
    if (g.Mars.dignity === 'own' || g.Mars.dignity === 'moolatrikona') cancellations.push(`Mars is in its own sign (${g.Mars.rashiName}).`);
    if (g.Mars.dignity === 'exalted') cancellations.push('Mars is exalted (Makara).');
    if (g.Jupiter.rashi === g.Mars.rashi) cancellations.push('Jupiter is with Mars.');
    else if (aspects('Jupiter', g.Jupiter.rashi, g.Mars.rashi)) cancellations.push('Jupiter aspects Mars.');
  }
  return {
    fromLagna, fromMoon, present, cancellations,
    note: 'Mars sits in one of these six houses in close to half of all charts. Many traditions cancel it for the reasons listed, and when both partners have it. Treat it as a matching detail, not a verdict.',
    source: 'Houses 1, 2, 4, 7, 8, 12 from the Lagna and the Moon (North Indian practice); cancellations per common panchang software. Traditions vary.',
  };
}
