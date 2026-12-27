// The month grid behind the calendar view of the Festivals page.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { monthGrid, daysInMonth, shiftMonth, parseMonth, weeksOf } from '../month.ts';

const TORONTO = { lat: 43.6532, lon: -79.3832, tz: 'America/Toronto' };
const OPTS = { region: 'north', monthSystem: 'purnimanta', sunrise: 'limb' } as any;

describe('month helpers', () => {
  it('counts days, leap years included', () => {
    expect(daysInMonth(2027, 1)).toBe(31); expect(daysInMonth(2027, 2)).toBe(28); expect(daysInMonth(2028, 2)).toBe(29); expect(daysInMonth(2027, 4)).toBe(30);
  });
  it('moves across a year end', () => {
    expect(shiftMonth(2026, 12, 1)).toEqual([2027, 1]); expect(shiftMonth(2027, 1, -1)).toEqual([2026, 12]); expect(shiftMonth(2027, 6, 0)).toEqual([2027, 6]);
  });
  it('reads "YYYY-MM" and refuses anything else', () => {
    expect(parseMonth('2027-01')).toEqual([2027, 1]);
    for (const bad of ['2027-13', '2027-00', '2027-1', '27-01', '2027-01-05', 'calendar', '', undefined, null, '1899-12', '2201-01', '2027-01<script>']) expect(parseMonth(bad as any), String(bad)).toBeNull();
  });
  it('lays days out in weeks that start on Sunday', () => {
    const days = Array.from({ length: 31 }, (_, i) => ({ day: i + 1, dow: (5 + i) % 7 })); // January 2027 starts on a Friday
    const weeks = weeksOf(days);
    expect(weeks).toHaveLength(6);
    expect(weeks.every(w => w.length === 7)).toBe(true);
    expect(weeks[0].map(d => d?.day ?? null)).toEqual([null, null, null, null, null, 1, 2]);
    expect(weeks[5].map(d => d?.day ?? null)).toEqual([31, null, null, null, null, null, null]);
  });
});

describe('monthGrid, Toronto, January 2027', () => {
  const g = monthGrid(2027, 1, TORONTO, OPTS);
  it('has every day once, with the right weekday', () => {
    expect(g.map(d => d.day)).toEqual(Array.from({ length: 31 }, (_, i) => i + 1));
    expect(g[0].date).toBe('2027-01-01'); expect(g[0].dow).toBe(5); expect(g[0].varaShort).toBe('Fri');
    expect(g[30].date).toBe('2027-01-31'); expect(g[30].dow).toBe(0); expect(g[30].varaShort).toBe('Sun');
  });
  it('gives each day a tithi, a nakshatra and a lunar month', () => {
    for (const d of g) {
      expect(d.tithiNum).toBeGreaterThanOrEqual(1); expect(d.tithiNum).toBeLessThanOrEqual(30);
      expect(d.tithiName).toBeTruthy(); expect(d.nakshatraName).toBeTruthy(); expect(d.masaName).toBeTruthy();
      expect(['Shukla', 'Krishna']).toContain(d.paksha);
    }
  });
  it('agrees with the day screen on known days', () => {
    const by = Object.fromEntries(g.map(d => [d.date, d]));
    expect(by['2027-01-14'].tithiName).toBe('Saptami'); expect(by['2027-01-14'].paksha).toBe('Shukla'); // Makar Sankranti day
    expect(by['2027-01-31'].tithiName).toBe('Dashami'); expect(by['2027-01-31'].paksha).toBe('Krishna');
    expect(by['2027-01-31'].masaName).toBe('Magha');
    expect(by['2027-01-31'].samvat.vikram).toBe(2083);
  });
  it('marks the new-moon day and no other day as new', () => {
    const news = g.filter(d => d.moon === 'new');
    expect(news.map(d => d.date)).toEqual(['2027-01-07']);
    expect(news[0].tithiNum).toBe(30);
    for (const d of g) if (d.moon === 'full') expect(d.tithiNum).toBe(15);
  });
});

describe('the worker offers the month', () => {
  const w = readFileSync(new URL('../../app/worker.ts', import.meta.url), 'utf8');
  it('has a month operation that joins the festivals on', () => {
    expect(w).toMatch(/\n  month: \(\{ year, month, place, opts, lang \}\) => \{/);
    expect(w).toContain('monthGrid(year, month, place, opts ?? {})');
    expect(w).toContain("vrat: f.id === 'ekadashi' || f.id === 'purnima'");
  });
});
