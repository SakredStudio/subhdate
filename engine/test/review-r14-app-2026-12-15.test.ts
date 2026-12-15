// Review 12 Dec 2026 (REVIEW-2026-12-12.md), app side of R14, R5, finding 63 and finding 50, fixed on 15 Dec.
// R14: with no birth time no single pada is shown as the birth pada, and Guna Milan shows the total's range.
// R5: names for ट, ड, ण, ठ, ढ share their list with त, द, न, थ, ध, and the screen says so.
// 63: a month deep link (#/muhurta/<event>/<YYYY-MM>) searches that month only, night windows included.
// 50: Rahu and Ketu (nakshatra lords) are translated in Hindi and Gujarati.
import { describe, it, expect } from 'vitest';
import UI from '../../i18n/ui.json';
import { padaText, padaKnown, possiblePadas, isBirthPada, isRetroflex, milanRange, milanTotalText } from '../../app/screens/pada.ts';
import { shareText } from '../../app/screens/milan.ts';
import { deepMonthSearch } from '../../app/muhurta-search.ts';
import { naam, syllableFor } from '../namakarana.ts';
import { gunaMilan } from '../compatibility.ts';
import { term } from '../explain.ts';

const U = UI as any;
const tFor = (lang: string) => (k: string, p?: Record<string, string | number>) => {
  let s: string = U[lang]?.[k] ?? U.en[k] ?? k;
  if (p) for (const [a, v] of Object.entries(p)) s = s.split(`{${a}}`).join(String(v));
  return s;
};
const t = tFor('en');
const DELHI = { name: 'Delhi', lat: 28.61, lon: 77.21, tz: 'Asia/Kolkata' };

describe('R14: the pada is not shown as fact without a birth time', () => {
  it('a known pada reads "Pada N"; an unknown one lists every pada the Moon touched', () => {
    expect(padaText({ pada: 3, padaKnown: true, padas: [3] }, t)).toBe('Pada 3');
    expect(padaText({ pada: 3 }, t)).toBe('Pada 3'); // older payloads without the field
    const unk = { pada: 3, padaKnown: false, padas: [2, 3, 4] };
    expect(padaText(unk, t)).toBe('pada not known (no birth time): padas 2, 3, 4 possible');
    expect(padaKnown(unk)).toBe(false);
    expect(possiblePadas(unk)).toEqual([2, 3, 4]);
    expect([1, 2, 3, 4].map(p => isBirthPada(unk, p))).toEqual([false, true, true, true]);
    expect([1, 2, 3, 4].map(p => isBirthPada({ pada: 2, padaKnown: true, padas: [2] }, p))).toEqual([false, true, false, false]);
  });
  it('the Naming screen gets padaKnown and padas from the engine for an unknown time (10 Jan 2026, Delhi)', () => {
    const r = naam({ birth: { date: '2026-01-10', time: null, place: DELHI } });
    expect(r.candidates.length).toBeGreaterThan(0);
    for (const c of r.candidates) {
      expect(c.padaKnown).toBe(false);
      const line = padaText(c, t);
      expect(line).not.toMatch(/^Pada \d$/);
      for (const p of c.padas) expect(line).toContain(String(p));
    }
    // the first candidate crosses more than one pada: all of them are marked, not just the longest one
    expect(r.candidates[0].padas.length).toBeGreaterThan(1);
    expect(r.candidates[0].padas.filter(p => isBirthPada(r.candidates[0], p))).toEqual(r.candidates[0].padas);
  });
  it('with a time the pada is one fact', () => {
    const r = naam({ birth: { date: '2026-01-10', time: '06:30', place: DELHI } });
    expect(r.candidates).toHaveLength(1);
    expect(padaText(r.candidates[0], t)).toBe(`Pada ${r.candidates[0].pada}`);
  });
  it('Hindi and Gujarati say "pada not known" in their own words', () => {
    const unk = { pada: 1, padaKnown: false, padas: [1, 2] };
    expect(padaText(unk, tFor('hi'))).toBe('चरण ज्ञात नहीं (जन्म समय नहीं): चरण 1, 2 संभव');
    expect(padaText(unk, tFor('gu'))).toBe('ચરણ જાણીતું નથી (જન્મ સમય નથી): ચરણ 1, 2 શક્ય');
  });
});

describe('R14: Guna Milan shows the range a missing birth time allows', () => {
  // same nakshatra and sign (Rohini, Vrishabha); the bride's Moon can be anywhere in 40.1°–50°: eka-pada is open
  const open = gunaMilan(42, 43, { bride: [40.1, 50] });
  const fixed = gunaMilan(42, 48);
  it('the total carries "or min–max depending on birth times"', () => {
    expect(open.uncertain.length).toBeGreaterThan(0);
    expect(milanRange(open)).toEqual([21, 36]);
    expect(milanTotalText(open, t)).toBe('36, or 21–36 depending on birth times');
    expect(milanTotalText(open, tFor('hi'))).toBe('36, या जन्म समय के अनुसार 21–36');
  });
  it('nothing open: the plain total', () => {
    expect(fixed.uncertain).toEqual([]);
    expect(milanRange(fixed)).toBeNull();
    expect(milanTotalText(fixed, t)).toBe(String(fixed.total));
    expect(milanRange({ total: 30, uncertain: [{}], totalRange: { min: 22, max: 30 } } as any)).toEqual([22, 30]);
  });
  it('the shared text says the score can change', () => {
    expect(shareText(36, 'Excellent', t, milanRange(open))).toContain('Without both birth times the score can be 21–36.');
    expect(shareText(36, 'Excellent', t)).not.toContain('birth times');
  });
});

describe('R5: paired letters share a list, and the screen says so', () => {
  it('Purva Phalguni pada 2 (टा) is retroflex; Swati pada 4 (ता) is not', () => {
    expect(syllableFor(11, 2).deva).toBe('टा');
    expect(isRetroflex(syllableFor(11, 2))).toBe(true);
    expect(syllableFor(15, 4).deva).toBe('ता');
    expect(isRetroflex(syllableFor(15, 4))).toBe(false);
    expect(isRetroflex({ deva: 'ष', gu: 'ષ', alt: { deva: 'ण', gu: 'ણ' } })).toBe(true);
    expect(isRetroflex(null)).toBe(false);
  });
  it('the line exists in en, hi, gu, with Gujarati letters in gu', () => {
    expect(U.en['naam.retroflex']).toBe('Names for ट, ड, ण, ठ, ढ include names starting with त, द, न, थ, ध, as printed lists do.');
    expect(U.hi['naam.retroflex']).toContain('ट, ड, ण, ठ, ढ');
    expect(U.gu['naam.retroflex']).toContain('ટ, ડ, ણ, ઠ, ઢ');
    expect(U.gu['naam.retroflex']).toContain('ત, દ, ન, થ, ધ');
  });
});

describe('63: a month deep link searches that month only', () => {
  it('a future month: the 1st to the last day, night windows, every day', () => {
    expect(deepMonthSearch('2027-05', '2026-12-15')).toEqual({ from: '2027-05-01', to: '2027-05-31', monthOnly: true, includeNight: true, maxDays: 31 });
    expect(deepMonthSearch('2028-02', '2026-12-15')?.to).toBe('2028-02-29');
    expect(deepMonthSearch('2027-04', '2026-12-15')?.to).toBe('2027-04-30');
  });
  it('the current month starts today; a month already over searches from today as before', () => {
    expect(deepMonthSearch('2026-12', '2026-12-15')).toMatchObject({ from: '2026-12-15', to: '2026-12-31', monthOnly: true });
    expect(deepMonthSearch('2026-11', '2026-12-15')).toEqual({ from: '2026-12-15', to: '2027-01-29', monthOnly: false });
  });
  it('anything else is not a month link', () => {
    for (const m of [undefined, '', '2027-13', '2027-5', 'x', '2027-05-01']) expect(deepMonthSearch(m, '2026-12-15')).toBeNull();
  });
});

describe('50: Rahu and Ketu in Hindi and Gujarati', () => {
  it('term() translates them', () => {
    expect(term('planet', 'Rahu', 'hi')).toBe('राहु');
    expect(term('planet', 'Ketu', 'hi')).toBe('केतु');
    expect(term('planet', 'Rahu', 'gu')).toBe('રાહુ');
    expect(term('planet', 'Ketu', 'gu')).toBe('કેતુ');
  });
});

describe('new strings', () => {
  const KEYS = ['naam.padaUnknown', 'naam.padaUnknownNote', 'naam.syllablesPossible', 'naam.cardLineNoPada', 'naam.moonRange', 'naam.retroflex', 'milan.totalRange', 'milan.shareRange'];
  const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
  it('are in en, hi, gu and hinglish with the same placeholders', () => {
    for (const k of KEYS) for (const l of ['en', 'hi', 'gu', 'hinglish']) {
      expect(typeof U[l][k], `${l} ${k}`).toBe('string');
      expect(ph(U[l][k]), `${l} ${k}`).toEqual(ph(U.en[k]));
    }
  });
  it('the Hinglish method line says it scores like Drik Panchang, checked on 245 test pairs', () => {
    const s = U.hinglish['milan.method'];
    expect(s).not.toContain('match karke');
    expect(s).toContain('Drik Panchang jaise score');
    expect(s).toContain('245 test pairs');
    expect(s).toContain('Dec 2026');
  });
});
