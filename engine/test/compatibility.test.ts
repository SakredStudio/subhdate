import { describe, it, expect } from 'vitest';
import { gunaMilan, computeCompatibility, vashyaGroup, nadiOf, NAK_GANA, NAK_YONI, YONI_TABLE, YONI_ANIMALS, VASHYA_TABLE, GANA_TABLE, TABLE_STATUS } from '../compatibility.ts';

const NAK = 360 / 27, PADA = 360 / 108;
/** sidereal longitude at the middle of nakshatra n (1..27), pada p (1..4) */
const at = (n: number, p = 2) => (n - 1) * NAK + (p - 0.5) * PADA;
const score = (b: number, g: number, id: string) => gunaMilan(b, g).kootas.find(k => k.id === id)!.score;

describe('Guna Milan tables', () => {
  it('Gana, Yoni and Nadi assign 9 / ≤2 / 9 nakshatras per class', () => {
    for (const g of ['Deva', 'Manushya', 'Rakshasa']) expect(NAK_GANA.filter(x => x === g).length).toBe(9);
    for (const n of ['Adi', 'Madhya', 'Antya']) expect(Array.from({ length: 27 }, (_, i) => nadiOf(i + 1)).filter(x => x === n).length).toBe(9);
    for (const y of YONI_ANIMALS) expect(NAK_YONI.filter(x => x === y).length).toBeGreaterThanOrEqual(1);
    expect(NAK_YONI.filter(x => x === 'Mongoose').length).toBe(1); // Abhijit is the second Mongoose, not one of the 27
  });
  it('Yoni: symmetric, same animal 4, the seven sworn enemies 0', () => {
    for (let i = 0; i < 14; i++) { expect(YONI_TABLE[i][i]).toBe(4); for (let j = 0; j < 14; j++) expect(YONI_TABLE[i][j]).toBe(YONI_TABLE[j][i]); }
    const ix = (a: string) => YONI_ANIMALS.indexOf(a as any);
    for (const [a, b] of [['Horse', 'Buffalo'], ['Elephant', 'Lion'], ['Sheep', 'Monkey'], ['Serpent', 'Mongoose'], ['Dog', 'Deer'], ['Cat', 'Rat'], ['Cow', 'Tiger']])
      expect(YONI_TABLE[ix(a)][ix(b)]).toBe(0);
    const zeros = YONI_TABLE.flat().filter(x => x === 0).length;
    expect(zeros).toBe(14); // exactly the 7 pairs, both ways
  });
  it('Vashya and Gana tables are 5x5 / 3x3 with full points on the diagonal', () => {
    VASHYA_TABLE.forEach((r, i) => expect(r[i]).toBe(2));
    GANA_TABLE.forEach((r, i) => expect(r[i]).toBe(6));
  });
  it('Vashya groups, including the Dhanu and Makara split at 15°', () => {
    expect(vashyaGroup(10)).toBe('Chatushpada');   // Mesha
    expect(vashyaGroup(130)).toBe('Vanachara');    // Simha
    expect(vashyaGroup(220)).toBe('Keeta');        // Vrishchika
    expect(vashyaGroup(245)).toBe('Nara');         // Dhanu 5°
    expect(vashyaGroup(260)).toBe('Chatushpada');  // Dhanu 20°
    expect(vashyaGroup(275)).toBe('Chatushpada');  // Makara 5°
    expect(vashyaGroup(290)).toBe('Jalachara');    // Makara 20°
    expect(vashyaGroup(350)).toBe('Jalachara');    // Meena
  });
  it('every table is checked against Drik Panchang', () => {
    expect(Object.entries(TABLE_STATUS).filter(([, v]) => v === 'unverified')).toEqual([]);
  });
  it('Gana and Vashya read direction the way Drik does', () => {
    expect(score(at(1), at(6), 'gana')).toBe(5);   // bride Ashwini (Deva), groom Ardra (Manushya)
    expect(score(at(6), at(1), 'gana')).toBe(6);   // bride Manushya, groom Deva
    expect(score(at(1), at(3), 'gana')).toBe(1);   // bride Deva, groom Krittika (Rakshasa)
    expect(score(220, 70, 'vashya')).toBe(1);      // bride Vrishchika (Keeta), groom Mithuna (Nara)
    expect(score(70, 220, 'vashya')).toBe(1);
  });
});

describe('Guna Milan kootas with fixed rules', () => {
  it('Graha Maitri reproduces the published 7x7 table', () => {
    // rashi with each lord: Sun 5, Moon 4, Mars 1, Mercury 3, Jupiter 9, Venus 2, Saturn 10. Rows bride, columns groom.
    const R = [5, 4, 1, 3, 9, 2, 10];
    const PUB = [
      [5, 5, 5, 4, 5, 0, 0], [5, 5, 4, 1, 4, 0.5, 0.5], [5, 4, 5, 0.5, 5, 3, 0.5], [4, 1, 0.5, 5, 0.5, 5, 4],
      [5, 4, 5, 0.5, 5, 0.5, 3], [0, 0.5, 3, 5, 0.5, 5, 5], [0, 0.5, 0.5, 4, 3, 5, 5],
    ];
    // use 5° into each rashi so Vashya splits don't matter
    for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++)
      expect(score((R[i] - 1) * 30 + 5, (R[j] - 1) * 30 + 5, 'grahaMaitri')).toBe(PUB[i][j]);
  });
  it('Varna: 1 when the groom\'s varna is the same or higher', () => {
    expect(score(5, 95, 'varna')).toBe(1);   // bride Mesha (Kshatriya), groom Karka (Brahmin)
    expect(score(95, 5, 'varna')).toBe(0);   // bride Brahmin, groom Kshatriya
    expect(score(65, 35, 'varna')).toBe(1);  // bride Mithuna (Shudra), groom Vrishabha (Vaishya)
  });
  it('Tara: 3 or 1.5 from the two counts (never 0: the counts add to 29, so both cannot be 3/5/7 mod 9)', () => {
    expect(score(at(1), at(1), 'tara')).toBe(3);    // count 1 both ways
    expect(score(at(1), at(3), 'tara')).toBe(1.5);  // 3 one way (bad), 26 → 8 the other (good)
    expect(score(at(1), at(5), 'tara')).toBe(1.5);  // 5 bad; 24 → 6 good
    expect(score(at(1), at(2), 'tara')).toBe(3);    // 2 and 27 → 0, both good
    const seen = new Set<number>();
    for (let a = 1; a <= 27; a++) for (let b = 1; b <= 27; b++) seen.add(score(at(a), at(b), 'tara'));
    expect([...seen].sort()).toEqual([1.5, 3]);
  });
  it('Bhakoot: 2/12, 5/9 and 6/8 score 0, others 7', () => {
    const r = (n: number) => (n - 1) * 30 + 5;
    expect(score(r(1), r(1) + 15, 'bhakoot')).toBe(7); // same sign, Moons far apart
    expect(score(r(1), r(2), 'bhakoot')).toBe(0);
    expect(score(r(1), r(5), 'bhakoot')).toBe(0);
    expect(score(r(1), r(6), 'bhakoot')).toBe(0);
    expect(score(r(1), r(7), 'bhakoot')).toBe(7);
    expect(score(r(1), r(4), 'bhakoot')).toBe(7);
    expect(score(r(1), r(3), 'bhakoot')).toBe(7);
  });
  it('Nadi: same nadi 0 with the right cancellation note', () => {
    // Ashwini (Adi) and Ardra (Adi): same nadi, different rashi and nakshatra → no cancellation
    const m = gunaMilan(at(1), at(6));
    expect(m.kootas.find(k => k.id === 'nadi')!.score).toBe(0);
    expect(m.notes.some(n => /none of the usual cancellations/.test(n))).toBe(true);
    // Krittika pada 1 (Mesha) and Krittika pada 3 (Vrishabha): same nakshatra, different rashi → cancelled note
    const c = gunaMilan(at(3, 1), at(3, 3));
    expect(c.notes.some(n => /same but the Moon signs differ/.test(n))).toBe(true);
  });
});

describe('Guna Milan totals', () => {
  it('every one of the 108 x 108 pada pairs scores 0–36 in half points, and the parts add up', () => {
    for (let a = 0; a < 108; a++) for (let b = 0; b < 108; b++) {
      const m = gunaMilan((a + 0.5) * PADA, (b + 0.5) * PADA);
      expect(m.total).toBeGreaterThanOrEqual(0);
      expect(m.total).toBeLessThanOrEqual(36);
      expect(m.total * 2).toBe(Math.round(m.total * 2));
      expect(m.kootas.reduce((s, k) => s + k.score, 0)).toBe(m.total);
    }
  });
  it('same nakshatra and sign, Moons under one pada apart: Bhakoot and Nadi 0 → 21 (Drik)', () => {
    const m = gunaMilan(at(4), at(4));
    expect(m.total).toBe(21);
    expect(m.band).toBe('middling');
    // Drik measures the gap, not the pada numbers: 3.32° apart is still "the same pada", 3.37° is not
    expect(gunaMilan(44.96, 41.64).total).toBe(21);
    expect(gunaMilan(44.99, 41.62).total).toBe(36);
  });
  it('same nadi is not a dosha when the nakshatra or the Moon sign is shared (Drik scores 8)', () => {
    expect(score(80.99, 79.49, 'nadi')).toBe(8);   // Ardra / Punarvasu, both Mithuna
    expect(score(30.99, 29.29, 'nadi')).toBe(8);   // Krittika in Mesha / Vrishabha
    expect(score(at(1), at(6), 'nadi')).toBe(0);   // Ashwini / Ardra: different sign and nakshatra
  });
  it('bands follow Drik Panchang, stricter when Bhakoot is 0', () => {
    for (let a = 0; a < 108; a += 7) for (let b = 0; b < 108; b += 5) {
      const m = gunaMilan((a + 0.5) * PADA, (b + 0.5) * PADA);
      const bh = m.kootas.find(k => k.id === 'bhakoot')!.score;
      if (bh === 0) expect(m.band).not.toBe('excellent');
      if (m.total <= 16) expect(m.band).toBe('low');
    }
  });
});

describe('computeCompatibility', () => {
  const DELHI = { lat: 28.6139, lon: 77.209, tz: 'Asia/Kolkata' };
  const TORONTO = { lat: 43.6532, lon: -79.3832, tz: 'America/Toronto' };
  it('two births with times: 8 kootas, Mangal for both, not ambiguous', () => {
    const c = computeCompatibility({ date: '1992-08-03', time: '18:15', place: DELHI }, { date: '1990-05-14', time: '10:30', place: TORONTO });
    expect(c.kootas).toHaveLength(8);
    expect(c.ambiguous).toBe(false);
    expect(typeof c.mangal.bride).toBe('boolean');
    expect(typeof c.mangal.groom).toBe('boolean');
  });
  it('unknown time: Mangal not judged', () => {
    const c = computeCompatibility({ date: '1992-08-03', time: null, place: DELHI }, { date: '1990-05-14', time: '10:30', place: TORONTO });
    expect(c.mangal.bride).toBeNull();
  });
});
