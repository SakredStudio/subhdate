// L4 personal: janma nakshatra / rashi from birth data, Tara bala, Chandra bala, Chandrashtama.
// Birth data never leaves this function's inputs; nothing is stored here.
// Sources: research/02 §3.2 (Tarabala [S] dekhopanchang/shubhpanchang; Chandrabala [S] dekho 17-3, Raman).
// Unknown birth time: docs/ENGINE-DESIGN.md §6 — show both candidates, never guess.

import type { Place } from './astro.ts';
import { moonSidereal, searchIncreasingAngle } from './astro.ts';
import { localMidnightUtc, localTimeUtc, parseIsoDate, addMinutes, addDays } from './time.ts';
import { NAKSHATRA_NAMES, RASHI_NAMES } from './names.ts';
import type { PanchangDay } from './panchanga.ts';

export interface Birth {
  date: string;            // 'YYYY-MM-DD' local civil date at `place`
  time?: string | null;    // 'HH:MM' local, null/undefined when unknown
  place: Place;
}
export interface Janma {
  nakshatra: number; nakshatraName: string;
  /** the birth pada. With no birth time it is only the pada the Moon held for most of the candidate's part of the
   *  day: check `padaKnown` and show `padas` instead (review 2026-12-12 R14). */
  pada: number;
  rashi: number; rashiName: string;
  /** with a time, the Moon at birth; without one, the middle of `moonRange` (not a fact: see `padaKnown`) */
  moonLongitude: number;
  /** false when the birth time is unknown: the pada and the exact Moon degree are then not known */
  padaKnown: boolean;
  /** every pada the Moon touched in this nakshatra and sign that day (one entry when the time is known) */
  padas: number[];
  /** the sidereal Moon longitudes this candidate can have: [lo, hi] over the day; lo = hi when the time is known */
  moonRange: [number, number];
}
export interface JanmaResult {
  /** best candidate (the one at the known time, or the one holding for most of the day) */
  primary: Janma;
  /** true when the birth time is unknown and the Moon changed nakshatra or rashi that day */
  ambiguous: boolean;
  candidates: Janma[];
  birthTimeKnown: boolean;
}

function janmaAt(t: Date): Janma {
  const ml = moonSidereal(t);
  const nak = Math.min(27, Math.floor(ml / (360 / 27)) + 1);
  const rashi = Math.min(12, Math.floor(ml / 30) + 1);
  const pada = Math.min(4, Math.floor((ml % (360 / 27)) / (360 / 108)) + 1);
  return { nakshatra: nak, nakshatraName: NAKSHATRA_NAMES[nak - 1], pada, rashi, rashiName: RASHI_NAMES[rashi - 1], moonLongitude: ml, padaKnown: true, padas: [pada], moonRange: [ml, ml] };
}

const NAK_SPAN = 360 / 27, PADA_SPAN = 360 / 108;
/** For an unknown birth time: the part of the day's Moon arc [lon0, lon1] (lon1 may pass 360) that lies in the
 *  candidate's nakshatra and sign, the padas it touches and the pada it covers most. */
function unknownTimeCandidate(j: Janma, lon0: number, lon1: number): Janma {
  const segLo = Math.max((j.nakshatra - 1) * NAK_SPAN, (j.rashi - 1) * 30);
  const segHi = Math.min(j.nakshatra * NAK_SPAN, j.rashi * 30);
  // the candidate's segment never crosses 0°, the day's arc may: try the segment and the segment + 360°
  let lo = NaN, hi = NaN;
  for (const shift of [0, 360]) {
    // the top end stays just inside the segment, so it never reads as the next nakshatra or sign
    const a = Math.max(lon0, segLo + shift), b = Math.min(lon1, segHi + shift - 1e-9);
    if (b >= a) { lo = a - shift; hi = b - shift; break; }
  }
  if (Number.isNaN(lo)) return { ...j, padaKnown: false };
  const nakLo = (j.nakshatra - 1) * NAK_SPAN;
  const padas: number[] = []; let best = j.pada, bestLen = -1;
  for (let p = 1; p <= 4; p++) {
    const len = Math.min(hi, nakLo + p * PADA_SPAN) - Math.max(lo, nakLo + (p - 1) * PADA_SPAN);
    if (len > 0) padas.push(p);
    if (len > bestLen) { bestLen = len; best = p; }
  }
  return { ...j, pada: best, moonLongitude: (lo + hi) / 2, padaKnown: false, padas: padas.length ? padas : [best], moonRange: [lo, hi] };
}

/** Janma nakshatra and rashi from birth data. */
export function janma(birth: Birth): JanmaResult {
  const { y, m, d } = parseIsoDate(birth.date);
  if (birth.time) {
    const [hh, mm] = birth.time.split(':').map(Number);
    // the UTC offset in force at the birth moment, not at midnight (DST change days)
    const t = localTimeUtc(y, m, d, hh, mm, birth.place.tz);
    const j = janmaAt(t);
    return { primary: j, ambiguous: false, candidates: [j], birthTimeKnown: true };
  }
  // unknown time: sample the civil day (23 or 25 hours on a DST change day); collect distinct (nakshatra, rashi) pairs with their share of the day
  const midnight = localMidnightUtc(y, m, d, birth.place.tz);
  const next = addDays(new Date(Date.UTC(y, m - 1, d)), 1);
  const nextMidnight = localMidnightUtc(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), birth.place.tz);
  const samples = Math.max(1, Math.round((nextMidnight.getTime() - midnight.getTime()) / (15 * 60000)));
  const counts = new Map<string, { j: Janma; n: number }>();
  for (let i = 0; i < samples; i++) {
    const j = janmaAt(addMinutes(midnight, i * 15));
    const key = `${j.nakshatra}-${j.rashi}`;
    const c = counts.get(key); if (c) c.n++; else counts.set(key, { j, n: 1 });
  }
  // the pada and the Moon degree are not known without a time: give the range the day allows, the padas it touches,
  // and the pada held longest, never the first 15-minute sample as if it were the birth moment (review 2026-12-12 R14)
  const lon0 = moonSidereal(midnight);
  let lon1 = moonSidereal(nextMidnight); if (lon1 < lon0) lon1 += 360;
  const cands = [...counts.values()].sort((a, b) => b.n - a.n).map(c => unknownTimeCandidate(c.j, lon0, lon1));
  return { primary: cands[0], ambiguous: cands.length > 1, candidates: cands, birthTimeKnown: false };
}

export const TARA_NAMES = ['Janma', 'Sampat', 'Vipat', 'Kshema', 'Pratyari', 'Sadhaka', 'Vadha', 'Mitra', 'Ati-mitra'] as const;
const TARA_GOOD = new Set([2, 4, 6, 8, 9]);
export interface TaraBala { count: number; tara: number; name: string; good: boolean; cycle: 1 | 2 | 3; source: string; }
/** Tara bala of day-nakshatra `dayNak` for a person born in `janmaNak` (both 1..27). */
export function taraBala(janmaNak: number, dayNak: number): TaraBala {
  const count = ((dayNak - janmaNak + 27) % 27) + 1;
  const tara = ((count - 1) % 9) + 1;
  return { count, tara, name: TARA_NAMES[tara - 1], good: TARA_GOOD.has(tara), cycle: (Math.ceil(count / 9)) as 1 | 2 | 3, source: 'research/02 §3.2 Tarabala [S] dekhopanchang, shubhpanchang; bad taras milder in cycles 2-3 [M]' };
}

export interface ChandraBala { house: number; quality: 'good' | 'weak' | 'avoid'; chandrashtama: boolean; source: string; }
/** Chandra bala: house of the day's Moon rashi counted from the janma rashi (1..12). */
export function chandraBala(janmaRashi: number, dayRashi: number): ChandraBala {
  const house = ((dayRashi - janmaRashi + 12) % 12) + 1;
  const quality = [1, 3, 6, 7, 10, 11].includes(house) ? 'good' : [4, 8, 12].includes(house) ? 'avoid' : 'weak';
  return { house, quality, chandrashtama: house === 8, source: 'research/02 §3.2 Chandrabala [S] dekhopanchang 17-3, Raman; 8th = Chandrashtama hard block' };
}

export interface PersonalBala {
  janma: JanmaResult;
  /** per candidate janma, the bala for the nakshatra/rashi holding at sunrise and for each nakshatra span of the day */
  atSunrise: { janma: Janma; tara: TaraBala; chandra: ChandraBala }[];
  spans: { nakshatra: number; start: Date; end: Date; tara: TaraBala[] }[];
  /** each Moon sign the day passes through (sunrise to next sunrise), with the chandra bala per candidate janma.
   *  The Moon changes sign about every 2¼ days, often in daytime, so Chandrashtama and Chandra bala are judged per
   *  moment from this list, not once at sunrise (review 2026-12-12 R4). `start` of the first span is sunrise. */
  rashis: { rashi: number; start: Date; end: Date; chandra: ChandraBala[] }[];
  confidence: 'high' | 'medium' | 'low';
}

/** The Moon's sidereal signs between `from` and `to`, each with the instant it ends (the next ingress). */
export function moonRashiSpans(from: Date, to: Date): { rashi: number; start: Date; end: Date }[] {
  const out: { rashi: number; start: Date; end: Date }[] = [];
  let cursor = from;
  let r0 = Math.min(11, Math.floor(moonSidereal(from) / 30)); // 0-based
  for (let guard = 0; guard < 4; guard++) {
    // the Moon needs at least ~1.8 days to cross a sign; 2.6 days always finds the next ingress
    const end = searchIncreasingAngle(moonSidereal, ((r0 + 1) % 12) * 30, cursor, 2.6) ?? addDays(cursor, 2.6);
    out.push({ rashi: r0 + 1, start: cursor, end });
    if (end.getTime() >= to.getTime()) break;
    cursor = end; r0 = (r0 + 1) % 12;
  }
  return out;
}

/** The chandra bala of the first (primary) candidate at instant `t`, from `rashis` (null when there is none). */
export function chandraAt(pers: PersonalBala, t: Date): ChandraBala | null {
  const list = pers.rashis;
  if (!list.length) return null;
  const span = list.find(s => t.getTime() < s.end.getTime()) ?? list[list.length - 1];
  return span.chandra[0] ?? null;
}

/** L4 for a day and a birth. */
export function personal(day: PanchangDay, birth: Birth, precomputedJanma?: JanmaResult): PersonalBala {
  const j = precomputedJanma ?? janma(birth);
  const atSunrise = j.candidates.map(c => ({ janma: c, tara: taraBala(c.nakshatra, day.nakshatra[0].num), chandra: chandraBala(c.rashi, day.moonRashi.index) }));
  const spans = day.nakshatra.map(n => ({ nakshatra: n.num, start: n.start, end: n.end, tara: j.candidates.map(c => taraBala(c.nakshatra, n.num)) }));
  const rashis = moonRashiSpans(day.sunrise, day.nextSunrise).map(s => ({ ...s, chandra: j.candidates.map(c => chandraBala(c.rashi, s.rashi)) }));
  return { janma: j, atSunrise, spans, rashis, confidence: j.birthTimeKnown ? 'high' : j.ambiguous ? 'low' : 'medium' };
}
