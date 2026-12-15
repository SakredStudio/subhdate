// Play purchases end to end through the Worker, with Google stubbed at `fetch` and D1 replaced by an in-memory
// stand-in (review 2026-12-12: B1(b), B3, B4, B9, B11 /health, B12 rate limits, R7).
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import worker, { purgeOld, RETENTION_DAYS, type Env } from '../src/index.ts';
import { sha256b64u } from '../src/jws.ts';
import { verifyToken } from '../../app/entitlement.ts';

const DEV = '11111111-2222-4333-8444-555555555555', DEV2 = '99999999-2222-4333-8444-555555555555';
const SITE = 'https://shubhdate.sakredstudio.ca';
const PKG = 'com.sakredstudio.shubhdate';
const now = () => Math.floor(Date.now() / 1000);
const iso = (s: number) => new Date(s * 1000).toISOString();
let ipSeq = 0;
const freshIp = () => `203.0.113.${(++ipSeq % 250) + 1}`; // each test its own address, so the per-IP limits do not leak between tests

// ---------- D1 stand-in: understands exactly the statements the routes use ----------
function fakeDb() {
  const ents: any[] = [], log: { device_id: string; at: number }[] = [], rtdn: any[] = [];
  const exec = (sql: string, a: any[]): { first?: any; all?: any[]; changes?: number } => {
    if (sql.startsWith('SELECT COUNT(*) AS c FROM claim_log')) return { first: { c: log.filter(l => l.device_id === a[0] && l.at > a[1]).length } };
    if (sql.startsWith('INSERT INTO claim_log')) { log.push({ device_id: a[0], at: a[1] }); return {}; }
    if (sql.startsWith('SELECT * FROM entitlements WHERE purchase_token_hash = ?')) return { first: ents.find(e => e.purchase_token_hash === a[0]) ?? null };
    if (sql.startsWith('SELECT * FROM entitlements WHERE device_id')) return { all: ents.filter(e => e.device_id === a[0]) };
    if (sql.startsWith('INSERT OR IGNORE INTO entitlements')) { if (ents.some(e => e.purchase_token_hash === a[4])) return { changes: 0 }; ents.push({ id: a[0], sku: a[1], source: a[2], device_id: a[3], purchase_token_hash: a[4], order_id: a[5], expires_at: a[6], created_at: a[7], revoked_at: null }); return {}; }
    if (sql.startsWith('UPDATE entitlements SET device_id = ?, expires_at = ?, revoked_at = NULL, order_id = COALESCE(?, order_id) WHERE id = ?')) { const e = ents.find(x => x.id === a[3]); Object.assign(e, { device_id: a[0], expires_at: a[1], revoked_at: null, order_id: a[2] ?? e.order_id }); return {}; }
    if (sql.startsWith('UPDATE entitlements SET device_id = ? WHERE id = ?')) { ents.find(e => e.id === a[1]).device_id = a[0]; return {}; }
    if (sql.startsWith('UPDATE entitlements SET expires_at = ?, revoked_at = ? WHERE purchase_token_hash = ?')) { ents.filter(e => e.purchase_token_hash === a[2]).forEach(e => { e.expires_at = a[0]; e.revoked_at = a[1]; }); return {}; }
    if (sql.startsWith('UPDATE entitlements SET revoked_at = ? WHERE purchase_token_hash = ? AND revoked_at IS NULL')) { ents.filter(e => e.purchase_token_hash === a[1] && !e.revoked_at).forEach(e => { e.revoked_at = a[0]; }); return {}; }
    if (sql.startsWith('UPDATE entitlements SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')) { ents.filter(e => e.id === a[1] && !e.revoked_at).forEach(e => { e.revoked_at = a[0]; }); return {}; }
    if (sql.startsWith('SELECT 1 FROM rtdn_events WHERE message_id = ?')) return { first: rtdn.some(r => r.message_id === a[0]) ? { 1: 1 } : null };
    if (sql.startsWith('INSERT OR IGNORE INTO rtdn_events')) { if (rtdn.some(r => r.message_id === a[1])) return { changes: 0 }; rtdn.push({ received_at: a[0], message_id: a[1], notification_type: a[2], purchase_token_hash: a[3], raw: a[4] }); return {}; }
    if (sql.startsWith('DELETE FROM rtdn_events WHERE received_at < ?')) { const n = rtdn.length; for (let i = rtdn.length - 1; i >= 0; i--) if (rtdn[i].received_at < a[0]) rtdn.splice(i, 1); return { changes: n - rtdn.length }; }
    if (sql.startsWith('SELECT * FROM push_subscriptions')) return { all: [] };
    if (sql.startsWith('DELETE FROM claim_log WHERE at < ?')) { const n = log.length; for (let i = log.length - 1; i >= 0; i--) if (log[i].at < a[0]) log.splice(i, 1); return { changes: n - log.length }; }
    throw new Error(`fakeDb: unexpected SQL: ${sql}`);
  };
  const stmt = (sql: string, a: any[]) => ({ first: async () => exec(sql, a).first ?? null, all: async () => ({ results: exec(sql, a).all ?? [] }), run: async () => ({ meta: { changes: exec(sql, a).changes ?? 1 } }) });
  const db = { prepare: (sql: string) => ({ ...stmt(sql, []), bind: (...a: any[]) => stmt(sql, a) }), batch: async (s: any[]) => Promise.all(s.map(x => x.run())) };
  return { db: db as unknown as Env['DB'], ents, log, rtdn };
}

// ---------- Google Play stand-in ----------
interface FakePlay {
  products: Map<string, any>; subs: Map<string, any>; calls: string[];
  /** acknowledge calls that answer 500 before one succeeds */
  ackFailures: number;
  /** GET calls that answer 503 before Google is back */
  getFailures: number;
  /** a GET can be held open until this resolves (concurrency test) */
  hold: Promise<void> | null;
}
let saJson = '';
beforeAll(async () => {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  let bin = ''; for (const b of der) bin += String.fromCharCode(b);
  const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(bin).replace(/(.{64})/g, '$1\n')}\n-----END PRIVATE KEY-----\n`;
  saJson = JSON.stringify({ client_email: 'test@example.iam.gserviceaccount.com', private_key: pem }); // a throwaway key made for this test run
});
function play(): FakePlay {
  const f: FakePlay = { products: new Map(), subs: new Map(), calls: [], ackFailures: 0, getFailures: 0, hold: null };
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: any) => {
    const method = init?.method ?? 'GET';
    if (url === 'https://oauth2.googleapis.com/token') return new Response(JSON.stringify({ access_token: 'at', expires_in: 3600 }), { status: 200 });
    const u = decodeURIComponent(url.replace('https://androidpublisher.googleapis.com/androidpublisher/v3/applications/', ''));
    f.calls.push(`${method} ${u.replace(/tokens\/[^:]+/, 'tokens/T')}`);
    if (f.hold && method === 'GET') await f.hold;
    if (method === 'GET' && f.getFailures > 0) { f.getFailures--; return new Response('{"error":{"message":"backend"}}', { status: 503 }); }
    let m = u.match(/^[^/]+\/purchases\/products\/([^/]+)\/tokens\/([^:]+)(:acknowledge|:consume)?$/);
    if (m) {
      const p = f.products.get(m[2]);
      if (!p || p.sku !== m[1]) return new Response('{"error":{"message":"not found"}}', { status: 404 });
      if (m[3] === ':acknowledge') { if (f.ackFailures > 0) { f.ackFailures--; return new Response('{}', { status: 500 }); } p.purchase.acknowledgementState = 1; return new Response(null, { status: 204 }); }
      if (m[3] === ':consume') { p.purchase.consumptionState = 1; p.purchase.acknowledgementState = 1; return new Response(null, { status: 204 }); }
      return new Response(JSON.stringify(p.purchase), { status: 200 });
    }
    m = u.match(/^[^/]+\/purchases\/subscriptionsv2\/tokens\/(.+)$/);
    if (m) { const s = f.subs.get(m[1]); return s ? new Response(JSON.stringify(s), { status: 200 }) : new Response('{"error":{"message":"not found"}}', { status: 404 }); }
    m = u.match(/^[^/]+\/purchases\/subscriptions\/([^/]+)\/tokens\/([^:]+):acknowledge$/);
    if (m) { if (f.ackFailures > 0) { f.ackFailures--; return new Response('{}', { status: 500 }); } const s = f.subs.get(m[2]); if (s) s.acknowledgementState = 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED'; return new Response(null, { status: 204 }); }
    throw new Error(`unexpected fetch ${method} ${url}`);
  }));
  return f;
}
const product = (sku: string, o: any = {}) => ({ sku, purchase: { purchaseState: 0, consumptionState: 0, acknowledgementState: 0, orderId: `GPA.${sku}`, ...o } });
const family = (expS: number, o: any = {}) => ({ subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE', acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED', latestOrderId: 'GPA.fam', lineItems: [{ productId: 'family_annual', expiryTime: iso(expS) }], ...o });
const TOK = (n: string) => `tok-${n}-${'x'.repeat(30)}`;

let privateJwk = '', publicJwk: JsonWebKey;
beforeAll(async () => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey); privateJwk = JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey));
});
afterEach(() => vi.unstubAllGlobals());
const env = (db: Env['DB'], o: Partial<Env> = {}): Env => ({ DB: db, PACKAGE_NAME: PKG, ALLOWED_ORIGIN: `${SITE},https://sakredstudio.github.io`, ENTITLEMENT_PRIVATE_KEY_JWK: privateJwk, PLAY_SERVICE_ACCOUNT: saJson, RTDN_TOKEN: 'rtdn-secret', ...o });
const post = (e: Env, path: string, body: unknown, headers: Record<string, string> = {}) => worker.fetch(new Request(`https://api.test${path}`, { method: 'POST', body: JSON.stringify(body), headers: { origin: SITE, 'content-type': 'application/json', ...headers } }), e);
const claim = (e: Env, sku: string, token: string, dev: string, ip = freshIp()) => post(e, '/v1/entitlement/claim', { purchaseToken: token, sku, dev, packageName: PKG }, { 'cf-connecting-ip': ip });
const rtdnPost = (e: Env, messageId: string, decoded: unknown) => post(e, '/v1/rtdn?token=rtdn-secret', { message: { messageId, data: btoa(JSON.stringify(decoded)) } });
const tokenOf = async (r: Response) => verifyToken(((await r.json()) as any).token, publicJwk);

describe('B4: a Play Family plan or Shagun Pro moves to a new device id after Play confirms it', () => {
  it('Family plan: the same token from a new phone moves the row instead of 409', async () => {
    const { db, ents } = fakeDb(); const e = env(db); const g = play();
    g.subs.set(TOK('f'), family(now() + 300 * 86400));
    expect((await claim(e, 'family_annual', TOK('f'), DEV)).status).toBe(200);
    const r = await claim(e, 'family_annual', TOK('f'), DEV2);
    expect(r.status).toBe(200);
    expect(await tokenOf(r)).toMatchObject({ sku: 'family_annual', dev: DEV2 });
    expect(ents).toHaveLength(1); expect(ents[0].device_id).toBe(DEV2);
    expect((await post(e, '/v1/entitlement/refresh', { dev: DEV })).status).toBe(404); // the old id no longer holds it
  });
  it('Shagun Pro: moves too, after products.get says purchased', async () => {
    const { db, ents } = fakeDb(); const e = env(db); const g = play();
    g.products.set(TOK('s'), product('shagun_pro'));
    expect((await claim(e, 'shagun_pro', TOK('s'), DEV)).status).toBe(200);
    const r = await claim(e, 'shagun_pro', TOK('s'), DEV2);
    expect(r.status).toBe(200); expect(await tokenOf(r)).toMatchObject({ shagun: true, dev: DEV2 });
    expect(ents[0].device_id).toBe(DEV2);
  });
  it('does not move a plan Play no longer reports as owned, nor a refunded Shagun Pro', async () => {
    const { db, ents } = fakeDb(); const e = env(db); const g = play();
    g.subs.set(TOK('f'), family(now() + 300 * 86400));
    await claim(e, 'family_annual', TOK('f'), DEV);
    g.subs.set(TOK('f'), family(now() - 86400, { subscriptionState: 'SUBSCRIPTION_STATE_EXPIRED' }));
    expect((await claim(e, 'family_annual', TOK('f'), DEV2)).status).toBe(402);
    g.products.set(TOK('s'), product('shagun_pro'));
    await claim(e, 'shagun_pro', TOK('s'), DEV);
    g.products.get(TOK('s')).purchase.purchaseState = 1; // cancelled / refunded
    expect((await claim(e, 'shagun_pro', TOK('s'), DEV2)).status).toBe(402);
    expect(ents.map(x => x.device_id)).toEqual([DEV, DEV]);
  });
  it('a Play outage refuses the move (502) rather than handing the plan over unverified', async () => {
    const { db, ents } = fakeDb(); const e = env(db); const g = play();
    g.products.set(TOK('s'), product('shagun_pro'));
    await claim(e, 'shagun_pro', TOK('s'), DEV);
    g.getFailures = 1;
    expect((await claim(e, 'shagun_pro', TOK('s'), DEV2)).status).toBe(502);
    expect(ents[0].device_id).toBe(DEV);
  });
  it('consumable report credits keep the old rule: 409 on another device, no Play call', async () => {
    const { db } = fakeDb(); const e = env(db); const g = play();
    g.products.set(TOK('r'), product('report_single'));
    expect((await claim(e, 'report_single', TOK('r'), DEV)).status).toBe(200);
    const before = g.calls.length;
    expect((await claim(e, 'report_single', TOK('r'), DEV2)).status).toBe(409);
    expect((await claim(e, 'report_single', TOK('r'), DEV)).status).toBe(200);
    expect(g.calls.length).toBe(before);
  });
});

describe('B9: a failed acknowledgement is retried', () => {
  it('Shagun Pro: a claim after a failed acknowledgement acknowledges again', async () => {
    const { db } = fakeDb(); const e = env(db); const g = play();
    g.products.set(TOK('s'), product('shagun_pro')); g.ackFailures = 1;
    expect((await claim(e, 'shagun_pro', TOK('s'), DEV)).status).toBe(200); // the buyer is not kept waiting
    expect(g.products.get(TOK('s')).purchase.acknowledgementState).toBe(0);
    expect((await claim(e, 'shagun_pro', TOK('s'), DEV)).status).toBe(200); // restore at the next start
    expect(g.products.get(TOK('s')).purchase.acknowledgementState).toBe(1);
    expect(g.calls.filter(c => c.endsWith(':acknowledge'))).toHaveLength(2);
  });
  it('an already acknowledged Shagun Pro is not acknowledged twice', async () => {
    const { db } = fakeDb(); const e = env(db); const g = play();
    g.products.set(TOK('s'), product('shagun_pro'));
    await claim(e, 'shagun_pro', TOK('s'), DEV); await claim(e, 'shagun_pro', TOK('s'), DEV);
    expect(g.calls.filter(c => c.endsWith(':acknowledge'))).toHaveLength(1);
  });
  it('RTDN ONE_TIME_PRODUCT_PURCHASED acknowledges a purchase the app never claimed (no row, no consume)', async () => {
    const { db, ents, rtdn } = fakeDb(); const e = env(db); const g = play();
    g.products.set(TOK('r'), product('report_single'));
    const r = await rtdnPost(e, 'm-1', { packageName: PKG, oneTimeProductNotification: { version: '1.0', notificationType: 1, purchaseToken: TOK('r'), sku: 'report_single' } });
    expect(r.status).toBe(200);
    expect(g.products.get(TOK('r')).purchase).toMatchObject({ acknowledgementState: 1, consumptionState: 0 });
    expect(ents).toHaveLength(0); expect(rtdn).toHaveLength(1);
  });
  it('RTDN PURCHASED whose acknowledgement fails answers 503 so Pub/Sub delivers it again', async () => {
    const { db, rtdn } = fakeDb(); const e = env(db); const g = play();
    g.products.set(TOK('s'), product('shagun_pro')); g.ackFailures = 1;
    const n = { oneTimeProductNotification: { notificationType: 1, purchaseToken: TOK('s'), sku: 'shagun_pro' } };
    expect((await rtdnPost(e, 'm-2', n)).status).toBe(503);
    expect(rtdn).toHaveLength(0);
    expect((await rtdnPost(e, 'm-2', n)).status).toBe(200);
    expect(g.products.get(TOK('s')).purchase.acknowledgementState).toBe(1);
  });
});

describe('B3: a Family plan renewal is not lost when Google errors once', () => {
  it('RENEWED: Google 503 -> 503 and not recorded; the redelivery is processed and extends the plan', async () => {
    const { db, ents, rtdn } = fakeDb(); const e = env(db); const g = play();
    const exp1 = now() + 2 * 86400, exp2 = now() + 367 * 86400;
    g.subs.set(TOK('f'), family(exp1));
    await claim(e, 'family_annual', TOK('f'), DEV);
    g.subs.set(TOK('f'), family(exp2));
    const n = { subscriptionNotification: { notificationType: 2, purchaseToken: TOK('f'), subscriptionId: 'family_annual' } };
    g.getFailures = 1;
    expect((await rtdnPost(e, 'm-3', n)).status).toBe(503);
    expect(rtdn).toHaveLength(0); expect(ents[0].expires_at).toBe(exp1);
    const again = await rtdnPost(e, 'm-3', n);
    expect(again.status).toBe(200); expect(await again.json()).not.toMatchObject({ duplicate: true });
    expect(ents[0].expires_at).toBe(exp2); expect(rtdn).toHaveLength(1);
    expect(await (await rtdnPost(e, 'm-3', n)).json()).toMatchObject({ duplicate: true }); // a third delivery after success is a duplicate
  });
  it('Restore repairs a plan whose row expired: claim asks Play again and un-revokes it', async () => {
    const { db, ents } = fakeDb(); const e = env(db); const g = play();
    g.subs.set(TOK('f'), family(now() + 86400));
    await claim(e, 'family_annual', TOK('f'), DEV);
    ents[0].expires_at = now() - 10; ents[0].revoked_at = now() - 5; // what refresh() does after a missed renewal
    expect((await post(e, '/v1/entitlement/refresh', { dev: DEV })).status).toBe(404);
    const exp2 = now() + 365 * 86400; g.subs.set(TOK('f'), family(exp2));
    const r = await claim(e, 'family_annual', TOK('f'), DEV);
    expect(r.status).toBe(200); expect(await tokenOf(r)).toMatchObject({ sku: 'family_annual', exp: exp2 });
    expect(ents[0]).toMatchObject({ expires_at: exp2, revoked_at: null });
  });
  it('claim also acknowledges a subscription Play still shows unacknowledged', async () => {
    const { db } = fakeDb(); const e = env(db); const g = play();
    g.subs.set(TOK('f'), family(now() + 300 * 86400, { acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING' })); g.ackFailures = 1;
    expect((await claim(e, 'family_annual', TOK('f'), DEV)).status).toBe(200); // the acknowledgement failed
    expect(g.subs.get(TOK('f')).acknowledgementState).toBe('ACKNOWLEDGEMENT_STATE_PENDING');
    await claim(e, 'family_annual', TOK('f'), DEV);
    expect(g.subs.get(TOK('f')).acknowledgementState).toBe('ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED');
  });
});

describe('R7: notifications are kept without the purchase token, and old rows are purged', () => {
  it('rtdn_events.raw holds no purchase token (refund, renewal, one-time)', async () => {
    const { db, rtdn } = fakeDb(); const e = env(db); const g = play();
    g.subs.set(TOK('f'), family(now() + 86400)); g.products.set(TOK('r'), product('report_single'));
    await rtdnPost(e, 'v-1', { voidedPurchaseNotification: { purchaseToken: TOK('v'), orderId: 'GPA.1', productType: 2 } });
    await rtdnPost(e, 'v-2', { subscriptionNotification: { notificationType: 2, purchaseToken: TOK('f'), subscriptionId: 'family_annual' } });
    await rtdnPost(e, 'v-3', { oneTimeProductNotification: { notificationType: 1, purchaseToken: TOK('r'), sku: 'report_single' } });
    expect(rtdn).toHaveLength(3);
    for (const r of rtdn) { expect(r.raw).not.toMatch(/tok-/); expect(r.purchase_token_hash).toBeTruthy(); }
    expect(rtdn[0].purchase_token_hash).toBe(await sha256b64u(TOK('v')));
    expect(JSON.parse(rtdn[0].raw)).toMatchObject({ voidedPurchaseNotification: { orderId: 'GPA.1' } }); // the rest is kept
  });
  it(`purgeOld deletes rtdn_events and claim_log rows older than ${RETENTION_DAYS} days, keeps newer ones`, async () => {
    const { db, rtdn, log } = fakeDb(); const t = 1_800_000_000, day = 86400;
    rtdn.push({ received_at: t - 91 * day, message_id: 'old' }, { received_at: t - 89 * day, message_id: 'new' });
    log.push({ device_id: DEV, at: t - 120 * day }, { device_id: DEV, at: t - 1 });
    expect(await purgeOld({ DB: db } as Env, t)).toEqual({ rtdn: 1, claims: 1 });
    expect(rtdn.map(r => r.message_id)).toEqual(['new']); expect(log).toHaveLength(1);
  });
  it('the scheduled handler runs the purge once a day', async () => {
    const { db, rtdn } = fakeDb(); rtdn.push({ received_at: 1, message_id: 'ancient' });
    const waits: Promise<unknown>[] = []; const ctx = { waitUntil: (p: Promise<unknown>) => waits.push(p), passThroughOnException() {} };
    const e = { DB: db } as Env;
    const at = (h: number) => ({ scheduledTime: Date.UTC(2027, 0, 5, h), cron: '0 * * * *' });
    await worker.scheduled(at(5) as any, e, ctx as any); await Promise.allSettled(waits);
    expect(rtdn).toHaveLength(1);
    await worker.scheduled(at(7) as any, e, ctx as any); await Promise.allSettled(waits);
    expect(rtdn).toHaveLength(0);
  });
});

describe('B1(b): each request keeps its own Origin', () => {
  it('a sibling ack held open by Google still answers with its own CORS origin while ShubhDate requests come in', async () => {
    const g = play(); let release!: () => void; g.hold = new Promise(r => { release = r; });
    g.products.set(TOK('p'), product('plata_pro'));
    const e = env(fakeDb().db);
    const PLATA = 'https://plata.sakredstudio.ca';
    const ack = worker.fetch(new Request('https://api.test/v1/play/ack', { method: 'POST', headers: { origin: PLATA, 'content-type': 'application/json' }, body: JSON.stringify({ pkg: 'com.sakredstudio.plata', sku: 'plata_pro', token: TOK('p') }) }), e);
    for (let i = 0; i < 400 && !g.calls.length; i++) await new Promise(r => setTimeout(r, 5)); // until the ack is waiting on Google
    const other = await worker.fetch(new Request('https://api.test/v1/entitlement/claim', { method: 'OPTIONS', headers: { origin: 'https://sakredstudio.github.io' } }), e);
    expect(other.headers.get('access-control-allow-origin')).toBe('https://sakredstudio.github.io');
    release();
    const r = await ack;
    expect(r.status).toBe(200);
    expect(r.headers.get('access-control-allow-origin')).toBe(PLATA);
  });
});

describe('B12: per-IP limits on /v1/play/ack and claim', () => {
  it('/v1/play/ack: 429 after the limit for one address; Google is not called past it; other addresses unaffected', async () => {
    const g = play(); const e = env(fakeDb().db); const ip = freshIp();
    const ack = (from: string) => worker.fetch(new Request('https://api.test/v1/play/ack', { method: 'POST', headers: { origin: 'https://chanda.sakredstudio.ca', 'content-type': 'application/json', 'cf-connecting-ip': from }, body: JSON.stringify({ pkg: 'com.sakredstudio.chanda', sku: 'chanda_pro', token: TOK(`junk${Math.random()}`) }) }), e);
    const statuses: number[] = []; for (let i = 0; i < 70; i++) statuses.push((await ack(ip)).status);
    const first429 = statuses.indexOf(429);
    expect(first429).toBeGreaterThanOrEqual(30); // generous: a real app retries a few times per start
    expect(statuses.slice(first429).every(s => s === 429)).toBe(true);
    expect(g.calls.filter(c => c.startsWith('GET')).length).toBe(first429);
    const blocked = await ack(ip); expect(blocked.headers.get('retry-after')).toBeTruthy(); expect(blocked.headers.get('access-control-allow-origin')).toBe('https://chanda.sakredstudio.ca');
    expect((await ack(freshIp())).status).toBe(402);
  });
  it('claim: many invented device ids from one address hit the per-IP limit before Google or D1 writes', async () => {
    const g = play(); const { db, log } = fakeDb(); const e = env(db); const ip = freshIp();
    const statuses: number[] = [];
    for (let i = 0; i < 70; i++) statuses.push((await claim(e, 'report_single', TOK(`junk${i}`), crypto.randomUUID(), ip)).status);
    const first429 = statuses.indexOf(429);
    expect(first429).toBeGreaterThanOrEqual(30);
    expect(statuses.slice(first429).every(s => s === 429)).toBe(true);
    expect(log.length).toBe(first429); expect(g.calls.length).toBe(first429);
  });
});

describe('B11: /health reports parsed readiness and the deployed commit', () => {
  const health = async (o: Partial<Env>) => (await worker.fetch(new Request('https://api.test/health'), env(fakeDb().db, o))).json() as Promise<any>;
  it('play and signing are true only for keys that parse', async () => {
    expect(await health({})).toMatchObject({ ok: true, service: 'shubhdate-api', play: true, signing: true });
    expect(await health({ PLAY_SERVICE_ACCOUNT: 'not json' })).toMatchObject({ play: false });
    expect(await health({ PLAY_SERVICE_ACCOUNT: '{"client_email":"a@b"}' })).toMatchObject({ play: false }); // no private key
    expect(await health({ ENTITLEMENT_PRIVATE_KEY_JWK: '{"kty":"EC"' })).toMatchObject({ signing: false });
  });
  it('keeps the old fields and adds the commit', async () => {
    const h = await health({ COMMIT: 'abc1234' });
    for (const k of ['ok', 'service', 'time', 'play', 'signing', 'push', 'stripe', 'stripeWebhook', 'web']) expect(h).toHaveProperty(k);
    expect(h.commit).toBe('abc1234');
    expect((await health({})).commit).toBe('unknown');
  });
  it('a claim with an unparseable Play key answers 503, not a crash', async () => {
    play(); const e = env(fakeDb().db, { PLAY_SERVICE_ACCOUNT: '{"client_email":"a@b"}' });
    expect((await claim(e, 'shagun_pro', TOK('s'), DEV)).status).toBe(503);
  });
});
