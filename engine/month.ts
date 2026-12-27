// One calendar month as a grid of days: for each day the tithi and nakshatra at sunrise, the lunar month, and
// whether it is the full-moon or new-moon day. The festival list is joined on by the caller (app/worker.ts).
import { panchang, type PanchangOptions } from './panchanga.ts';

export interface MonthDay {
  /** YYYY-MM-DD */
  date: string;
  /** Day of the month, 1 to 31. */
  day: number;
  /** 0 = Sunday … 6 = Saturday. */
  dow: number;
  /** Weekday short name as the engine names it (for the translated label). */
  varaShort: string;
  /** Tithi at sunrise: 1 to 30 (15 = Purnima, 30 = Amavasya). */
  tithiNum: number;
  tithiName: string;
  paksha: string;
  nakshatraName: string;
  /** Lunar month under the chosen month system, with its adhika flag. */
  masaName: string;
  masaAdhika: boolean;
  /** 'full' on the day Purnima holds at sunrise, 'new' on the day Amavasya does. */
  moon: 'full' | 'new' | null;
  samvat: { vikram: number; vikramGujarati: number; shaka: number };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Days in a Gregorian month (month 1 to 12). */
export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** "2027-01" plus or minus whole months, as [year, month]. */
export function shiftMonth(year: number, month: number, by: number): [number, number] {
  const d = new Date(Date.UTC(year, month - 1 + by, 1));
  return [d.getUTCFullYear(), d.getUTCMonth() + 1];
}

/** "YYYY-MM" to [year, month], or null when it is not a real month between 1900 and 2200. */
export function parseMonth(s: string | undefined | null): [number, number] | null {
  const m = /^(\d{4})-(\d{2})$/.exec(s ?? '');
  if (!m) return null;
  const y = Number(m[1]); const mo = Number(m[2]);
  return y >= 1900 && y <= 2200 && mo >= 1 && mo <= 12 ? [y, mo] : null;
}

/** Every day of one month for one place. */
export function monthGrid(year: number, month: number, place: { lat: number; lon: number; tz: string }, opts: PanchangOptions): MonthDay[] {
  const out: MonthDay[] = [];
  const n = daysInMonth(year, month);
  for (let d = 1; d <= n; d++) {
    const date = `${year}-${pad(month)}-${pad(d)}`;
    const p = panchang(date, place as any, opts);
    const t = p.tithi.find(x => x.atSunrise) ?? p.tithi[0];
    const nk = p.nakshatra[0];
    out.push({
      date, day: d, dow: new Date(Date.UTC(year, month - 1, d)).getUTCDay(), varaShort: p.vara.short,
      tithiNum: t.num, tithiName: t.name, paksha: t.paksha,
      nakshatraName: nk.name,
      masaName: p.masa.display.name, masaAdhika: !!p.masa.display.adhika,
      moon: t.num === 15 ? 'full' : t.num === 30 ? 'new' : null,
      samvat: { vikram: p.samvatsara.vikram, vikramGujarati: p.samvatsara.vikramGujarati, shaka: p.samvatsara.shaka },
    });
  }
  return out;
}

/** The grid as weeks that start on Sunday; days outside the month are null. */
export function weeksOf<T extends { dow: number }>(days: T[]): (T | null)[][] {
  const cells: (T | null)[] = [...Array(days[0]?.dow ?? 0).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  const weeks: (T | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}
