// Review 2026-12-12, section E, item R12 (fixed 14 Dec 2026): the Magha / Mula first-pada penalty is judged per slot
// from the Moon itself. Before, every slot in the sunrise nakshatra kept the sunrise pada, so on a Magha or Mula day
// that starts in pada 1 the -20 stayed into pada 2-4 (and in family mode the whole day was blocked).
import { describe, it, expect } from 'vitest';
import { panchang } from '../panchanga.ts';
import { scoreDay, loadPack, type MuhurtaRequest } from '../muhurta.ts';
import { moonSidereal } from '../astro.ts';

const DELHI = { lat: 28.6139, lon: 77.209, tz: 'Asia/Kolkata', name: 'New Delhi' };
const NAK = 360 / 27, PADA = 360 / 108;
const nakPada = (d: Date) => { const l = moonSidereal(d); return { nak: Math.floor(l / NAK) + 1, pada: Math.min(4, Math.floor((l % NAK) / PADA) + 1) }; };
const firstPada = (d: Date) => { const x = nakPada(d); return (x.nak === 10 || x.nak === 19) && x.pada === 1; };

function firstPadaDays(): string[] {
  const out: string[] = [];
  for (let i = 0; i < 730; i++) {
    const date = new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10);
    const p = panchang(date, DELHI);
    const n = p.nakshatra[0];
    if ((n.num === 10 || n.num === 19) && n.pada === 1) out.push(date);
  }
  return out;
}

describe('R12: the first-pada penalty follows the Moon through the day', () => {
  const days = firstPadaDays();
  const pack = loadPack('vivaha');
  const req = (date: string, strictness: 'standard' | 'family'): MuhurtaRequest =>
    ({ event: 'vivaha', from: date, to: date, place: DELHI, strictness, windowsPerDay: 99 });

  it('finds Magha / Mula days that start in pada 1 (Delhi, 2027-28)', () => {
    expect(days.length).toBeGreaterThan(5);
  });

  it('a window wholly past pada 1 never carries the penalty; one wholly inside pada 1 always does', () => {
    let after = 0, inside = 0;
    for (const date of days) {
      for (const w of scoreDay(pack, date, req(date, 'standard')).windows) {
        const has = w.reasons.some(r => r.code === 'magha_mula_first_pada');
        const a = firstPada(new Date(w.start.getTime() + 60000)), b = firstPada(new Date(w.end.getTime() - 60000));
        if (!a && !b && nakPada(w.start).nak === nakPada(w.end).nak) { expect(has, `${date} ${w.start.toISOString()}`).toBe(false); after++; }
        if (a && b) { expect(has, `${date} ${w.start.toISOString()}`).toBe(true); inside++; }
      }
    }
    expect(after).toBeGreaterThan(0);
  });

  it('family mode no longer throws away the whole day', () => {
    const open = days.filter(date => scoreDay(pack, date, req(date, 'family')).windows.length > 0);
    expect(open.length).toBeGreaterThan(0);
  });
});
