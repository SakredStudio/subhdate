// Reminder subscriptions keep only city-level coordinates (review 2026-12-12 R6, fixed 13 Dec 2026): whatever a client
// sends (an older app version sent the GPS fix), the stored lat/lon are rounded to 0.1°.
import { describe, it, expect } from 'vitest';
import worker, { type Env } from '../src/index.ts';

const SITE = 'https://shubhdate.sakredstudio.ca';
function fakeDb() {
  const rows: any[] = [];
  const db = {
    prepare: (sql: string) => ({
      bind: (...a: any[]) => ({
        first: async () => (sql.startsWith('SELECT id FROM push_subscriptions WHERE endpoint') ? rows.find(r => r.endpoint === a[0]) ?? null : null),
        all: async () => ({ results: [] }),
        run: async () => {
          if (!sql.startsWith('INSERT INTO push_subscriptions')) throw new Error(`fakeDb: unexpected SQL: ${sql}`);
          const row = { id: a[0], endpoint: a[1], p256dh: a[2], auth: a[3], tz: a[4], lat: a[5], lon: a[6], lang: a[7], region: a[8], topics: a[9] };
          const i = rows.findIndex(r => r.endpoint === row.endpoint); if (i >= 0) rows[i] = row; else rows.push(row);
          return { meta: { changes: 1 } };
        },
      }),
    }),
  };
  return { db: db as unknown as Env['DB'], rows };
}
const env = (db: Env['DB']): Env => ({ DB: db, PACKAGE_NAME: 'com.sakredstudio.shubhdate', ALLOWED_ORIGIN: SITE } as Env);
const sub = (lat: number, lon: number) => new Request('https://api.test/v1/push/subscribe', { method: 'POST', headers: { origin: SITE, 'content-type': 'application/json' },
  body: JSON.stringify({ subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p', auth: 'a' } }, tz: 'America/Toronto', lat, lon, lang: 'en', region: 'diaspora', topics: ['festivals'] }) });

describe('POST /v1/push/subscribe stores city-level coordinates only', () => {
  it('a GPS-precise position is stored rounded to 0.1°', async () => {
    const { db, rows } = fakeDb();
    const r = await worker.fetch(sub(43.66789, -79.39456), env(db));
    expect(r.status).toBe(200);
    expect(rows).toHaveLength(1);
    expect(rows[0].lat).toBe(43.7); expect(rows[0].lon).toBe(-79.4);
  });
  it('a re-subscribe replaces the row, still rounded; bad coordinates are refused', async () => {
    const { db, rows } = fakeDb();
    await worker.fetch(sub(28.6139, 77.209), env(db));
    await worker.fetch(sub(23.0225, 72.5714), env(db));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ lat: 23, lon: 72.6 });
    expect((await worker.fetch(sub(91, 0), env(db))).status).toBe(400);
  });
});
