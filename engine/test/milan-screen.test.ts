// Guna Milan screen helpers (app/screens/milan.ts) and its strings.
import { describe, it, expect } from 'vitest';
import UI from '../../i18n/ui.json';
import { parseMilanForm, toBirth, shareText } from '../../app/screens/milan.ts';
import { computeCompatibility } from '../compatibility.ts';

const TORONTO = { name: 'Toronto', lat: 43.65, lon: -79.38, tz: 'America/Toronto', region: 'Canada' };
const DELHI = { name: 'Delhi', lat: 28.61, lon: 77.21, tz: 'Asia/Kolkata' };

describe('parseMilanForm', () => {
  it('falls back to empty births in the default city on missing or broken data', () => {
    for (const raw of [null, '', 'not json', '42', '{"bride":"x"}']) {
      const f = parseMilanForm(raw, TORONTO);
      expect(f.bride).toEqual({ date: '', time: null, unk: false, city: TORONTO });
      expect(f.groom).toEqual({ date: '', time: null, unk: false, city: TORONTO });
    }
  });
  it('keeps well-formed fields and drops odd ones', () => {
    const f = parseMilanForm(JSON.stringify({
      bride: { date: '1995-03-14', time: '06:30', unk: false, city: DELHI },
      groom: { date: '<script>', time: '25:99:00', unk: 'yes', city: { name: 'X', lat: 'a' } },
    }), TORONTO);
    expect(f.bride).toEqual({ date: '1995-03-14', time: '06:30', unk: false, city: { ...DELHI, region: undefined } });
    expect(f.groom).toEqual({ date: '', time: null, unk: false, city: TORONTO });
  });
});

describe('toBirth', () => {
  it('sends no time when it is unknown or empty', () => {
    expect(toBirth({ date: '1995-03-14', time: '06:30', unk: true, city: DELHI }).time).toBeNull();
    expect(toBirth({ date: '1995-03-14', time: null, unk: false, city: DELHI }).time).toBeNull();
    expect(toBirth({ date: '1995-03-14', time: '06:30', unk: false, city: DELHI })).toEqual({ date: '1995-03-14', time: '06:30', place: { name: 'Delhi', lat: 28.61, lon: 77.21, tz: 'Asia/Kolkata' } });
  });
  it('gives the engine a birth it can score, with and without times', () => {
    const r = computeCompatibility(toBirth({ date: '1995-03-14', time: '06:30', unk: false, city: DELHI }), toBirth({ date: '1993-11-02', time: null, unk: true, city: TORONTO }));
    expect(r.total).toBeGreaterThanOrEqual(0);
    expect(r.total).toBeLessThanOrEqual(36);
    expect(r.kootas).toHaveLength(8);
    expect(r.mangal.groom).toBeNull();
  });
});

describe('strings', () => {
  const U = UI as any;
  const keys = Object.keys(U.en).filter(k => k.startsWith('milan.'));
  it('every milan string exists in en, hi, gu and hinglish, with the same placeholders', () => {
    expect(keys.length).toBeGreaterThanOrEqual(29);
    for (const band of ['excellent', 'very-good', 'middling', 'low']) expect(keys).toContain(`milan.band.${band}`);
    for (const l of ['hi', 'gu', 'hinglish']) for (const k of keys) {
      expect(U[l][k], `${l} ${k}`).toBeTruthy();
      expect((U[l][k].match(/\{\w+\}/g) ?? []).sort(), `${l} ${k}`).toEqual((U.en[k].match(/\{\w+\}/g) ?? []).sort());
    }
  });
  it('share text fills score, band and the link', () => {
    const t = (k: string, p?: Record<string, string | number>) => { let s = U.en[k]; for (const [a, b] of Object.entries(p ?? {})) s = s.replace(`{${a}}`, String(b)); return s; };
    expect(shareText(27.5, 'Very good match', t)).toBe('Our Guna Milan: 27.5/36 (Very good match). Checked free on ShubhDate: https://shubhdate.sakredstudio.ca/#/milan');
  });
});
