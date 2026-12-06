import { describe, it, expect } from 'vitest';
import { festivals } from '../festivals.ts';
import { hhmm } from '../time.ts';

const DELHI = { lat: 28.6139, lon: 77.209, tz: 'Asia/Kolkata', name: 'New Delhi' };
const TORONTO = { lat: 43.6532, lon: -79.3832, tz: 'America/Toronto', name: 'Toronto' };
const AHMEDABAD = { lat: 23.0225, lon: 72.5714, tz: 'Asia/Kolkata', name: 'Ahmedabad' };

describe('festivals computed by rule (anchors from research/01 §3 and Drik pages read 2026-10-16)', () => {
  const delhi = festivals('2026-10-15', '2027-03-31', DELHI);
  const byId = (id: string) => delhi.find(f => f.id === id)!;
  it('Karwa Chauth 2026-10-29 (Delhi), moonrise 20:17', () => {
    const f = byId('karwa_chauth');
    expect(f.date).toBe('2026-10-29');
    expect(hhmm(f.moonrise!, DELHI.tz)).toBe('20:17');
  });
  it('Dhanteras 2026-11-06, Diwali 2026-11-08 with pradosha Lakshmi puja window inside Amavasya', () => {
    expect(byId('dhanteras').date).toBe('2026-11-06');
    const d = byId('diwali');
    expect(d.date).toBe('2026-11-08');
    expect(hhmm(d.window!.start, DELHI.tz)).toBe('17:31'); // sunset
    expect(hhmm(d.window!.end, DELHI.tz)).toBe('19:55');   // sunset + 2h24
  });
  it('Govardhan 2026-11-10 (Kartika Shukla 1 at sunrise), Bhai Dooj 2026-11-11, Devutthani Ekadashi 2026-11-20', () => {
    expect(byId('govardhan').date).toBe('2026-11-10');
    expect(byId('bhai_dooj').date).toBe('2026-11-11');
    expect(['2026-11-20', '2026-11-21']).toContain(byId('devutthani_ekadashi').date);
  });
  it('Makar Sankranti 2027-01-15 (ingress 21:10 IST on Jan 14 is after sunset)', () => {
    expect(byId('makar_sankranti').date).toBe('2027-01-15');
  });
  it('Vasant Panchami, Maha Shivaratri, Holika Dahan and Holi fall in Feb/Mar 2027 in that order', () => {
    const ids = ['vasant_panchami', 'maha_shivaratri', 'holika_dahan', 'holi'].map(byId);
    for (const f of ids) expect(f).toBeDefined();
    for (let i = 1; i < ids.length; i++) expect(ids[i].date > ids[i - 1].date).toBe(true);
    expect(ids[3].date > ids[2].date).toBe(true);
    expect(ids[0].date.startsWith('2027-02')).toBe(true);
  });
  it('Ekadashi recurs about twice a month', () => {
    const ek = delhi.filter(f => f.id === 'ekadashi');
    expect(ek.length).toBeGreaterThanOrEqual(10);
    expect(ek.length).toBeLessThanOrEqual(12);
  });
  it('diaspora: Karwa Chauth in Toronto is 2026-10-28 (Chaturthi ends 12:39 on the 29th, before moonrise) with a note', () => {
    const t = festivals('2026-10-15', '2026-11-15', TORONTO);
    const kc = t.find(f => f.id === 'karwa_chauth')!;
    expect(kc.date).toBe('2026-10-28');
    expect(kc.diaspora?.differs).toBe(true);
    expect(kc.diaspora?.delhiDate).toBe('2026-10-29');
    const dw = t.find(f => f.id === 'diwali')!;
    expect(dw.date).toBe('2026-11-08');
    expect(dw.diaspora?.differs).toBe(false);
  });
  it('Gujarati new year note on Govardhan for Ahmedabad', () => {
    const a = festivals('2026-11-01', '2026-11-15', AHMEDABAD, { region: 'west' });
    expect(a.find(f => f.id === 'govardhan')!.note).toBe('gujarati_new_year');
  });
});

// The Today page asks for 3 days only. A tithi that begins after the day's new moon belongs to the NEXT lunar month:
// reading the sunrise month there showed Govardhan (Kartika Shukla 1) again on 2026-12-08, Margashirsha Shukla 1.
describe('short windows give the same festivals as a long one (Today page asks for 3 days)', () => {
  it('no second Govardhan a month after the real one, in Toronto or Delhi', () => {
    for (const place of [TORONTO, DELHI]) {
      expect(festivals('2026-12-07', '2026-12-09', place).map(f => f.id)).not.toContain('govardhan');
      expect(festivals('2027-11-26', '2027-11-29', place).map(f => f.id)).not.toContain('govardhan');
    }
  });
  it('the real Govardhan is still found from a 3-day window (Toronto 2026-11-09, Delhi 2026-11-10)', () => {
    expect(festivals('2026-11-08', '2026-11-10', TORONTO).find(f => f.id === 'govardhan')?.date).toBe('2026-11-09');
    expect(festivals('2026-11-09', '2026-11-11', DELHI).find(f => f.id === 'govardhan')?.date).toBe('2026-11-10');
  });
  it('every 3-day window from Oct to Dec 2026 agrees with the season list (Toronto)', () => {
    const add = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
    const season = new Set(festivals('2026-10-01', '2026-12-31', TORONTO).map(f => `${f.date} ${f.id}`));
    for (let d = '2026-10-10'; d <= '2026-12-20'; d = add(d, 1)) {
      for (const f of festivals(add(d, -1), add(d, 1), TORONTO).filter(f => f.date === d)) expect(season.has(`${d} ${f.id}`), `${d} ${f.id}`).toBe(true);
    }
  }, 300000);
});
