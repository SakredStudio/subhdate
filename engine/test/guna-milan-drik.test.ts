import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunaMilan } from '../compatibility.ts';
import { moonSidereal } from '../astro.ts';

// 245 Drik Panchang Kundali Match results for made-up Delhi births (collected 2026-12-02 by browser).
// Covers all 91 Yoni pairings, all 25 Vashya and 9 Gana cells, and every nakshatra's same-nakshatra cases.
const G = JSON.parse(readFileSync(new URL('./golden/guna-milan-drik.json', import.meta.url), 'utf8')) as {
  order: string[]; pairs: { id: string; boy: [string, string] | null; girl: [string, string] | null; drikMoon: [number, number]; drik: number[] }[];
};
const PADA = 360 / 108;
const istToUtc = ([date, hm]: [string, string]) => new Date(Date.parse(`${date}T${hm}:00Z`) - 5.5 * 3600e3);

describe('Guna Milan matches Drik Panchang', () => {
  it('every koota of every golden pair, from Drik\'s own Moon longitudes', () => {
    const bad: string[] = [];
    for (const p of G.pairs) {
      const [boyMoon, girlMoon] = p.drikMoon;
      // Drik prints the Moon to 0.01°; skip only pairs whose gap sits within that rounding of one pada
      if (Math.abs(Math.abs(boyMoon - girlMoon) - PADA) < 0.011) continue;
      const m = gunaMilan(girlMoon, boyMoon);
      const ours = G.order.map(id => m.kootas.find(k => k.id === id)!.score);
      if (ours.join() !== p.drik.join()) bad.push(`${p.id}: drik ${p.drik} ours ${ours}`);
    }
    expect(bad).toEqual([]);
    expect(G.pairs.length).toBeGreaterThanOrEqual(240);
  });
  it('our Moon for each made-up birth is within 0.03° of Drik\'s', () => {
    let worst = 0;
    for (const p of G.pairs) for (const [i, b] of [p.boy, p.girl].entries()) {
      if (!b) continue;
      let e = Math.abs(moonSidereal(istToUtc(b)) - p.drikMoon[i]); if (e > 180) e = 360 - e;
      worst = Math.max(worst, e);
    }
    expect(worst).toBeLessThan(0.03);
  });
});
