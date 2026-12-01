// L4 compatibility: Ashtakoota Guna Milan (36 points) from the two janma Moons. Deterministic tables, no AI.
//
// Roles: Ashtakoota is defined for a bride and a groom (Varna, Vashya, Gana read direction). The functions keep the
// classical roles; the UI lets the couple choose which person goes in which slot and says so.
//
// What is certain and what is not (2026-11-30):
// - Varna, Tara, Graha Maitri, Bhakoot and Nadi follow fixed rules that every source agrees on. Graha Maitri is
//   computed from natural friendship and reproduces the published 7x7 table cell for cell.
// - Vashya, Gana and the friendly/neutral cells of Yoni DIFFER between published sources and software. The tables
//   below are the defaults; TABLE_STATUS marks them, and docs/handoffs/GUNA-MILAN-DRIK-CHECK-2026-11-30.md lists the
//   made-up birth pairs to check against Drik Panchang by hand before any paid report uses them.
// - The score is the raw Ashtakoota total, as Drik Panchang shows it. Dosha cancellations (Nadi, Bhakoot) and
//   Mangal dosha are listed in `notes` and never change the number (Drik: "Mangal Dosha is NOT considered while
//   Ashtakuta match making").

import type { Birth } from './personal.ts';
import { janma } from './personal.ts';
import { NAKSHATRA_NAMES, RASHI_NAMES } from './names.ts';
import { RASHI_LORD, relation, computeKundali, type Graha } from './kundali.ts';

export const TABLE_STATUS = {
  varna: 'certain', vashya: 'unverified', tara: 'certain', yoni: 'unverified',
  grahaMaitri: 'certain', gana: 'unverified', bhakoot: 'certain', nadi: 'certain',
} as const;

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
/** UNVERIFIED default. Rows = bride, columns = groom, order of VG. Source: onlinejyotish.com Vashya table
 *  (Muhurta Chintamani verse "hitva mrigendram nararashivashyah..."). Other software differs in 4 cells. */
export const VASHYA_TABLE: number[][] = [
  [2, 1, 1, 0, 1],
  [1, 2, 0.5, 0, 1],
  [1, 0.5, 2, 1, 1],
  [0, 0, 1, 2, 0],
  [1, 0, 1, 0, 2],
];

export const YONI_ANIMALS = ['Horse', 'Elephant', 'Sheep', 'Serpent', 'Dog', 'Cat', 'Rat', 'Cow', 'Buffalo', 'Tiger', 'Deer', 'Monkey', 'Mongoose', 'Lion'] as const;
export type Yoni = typeof YONI_ANIMALS[number];
/** Yoni of each nakshatra 1..27. */
export const NAK_YONI: Yoni[] = [
  'Horse', 'Elephant', 'Sheep', 'Serpent', 'Serpent', 'Dog', 'Cat', 'Sheep', 'Cat',
  'Rat', 'Rat', 'Cow', 'Buffalo', 'Tiger', 'Buffalo', 'Tiger', 'Deer', 'Deer',
  'Dog', 'Monkey', 'Mongoose', 'Monkey', 'Lion', 'Horse', 'Lion', 'Cow', 'Elephant',
];
/** UNVERIFIED default (friendly/neutral/unfriendly cells). Symmetric. Same animal 4; the seven sworn-enemy pairs
 *  (Horse-Buffalo, Elephant-Lion, Sheep-Monkey, Serpent-Mongoose, Dog-Deer, Cat-Rat, Cow-Tiger) 0, which every
 *  source agrees on. Order of YONI_ANIMALS. */
export const YONI_TABLE: number[][] = [
  [4, 2, 2, 3, 2, 2, 2, 1, 0, 1, 3, 3, 2, 1],
  [2, 4, 3, 3, 2, 2, 2, 2, 3, 1, 2, 3, 2, 0],
  [2, 3, 4, 2, 1, 2, 1, 3, 3, 1, 2, 0, 3, 1],
  [3, 3, 2, 4, 2, 1, 1, 1, 1, 2, 2, 2, 0, 2],
  [2, 2, 1, 2, 4, 2, 1, 2, 2, 1, 0, 2, 1, 1],
  [2, 2, 2, 1, 2, 4, 0, 2, 2, 1, 3, 3, 2, 1],
  [2, 2, 1, 1, 1, 0, 4, 2, 2, 2, 2, 2, 1, 2],
  [1, 2, 3, 1, 2, 2, 2, 4, 3, 0, 3, 2, 2, 1],
  [0, 3, 3, 1, 2, 2, 2, 3, 4, 1, 2, 2, 2, 1],
  [1, 1, 1, 2, 1, 1, 2, 0, 1, 4, 1, 1, 2, 1],
  [3, 2, 2, 2, 0, 3, 2, 3, 2, 1, 4, 2, 2, 1],
  [3, 3, 0, 2, 2, 3, 2, 2, 2, 1, 2, 4, 3, 2],
  [2, 2, 3, 0, 1, 2, 1, 2, 2, 2, 2, 3, 4, 2],
  [1, 0, 1, 2, 1, 1, 2, 1, 1, 1, 1, 2, 2, 4],
];

export type Gana = 'Deva' | 'Manushya' | 'Rakshasa';
export const NAK_GANA: Gana[] = [
  'Deva', 'Manushya', 'Rakshasa', 'Manushya', 'Deva', 'Manushya', 'Deva', 'Deva', 'Rakshasa',
  'Rakshasa', 'Manushya', 'Manushya', 'Deva', 'Rakshasa', 'Deva', 'Rakshasa', 'Deva', 'Rakshasa',
  'Rakshasa', 'Manushya', 'Manushya', 'Deva', 'Rakshasa', 'Rakshasa', 'Manushya', 'Manushya', 'Deva',
];
const GANAS: Gana[] = ['Deva', 'Manushya', 'Rakshasa'];
/** UNVERIFIED default. Rows = bride, columns = groom. Source: onlinejyotish.com Gana table. */
export const GANA_TABLE: number[][] = [
  [6, 6, 0],
  [5, 6, 0],
  [1, 0, 6],
];

export type Nadi = 'Adi' | 'Madhya' | 'Antya';
/** Nadi runs in a zigzag: Adi, Madhya, Antya, Antya, Madhya, Adi, ... over the 27 nakshatras. */
export const nadiOf = (nak: number): Nadi => (['Adi', 'Madhya', 'Antya', 'Antya', 'Madhya', 'Adi'] as const)[(nak - 1) % 6];

const TARA_BAD = new Set([3, 5, 7]);
const rashiOf = (lon: number) => Math.min(12, Math.floor(lon / 30) + 1);
const nakOf = (lon: number) => Math.min(27, Math.floor(lon / (360 / 27)) + 1);
const padaOf = (lon: number) => Math.min(4, Math.floor((lon % (360 / 27)) / (360 / 108)) + 1);
const countFrom = (from: number, to: number, n: number) => ((to - from + n) % n) + 1;

// ---- result types --------------------------------------------------------------------------------------------
export type KootaId = 'varna' | 'vashya' | 'tara' | 'yoni' | 'grahaMaitri' | 'gana' | 'bhakoot' | 'nadi';
export interface KootaScore { id: KootaId; name: string; max: number; score: number; bride: string; groom: string; detail: string; table: 'certain' | 'unverified'; }
export interface MoonSide { moonLongitude: number; nakshatra: number; nakshatraName: string; pada: number; rashi: number; rashiName: string; }
export type Band = 'excellent' | 'very-good' | 'middling' | 'low';
export interface GunaMilan {
  total: number; max: 36; kootas: KootaScore[];
  /** Drik Panchang's grouping; it is stricter when Bhakoot scores 0 */
  band: Band;
  bride: MoonSide; groom: MoonSide;
  /** dosha notes and cancellations; never folded into `total` */
  notes: string[];
}
export interface Compatibility extends GunaMilan {
  /** unknown birth time and the Moon changed nakshatra or rashi that day, for either person */
  ambiguous: boolean;
  mangal: { bride: boolean | null; groom: boolean | null; note: string };
}

function side(lon: number): MoonSide {
  const nak = nakOf(lon), r = rashiOf(lon);
  return { moonLongitude: lon, nakshatra: nak, nakshatraName: NAKSHATRA_NAMES[nak - 1], pada: padaOf(lon), rashi: r, rashiName: RASHI_NAMES[r - 1] };
}
function maitri(a: Graha, b: Graha): number {
  if (a === b) return 5;
  const ab = relation(a, b), ba = relation(b, a);
  const k = [ab, ba].sort().join('+');
  return ({ 'friend+friend': 5, 'friend+neutral': 4, 'neutral+neutral': 3, 'enemy+friend': 1, 'enemy+neutral': 0.5, 'enemy+enemy': 0 } as Record<string, number>)[k];
}

/** Ashtakoota from the two sidereal (Lahiri) Moon longitudes. Pure; this is what the calculators call. */
export function gunaMilan(brideMoon: number, groomMoon: number): GunaMilan {
  const b = side(brideMoon), g = side(groomMoon);
  const k: KootaScore[] = [];
  const T = TABLE_STATUS;

  const vb = VARNA_RANK[b.rashi], vg = VARNA_RANK[g.rashi];
  k.push({ id: 'varna', name: 'Varna', max: 1, score: vg >= vb ? 1 : 0, bride: VARNA_NAMES[vb - 1], groom: VARNA_NAMES[vg - 1], detail: 'Full point when the groom\'s varna is the same as or above the bride\'s.', table: T.varna });

  const gb = vashyaGroup(brideMoon), gg = vashyaGroup(groomMoon);
  k.push({ id: 'vashya', name: 'Vashya', max: 2, score: VASHYA_TABLE[VG.indexOf(gb)][VG.indexOf(gg)], bride: gb, groom: gg, detail: 'Groups of the Moon signs (Dhanu and Makara split at 15°).', table: T.vashya });

  const t1 = countFrom(b.nakshatra, g.nakshatra, 27) % 9, t2 = countFrom(g.nakshatra, b.nakshatra, 27) % 9;
  const tara = (TARA_BAD.has(t1) ? 0 : 1.5) + (TARA_BAD.has(t2) ? 0 : 1.5);
  k.push({ id: 'tara', name: 'Tara', max: 3, score: tara, bride: b.nakshatraName, groom: g.nakshatraName, detail: `Counted both ways and divided by 9: remainders ${t1} and ${t2} (3, 5 and 7 are unfavourable).`, table: T.tara });

  const yb = NAK_YONI[b.nakshatra - 1], yg = NAK_YONI[g.nakshatra - 1];
  k.push({ id: 'yoni', name: 'Yoni', max: 4, score: YONI_TABLE[YONI_ANIMALS.indexOf(yb)][YONI_ANIMALS.indexOf(yg)], bride: yb, groom: yg, detail: 'Animal of each janma nakshatra.', table: T.yoni });

  const lb = RASHI_LORD[b.rashi], lg = RASHI_LORD[g.rashi];
  k.push({ id: 'grahaMaitri', name: 'Graha Maitri', max: 5, score: maitri(lb, lg), bride: lb, groom: lg, detail: 'Natural friendship of the two Moon-sign lords.', table: T.grahaMaitri });

  const nb = NAK_GANA[b.nakshatra - 1], ng = NAK_GANA[g.nakshatra - 1];
  k.push({ id: 'gana', name: 'Gana', max: 6, score: GANA_TABLE[GANAS.indexOf(nb)][GANAS.indexOf(ng)], bride: nb, groom: ng, detail: 'Temperament group of each janma nakshatra.', table: T.gana });

  const h = countFrom(b.rashi, g.rashi, 12), hBack = countFrom(g.rashi, b.rashi, 12);
  const bhakootBad = [2, 12, 5, 9, 6, 8].includes(h);
  k.push({ id: 'bhakoot', name: 'Bhakoot', max: 7, score: bhakootBad ? 0 : 7, bride: b.rashiName, groom: g.rashiName, detail: `The Moon signs are ${h}/${hBack} from each other (2/12, 5/9 and 6/8 score 0).`, table: T.bhakoot });

  const db = nadiOf(b.nakshatra), dg = nadiOf(g.nakshatra);
  k.push({ id: 'nadi', name: 'Nadi', max: 8, score: db === dg ? 0 : 8, bride: db, groom: dg, detail: 'Same nadi scores 0, different nadi 8.', table: T.nadi });

  const total = k.reduce((s, x) => s + x.score, 0);
  const band: Band = !bhakootBad
    ? (total >= 31 ? 'excellent' : total >= 21 ? 'very-good' : total >= 17 ? 'middling' : 'low')
    : (total >= 26 ? 'very-good' : total >= 21 ? 'middling' : 'low');

  const notes: string[] = [];
  if (db === dg) {
    if (b.nakshatra === g.nakshatra && b.rashi !== g.rashi) notes.push('Nadi dosha: many traditions cancel it because the nakshatra is the same but the Moon signs differ.');
    else if (b.rashi === g.rashi && b.nakshatra !== g.nakshatra) notes.push('Nadi dosha: many traditions cancel it because the Moon sign is the same but the nakshatras differ.');
    else if (b.nakshatra === g.nakshatra && b.pada !== g.pada) notes.push('Nadi dosha: some traditions cancel it because the nakshatra is the same but the padas differ.');
    else notes.push('Nadi dosha: same nadi and none of the usual cancellations apply. Families usually ask a pandit about this one.');
  }
  if (bhakootBad) {
    const rel = lb === lg ? 'the same planet' : relation(lb, lg) === 'friend' && relation(lg, lb) === 'friend' ? 'mutual friends' : null;
    notes.push(rel
      ? `Bhakoot dosha: cancelled in most traditions because both Moon signs are ruled by ${rel} (${lb}${lb === lg ? '' : ` and ${lg}`}).`
      : `Bhakoot dosha (${h}/${hBack}): the sign lords ${lb} and ${lg} are not friends, so the usual cancellation does not apply.`);
  }
  if (bhakootBad) notes.push('With Bhakoot at 0, Drik Panchang reads the total more strictly: 26–29 very good, 21–25 middling, 20 or less low.');
  return { total, max: 36, kootas: k, band, bride: b, groom: g, notes };
}

/** Full compatibility from two births: Guna Milan from the janma Moons, plus Mangal dosha of each (kept separate). */
export function computeCompatibility(bride: Birth, groom: Birth): Compatibility {
  const jb = janma(bride), jg = janma(groom);
  const gm = gunaMilan(jb.primary.moonLongitude, jg.primary.moonLongitude);
  const mb = computeKundali(bride).mangalDosha, mg = computeKundali(groom).mangalDosha;
  const val = (m: typeof mb) => m.present && m.cancellations.length === 0;
  const mangal = {
    bride: bride.time ? val(mb) : null,
    groom: groom.time ? val(mg) : null,
    note: 'Mangal dosha is not part of the 36 points. Traditions look for it in both charts or neither; it is shown here only when the birth time is known, after the usual cancellations.',
  };
  const notes = [...gm.notes];
  if (mangal.bride !== null && mangal.groom !== null && mangal.bride !== mangal.groom)
    notes.push('Mangal dosha shows in one chart only (after cancellations). Many families ask a pandit about this.');
  return { ...gm, notes, ambiguous: jb.ambiguous || jg.ambiguous, mangal };
}
