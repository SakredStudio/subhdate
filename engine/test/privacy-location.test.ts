// Review 2026-12-12 R6 (fixed 13 Dec 2026): "Use my location" keeps the nearest listed city's own coordinates, never
// the phone's position, and reminders send coordinates no finer than 0.1° (city level, well over Play's 3 km²).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { CITIES, nearestCity, cityAtPosition, snapToListedCity, coarseCoord } from '../../app/cities.ts';

const fix = { lat: 43.66789, lon: -79.39456 }; // a GPS fix in downtown Toronto, ~1 m precision

describe('R6: location is city-level', () => {
  it('cityAtPosition = the nearest listed city with its own coordinates, not the fix', () => {
    const c = cityAtPosition(fix.lat, fix.lon, 'America/Toronto');
    const near = nearestCity(fix.lat, fix.lon);
    expect(c.name).toBe('Toronto');
    expect(c.lat).toBe(near.lat); expect(c.lon).toBe(near.lon);
    expect(c.lat).not.toBe(fix.lat); expect(c.lon).not.toBe(fix.lon);
    expect(c.tz).toBe('America/Toronto');
    expect(cityAtPosition(23.0301, 72.5802, 'Asia/Calcutta').tz).toBe('Asia/Kolkata'); // old zone name mapped
    expect(cityAtPosition(23.0301, 72.5802, '').tz).toBe(nearestCity(23.0301, 72.5802).tz); // no phone zone: the city's
  });
  it('a home city saved from a GPS fix before this fix gets its listed coordinates back; a listed city is untouched', () => {
    const toronto = CITIES.find(c => c.name === 'Toronto')!;
    const saved = { ...toronto, lat: fix.lat, lon: fix.lon, tz: 'America/Toronto' };
    const s = snapToListedCity(saved);
    expect(s.lat).toBe(toronto.lat); expect(s.lon).toBe(toronto.lon); expect(s.name).toBe('Toronto'); expect(s.tz).toBe('America/Toronto');
    expect(snapToListedCity(toronto)).toBe(toronto);
    // a city that is not in the list, or one too far from its namesake, is left alone
    const custom = { name: 'Nowhere', region: 'X', lat: 10.12345, lon: 20.12345, tz: 'UTC' };
    expect(snapToListedCity(custom)).toBe(custom);
    const far = { ...toronto, lat: toronto.lat + 2 };
    expect(snapToListedCity(far)).toBe(far);
  });
  it('coarseCoord rounds to 0.1°', () => {
    expect(coarseCoord(43.66789)).toBe(43.7);
    expect(coarseCoord(-79.39456)).toBe(-79.4);
    expect(coarseCoord(28.6139)).toBe(28.6);
  });
  it('main.ts builds the located city with cityAtPosition and never from pos.coords; push.ts sends coarse coordinates', () => {
    const main = readFileSync(new URL('../../app/main.ts', import.meta.url), 'utf8');
    expect(main).toMatch(/cityAtPosition\(pos\.coords\.latitude, pos\.coords\.longitude/);
    expect(main).not.toMatch(/lat: pos\.coords|lon: pos\.coords/);
    expect(main).toMatch(/s\.city = snapToListedCity\(/);
    const push = readFileSync(new URL('../../app/push.ts', import.meta.url), 'utf8');
    expect(push).toMatch(/lat: coarseCoord\(place\.lat\), lon: coarseCoord\(place\.lon\)/);
  });
});

// Review 2026-12-12 R1 (fixed 13 Dec 2026): reminders are live (real VAPID key and Worker URL), so the privacy pages
// must describe them as they work, and must not say the switch is hidden or that the coordinates are "not GPS".
describe('R1: the privacy pages describe the reminders that ship', () => {
  const privacy = readFileSync(new URL('../../public/privacy.html', import.meta.url), 'utf8');
  const about = readFileSync(new URL('../../app/screens/about.ts', import.meta.url), 'utf8');
  const config = readFileSync(new URL('../../app/config.ts', import.meta.url), 'utf8');
  const workerSrc = readFileSync(new URL('../../worker/src/index.ts', import.meta.url), 'utf8');
  it('the shipped config turns reminders on, and no page says the switch is hidden', () => {
    expect(config).toMatch(/VAPID_PUBLIC_KEY: string \| null = 'B[A-Za-z0-9_-]{80,}'/);
    expect(privacy).not.toMatch(/toggle is hidden|hidden until then|not GPS/i);
    expect(about).not.toMatch(/toggle is hidden|hidden until then|not GPS/i);
    expect(privacy).toMatch(/Reminders are a switch in Settings/);
  });
  it('what is sent and kept is listed, with the same 0.1° the app and the Worker use, and how to turn it off', () => {
    for (const s of ['Push subscription endpoint and keys', 'rounded to 0.1°', 'time zone', 'Language, region preset and the kinds of reminder you chose (festivals, Ekadashi, Purnima)', 'already sent', 'Delete my data', 'turn the switch off']) expect(privacy, s).toContain(s);
    expect(about).toContain('rounded to 0.1°');
    expect(workerSrc).toMatch(/Math\.round\(lat \* 10\) \/ 10, Math\.round\(lon \* 10\) \/ 10/);
    expect(privacy).toMatch(/not your position/);
  });
});
