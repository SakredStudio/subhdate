// Festival reminders go out in the evening of the day before, local time (review 2026-12-12 B7, fixed 15 Dec 2026).
// Before, the cron ran every 6 hours from UTC midnight and sent at the first run of the day before: 01:00 in Toronto.
import { describe, it, expect } from 'vitest';
import { runReminders, REMINDER_LOCAL_HOUR, type Env } from '../src/index.ts';
import { festivals } from '../../engine/festivals.ts';
import fs from 'node:fs';

const TORONTO = { lat: 43.7, lon: -79.4, tz: 'America/Toronto' };
const KOLKATA = { lat: 22.6, lon: 88.4, tz: 'Asia/Kolkata' };
const day = (iso: string, n: number) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const local = (t: Date, tz: string) => ({
  date: new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(t),
  hour: Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(t)),
});
/** The UTC instant of the start of local hour `h` on local date `iso` (first match, scanning whole hours). */
function at(iso: string, h: number, tz: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  for (let t = Date.UTC(y, m - 1, d) - 86400000, i = 0; i < 72; t += 3600000, i++) {
    const l = local(new Date(t), tz); if (l.date === iso && l.hour === h) return new Date(t);
  }
  throw new Error(`no ${h}:00 on ${iso} in ${tz}`);
}
function env(place: typeof TORONTO): { env: Env; sql: string[] } {
  const sql: string[] = [];
  const row = { id: 's1', endpoint: 'https://fcm.googleapis.com/fcm/send/x', p256dh: 'p', auth: 'a', tz: place.tz, lat: place.lat, lon: place.lon, lang: 'en', region: 'diaspora', topics: 'festivals,ekadashi' };
  const db = { prepare: (q: string) => { sql.push(q); return { all: async () => ({ results: [row] }), bind: () => ({ first: async () => null, run: async () => ({}) }) }; } };
  return { env: { DB: db } as unknown as Env, sql };
}
const firstFestival = (place: typeof TORONTO) => festivals('2027-01-10', '2027-03-31', place, { region: 'diaspora' })[0].date;
// counted the way the worker does: the list for today..tomorrow, kept to tomorrow
const countOn = (place: typeof TORONTO, d: string) => festivals(day(d, -1), d, place, { region: 'diaspora' }).filter(f => f.date === d).length;

describe('reminders: evening of the day before, local time', () => {
  for (const [name, place] of [['Toronto', TORONTO], ['Kolkata', KOLKATA]] as const) {
    it(`${name}: nothing before ${REMINDER_LOCAL_HOUR}:00 the day before; due from ${REMINDER_LOCAL_HOUR}:00`, async () => {
      const fest = firstFestival(place), eve = day(fest, -1);
      for (const h of [0, 1, 4, 9, 12, REMINDER_LOCAL_HOUR - 1]) {
        const e = env(place);
        expect((await runReminders(e.env, at(eve, h, place.tz))).due, `${eve} ${h}:00`).toBe(0);
        // too early: the festival list is not even computed (only the subscription list is read)
        expect(e.sql).toEqual(['SELECT * FROM push_subscriptions']);
      }
      for (const h of [REMINDER_LOCAL_HOUR, 21, 23]) {
        expect((await runReminders(env(place).env, at(eve, h, place.tz))).due, `${eve} ${h}:00`).toBe(countOn(place, fest));
      }
      expect(countOn(place, fest)).toBeGreaterThan(0);
    });
  }
  it('the cron runs every hour', () => {
    expect(fs.readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8')).toMatch(/^crons = \["0 \* \* \* \*"\]/m);
  });
});
