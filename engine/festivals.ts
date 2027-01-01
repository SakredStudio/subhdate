// Festivals computed from L1 by rule (data/festivals.json), never from a date table.
// Each result carries the local date, the puja window where the tradition defines one, and a
// diaspora note when the local date differs from Delhi's.

import type { Place } from './astro.ts';
import { sunSidereal, searchIncreasingAngle } from './astro.ts';
import { panchang, amantaMonth, type PanchangDay, type Region } from './panchanga.ts';
import { kala } from './kala.ts';
import { dayFlags } from './flags.ts';
import { isoDate, addDays, parseIsoDate, localMidnightUtc } from './time.ts';
import { MASA_NAMES, RASHI_NAMES, tithiName } from './names.ts';
import F from './data/festivals.json' with { type: 'json' };

export interface FestivalDef {
  id: string; names: Record<string, string>; masa?: number; tithi?: number | number[]; rule: string; rashi?: number;
  /** the day after this festival (Holi after Holika Dahan) */
  after?: string;
  deity?: string; purnimantaName?: string; window?: string; note?: string; source: string; recurring?: boolean;
}
export interface FestivalResult {
  id: string; names: Record<string, string>; date: string; deity?: string; rule: string; source: string;
  window?: { start: Date; end: Date; label: string } | null;
  moonrise?: Date | null;
  tithiLabel?: string;
  note?: string;
  diaspora?: { delhiDate: string; differs: boolean } | null;
  bhadraNote?: { until: Date } | null;
  /** Purnima: when the tithi begins and ends */
  span?: { start: Date; end: Date };
  /** Purnima and Janmashtami: the tithi's sunrise day, when that is a later day than `date` (some families fast then;
   *  for Janmashtami it is the day many Vaishnava calendars keep) */
  sunriseDate?: string;
  /** sankranti festivals: the ingress instant */
  instant?: Date;
}

const DELHI: Place = { lat: 28.6139, lon: 77.209, tz: 'Asia/Kolkata', name: 'New Delhi' };
const DEFS = (F as any).festivals as FestivalDef[];

type Span = PanchangDay['tithi'][number];
const GHATI = 24 * 60000;
const frac = (p: PanchangDay, f: number) => new Date(p.sunrise.getTime() + f * p.dayLength);
const holds = (s: Span, t: Date | number) => { const x = +t; return x >= s.start.getTime() && x < s.end.getTime(); };
/** Milliseconds of the tithi inside [a, b). */
const overlap = (s: { start: Date; end: Date }, a: number, b: number) => Math.max(0, Math.min(b, s.end.getTime()) - Math.max(a, s.start.getTime()));

/** Every occurrence of `tithi` in `days` (consecutive panchang days). A tithi that crosses a sunrise is in two days' lists. */
function occurrences(days: PanchangDay[], tithi: number): Span[] {
  const out: Span[] = [];
  for (const p of days) for (const s of p.tithi) if (s.num === tithi && !out.some(o => Math.abs(o.start.getTime() - s.start.getTime()) < 86400000)) out.push(s);
  return out;
}

const ROHINI = 4;
const SHRAVANA = 22;
/** Of the days `on`, the one whose daylight part [a, b) (fractions of the day) the tithi covers most; the first when equal; undefined when it misses all. */
function fullest(days: PanchangDay[], on: number[], s: Span, a: number, b: number): number | undefined {
  const cover = (i: number) => overlap(s, frac(days[i], a).getTime(), frac(days[i], b).getTime());
  const best = Math.max(...on.map(cover));
  return best > 0 ? on.find(i => cover(i) > best - 60000) : undefined;
}

/**
 * The index in `days` of the day on which the tithi occurrence `s` is observed under `rule`, or -1 when `days` does not
 * hold it. The choice is made from the whole tithi, never from the search window, so a 2-day search (reminders) and a
 * 3-day search (Today) name the same day as a whole year. One case per rule:
 * engine/test/festival-dates.test.ts.
 */
function observedDay(days: PanchangDay[], s: Span, rule: string): number {
  // the days the tithi touches (at most three), and of those the ones whose sunrise it holds
  const on: number[] = [];
  days.forEach((p, i) => { if (overlap(s, p.sunrise.getTime(), p.nextSunrise.getTime()) > 0) on.push(i); });
  if (!on.length) return -1;
  const first = on[0];
  const udaya = on.filter(i => holds(s, days[i].sunrise));
  const last = udaya.length ? udaya[udaya.length - 1] : first; // the tithi's own (sunrise) day; a kshaya tithi has only the day it runs in
  // the latest sunrise day on which it runs at least to `f` of the daylight; when there is none, the day it began
  const through = (f: number) => [...udaya].reverse().find(i => s.end.getTime() >= frac(days[i], f).getTime()) ?? first;
  switch (rule) {
    case 'ekadashi': {
      // Smarta: judged at sunrise (the arunodaya test, 96 min before sunrise, is the Vaishnava one and is not used here).
      // Kshaya Ekadashi: the day it runs in. Ekadashi at two sunrises: the second. Otherwise its sunrise day, unless
      // Dwadashi then holds no sunrise: the fast would have no Dwadashi morning to end on, so it is the day before.
      if (!udaya.length) return first;
      const next = days[last + 1];
      return udaya.length === 1 && next && next.tithi[0].num !== (s.num % 30) + 1 ? last - 1 : last;
    }
    case 'nine_muhurta': // Kartika Pratipada: its sunrise day if it runs through 9 of the day's 15 muhurtas, else the day it began
      return through(0.6);
    case 'holika': // Purnima's sunrise day if it runs through 3.5 of the day's 4 prahars, else the evening before
      return through(0.875);
    case 'purvahna': // the first day it holds before midday
      return on.find(i => overlap(s, days[i].sunrise.getTime(), frac(days[i], 0.5).getTime()) > 0) ?? last;
    case 'moonrise': // the first day it holds at moonrise; when it misses both moonrises, its sunrise day
      return on.find(i => days[i].moonrise && holds(s, days[i].moonrise!)) ?? last;
    case 'purnima': // the fast: the day the moon rises in Purnima (the later one if at two moonrises); when it misses both, its sunrise day
      return [...on].reverse().find(i => days[i].moonrise && holds(s, days[i].moonrise!)) ?? last;
    case 'pradosha': { // the later evening it holds for a ghati or more; when it misses both evenings, its sunrise day
      const evening = (i: number) => { const k = kala(days[i]).pradosha; return overlap(s, k.start.getTime(), k.end.getTime()); };
      return [...on].reverse().find(i => evening(i) >= GHATI) ?? on.find(i => evening(i) > 0) ?? last;
    }
    case 'nishita': { // the night whose middle muhurta it covers most, the later one when equal; when it misses both, its sunrise day
      const night = (i: number) => { const p = days[i], mid = p.sunset.getTime() + p.nightLength / 2, half = p.nightLength / 30; return overlap(s, mid - half, mid + half); };
      const best = Math.max(...on.map(night));
      return best > 0 ? [...on].reverse().find(i => night(i) > best - 60000)! : last;
    }
    case 'janmashtami': {
      // Smarta: the nishita night, as for Maha Shivaratri. The next, sunrise day takes it when Ashtami meets Rohini there,
      // Rohini lasts to that midnight, and the first midnight had no Rohini.
      const day = observedDay(days, s, 'nishita');
      const rohini = (i: number) => { const p = days[i], mid = p.sunset.getTime() + p.nightLength / 2, half = p.nightLength / 30; return p.nakshatra.find(n => n.num === ROHINI && overlap(n, mid - half, mid + half) > 0); };
      const later = last > day ? rohini(last) : undefined;
      return later && later.start < s.end && !rohini(day) ? last : day;
    }
    case 'aparahna': { // mid-afternoon on both days: the later (para-viddha); otherwise the first afternoon it touches
      const mid = [...on].reverse().find(i => holds(s, frac(days[i], 0.7)));
      return mid ?? on.find(i => holds(s, frac(days[i], 0.6)) || holds(s, frac(days[i], 0.8))) ?? last;
    }
    case 'pratipada_sunrise': // Navratri: the first sunrise day on which it still runs for a muhurta (1/15 of the daylight), else the day it began
      return udaya.find(i => s.end.getTime() >= frac(days[i], 1 / 15).getTime()) ?? first;
    case 'three_muhurta': // Raksha Bandhan: Purnima's sunrise day if it runs for 3 of the day's 15 muhurtas, else the day before (after Bhadra)
      return through(0.2);
    case 'madhyahna': return fullest(days, on, s, 0.4, 0.6) ?? first; // Ganesh Chaturthi: the midday it covers most, the first when equal; when it misses both, the first day
    case 'vijayadashami': {
      // The afternoon it covers most, the first when equal. The later, sunrise day takes it when Shravana stands at that
      // sunrise, Dashami runs for 3 muhurtas there, and Shravana missed the first afternoon.
      const day = fullest(days, on, s, 0.6, 0.8) ?? last;
      const shravana = (i: number, a: number, b: number) => days[i].nakshatra.some(n => n.num === SHRAVANA && overlap(n, frac(days[i], a).getTime(), frac(days[i], b).getTime()) > 0);
      const later = last > day && s.end.getTime() >= frac(days[last], 0.2).getTime() && shravana(last, 0, 0.001) && !shravana(day, 0.6, 0.8);
      return later ? last : day;
    }
    default: return last;
  }
}

function windowFor(p: PanchangDay, def: FestivalDef, tithi: number | null): FestivalResult['window'] {
  const k = kala(p);
  const clip = (w: { start: Date; end: Date }, label: string) => {
    if (tithi == null) return { ...w, label };
    const s = p.tithi.find(x => x.num === tithi); if (!s) return { ...w, label };
    const start = new Date(Math.max(w.start.getTime(), s.start.getTime())); const end = new Date(Math.min(w.end.getTime(), s.end.getTime()));
    return end > start ? { start, end, label } : { ...w, label };
  };
  switch (def.window) {
    case 'pradosha': return clip(k.pradosha, 'pradosha');
    case 'pradosha_no_bhadra': return clip(k.pradosha, 'pradosha');
    case 'aparahna': return clip({ start: frac(p, 0.6), end: frac(p, 0.8) }, 'aparahna');
    case 'madhyahna': return clip({ start: frac(p, 0.4), end: frac(p, 0.6) }, 'madhyahna');
    case 'purvahna': return clip({ start: p.sunrise, end: frac(p, 0.5) }, 'purvahna');
    case 'nishita': { const mid = p.sunset.getTime() + p.nightLength / 2; const half = p.nightLength / 30; return { start: new Date(mid - half), end: new Date(mid + half), label: 'nishita' }; }
    case 'moonrise': return p.moonrise ? { start: p.moonrise, end: new Date(p.moonrise.getTime() + 60 * 60000), label: 'moonrise' } : null;
    case 'day': return { start: p.sunrise, end: p.sunset, label: 'day' };
    default: return null;
  }
}

/** Raksha Bandhan: from sunrise to the end of Pradosha, inside Purnima and after Bhadra (Vishti karana, the first half of
 *  Purnima). When Bhadra outlasts Pradosha, what is left of Purnima that night. */
function rakhiTime(p: PanchangDay, s: Span): Pick<FestivalResult, 'window' | 'bhadraNote'> {
  const until = p.karana.find(k => k.name === 'Vishti' && holds(s, (k.start.getTime() + k.end.getTime()) / 2))?.end;
  const start = Math.max(p.sunrise.getTime(), s.start.getTime(), until?.getTime() ?? 0);
  const evening = Math.min(kala(p).pradosha.end.getTime(), s.end.getTime());
  const end = evening > start ? evening : Math.min(p.nextSunrise.getTime(), s.end.getTime());
  return { window: { start: new Date(start), end: new Date(end), label: 'rakhi' }, bhadraNote: until && until.getTime() > p.sunrise.getTime() ? { until } : null };
}

/** Festivals falling between two civil dates (inclusive) at `place`. Ekadashi and Purnima recur; others appear once per lunar year. */
export function festivals(from: string, to: string, place: Place, opts: { region?: Region; withDiaspora?: boolean } = {}): FestivalResult[] {
  const out: FestivalResult[] = [];
  const region = opts.region ?? 'north';
  const { y, m, d } = parseIsoDate(from);
  const end = parseIsoDate(to);
  const endUtc = localMidnightUtc(end.y, end.m, end.d, place.tz);
  // scan days once
  const days: PanchangDay[] = [];
  for (let c = localMidnightUtc(y, m, d, place.tz), i = 0; c.getTime() <= endUtc.getTime() && i < 400; c = addDays(c, 1), i++) days.push(panchang(isoDate(c, place.tz), place, { region }));
  // Two more days on each side: a festival's day is chosen from the whole tithi and its neighbours, wherever the window cuts.
  const near = (from: string, step: number) => {
    const list: PanchangDay[] = [];
    const { y, m, d } = parseIsoDate(from);
    for (let n = 1; n <= 2; n++) try { list.push(panchang(isoDate(new Date(Date.UTC(y, m - 1, d + n * step, 12)), 'UTC'), place, { region })); } catch { break; } // no sunrise there: leave the window as it is
    return list;
  };
  const wide = [...near(days[0].date, -1).reverse(), ...days, ...near(days[days.length - 1].date, 1)];
  const months = wide.map(p => p.masa.amanta).filter((m, i, a) => !i || m.start.getTime() !== a[i - 1].start.getTime());
  for (const def of DEFS) {
    if (def.rule === 'sankranti') {
      // Sun's sidereal ingress into def.rashi within the range
      const target = (def.rashi! - 1) * 30;
      let s = wide[0].sunrise;
      for (let guard = 0; guard < 3; guard++) {
        const t = searchIncreasingAngle(sunSidereal, target, s, Math.min(400, (endUtc.getTime() - s.getTime()) / 86400000 + 2), 24);
        if (!t || t.getTime() > endUtc.getTime() + 86400000) break;
        // day assignment: ingress after sunset -> next day (punya kaal in the morning)
        let day = wide.find(p => t.getTime() >= p.sunrise.getTime() && t.getTime() < p.nextSunrise.getTime());
        if (day && t.getTime() >= day.sunset.getTime()) day = wide.find(p => p.date > day!.date) ?? day;
        if (day && day.date >= days[0].date && day.date <= days[days.length - 1].date) {
          const punyaEnd = new Date(t.getTime() + 16 * 24 * 60000);
          const win = t.getTime() >= day.sunset.getTime() || t.getTime() < day.sunrise.getTime()
            ? { start: day.sunrise, end: new Date(Math.min(day.sunset.getTime(), Math.max(punyaEnd.getTime(), day.sunrise.getTime() + 2 * 3600000))), label: 'punya_kaal' }
            : { start: t, end: new Date(Math.min(punyaEnd.getTime(), day.sunset.getTime())), label: 'punya_kaal' };
          out.push({ id: def.id, names: def.names, date: day.date, deity: def.deity, rule: def.rule, source: def.source, window: win, note: def.note, tithiLabel: `${RASHI_NAMES[def.rashi! - 1]} sankranti`, instant: t });
        }
        s = addDays(t, 300);
      }
      continue;
    }
    // Holi is the day after Holika Dahan: its day comes from that festival's tithi and rule
    const base = def.after ? DEFS.find(x => x.id === def.after)! : def;
    const tithis = Array.isArray(base.tithi) ? base.tithi : [base.tithi!];
    for (const tithi of tithis) {
      for (const s of occurrences(wide, tithi)) {
        // the lunar month the tithi itself is in, not the month at some sunrise: Pratipada can begin after a sunrise on Amavasya
        const mid = (s.start.getTime() + s.end.getTime()) / 2;
        const masa = months.find(m => mid >= m.start.getTime() && mid < m.end.getTime()) ?? amantaMonth(new Date(mid));
        if (def.masa != null && (masa.index !== def.masa || masa.adhika)) continue;
        const at = observedDay(wide, s, base.rule);
        const p = at < 0 ? undefined : wide[def.after ? at + 1 : at];
        if (!p || p.date < days[0].date || p.date > days[days.length - 1].date) continue;
        const own = def.after ? (def.tithi as number) : tithi;
        const res: FestivalResult = {
          id: def.id, names: def.names, date: p.date, deity: def.deity, rule: def.rule, source: def.source,
          window: windowFor(p, def, own), moonrise: def.rule === 'moonrise' || def.rule === 'purnima' ? p.moonrise : undefined,
          tithiLabel: `${MASA_NAMES[(def.masa ?? masa.index) - 1]} ${own > 15 ? 'Krishna' : 'Shukla'} ${tithiName(own)}`,
          note: def.note,
        };
        if (def.rule === 'purnima') {
          res.span = { start: s.start, end: s.end };
          const risen = [...wide].reverse().find(x => holds(s, x.sunrise));
          if (risen && risen.date > p.date) res.sunriseDate = risen.date;
        }
        if (def.id === 'janmashtami') {
          const risen = [...wide].reverse().find(x => holds(s, x.sunrise));
          if (risen && risen.date > p.date) res.sunriseDate = risen.date;
        }
        if (def.window === 'rakhi') Object.assign(res, rakhiTime(p, s));
        if (def.window === 'pradosha_no_bhadra' && res.window) {
          const b = dayFlags(p).find(f => f.id === 'bhadra' && f.window && f.window.start < res.window!.end && f.window.end > res.window!.start);
          if (b) { res.bhadraNote = { until: b.window!.end }; if (b.window!.end < res.window.end) res.window.start = new Date(Math.max(res.window.start.getTime(), b.window!.end.getTime())); }
        }
        out.push(res);
        if (!def.recurring) break;
      }
    }
  }
  out.sort((a, b) => a.date.localeCompare(b.date));
  if (opts.withDiaspora !== false && place.tz !== DELHI.tz) {
    const delhi = festivals(from, to, DELHI, { region, withDiaspora: false });
    for (const r of out) {
      const d0 = delhi.find(x => x.id === r.id && Math.abs(new Date(x.date).getTime() - new Date(r.date).getTime()) < 3 * 86400000);
      r.diaspora = d0 ? { delhiDate: d0.date, differs: d0.date !== r.date } : null;
    }
  }
  return out;
}

export function festivalDefs(): FestivalDef[] { return DEFS; }
