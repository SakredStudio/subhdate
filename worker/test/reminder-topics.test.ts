// Each switch in Settings sends its own kind only, Purnima's text carries the times, and the test route (25 Dec 2026).
import { describe, it, expect, vi, afterEach } from 'vitest';
import worker, { runReminders, reminderBody, topicOf, type Env } from '../src/index.ts';
import { festivals } from '../../engine/festivals.ts';

const TORONTO = { lat: 43.7, lon: -79.4, tz: 'America/Toronto' };
const b64u = (b: ArrayBuffer | Uint8Array) => Buffer.from(b as any).toString('base64url');
async function setup(topics: string, endpoint = 'https://fcm.googleapis.com/fcm/send/x', id = 's1') {
  const pair = async () => { const k = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair; return { pub: b64u(await crypto.subtle.exportKey('raw', k.publicKey) as ArrayBuffer), prv: (await crypto.subtle.exportKey('jwk', k.privateKey) as JsonWebKey).d! }; };
  const phone = await pair(), vapid = await pair();
  const row = { id, endpoint, p256dh: phone.pub, auth: b64u(crypto.getRandomValues(new Uint8Array(16))), ...TORONTO, lang: 'en', region: 'west', topics };
  const sent: string[] = [], deleted: string[] = [];
  const db = { batch: async () => [], prepare: (q: string) => ({ all: async () => ({ results: [row] }), bind: (...a: any[]) => { if (q.startsWith('DELETE')) deleted.push(q); return { first: async () => (q.startsWith('SELECT * FROM push_subscriptions') && a[0] === endpoint ? row : null), run: async () => { if (q.includes('INTO reminders_sent')) sent.push(a[1]); return {}; } }; } }) };
  return { env: { DB: db, VAPID_PUBLIC_KEY: vapid.pub, VAPID_PRIVATE_KEY: vapid.prv, ALLOWED_ORIGIN: 'https://shubhdate.sakredstudio.ca' } as unknown as Env, sent, deleted };
}
const post = (body: unknown, ip?: string) => new Request('https://api.test/v1/push/test', { method: 'POST', headers: { origin: 'https://shubhdate.sakredstudio.ca', ...(ip ? { 'cf-connecting-ip': ip } : {}) }, body: JSON.stringify(body) });
afterEach(() => vi.unstubAllGlobals());

describe('reminder topics', () => {
  it('festival, Ekadashi and Purnima each belong to their own switch', () => {
    expect(['ekadashi', 'purnima', 'diwali', 'holika_dahan', 'devutthani_ekadashi'].map(topicOf)).toEqual(['ekadashi', 'purnima', 'festivals', 'festivals', 'festivals']);
  });
  it('Purnima on 21 March 2027 in Toronto: sent the evening before to those who chose it, not to the others', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 201 }));
    const eve = new Date('2027-03-20T22:30:00Z'); // 18:30 in Toronto
    const run = async (topics: string) => { const s = await setup(topics); await runReminders(s.env, eve); return s.sent; };
    expect(await run('purnima')).toEqual(['purnima|2027-03-21']);
    expect(await run('ekadashi')).toEqual([]);
    expect(await run('festivals,ekadashi,saved')).not.toContain('purnima|2027-03-21'); // reminders turned on before Purnima existed
  });
  it('the Purnima text has its times and the later day some families keep', () => {
    const [f] = festivals('2027-06-10', '2027-06-25', TORONTO).filter(x => x.id === 'purnima');
    expect(reminderBody(f, TORONTO.tz)).toMatch(/^Fast day tomorrow \(2027-06-17\)\. Purnima: Thu,? 17 Jun,? 19:05 to Fri,? 18 Jun,? 20:44\. Some families fast on 2027-06-18\.$/);
  });
});
describe('POST /v1/push/test', () => {
  it('sends one encrypted push to the device that asks, then stops after five', async () => {
    const urls: string[] = []; vi.stubGlobal('fetch', async (u: any) => { urls.push(String(u?.url ?? u)); return new Response(null, { status: 201 }); });
    const { env } = await setup('purnima', undefined, 'limit-me');
    const codes: number[] = []; for (let i = 0; i < 6; i++) codes.push((await worker.fetch(post({ endpoint: 'https://fcm.googleapis.com/fcm/send/x' }), env)).status);
    expect(codes).toEqual([200, 200, 200, 200, 200, 429]); expect(urls).toEqual(Array(5).fill('https://fcm.googleapis.com/fcm/send/x'));
  });
  it('refuses unknown devices and any address that is not a push service', async () => {
    const f = vi.fn(); vi.stubGlobal('fetch', f);
    const { env } = await setup('purnima', 'https://example.com/hook', 'other');
    expect((await worker.fetch(post({ endpoint: 'https://example.com/hook' }), env)).status).toBe(400);
    expect((await worker.fetch(post({ endpoint: 'https://fcm.googleapis.com.example.com/x' }), env)).status).toBe(400);
    expect((await worker.fetch(post({}), env)).status).toBe(400);
    expect((await worker.fetch(post({ endpoint: 'https://fcm.googleapis.com/fcm/send/unknown' }), env)).status).toBe(404);
    expect(f).not.toHaveBeenCalled();
  });
  it('a subscription the browser dropped is deleted', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 410 }));
    const { env, deleted } = await setup('purnima', undefined, 'gone');
    expect((await worker.fetch(post({ endpoint: 'https://fcm.googleapis.com/fcm/send/x' }), env)).status).toBe(404);
    expect(deleted).toHaveLength(2);
  });
});
