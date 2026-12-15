// L4 compatibility: Ashtakoota Guna Milan (36 points) from the two janma Moons. Deterministic tables, no AI.
//
// Roles: Ashtakoota is defined for a bride and a groom (Varna, Vashya, Gana read direction). The functions keep the
// classical roles; the UI lets the couple choose which person goes in which slot and says so.
//
// Reference = Drik Panchang. Checked 2026-12-02 against 245 Drik results for made-up birth pairs
// (engine/test/golden/guna-milan-drik.json): every koota of every pair matches.
// - Varna, Tara, Graha Maitri follow fixed rules. Graha Maitri is computed from natural friendship and reproduces
//   the published 7x7 table cell for cell.
// - Vashya, Gana and Yoni use Drik's own tables (read off Drik, all cells seen). Websites print other versions.
// - Nadi and Bhakoot: Drik builds three exceptions into the score (see gunaMilan). Bhakoot cancellation by friendly
//   or shared sign lords is NOT built in by Drik, so it stays a note. Mangal dosha is not part of the 36 (Drik:
//   "Mangal Dosha is NOT considered while Ashtakuta match making").

import type { Birth } from './personal.ts';
import { janma } from './personal.ts';
import { NAKSHATRA_NAMES, RASHI_NAMES } from './names.ts';
import { RASHI_LORD, relation, computeKundali, type Graha } from './kundali.ts';

/** Every koota checked against Drik Panchang (245 pairs, 2026-12-02). Kept so a future table change can be marked. */
export const TABLE_STATUS: Record<'varna' | 'vashya' | 'tara' | 'yoni' | 'grahaMaitri' | 'gana' | 'bhakoot' | 'nadi', 'certain' | 'unverified'> = {
  varna: 'certain', vashya: 'certain', tara: 'certain', yoni: 'certain',
  grahaMaitri: 'certain', gana: 'certain', bhakoot: 'certain', nadi: 'certain',
};

// ---- lookups -------------------------------------------------------------------------------------------------
const VARNA_NAMES = ['Shudra', 'Vaishya', 'Kshatriya', 'Brahmin'] as const; // rank 1..4
/** Varna rank (4 = Brahmin) by rashi 1..12: fire Kshatriya, earth Vaishya, air Shudra, water Brahmin. */
const VARNA_RANK = [0, 3, 2, 1, 4, 3, 2, 1, 4, 3, 2, 1, 4];

export type VashyaGroup = 'Chatushpada' | 'Nara' | 'Jalachara' | 'Vanachara' | 'Keeta';
/** Vashya group from the sidereal Moon longitude (Dhanu and Makara are split at 15°). */
export function vashyaGroup(lon: number): VashyaGroup {
  const r = Math.floor(lon / 30) + 1, deg = lon % 30;
  switch (r) {
    case 1: case 2: return 'Chatushpada';
    case 3: case 6: case 7: case 11: return 'Nara';
    case 4: case 12: return 'Jalachara';
    case 5: return 'Vanachara';
    case 8: return 'Keeta';
    case 9: return deg < 15 ? 'Nara' : 'Chatushpada';
    default: return deg < 15 ? 'Chatushpada' : 'Jalachara'; // 10 Makara
  }
}
const VG: VashyaGroup[] = ['Chatushpada', 'Nara', 'Jalachara', 'Vanachara', 'Keeta'];
/** Drik Panchang's Vashya table (all 25 cells seen, 2026-12-02). Rows = bride, columns = groom, order of VG.
 *  Symmetric; it differs from the onlinejyotish.com table in one cell (Keeta bride with Nara groom: 1, not 0). */
export const VASHYA_TABLE: number[][] = [
  [2, 1, 1, 0, 1],
  [1, 2, 0.5, 0, 1],
  [1, 0.5, 2, 1, 1],
  [0, 0, 1, 2, 0],
  [1, 1, 1, 0, 2],
];

export const YONI_ANIMALS = ['Horse', 'Elephant', 'Sheep', 'Serpent', 'Dog', 'Cat', 'Rat', 'Cow', 'Buffalo', 'Tiger', 'Deer', 'Monkey', 'Mongoose', 'Lion'] as const;
export type Yoni = typeof YONI_ANIMALS[number];
/** Yoni of each nakshatra 1..27. */
export const NAK_YONI: Yoni[] = [
  'Horse', 'Elephant', 'Sheep', 'Serpent', 'Serpent', 'Dog', 'Cat', 'Sheep', 'Cat',
  'Rat', 'Rat', 'Cow', 'Buffalo', 'Tiger', 'Buffalo', 'Tiger', 'Deer', 'Deer',
  'Dog', 'Monkey', 'Mongoose', 'Monkey', 'Lion', 'Horse', 'Lion', 'Cow', 'Elephant',
];
/** Drik Panchang's Yoni table, read from 127 Drik results on 2026-12-02 (all 91 animal pairings, both orders
 *  for 7 of them, no asymmetry): engine/test/golden/guna-milan-drik.json. Symmetric. Same animal 4; the seven
 *  sworn-enemy pairs (Horse-Buffalo, Elephant-Lion, Sheep-Monkey, Serpent-Mongoose, Dog-Deer, Cat-Rat, Cow-Tiger) 0.
 *  Order of YONI_ANIMALS. Drik calls the Deer "Hare". 39 cells differ from the table most websites print. */
export const YONI_TABLE: number[][] = [
  [4, 2, 3, 1, 2, 3, 3, 3, 0, 1, 3, 2, 2, 1],
  [2, 4, 2, 2, 2, 3, 2, 2, 2, 1, 2, 2, 2, 0],
  [3, 2, 4, 1, 2, 3, 2, 3, 3, 1, 3, 0, 3, 1],
  [1, 2, 1, 4, 1, 1, 1, 1, 2, 2, 1, 1, 0, 2],
  [2, 2, 2, 1, 4, 1, 1, 1, 2, 1, 0, 2, 1, 1],
  [3, 3, 3, 1, 1, 4, 0, 2, 2, 2, 2, 2, 2, 2],
  [3, 2, 2, 1, 1, 0, 4, 2, 2, 2, 2, 2, 2, 1],
  [3, 2, 3, 1, 1, 2, 2, 4, 3, 0, 2, 2, 2, 1],
  [0, 2, 3, 2, 2, 2, 2, 3, 4, 1, 2, 2, 2, 1],
  [1, 1, 1, 2, 1, 2, 2, 0, 1, 4, 1, 1, 2, 2],
  [3, 2, 3, 1, 0, 2, 2, 2, 2, 1, 4, 2, 2, 1],
  [2, 2, 0, 1, 2, 2, 2, 2, 2, 1, 2, 4, 2, 2],
  [2, 2, 3, 0, 1, 2, 2, 2, 2, 2, 2, 2, 4, 2],
  [1, 0, 1, 2, 1, 2, 1, 1, 1, 2, 1, 2, 2, 4],
];

export type Gana = 'Deva' | 'Manushya' | 'Rakshasa';
export const NAK_GANA: Gana[] = [
  'Deva', 'Manushya', 'Rakshasa', 'Manushya', 'Deva', 'Manushya', 'Deva', 'Deva', 'Rakshasa',
  'Rakshasa', 'Manushya', 'Manushya', 'Deva', 'Rakshasa', 'Deva', 'Rakshasa', 'Deva', 'Rakshasa',
  'Rakshasa', 'Manushya', 'Manushya', 'Deva', 'Rakshasa', 'Rakshasa', 'Manushya', 'Manushya', 'Deva',
];
const GANAS: Gana[] = ['Deva', 'Manushya', 'Rakshasa'];
/** Drik Panchang's Gana table (all 9 cells seen, 2026-12-02). Rows = bride, columns = groom. This is the table
 *  most websites print with the roles swapped: a Deva bride with a Manushya groom scores 5, the reverse 6. */
export const GANA_TABLE: number[][] = [
  [6, 5, 1],
  [6, 6, 0],
  [0, 0, 6],
];

export type Nadi = 'Adi' | 'Madhya' | 'Antya';
/** Nadi runs in a zigzag: Adi, Madhya, Antya, Antya, Madhya, Adi, ... over the 27 nakshatras. */
export const nadiOf = (nak: number): Nadi => (['Adi', 'Madhya', 'Antya', 'Antya', 'Madhya', 'Adi'] as const)[(nak - 1) % 6];

const TARA_BAD = new Set([3, 5, 7]);
const PADA_SPAN = 360 / 108; // 3°20'
const arc = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
const rashiOf = (lon: number) => Math.min(12, Math.floor(lon / 30) + 1);
const nakOf = (lon: number) => Math.min(27, Math.floor(lon / (360 / 27)) + 1);
const padaOf = (lon: number) => Math.min(4, Math.floor((lon % (360 / 27)) / (360 / 108)) + 1);
const countFrom = (from: number, to: number, n: number) => ((to - from + n) % n) + 1;

// ---- result types --------------------------------------------------------------------------------------------
export type KootaId = 'varna' | 'vashya' | 'tara' | 'yoni' | 'grahaMaitri' | 'gana' | 'bhakoot' | 'nadi';
/** detail is the English sentence; code + params let the app say it in another language (i18n/milan.json). */
export interface KootaScore { id: KootaId; name: string; max: number; score: number; bride: string; groom: string; detail: string; code?: string; params?: Record<string, string | number>; table: 'certain' | 'unverified'; }
export interface MilanNote { code: string; params?: Record<string, string | number>; }
export interface MoonSide {
  moonLongitude: number; nakshatra: number; nakshatraName: string; pada: number; rashi: number; rashiName: string;
  /** false when the birth time is unknown: `pada` is then only the pada held longest that day; show `padas` */
  padaKnown: boolean;
  /** the padas the Moon can have been in (one when the time is known) */
  padas: number[];
}
/** A koota result that depends on a birth time that was not given (review 2026-12-12 R14). `shown` is what the
 *  total uses, `other` what it would be in the other case. */
export interface MilanUncertain { code: 'ekaPadaUnknown' | 'vashyaUnknown'; koota: KootaId; shown: number; other: number; }
/** The Moon longitudes each person can have: a point when the time is known, the day's range when it is not. */
export interface MoonRanges { bride?: [number, number] | null; groom?: [number, number] | null; }
export type Band = 'excellent' | 'very-good' | 'middling' | 'low';
export interface GunaMilan {
  total: number; max: 36; kootas: KootaScore[];
  /** Drik Panchang's grouping; it is stricter when Bhakoot scores 0 */
  band: Band;
  bride: MoonSide; groom: MoonSide;
  /** dosha notes and cancellations; never folded into `total` */
  notes: string[];
  /** the same notes as codes, one for one (i18n/milan.json) */
  noteItems: MilanNote[];
  /** parts of the score that a missing birth time leaves open; empty when both times are known */
  uncertain: MilanUncertain[];
  /** lowest and highest total the missing birth times allow; [total, total] when nothing is open */
  totalRange: [number, number];
}
export interface Compatibility extends GunaMilan {
  /** unknown birth time and the Moon changed nakshatra or rashi that day, for either person */
  ambiguous: boolean;
  mangal: { bride: boolean | null; groom: boolean | null; note: string };
}

const isRange = (r?: [number, number] | null): r is [number, number] => !!r && r[1] > r[0];
function side(lon: number, range?: [number, number] | null): MoonSide {
  const nak = nakOf(lon), r = rashiOf(lon);
  const s: MoonSide = { moonLongitude: lon, nakshatra: nak, nakshatraName: NAKSHATRA_NAMES[nak - 1], pada: padaOf(lon), rashi: r, rashiName: RASHI_NAMES[r - 1], padaKnown: true, padas: [padaOf(lon)] };
  if (isRange(range)) {
    // the padas of this nakshatra the range touches, and the one it covers most
    const n0 = (nak - 1) * (360 / 27); const padas: number[] = []; let best = s.pada, bestLen = -1;
    for (let p = 1; p <= 4; p++) {
      const len = Math.min(range[1], n0 + p * PADA_SPAN) - Math.max(range[0], n0 + (p - 1) * PADA_SPAN);
      if (len > 0) padas.push(p);
      if (len > bestLen) { bestLen = len; best = p; }
    }
    s.padaKnown = false; s.pada = best; s.padas = padas.length ? padas : [best];
  }
  return s;
}
function maitri(a: Graha, b: Graha): number {
  if (a === b) return 5;
  const ab = relation(a, b), ba = relation(b, a);
  const k = [ab, ba].sort().join('+');
  return ({ 'friend+friend': 5, 'friend+neutral': 4, 'neutral+neutral': 3, 'enemy+friend': 1, 'enemy+neutral': 0.5, 'enemy+enemy': 0 } as Record<string, number>)[k];
}

/** Ashtakoota from the two sidereal (Lahiri) Moon longitudes. Pure; this is what the calculators call.
 *  `ranges` (optional): for a person whose birth time is unknown, the Moon longitudes the birth day allows (within the
 *  nakshatra and sign of `brideMoon` / `groomMoon`). Only two rules look at the exact degree: eka-pada and the Vashya
 *  split of Dhanu and Makara at 15°. When a range leaves either open, eka-pada is not applied (the note gives the
 *  total if it were) and Vashya shows the lower of its possible scores; both are listed in `uncertain`. */
export function gunaMilan(brideMoon: number, groomMoon: number, ranges: MoonRanges = {}): GunaMilan {
  const b = side(brideMoon, ranges.bride), g = side(groomMoon, ranges.groom);
  const uncertain: MilanUncertain[] = [];
  const k: KootaScore[] = [];
  const T = TABLE_STATUS;

  const vb = VARNA_RANK[b.rashi], vg = VARNA_RANK[g.rashi];
  k.push({ id: 'varna', name: 'Varna', max: 1, score: vg >= vb ? 1 : 0, bride: VARNA_NAMES[vb - 1], groom: VARNA_NAMES[vg - 1], detail: 'Full point when the groom\'s varna is the same as or above the bride\'s.', table: T.varna });

  // the group can only change at 15° inside Dhanu or Makara, so a range's two ends give every group it allows
  const groupsOf = (lon: number, r?: [number, number] | null): VashyaGroup[] => isRange(r) ? [...new Set([vashyaGroup(r[0]), vashyaGroup(r[1])])] : [vashyaGroup(lon)];
  let gb = vashyaGroup(brideMoon), gg = vashyaGroup(groomMoon);
  const vScore = (x: VashyaGroup, y: VashyaGroup) => VASHYA_TABLE[VG.indexOf(x)][VG.indexOf(y)];
  let vashya = vScore(gb, gg);
  const vOptions = groupsOf(brideMoon, ranges.bride).flatMap(x => groupsOf(groomMoon, ranges.groom).map(y => ({ x, y, v: vScore(x, y) })));
  const vMin = Math.min(...vOptions.map(o => o.v)), vMax = Math.max(...vOptions.map(o => o.v));
  if (vMax > vMin) {
    const low = vOptions.find(o => o.v === vMin)!;
    gb = low.x; gg = low.y; vashya = vMin;
    uncertain.push({ code: 'vashyaUnknown', koota: 'vashya', shown: vMin, other: vMax });
  }
  k.push({ id: 'vashya', name: 'Vashya', max: 2, score: vashya, bride: gb, groom: gg, detail: 'Groups of the Moon signs (Dhanu and Makara split at 15°).', table: T.vashya });

  const t1 = countFrom(b.nakshatra, g.nakshatra, 27) % 9, t2 = countFrom(g.nakshatra, b.nakshatra, 27) % 9;
  const tara = (TARA_BAD.has(t1) ? 0 : 1.5) + (TARA_BAD.has(t2) ? 0 : 1.5);
  k.push({ id: 'tara', name: 'Tara', max: 3, score: tara, bride: b.nakshatraName, groom: g.nakshatraName, detail: `Counted both ways and divided by 9: remainders ${t1} and ${t2} (3, 5 and 7 are unfavourable).`, table: T.tara });

  const yb = NAK_YONI[b.nakshatra - 1], yg = NAK_YONI[g.nakshatra - 1];
  k.push({ id: 'yoni', name: 'Yoni', max: 4, score: YONI_TABLE[YONI_ANIMALS.indexOf(yb)][YONI_ANIMALS.indexOf(yg)], bride: yb, groom: yg, detail: 'Animal of each janma nakshatra.', table: T.yoni });

  const lb = RASHI_LORD[b.rashi], lg = RASHI_LORD[g.rashi];
  k.push({ id: 'grahaMaitri', name: 'Graha Maitri', max: 5, score: maitri(lb, lg), bride: lb, groom: lg, detail: 'Natural friendship of the two Moon-sign lords.', table: T.grahaMaitri });

  const nb = NAK_GANA[b.nakshatra - 1], ng = NAK_GANA[g.nakshatra - 1];
  k.push({ id: 'gana', name: 'Gana', max: 6, score: GANA_TABLE[GANAS.indexOf(nb)][GANAS.indexOf(ng)], bride: nb, groom: ng, detail: 'Temperament group of each janma nakshatra.', table: T.gana });

  // Drik's exceptions (each seen in 30+ Drik results, see the golden file):
  //  - same nadi but same Moon sign (different nakshatra), or same nakshatra (different sign): Nadi 8, not 0;
  //  - same nakshatra AND same sign with the two Moons less than one pada (3°20') apart: Bhakoot 0 and Nadi 0.
  //    Drik measures the gap between the Moons, not the pada numbers: 41.62° and 44.99° (Rohini p1/p2) score 7+8,
  //    41.64° and 44.96° score 0+0.
  const sameNak = b.nakshatra === g.nakshatra, sameRashi = b.rashi === g.rashi;
  let ekaPada = sameNak && sameRashi && arc(brideMoon, groomMoon) < PADA_SPAN;
  // with an unknown birth time the gap between the Moons is a range: apply eka-pada only when every possible gap is
  // under one pada, leave it out (and say so) when some are and some are not (review 2026-12-12 R14)
  let ekaPadaUnknown = false;
  if (sameNak && sameRashi && (isRange(ranges.bride) || isRange(ranges.groom))) {
    const [bl, bh] = isRange(ranges.bride) ? ranges.bride : [brideMoon, brideMoon];
    const [gl, gh] = isRange(ranges.groom) ? ranges.groom : [groomMoon, groomMoon];
    const minGap = Math.max(0, Math.max(bl, gl) - Math.min(bh, gh)), maxGap = Math.max(bh - gl, gh - bl);
    ekaPada = maxGap < PADA_SPAN;
    ekaPadaUnknown = !ekaPada && minGap < PADA_SPAN;
  }
  const h = countFrom(b.rashi, g.rashi, 12), hBack = countFrom(g.rashi, b.rashi, 12);
  const bhakootBad = [2, 12, 5, 9, 6, 8].includes(h) || ekaPada;
  k.push({ id: 'bhakoot', name: 'Bhakoot', max: 7, score: bhakootBad ? 0 : 7, bride: b.rashiName, groom: g.rashiName,
    detail: ekaPada ? 'Same nakshatra and sign, Moons less than one pada apart: scored 0, as Drik Panchang does.' : `The Moon signs are ${h}/${hBack} from each other (2/12, 5/9 and 6/8 score 0).`, table: T.bhakoot });

  const db = nadiOf(b.nakshatra), dg = nadiOf(g.nakshatra);
  const nadiCancelled = db === dg && !ekaPada && (sameNak || sameRashi);
  k.push({ id: 'nadi', name: 'Nadi', max: 8, score: db !== dg || nadiCancelled ? 8 : 0, bride: db, groom: dg,
    detail: nadiCancelled ? 'Same nadi, but the nakshatra or the Moon sign is shared, so it is not counted as a dosha (Drik Panchang gives the full 8).' : 'Same nadi scores 0, different nadi 8.', table: T.nadi });

  // Codes for each detail sentence, so the app can say it in the user's language (i18n/milan.json).
  for (const x of k) x.code = x.id;
  k[2].params = { t1, t2 };
  if (ekaPada) k[6].code = 'bhakootEkaPada'; else k[6].params = { h, hBack };
  if (nadiCancelled) k[7].code = 'nadiCancelled';

  const total = k.reduce((s, x) => s + x.score, 0);
  // eka-pada would set Bhakoot and Nadi to 0
  if (ekaPadaUnknown) uncertain.push({ code: 'ekaPadaUnknown', koota: 'bhakoot', shown: k[6].score + k[7].score, other: 0 });
  const totalRange: [number, number] = [
    total + uncertain.reduce((s, u) => s + Math.min(0, u.other - u.shown), 0),
    total + uncertain.reduce((s, u) => s + Math.max(0, u.other - u.shown), 0),
  ];
  const band: Band = !bhakootBad
    ? (total >= 31 ? 'excellent' : total >= 21 ? 'very-good' : total >= 17 ? 'middling' : 'low')
    : (total >= 26 ? 'very-good' : total >= 21 ? 'middling' : 'low');

  const notes: string[] = [];
  const noteItems: MilanNote[] = [];
  const add = (code: string, params?: MilanNote['params']) => noteItems.push(params ? { code, params } : { code });
  if (db === dg) add(ekaPada ? 'ekaPada' : ekaPadaUnknown ? 'ekaPadaUnknown' : sameNak && !sameRashi ? 'nadiSameNak' : sameRashi && !sameNak ? 'nadiSameRashi' : sameNak ? 'nadiPadaApart' : 'nadiDosha', ekaPadaUnknown ? { total, alt: totalRange[0] } : undefined);
  if (bhakootBad && !ekaPada) {
    const same = lb === lg, friends = relation(lb, lg) === 'friend' && relation(lg, lb) === 'friend';
    add(same ? 'bhakootCancelledSame' : friends ? 'bhakootCancelledFriends' : 'bhakootDosha', { h, hBack, lb, lg });
  }
  if (bhakootBad) add('bhakootStrict');
  if (db === dg) {
    if (ekaPada) notes.push('Same nakshatra and Moon sign, with the Moons less than one pada (3°20\') apart: Drik Panchang scores both Bhakoot and Nadi 0 here. Families usually ask a pandit about this one.');
    else if (ekaPadaUnknown) notes.push(`Same nakshatra and Moon sign, but without both birth times we cannot tell whether the Moons are less than one pada (3°20') apart. If they are, Drik Panchang scores Bhakoot and Nadi 0 and the total is ${totalRange[0]} instead of ${total}. A pandit with the birth times can settle it.`);
    else if (sameNak && !sameRashi) notes.push('Nadi: the nakshatra is the same but the Moon signs differ, so the nadi match is not counted as a dosha (full 8 points, as Drik Panchang scores it).');
    else if (sameRashi && !sameNak) notes.push('Nadi: the Moon sign is the same but the nakshatras differ, so the nadi match is not counted as a dosha (full 8 points, as Drik Panchang scores it).');
    else if (sameNak) notes.push('Nadi: same nakshatra and sign but the Moons are a pada or more apart, so the nadi match is not counted as a dosha (full 8 points, as Drik Panchang scores it).');
    else notes.push('Nadi dosha: same nadi and none of the usual cancellations apply. Families usually ask a pandit about this one.');
  }
  if (bhakootBad && !ekaPada) {
    const rel = lb === lg ? 'the same planet' : relation(lb, lg) === 'friend' && relation(lg, lb) === 'friend' ? 'mutual friends' : null;
    notes.push(rel
      ? `Bhakoot dosha: cancelled in most traditions because both Moon signs are ruled by ${rel} (${lb}${lb === lg ? '' : ` and ${lg}`}).`
      : `Bhakoot dosha (${h}/${hBack}): the sign lords ${lb} and ${lg} are not friends, so the usual cancellation does not apply.`);
  }
  if (bhakootBad) notes.push('With Bhakoot at 0, Drik Panchang reads the total more strictly: 26–29 very good, 21–25 middling, 20 or less low.');
  const vu = uncertain.find(u => u.code === 'vashyaUnknown');
  if (vu) {
    add('vashyaUnknown', { score: vu.shown, alt: vu.other });
    notes.push(`Vashya: without the birth time we cannot tell on which side of 15° the Moon stood in Dhanu or Makara. Shown is the lower score, ${vu.shown}; the other side gives ${vu.other}.`);
  }
  return { total, max: 36, kootas: k, band, bride: b, groom: g, notes, noteItems, uncertain, totalRange };
}

/** Full compatibility from two births: Guna Milan from the janma Moons, plus Mangal dosha of each (kept separate). */
export function computeCompatibility(bride: Birth, groom: Birth): Compatibility {
  const jb = janma(bride), jg = janma(groom);
  // without a birth time the exact Moon degree is not known: pass the day's range, not one sampled degree (R14)
  const gm = gunaMilan(jb.primary.moonLongitude, jg.primary.moonLongitude, {
    bride: jb.birthTimeKnown ? null : jb.primary.moonRange, groom: jg.birthTimeKnown ? null : jg.primary.moonRange,
  });
  const mb = computeKundali(bride).mangalDosha, mg = computeKundali(groom).mangalDosha;
  const val = (m: typeof mb) => m.present && m.cancellations.length === 0;
  const mangal = {
    bride: bride.time ? val(mb) : null,
    groom: groom.time ? val(mg) : null,
    note: 'Mangal dosha is not part of the 36 points. Traditions look for it in both charts or neither; it is shown here only when the birth time is known, after the usual cancellations.',
  };
  const notes = [...gm.notes], noteItems = [...gm.noteItems];
  if (mangal.bride !== null && mangal.groom !== null && mangal.bride !== mangal.groom) {
    notes.push('Mangal dosha shows in one chart only (after cancellations). Many families ask a pandit about this.');
    noteItems.push({ code: 'mangalOneSide' });
  }
  return { ...gm, notes, noteItems, ambiguous: jb.ambiguous || jg.ambiguous, mangal };
}
