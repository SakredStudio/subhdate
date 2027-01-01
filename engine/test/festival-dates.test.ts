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
    ['raksha_bandhan', '2028-08-05', DELHI, 'Purnima runs for 3 muhurtas after sunrise: that day'],
    ['raksha_bandhan', '2022-08-11', DELHI, 'Purnima ends within 3 muhurtas of sunrise: the day before, after Bhadra'],
    ['raksha_bandhan', '2025-08-08', TORONTO, 'Purnima holds one sunrise only: that day'],
    ['janmashtami', '2028-08-13', DELHI, 'Ashtami at one midnight: that night'],
    ['janmashtami', '2021-08-30', DELHI, 'Ashtami covers both midnights: the later'],
    ['janmashtami', '2027-08-25', DELHI, 'Ashtami meets Rohini on the next day, and Rohini stands at that midnight: the next day'],
    ['janmashtami', '2027-08-25', TORONTO, 'the same in Toronto, where Rohini begins before that sunrise'],
    ['janmashtami', '2016-08-25', DELHI, 'Ashtami and Rohini on the next day: the next day'],
    ['janmashtami', '2014-08-17', DELHI, 'Rohini at the later midnight, but it begins after Ashtami ends: the first night'],
    ['janmashtami', '2023-09-06', DELHI, 'Rohini already stands at the first midnight: the first night'],
    ['janmashtami', '2025-08-15', DELHI, 'Rohini at neither midnight: the night of Ashtami'],
    ['ganesh_chaturthi', '2028-08-23', DELHI, 'Chaturthi covers one midday: that day'],
    ['ganesh_chaturthi', '2023-09-19', DELHI, 'Chaturthi touches two middays: the one it covers more'],
    ['ganesh_chaturthi', '2012-09-18', TORONTO, 'Chaturthi misses both middays: the day it began'],
    ['navratri', '2028-09-19', DELHI, 'Pratipada at one sunrise: that day'],
    ['navratri', '2016-10-01', DELHI, 'Pratipada at two sunrises: the first'],
    ['navratri', '2027-09-30', DELHI, 'Pratipada holds no sunrise: the day it runs in'],
    ['dussehra', '2024-10-12', DELHI, 'Dashami in one afternoon: that day'],
    ['dussehra', '2018-10-19', DELHI, 'Dashami touches two afternoons: the one it covers more'],
    ['dussehra', '2022-10-05', DELHI, 'Shravana and 3 muhurtas of Dashami on the next morning: the next day'],
    ['dussehra', '2028-09-27', DELHI, 'Shravana begins after the next sunrise: the first day'],
    ['dussehra', '2014-10-03', DELHI, 'Dashami ends within 3 muhurtas of the next sunrise: the first day'],
  ];
  for (const [id, date, place, why] of CASES) it(`${id}, ${place.name} ${date}: ${why}`, () => {
    expect(run(add(date, -12), add(date, 12), place).filter(f => f.id === id).map(f => f.date)).toEqual([date]);
  });
});

describe('every year and city', () => {
  const ONCE = ['makar_sankranti', 'vasant_panchami', 'maha_shivaratri', 'holika_dahan', 'holi', 'karwa_chauth', 'dhanteras', 'diwali', 'govardhan', 'bhai_dooj', 'devutthani_ekadashi', 'raksha_bandhan', 'janmashtami', 'ganesh_chaturthi', 'navratri', 'dussehra'];
  for (const place of [DELHI, TORONTO, LONDON, SYDNEY]) for (const y of [2025, 2027, 2029, 2031, 2033]) it(`${place.name} ${y}: each festival once, Holi after Holika Dahan, a sound Ekadashi list`, () => {
    const list = run(`${y}-01-01`, `${y}-12-31`, place);
    expect(list.filter(f => f.id !== 'ekadashi' && f.id !== 'purnima').map(f => f.id).sort()).toEqual([...ONCE].sort());
    const on = (id: string) => list.find(f => f.id === id)!.date;
    expect(on('holi')).toBe(add(on('holika_dahan'), 1));
    const order = ['raksha_bandhan', 'janmashtami', 'ganesh_chaturthi', 'navratri', 'dussehra', 'karwa_chauth'].map(on);
    expect(order).toEqual([...order].sort());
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

describe('Raksha Bandhan: the time is inside Purnima and after Bhadra', () => {
  const one = (a: string, b: string, place: typeof DELHI) => { const f = run(a, b, place).find(x => x.id === 'raksha_bandhan')!; return { f, s: panchang(f.date, place).tithi.find(t => t.num === 15)! }; };
  it('Bhadra over before sunrise: from sunrise to the end of Purnima, no Bhadra note (New Delhi 2027)', () => {
    const { f, s } = one('2027-08-15', '2027-08-18', DELHI);
    expect(+f.window!.start).toBe(+panchang(f.date, DELHI).sunrise); expect(Math.abs(+f.window!.end - +s.end)).toBeLessThan(1000); expect(f.bhadraNote).toBeNull();
  });
  it('Bhadra by day: from its end, the middle of Purnima, to the end of Pradosha (Toronto 2026)', () => {
    const { f, s } = one('2026-08-26', '2026-08-29', TORONTO);
    expect(f.date).toBe('2026-08-27'); expect(+f.window!.start).toBe(+f.bhadraNote!.until);
    expect(+f.window!.start).toBeGreaterThan(+s.start + 0.4 * (+s.end - +s.start)); expect(+f.window!.start).toBeLessThan(+s.start + 0.6 * (+s.end - +s.start));
    expect(+f.window!.end).toBe(+panchang(f.date, TORONTO).sunset + 144 * 60000);
  });
  for (const place of [DELHI, TORONTO, LONDON, SYDNEY]) it(`${place.name}, 2024 to 2033: never empty, never outside Purnima, never in Bhadra`, () => {
    for (let y = 2024; y <= 2033; y++) { const { f, s } = one(`${y}-07-28`, `${y}-09-02`, place); const w = f.window!;
      expect(+w.end, f.date).toBeGreaterThan(+w.start); expect(+w.start, f.date).toBeGreaterThanOrEqual(+s.start); expect(+w.end, f.date).toBeLessThanOrEqual(+s.end + 1000);
      if (f.bhadraNote) expect(+w.start, f.date).toBeGreaterThanOrEqual(+f.bhadraNote.until); }
  });
});

describe('Janmashtami: the Vaishnava day is named when it is the day after', () => {
  it('New Delhi: 15 and 16 August 2025; one day only in 2027 and 2028', () => {
    const at = (a: string, b: string) => { const f = run(a, b, DELHI).find(x => x.id === 'janmashtami')!; return [f.date, f.sunriseDate]; };
    expect(at('2025-08-10', '2025-08-15')).toEqual(['2025-08-15', '2025-08-16']);
    expect(at('2027-08-20', '2027-08-25')).toEqual(['2027-08-25', undefined]);
    expect(at('2027-08-25', '2027-08-26')).toEqual(['2027-08-25', undefined]);
    expect(at('2028-08-10', '2028-08-15')).toEqual(['2028-08-13', undefined]);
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
