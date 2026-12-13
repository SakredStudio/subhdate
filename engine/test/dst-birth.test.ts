import { describe, it, expect } from 'vitest';
import { localTimeUtc, localMidnightUtc } from '../time.ts';
import { computeKundali, birthInstant } from '../kundali.ts';
import { janma } from '../personal.ts';
import { moonSidereal } from '../astro.ts';

// Births on a daylight-saving change day: the clock time must be read with the UTC offset in force at
// that moment, not the offset at local midnight (review 2026-12-12, Graha A6).
const TORONTO = { lat: 43.6532, lon: -79.3832, tz: 'America/Toronto', name: 'Toronto' };
const LONDON = { lat: 51.5074, lon: -0.1278, tz: 'Europe/London', name: 'London' };
const DELHI = { lat: 28.6139, lon: 77.209, tz: 'Asia/Kolkata', name: 'New Delhi' };

describe('localTimeUtc', () => {
  it('ordinary days match midnight + clock time', () => {
    expect(localTimeUtc(1990, 6, 15, 10, 30, 'Asia/Kolkata').toISOString()).toBe('1990-06-15T05:00:00.000Z');
    expect(localTimeUtc(1986, 11, 28, 11, 45, 'America/Toronto').toISOString()).toBe('1986-11-28T16:45:00.000Z');
    expect(localTimeUtc(2026, 1, 9, 0, 0, 'Europe/London').getTime()).toBe(localMidnightUtc(2026, 1, 9, 'Europe/London').getTime());
  });
  it('spring forward: Toronto 11 Mar 2018 10:00 is 14:00Z (EDT), not 15:00Z', () => {
    expect(localTimeUtc(2018, 3, 11, 10, 0, 'America/Toronto').toISOString()).toBe('2018-03-11T14:00:00.000Z');
    expect(localTimeUtc(2018, 3, 11, 1, 30, 'America/Toronto').toISOString()).toBe('2018-03-11T06:30:00.000Z'); // before the jump: EST
    expect(localTimeUtc(2018, 3, 11, 2, 30, 'America/Toronto').toISOString()).toBe('2018-03-11T07:30:00.000Z'); // skipped hour: read as EST (= 03:30 EDT)
    expect(localTimeUtc(2024, 3, 31, 10, 30, 'Europe/London').toISOString()).toBe('2024-03-31T09:30:00.000Z');
  });
  it('fall back: Toronto 3 Nov 2024 10:30 is 15:30Z (EST), not 14:30Z', () => {
    expect(localTimeUtc(2024, 11, 3, 10, 30, 'America/Toronto').toISOString()).toBe('2024-11-03T15:30:00.000Z');
    expect(localTimeUtc(2024, 11, 3, 0, 30, 'America/Toronto').toISOString()).toBe('2024-11-03T04:30:00.000Z'); // before the change: EDT
    expect(localTimeUtc(2024, 11, 3, 1, 30, 'America/Toronto').toISOString()).toBe('2024-11-03T05:30:00.000Z'); // repeated hour: first (EDT) occurrence
  });
});

describe('births on a clock-change day', () => {
  it('Toronto 11 Mar 2018 10:00: birth instant 14:00Z and Lagna Mesha', () => {
    const birth = { date: '2018-03-11', time: '10:00', place: TORONTO };
    expect(birthInstant(birth).toISOString()).toBe('2018-03-11T14:00:00.000Z');
    const k = computeKundali(birth);
    expect(k.lagna?.rashiName).toBe('Mesha');
    // janma uses the same instant
    expect(janma(birth).primary.moonLongitude).toBeCloseTo(moonSidereal(new Date('2018-03-11T14:00:00Z')), 9);
  });
  it('Toronto 3 Nov 2024 10:30 (fall back): birth instant 15:30Z, same Moon as janma', () => {
    const birth = { date: '2024-11-03', time: '10:30', place: TORONTO };
    expect(birthInstant(birth).toISOString()).toBe('2024-11-03T15:30:00.000Z');
    expect(janma(birth).primary.moonLongitude).toBeCloseTo(moonSidereal(new Date('2024-11-03T15:30:00Z')), 9);
  });
  it('London 31 Mar 2024 10:30: 09:30Z (BST)', () => {
    expect(birthInstant({ date: '2024-03-31', time: '10:30', place: LONDON }).toISOString()).toBe('2024-03-31T09:30:00.000Z');
  });
  it('unknown time: noon is read with the noon offset', () => {
    expect(birthInstant({ date: '2018-03-11', time: null, place: TORONTO }).toISOString()).toBe('2018-03-11T16:00:00.000Z');
    expect(birthInstant({ date: '2024-11-03', time: null, place: TORONTO }).toISOString()).toBe('2024-11-03T17:00:00.000Z');
    expect(birthInstant({ date: '1990-06-15', time: null, place: DELHI }).toISOString()).toBe('1990-06-15T06:30:00.000Z');
  });
});
