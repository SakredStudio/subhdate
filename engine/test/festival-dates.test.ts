// The day-picking rules in festivals.ts, one case per branch, and checks that hold in every year and city.
import { describe, it, expect } from 'vitest';
import { festivals } from '../festivals.ts';
import { panchang } from '../panchanga.ts';

const DELHI = { name: 'New Delhi', lat: 28.6139, lon: 77.209, tz: 'Asia/Kolkata' };
const TORONTO = { name: 'Toronto', lat: 43.6532, lon: -79.3832, tz: 'America/Toronto' };
const LONDON = { name: 'London', lat: 51.5074, lon: -0.1278, tz: 'Europe/London' };
const SYDNEY = { name: 'Sydney', lat: -33.8688, lon: 151.2093, tz: 'Australia/Sydney' };
const add = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const run = (from: string, to: string, place: typeof DELHI) => festivals(from, to, place, { region: 'north', withDiaspora: false });

// A small verification sample against Drik Panchang (not a copy of its lists: see docs/ENGINE-DESIGN.md). The 2027 list for
// New Delhi, all four Ekadashi branches included, is checked in search-pages.test.ts.
describe('the day each rule picks', () => {
  const CASES: [string, string, typeof DELHI, string][] = [
    ['holika_dahan', '2026-03-03', DELHI, 'Purnima runs through 3.5 prahars of its own day: that evening'],
    ['holi', '2026-03-04', DELHI, 'the day after Holika Dahan'],
    ['holi', '2025-03-14', DELHI, 'Pratipada holds the sunrise of the 15th; Holi is still the day after Holika Dahan'],
    ['karwa_chauth', '2025-10-10', DELHI, 'Chaturthi misses both moonrises: its sunrise day'],
    ['dhanteras', '2029-11-04', DELHI, 'Trayodashi misses both evenings: its sunrise day'],
    ['diwali', '2024-11-01', DELHI, 'Amavasya on two evenings, more than a ghati on the second: the second'],
    ['maha_shivaratri', '2031-02-20', DELHI, 'Chaturdashi misses both midnights: its sunrise day'],
    ['maha_shivaratri', '2028-02-23', TORONTO, 'Chaturdashi reaches both midnights, one in part: the full one'],
    ['govardhan', '2027-10-29', TORONTO, 'Pratipada ends early on its sunrise day: the day it began'],
    ['govardhan', '2026-11-09', LONDON, 'Pratipada at two sunrises: the first, which it covers'],
    ['vasant_panchami', '2028-01-31', SYDNEY, 'Panchami begins before midday: that day'],
    ['makar_sankranti', '2027-01-15', DELHI, 'the Sun enters Makara after sunset: the next day'],
  ];
  for (const [id, date, place, why] of CASES) it(`${id}, ${place.name} ${date}: ${why}`, () => {
    expect(run(add(date, -12), add(date, 12), place).filter(f => f.id === id).map(f => f.date)).toEqual([date]);
  });
});

describe('every year and city', () => {
  const ONCE = ['makar_sankranti', 'vasant_panchami', 'maha_shivaratri', 'holika_dahan', 'holi', 'karwa_chauth', 'dhanteras', 'diwali', 'govardhan', 'bhai_dooj', 'devutthani_ekadashi'];
  for (const place of [DELHI, TORONTO, LONDON, SYDNEY]) for (const y of [2025, 2027, 2029, 2031, 2033]) it(`${place.name} ${y}: each festival once, Holi after Holika Dahan, a sound Ekadashi list`, () => {
    const list = run(`${y}-01-01`, `${y}-12-31`, place);
    expect(list.filter(f => f.id !== 'ekadashi' && f.id !== 'purnima').map(f => f.id).sort()).toEqual([...ONCE].sort());
    const on = (id: string) => list.find(f => f.id === id)!.date;
    expect(on('holi')).toBe(add(on('holika_dahan'), 1));
    const ek = list.filter(f => f.id === 'ekadashi');
    expect(ek.map(f => f.date)).toContain(on('devutthani_ekadashi'));
    for (let i = 1; i < ek.length; i++) { const gap = (Date.parse(ek[i].date) - Date.parse(ek[i - 1].date)) / 86400000; expect(gap, ek[i].date).toBeGreaterThanOrEqual(13); expect(gap, ek[i].date).toBeLessThanOrEqual(16); }
    for (const f of ek) expect(panchang(f.date, place).tithi.some(t => t.num % 15 === 11), f.date).toBe(true); // Ekadashi runs in the fast's own day
  });
});

// The reminders ask for two days (today, tomorrow) and Today for three. The day must not depend on where the search is cut:
// Makar Sankranti 2027 used to be named for the 14th by a search that ended there.
describe('a two-day search names the same days as the whole year', () => {
  for (const [place, y] of [[DELHI, 2027], [TORONTO, 2030], [SYDNEY, 2028]] as const) it(`${place.name} ${y}`, () => {
    const year = run(`${y}-01-01`, `${y}-12-31`, place).map(f => `${f.date} ${f.id}`);
    for (const d of new Set(year.map(k => k.slice(0, 10)))) for (const from of [-2, -1, 0, 1]) {
      const a = add(d, from), b = add(a, 1);
      if (a.slice(0, 4) !== String(y) || b.slice(0, 4) !== String(y)) continue;
      expect(run(a, b, place).map(f => `${f.date} ${f.id}`).sort(), `${a} to ${b}`).toEqual(year.filter(k => k.slice(0, 10) === a || k.slice(0, 10) === b).sort());
    }
  });
});

describe('windows on days chosen by a neighbour', () => {
  it('Vasant Panchami in Sydney 2028 (Panchami begins mid-morning): the window starts with the tithi and ends at midday', () => {
    const f = run('2028-01-30', '2028-02-02', SYDNEY).find(x => x.id === 'vasant_panchami')!;
    const p = panchang(f.date, SYDNEY);
    expect(f.window!.start.getTime()).toBe(p.tithi.find(t => t.num === 5)!.start.getTime());
    expect(f.window!.end.getTime()).toBe(p.sunrise.getTime() + p.dayLength / 2);
  });
});
