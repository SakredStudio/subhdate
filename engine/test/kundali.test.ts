import { describe, it, expect } from 'vitest';
import { computeKundali, birthInstant, dignity, navamshaOf, houseFrom, aspects, relation, GRAHAS } from '../kundali.ts';
import { lagnaSidereal, rahuSidereal, ketuSidereal } from '../astro.ts';

// Reference values from Swiss Ephemeris 2.10 via @swisseph/node (sidereal Lahiri, whole-sign ascendant, mean node),
// generated 2026-11-30. Full sweep: tools/oracle/check-lagna-nodes.mjs (1,800 instants, 15 cities, 1940-2030).
const REF = [
  { id: 'toronto-1986', date: '1986-11-28', time: '11:45', iso: '1986-11-28T16:45:00Z', place: { lat: 43.6532, lon: -79.3832, tz: 'America/Toronto' }, lagna: 284.8476, sun: 222.4822, moon: 181.3095, mars: 308.0789, jupiter: 319.992, saturn: 227.8251, rahu: 354.5848 },
  { id: 'sydney-1992', date: '1992-03-15', time: '08:10', iso: '1992-03-14T22:10:00Z', place: { lat: -33.8688, lon: 151.2093, tz: 'Australia/Sydney' }, lagna: 358.53, sun: 330.8338, moon: 97.9612, mars: 296.0537, jupiter: 134.0239, saturn: 290.5849, rahu: 252.1392 },
  { id: 'auckland-2001', date: '2001-07-02', time: '15:30', iso: '2001-07-02T03:30:00Z', place: { lat: -36.8485, lon: 174.7633, tz: 'Pacific/Auckland' }, lagna: 233.1217, sun: 76.4557, moon: 216.2769, mars: 233.3951, jupiter: 63.685, saturn: 45.2072, rahu: 72.1666 },
  { id: 'kl-2015', date: '2015-05-20', time: '09:05', iso: '2015-05-20T01:05:00Z', place: { lat: 3.139, lon: 101.6869, tz: 'Asia/Kuala_Lumpur' }, lagna: 62.8776, sun: 34.6575, moon: 58.7368, mars: 41.5136, jupiter: 111.0255, saturn: 217.79, rahu: 163.5024 },
  { id: 'london-1975', date: '1975-01-09', time: '08:20', iso: '1975-01-09T08:20:00Z', place: { lat: 51.5074, lon: -0.1278, tz: 'Europe/London' }, lagna: 267.7644, sun: 264.9293, moon: 230.0611, mars: 237.4532, jupiter: 321.269, saturn: 81.6726, rahu: 224.6418 },
];
const arcmin = (a: number, b: number) => { let d = Math.abs(a - b) % 360; if (d > 180) d = 360 - d; return d * 60; };

describe('L0 Lagna and nodes vs Swiss Ephemeris', () => {
  for (const r of REF) {
    it(`${r.id}: Lagna and mean Rahu within 0.1', Ketu opposite`, () => {
      const t = new Date(r.iso);
      expect(arcmin(lagnaSidereal(t, r.place), r.lagna)).toBeLessThan(0.1);
      expect(arcmin(rahuSidereal(t), r.rahu)).toBeLessThan(0.1);
      expect(arcmin(ketuSidereal(t), (r.rahu + 180) % 360)).toBeLessThan(0.1);
    });
  }
});

describe('L4 computeKundali', () => {
  for (const r of REF) {
    it(`${r.id}: local time → instant, all 9 grahas, whole-sign houses`, () => {
      const birth = { date: r.date, time: r.time, place: r.place };
      expect(birthInstant(birth).toISOString()).toBe(new Date(r.iso).toISOString());
      const k = computeKundali(birth);
      expect(k.birthTimeKnown).toBe(true);
      expect(k.grahas.map(g => g.graha)).toEqual([...GRAHAS]);
      expect(arcmin(k.lagna!.siderealLon, r.lagna)).toBeLessThan(0.1);
      const at = (g: string) => k.grahas.find(x => x.graha === g)!;
      for (const [g, v] of [['Sun', r.sun], ['Moon', r.moon], ['Mars', r.mars], ['Jupiter', r.jupiter], ['Saturn', r.saturn], ['Rahu', r.rahu]] as const)
        expect(arcmin(at(g).siderealLon, v)).toBeLessThan(0.5);
      for (const g of k.grahas) expect(g.house).toBe(houseFrom(k.lagna!.rashi, g.rashi));
      expect(at('Rahu').retrograde && at('Ketu').retrograde).toBe(true);
      expect(at('Sun').combust).toBeNull();
      expect(Math.abs(at('Ketu').siderealLon - at('Rahu').siderealLon)).toBeCloseTo(180, 6);
    });
  }
  it('Sydney (southern hemisphere) Lagna is late Meena, not the opposite sign', () => {
    const k = computeKundali({ date: '1992-03-15', time: '08:10', place: REF[1].place });
    expect(k.lagna!.rashiName).toBe('Meena');
  });
  it('unknown birth time: no Lagna, no houses, Moon ambiguity reported', () => {
    const k = computeKundali({ date: '1986-11-28', time: null, place: REF[0].place });
    expect(k.birthTimeKnown).toBe(false);
    expect(k.lagna).toBeNull();
    expect(k.grahas.every(g => g.house === null)).toBe(true);
    expect(typeof k.moonAmbiguous).toBe('boolean');
    expect(k.mangalDosha.fromLagna).toBeNull();
    expect(k.yogas.find(y => y.id === 'hamsa')!.present).toBe(false);
  });
});

describe('L4 tables', () => {
  it('D9 navamsha: movable signs start from themselves, fixed from the 9th, dual from the 5th', () => {
    expect(navamshaOf(0)).toBe(1);          // Aries 0° → Aries
    expect(navamshaOf(30)).toBe(10);        // Taurus 0° → Capricorn
    expect(navamshaOf(60)).toBe(7);         // Gemini 0° → Libra
    expect(navamshaOf(90)).toBe(4);         // Cancer 0° → Cancer
    expect(navamshaOf(29.99)).toBe(9);      // Aries 29°59' → Sagittarius
    expect(navamshaOf(359.99)).toBe(12);    // Pisces 29°59' → Pisces (vargottama)
  });
  it('dignity: exaltation, debilitation, moolatrikona, own, friendship', () => {
    expect(dignity('Sun', 10)).toBe('exalted');
    expect(dignity('Sun', 190)).toBe('debilitated');
    expect(dignity('Sun', 125)).toBe('moolatrikona');   // Leo 5°
    expect(dignity('Sun', 145)).toBe('own');            // Leo 25°
    expect(dignity('Moon', 31)).toBe('exalted');        // Taurus 1°
    expect(dignity('Moon', 40)).toBe('moolatrikona');   // Taurus 10°
    expect(dignity('Mercury', 155)).toBe('exalted');    // Virgo 5°
    expect(dignity('Mercury', 167)).toBe('moolatrikona'); // Virgo 17°
    expect(dignity('Mercury', 175)).toBe('own');        // Virgo 25°
    expect(dignity('Jupiter', 280)).toBe('debilitated');
    expect(dignity('Mars', 100)).toBe('debilitated');   // Cancer
    expect(dignity('Saturn', 130)).toBe('enemy');       // Leo, lord Sun
    expect(dignity('Venus', 70)).toBe('friendly');      // Gemini, lord Mercury
    expect(dignity('Jupiter', 70)).toBe('enemy');       // Gemini, lord Mercury
    expect(dignity('Moon', 280)).toBe('neutral');       // Capricorn, lord Saturn
    expect(dignity('Rahu', 70)).toBeNull();
  });
  it('relations and aspects', () => {
    expect(relation('Sun', 'Saturn')).toBe('enemy');
    expect(relation('Moon', 'Saturn')).toBe('neutral');
    expect(aspects('Jupiter', 1, 5)).toBe(true);
    expect(aspects('Jupiter', 1, 9)).toBe(true);
    expect(aspects('Jupiter', 1, 4)).toBe(false);
    expect(aspects('Mars', 1, 8)).toBe(true);
    expect(aspects('Saturn', 1, 10)).toBe(true);
    expect(aspects('Venus', 1, 7)).toBe(true);
    expect(aspects('Venus', 1, 5)).toBe(false);
  });
  it('every yoga and the Mangal check carry a plain note and a source', () => {
    const k = computeKundali({ date: '1986-11-28', time: '11:45', place: REF[0].place });
    for (const y of k.yogas) { expect(y.note.length).toBeGreaterThan(10); expect(y.source.length).toBeGreaterThan(10); }
    expect(k.mangalDosha.note).toMatch(/half/);
  });
});
