// Review 2026-12-12, sections B and E (fixed 15 Dec 2026):
//  R11  a merged window's printed nakshatra, tithi, choghadiya (and hora) hold for all of it;
//  R14  with no birth time the pada and the Moon degree are not shown as fact, and Guna Milan does not let one
//       sampled degree decide eka-pada or the Dhanu/Makara Vashya split;
//  L1   the muhurta search steps by calendar date, so a clock change neither repeats nor skips a day;
//  B5 item 35  Kharmas is judged from the Sun at each slot, not once at sunrise.
import { describe, it, expect } from 'vitest';
import { findMuhurta, scoreDay, loadPack, type EventId, type MuhurtaWindow } from '../muhurta.ts';
import { panchang, spanAt } from '../panchanga.ts';
import { kala, windowAt } from '../kala.ts';
import { dayFlags, flagsAt } from '../flags.ts';
import { moonSidereal, sunSidereal } from '../astro.ts';
import { janma } from '../personal.ts';
import { naam } from '../namakarana.ts';
import { computeCompatibility, gunaMilan } from '../compatibility.ts';
import { localizeMilan } from '../milan-i18n.ts';
import { localTimeUtc } from '../time.ts';

const DELHI = { lat: 28.6139, lon: 77.209, tz: 'Asia/Kolkata', name: 'New Delhi' };
const TORONTO = { lat: 43.6532, lon: -79.3832, tz: 'America/Toronto', name: 'Toronto' };

/** every minute of a window: the labels the engine printed must hold */
function labelsHold(date: string, place: typeof DELHI, w: MuhurtaWindow): string[] {
  const p = panchang(date, place); const k = kala(p);
  const chogs = [...k.choghadiya.day, ...k.choghadiya.night], horas = [...k.hora.day, ...k.hora.night];
  const bad: string[] = [];
  for (let x = w.start.getTime() + 30000; x < w.end.getTime(); x += 60000) {
    const t = new Date(x);
    const n = spanAt(p.nakshatra, t).name, ti = spanAt(p.tithi, t), c = windowAt(chogs, t)?.name, h = windowAt(horas, t)?.lord;
    if (n !== w.nakshatra) bad.push(`${date} ${t.toISOString()} nakshatra ${n} vs ${w.nakshatra}`);
    if (`${ti.paksha} ${ti.name}` !== w.tithi) bad.push(`${date} ${t.toISOString()} tithi ${ti.paksha} ${ti.name} vs ${w.tithi}`);
    if (c !== w.choghadiya) bad.push(`${date} ${t.toISOString()} choghadiya ${c} vs ${w.choghadiya}`);
    if (w.hora && h !== w.hora) bad.push(`${date} ${t.toISOString()} hora ${h} vs ${w.hora}`);
  }
  return bad;
}

describe('R11: every printed window label holds for the whole window', () => {
  it('Delhi, 1-21 Feb 2027, five events, day and night: no window changes nakshatra, tithi, choghadiya or hora inside', () => {
    let windows = 0; const bad: string[] = [];
    for (const event of ['vivaha', 'griha_pravesh', 'vahana', 'exam_interview', 'yatra'] as EventId[]) {
      const r = findMuhurta({ event, from: '2027-02-01', to: '2027-02-21', place: DELHI, maxDays: 99, windowsPerDay: 99, includeNight: true });
      for (const d of r.days) for (const w of d.windows) { windows++; bad.push(...labelsHold(d.date, DELHI, w)); }
    }
    expect(windows).toBeGreaterThan(200);
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it('touching windows with the same score are kept apart when a label or a reason changes, and only then', () => {
    const pack = loadPack('griha_pravesh');
    let sameScore = 0;
    for (const date of ['2027-02-10', '2027-02-11', '2027-03-10', '2027-05-15']) {
      const ws = scoreDay(pack, date, { event: 'griha_pravesh', from: date, to: date, place: DELHI, includeNight: true, windowsPerDay: 999 }, null).windows;
      for (let i = 1; i < ws.length; i++) {
        const a = ws[i - 1], b = ws[i];
        if (a.end.getTime() !== b.start.getTime()) continue;
        if (a.score === b.score) sameScore++;
        const same = a.score === b.score && a.nakshatra === b.nakshatra && a.tithi === b.tithi && a.choghadiya === b.choghadiya
          && a.reasons.map(r => r.code).join() === b.reasons.map(r => r.code).join();
        expect(same, `${date} ${a.start.toISOString()}`).toBe(false);
      }
    }
    // before the fix these were joined into one window with the first half-hour's labels
    expect(sameScore).toBeGreaterThan(0);
    // windowsPerDay still caps the windows of a day
    const r = findMuhurta({ event: 'vahana', from: '2027-02-01', to: '2027-02-10', place: DELHI, maxDays: 99 });
    expect(r.days.length).toBeGreaterThan(0);
    for (const d of r.days) expect(d.windows.length).toBeLessThanOrEqual(3);
  });
});

describe('L1: the search steps by calendar date across a clock change', () => {
  const dates = (from: string, to: string) => {
    const r = findMuhurta({ event: 'vahana', from, to, place: TORONTO, maxDays: 99 });
    return { all: [...r.days.map(d => d.date), ...r.rejectedDays.map(d => d.date)].sort(), evaluated: r.evaluatedDays };
  };
  it('Toronto 12-16 Mar 2027 (clocks forward on the 14th): five days, each once', () => {
    const r = dates('2027-03-12', '2027-03-16');
    expect(r.all).toEqual(['2027-03-12', '2027-03-13', '2027-03-14', '2027-03-15', '2027-03-16']);
    expect(r.evaluated).toBe(5);
  });
  it('Toronto 5-9 Nov 2027 (clocks back on the 7th): five days, each once', () => {
    const r = dates('2027-11-05', '2027-11-09');
    expect(r.all).toEqual(['2027-11-05', '2027-11-06', '2027-11-07', '2027-11-08', '2027-11-09']);
    expect(r.evaluated).toBe(5);
  });
});

describe('B5 item 35: Kharmas follows the Sun through a sankranti day', () => {
  const MEENA = 330, MAKARA = 270;
  it('15 Mar 2027 (Meena sankranti about 07:00 IST): the Kharmas flag starts at the ingress, not at sunrise', () => {
    const p = panchang('2027-03-15', DELHI);
    const f = dayFlags(p);
    const k = f.find(x => x.id === 'kharmas')!;
    expect(k.scope).toBe('window');
    expect(sunSidereal(new Date(k.window!.start.getTime() - 60000))).toBeLessThan(MEENA);
    expect(sunSidereal(new Date(k.window!.start.getTime() + 60000))).toBeGreaterThan(MEENA);
    expect(flagsAt(f, new Date(k.window!.start.getTime() - 60000)).some(x => x.id === 'kharmas')).toBe(false);
    expect(flagsAt(f, new Date(k.window!.start.getTime() + 60000)).some(x => x.id === 'kharmas')).toBe(true);
  });
  it('griha pravesh and vivaha on 15 Mar 2027: no window reaches past the Meena ingress', () => {
    for (const event of ['griha_pravesh', 'vivaha'] as EventId[]) {
      const pack = loadPack(event);
      for (const strictness of ['standard', 'relaxed'] as const) {
        const r = scoreDay(pack, '2027-03-15', { event, from: '2027-03-15', to: '2027-03-15', place: DELHI, includeNight: true, windowsPerDay: 99, strictness }, null);
        for (const w of r.windows) expect(sunSidereal(new Date(w.end.getTime() - 1000)), `${event} ${w.start.toISOString()}`).toBeLessThan(MEENA);
      }
    }
  });
  it('14 Jan 2027 (Makara sankranti in the evening, IST): Kharmas ends at the ingress, so it does not hold after it', () => {
    const p = panchang('2027-01-14', DELHI);
    const f = dayFlags(p);
    const k = f.find(x => x.id === 'kharmas')!;
    expect(k.scope).toBe('window');
    const after = new Date(k.window!.end.getTime() + 60000);
    expect(sunSidereal(after)).toBeGreaterThan(MAKARA);
    expect(flagsAt(f, after).some(x => x.id === 'kharmas')).toBe(false);
    expect(flagsAt(f, new Date(k.window!.end.getTime() - 60000)).some(x => x.id === 'kharmas')).toBe(true);
    // a whole-Kharmas day is still a day flag
    expect(dayFlags(panchang('2026-12-25', DELHI)).find(x => x.id === 'kharmas')?.scope).toBe('month');
  });
});

describe('R14: no birth time, no pada or Moon degree shown as fact', () => {
  it('unknown time on a day the Moon stays in one nakshatra (Hasta, 6 Feb 2026, Delhi): pada not known, all four padas listed', () => {
    const j = janma({ date: '2026-02-06', time: null, place: DELHI });
    expect(j.candidates.length).toBe(1);
    expect(j.primary.padaKnown).toBe(false);
    expect(j.primary.padas).toEqual([1, 2, 3, 4]);
    const [lo, hi] = j.primary.moonRange;
    expect(hi - lo).toBeGreaterThan(10);
    expect(j.primary.moonLongitude).toBeGreaterThan(lo);
    expect(j.primary.moonLongitude).toBeLessThan(hi);
  });
  it('unknown time: every candidate lists the padas it touched, and its range stays inside its nakshatra and sign', () => {
    for (const date of ['1995-01-01', '2026-10-20', '2026-03-12', '1990-05-15']) {
      for (const c of janma({ date, time: null, place: DELHI }).candidates) {
        expect(c.padaKnown).toBe(false);
        expect(c.padas).toContain(c.pada);
        const [lo, hi] = c.moonRange;
        for (const x of [lo, hi]) {
          expect(Math.floor(x / (360 / 27)) + 1).toBe(c.nakshatra);
          expect(Math.floor(x / 30) + 1).toBe(c.rashi);
        }
      }
    }
  });
  it('a known time is unchanged: one pada, known, the Moon at that moment', () => {
    const b = { date: '1990-05-15', time: '14:30', place: DELHI };
    const j = janma(b);
    const ml = moonSidereal(localTimeUtc(1990, 5, 15, 14, 30, DELHI.tz));
    expect(j.primary.moonLongitude).toBeCloseTo(ml, 9);
    expect(j.primary.padaKnown).toBe(true);
    expect(j.primary.padas).toEqual([j.primary.pada]);
    expect(j.primary.moonRange).toEqual([ml, ml]);
  });
  it('Naming: with no time the candidate says the pada is not known and lists the padas', () => {
    const r = naam({ birth: { date: '2026-02-06', time: null, place: DELHI } });
    expect(r.candidates[0].padaKnown).toBe(false);
    expect(r.candidates[0].padas).toEqual([1, 2, 3, 4]);
    const k = naam({ birth: { date: '2026-02-06', time: '09:00', place: DELHI } });
    expect(k.candidates[0].padaKnown).toBe(true);
  });

  it('Guna Milan, both times unknown, same day and place: eka-pada is left open, not decided by one sampled degree', () => {
    const b = { date: '1995-06-10', time: null, place: DELHI };
    const c = computeCompatibility(b, b);
    expect(c.bride.nakshatra).toBe(c.groom.nakshatra);
    expect(c.uncertain.map(u => u.code)).toContain('ekaPadaUnknown');
    expect(c.kootas.find(k => k.id === 'bhakoot')!.score).toBe(7);
    expect(c.kootas.find(k => k.id === 'nadi')!.score).toBe(8);
    expect(c.totalRange).toEqual([c.total - 15, c.total]);
    expect(c.noteItems.some(n => n.code === 'ekaPadaUnknown')).toBe(true);
    expect(c.noteItems.some(n => n.code === 'nadiPadaApart')).toBe(false); // that note would claim the Moons are a pada apart
    expect(c.bride.padaKnown).toBe(false);
  });
  it('Guna Milan, unknown time on a day the Moon crosses Dhanu 15° (1 Jan 1995, Delhi): Vashya shows the lower score and says so', () => {
    const c = computeCompatibility({ date: '1995-01-01', time: null, place: DELHI }, { date: '1993-04-01', time: '10:00', place: DELHI });
    const u = c.uncertain.find(x => x.code === 'vashyaUnknown')!;
    expect(u).toBeTruthy();
    expect(c.kootas.find(k => k.id === 'vashya')!.score).toBe(Math.min(u.shown, u.other));
    expect(c.totalRange[1]).toBe(c.total + (u.other - u.shown));
    expect(c.noteItems.length).toBe(c.notes.length);
  });
  it('Guna Milan with both times known: nothing open, same result as the two Moons alone', () => {
    const b = { date: '1992-08-03', time: '18:15', place: DELHI }, g = { date: '1990-05-14', time: '10:30', place: TORONTO };
    const c = computeCompatibility(b, g);
    expect(c.uncertain).toEqual([]);
    expect(c.totalRange).toEqual([c.total, c.total]);
    const m = gunaMilan(janma(b).primary.moonLongitude, janma(g).primary.moonLongitude);
    expect(c.kootas.map(k => k.score)).toEqual(m.kootas.map(k => k.score));
    expect(c.bride.padaKnown && c.groom.padaKnown).toBe(true);
  });
  it('the new notes read in Hindi and Gujarati, with their numbers filled in', () => {
    const b = { date: '1995-06-10', time: null, place: DELHI };
    for (const c of [computeCompatibility(b, b), computeCompatibility({ date: '1995-01-01', time: null, place: DELHI }, { date: '1993-04-01', time: '10:00', place: DELHI })]) {
      for (const lang of ['hi', 'gu'] as const) {
        const r = localizeMilan(c, lang);
        const i = r.noteItems.findIndex(n => n.code === 'ekaPadaUnknown' || n.code === 'vashyaUnknown');
        expect(i).toBeGreaterThanOrEqual(0);
        expect(r.notes[i]).toMatch(lang === 'hi' ? /जन्म समय/ : /જન્મ સમય/);
        for (const n of r.notes) { expect(n).not.toMatch(/[A-Za-z]{3,}/); expect(n).not.toMatch(/\{\w+\}/); }
      }
    }
  });
});
