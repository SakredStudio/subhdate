// Shagun date slips (review 2026-12-12, fixed 15 Dec 2026): "today" for a new event, the next-event card and the export
// file names, and the "made on" line of the PDF, used the UTC date. In Toronto after 7 p.m. that is already tomorrow.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import { localIsoDate } from '../../app/format.ts';

const TZ0 = process.env.TZ;
afterEach(() => { if (TZ0 === undefined) delete process.env.TZ; else process.env.TZ = TZ0; });

describe('localIsoDate: the device calendar, not UTC', () => {
  it('Toronto, 9 p.m. on 14 Dec (02:00 UTC on 15 Dec) is still 14 Dec', () => {
    process.env.TZ = 'America/Toronto';
    expect(localIsoDate(new Date('2026-12-15T02:00:00Z'))).toBe('2026-12-14');
  });
  it('India, 1:30 a.m. on 15 Dec (20:00 UTC on 14 Dec) is already 15 Dec', () => {
    process.env.TZ = 'Asia/Kolkata';
    expect(localIsoDate(new Date('2026-12-14T20:00:00Z'))).toBe('2026-12-15');
  });
  it('pads month and day', () => {
    process.env.TZ = 'UTC';
    expect(localIsoDate(new Date('2027-03-05T12:00:00Z'))).toBe('2027-03-05');
  });
  it('the Shagun screen and its PDF take today from localIsoDate, never from toISOString', () => {
    for (const f of ['app/screens/shagun.ts', 'app/screens/shagun-pdf.ts']) {
      const src = fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
      expect(src, f).not.toMatch(/toISOString\(\)\.slice\(0, 10\)/);
      expect(src, f).toMatch(/localIsoDate\(\)/);
    }
  });
});
