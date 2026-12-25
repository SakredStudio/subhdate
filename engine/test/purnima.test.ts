// Purnima, for people who fast on the full moon (added 25 Dec 2026). The fast is the day the moon rises in Purnima; when
// Purnima also stands at the next sunrise, that day is named too.
import { describe, it, expect } from 'vitest';
import { festivals } from '../festivals.ts';
import { panchang } from '../panchanga.ts';

const TORONTO = { lat: 43.6532, lon: -79.3832, tz: 'America/Toronto', name: 'Toronto' };
const DELHI = { lat: 28.6139, lon: 77.209, tz: 'Asia/Kolkata', name: 'New Delhi' };
const SYDNEY = { lat: -33.8688, lon: 151.2093, tz: 'Australia/Sydney', name: 'Sydney' };
const list = (a: string, b: string, p: typeof TORONTO) => festivals(a, b, p, { withDiaspora: false }).filter(f => f.id === 'purnima');
const day = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10);

describe('Purnima', () => {
  it('December 2026: Wednesday 23 in Toronto and in New Delhi, with the times of the tithi', () => {
    const [t] = list('2026-12-20', '2026-12-27', TORONTO), [d] = list('2026-12-20', '2026-12-27', DELHI);
    expect([t.date, d.date]).toEqual(['2026-12-23', '2026-12-23']);
    expect([t.sunriseDate, d.sunriseDate]).toEqual([undefined, undefined]);
    // it ends at the full moon: 24 Dec 2026, 01:28 UTC
    expect(Math.abs(t.span!.end.getTime() - Date.UTC(2026, 11, 24, 1, 28))).toBeLessThan(2 * 60000);
    expect(Math.abs(d.span!.end.getTime() - t.span!.end.getTime())).toBeLessThan(1000);
  });
  it('a Purnima over two days names both: Toronto, 17 and 18 June 2027', () => {
    const [f] = list('2027-06-10', '2027-06-25', TORONTO);
    expect([f.date, f.sunriseDate]).toEqual(['2027-06-17', '2027-06-18']);
  });
  it('no moonrise inside it: the day with Purnima at sunrise (Toronto, 20 April 2027)', () => {
    const [f] = list('2027-04-10', '2027-04-30', TORONTO);
    expect([f.date, f.sunriseDate]).toEqual(['2027-04-20', undefined]);
  });
  for (const p of [TORONTO, DELHI, SYDNEY]) it(`${p.name} 2027: one each lunar month, by the rule, and the same from a two-day search`, () => {
    const year = list('2027-01-01', '2027-12-31', p);
    expect(year.length).toBeGreaterThanOrEqual(12); expect(year.length).toBeLessThanOrEqual(13);
    year.forEach((f, i) => {
      const holds = (t: Date | null) => !!t && t >= f.span!.start && t < f.span!.end;
      const x = panchang(f.date, p);
      const anyMoonrise = [-1, 0, 1].some(n => holds(panchang(day(f.date, n), p).moonrise));
      expect(anyMoonrise ? holds(x.moonrise) : holds(x.sunrise), f.date).toBe(true);
      if (f.sunriseDate) { expect(f.sunriseDate).toBe(day(f.date, 1)); expect(holds(panchang(f.sunriseDate, p).sunrise)).toBe(true); }
      if (i) { const gap = (Date.parse(f.date) - Date.parse(year[i - 1].date)) / 86400000; expect(gap).toBeGreaterThanOrEqual(28); expect(gap).toBeLessThanOrEqual(31); }
      expect(list(day(f.date, -1), f.date, p).map(y => [y.date, y.sunriseDate])).toEqual([[f.date, f.sunriseDate]]);
    });
  });
});
