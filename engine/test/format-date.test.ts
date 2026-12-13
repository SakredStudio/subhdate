// A calendar date prints as the same day in every time zone (review 12 Dec 2026, A1: on a phone set to New Zealand
// or Fiji time every date in the app, the three paid reports included, was one day late).
import { describe, it, expect, afterAll } from 'vitest';
import { fmtIsoDate } from '../../app/format.ts';
import { dateParts } from '../../app/screens/report-shell.ts';

const saved = process.env.TZ;
afterAll(() => { if (saved === undefined) delete process.env.TZ; else process.env.TZ = saved; });

describe('calendar dates do not move with the phone\'s time zone', () => {
  // [zone, the day of month noon UTC on 15 Jan falls on there]: proves the zone really changed for the test
  for (const [zone, localDay] of [['Pacific/Auckland', '16'], ['Pacific/Fiji', '16'], ['Pacific/Kiritimati', '16'], ['America/Toronto', '15'], ['Asia/Kolkata', '15'], ['Pacific/Honolulu', '15'], ['Pacific/Pago_Pago', '15']]) {
    it(zone, () => {
      process.env.TZ = zone; // Node applies a runtime change of TZ to Date and Intl
      expect(new Intl.DateTimeFormat('en-GB', { day: 'numeric' }).format(Date.UTC(2027, 0, 15, 12))).toBe(localDay);
      expect(fmtIsoDate('2027-01-15', 'en')).toBe('Fri, 15 Jan 2027');
      expect(fmtIsoDate('2026-12-31', 'en')).toBe('Thu, 31 Dec 2026');
      expect(fmtIsoDate('2027-01-15', 'hi')).toContain('15');
      expect(fmtIsoDate('2027-01-15', 'hi')).not.toContain('16');
      expect(fmtIsoDate('2027-01-15', 'gu')).toBe(new Intl.DateTimeFormat('gu-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(Date.UTC(2027, 0, 15, 12)));
      // the report's day slides use their own formatter: same day there too
      expect(dateParts('2027-01-15', 'en')).toEqual({ dayMonth: '15 Jan', weekdayYear: 'Friday, 2027' });
    });
  }
});
