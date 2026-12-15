import { describe, it, expect, beforeAll } from 'vitest';
import { webcrypto } from 'node:crypto';
import { signToken, verifyToken, cacheEntitlement, loadEntitlement, isEntitled, isReportUnlocked, consumeReport, listMyReports, useStore, cacheState, clearEntitlement, OFFLINE_GRACE_SECONDS, type Entitlement } from '../../app/entitlement.ts';

const subtle = webcrypto.subtle as unknown as SubtleCrypto;
let pub: JsonWebKey, priv: JsonWebKey, otherPub: JsonWebKey;
const now = 1_800_000_000_000; // 2027-01-15
const nowS = Math.floor(now / 1000);
const mk = (over: Partial<Entitlement> = {}): Entitlement => ({ sku: 'family_annual', source: 'play', exp: nowS + 365 * 86400, iat: nowS - 60, dev: 'dev-1', ...over });

beforeAll(async () => {
  const kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  pub = await subtle.exportKey('jwk', kp.publicKey); priv = await subtle.exportKey('jwk', kp.privateKey);
  const kp2 = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  otherPub = await subtle.exportKey('jwk', kp2.publicKey);
  (globalThis as any).crypto ??= webcrypto;
  (globalThis as any).localStorage ??= { _m: new Map<string, string>(), getItem(k: string) { return this._m.get(k) ?? null; }, setItem(k: string, v: string) { this._m.set(k, String(v)); } };
  localStorage.setItem('shubhdate.deviceId', 'dev-1'); // tokens are honoured only on the device they were issued to (mk: dev-1)
});

describe('entitlement tokens (ES256)', () => {
  it('signs and verifies; rejects a wrong key, a tampered payload and a malformed token', async () => {
    const e = mk();
    const jws = await signToken(e, priv, subtle);
    expect(jws.split('.').length).toBe(3);
    expect(await verifyToken(jws, pub, subtle)).toEqual(e);
    expect(await verifyToken(jws, otherPub, subtle)).toBeNull();
    const [h, p, s] = jws.split('.');
    const tampered = Buffer.from(JSON.stringify({ ...e, sku: 'report_single', credits: 99 })).toString('base64url');
    expect(await verifyToken(`${h}.${tampered}.${s}`, pub, subtle)).toBeNull();
    expect(await verifyToken('nope', pub, subtle)).toBeNull();
    expect(await verifyToken(jws, null, subtle)).toBeNull();
  });
  it('cache honours a token for 7 days past iat offline, flags it stale after, and drops it when expired', async () => {
    const e = mk(); const jws = await signToken(e, priv, subtle);
    await cacheEntitlement(jws, e);
    const fresh = await loadEntitlement(now, pub); expect(fresh?.stale).toBe(false);
    const later = await loadEntitlement(now + (OFFLINE_GRACE_SECONDS + 3600) * 1000, pub); expect(later?.stale).toBe(true);
    expect(await isEntitled('report_single', now, pub)).toBe(true); // family plan covers reports
    expect(await isEntitled('family_annual', now, pub)).toBe(true);
    expect(await loadEntitlement(e.exp * 1000 + 1000, pub)).toBeNull();
    await clearEntitlement(); expect(await isEntitled('family_annual', now, pub)).toBe(false);
  });
  it('single report: one credit, used on the first full render; no unused credit is left afterwards', async () => {
    const e = mk({ sku: 'report_single', credits: 1 }); const jws = await signToken(e, priv, subtle);
    await cacheEntitlement(jws, e);
    expect(await isEntitled('report_single', now, pub)).toBe(true);
    expect(await isEntitled('family_annual', now, pub)).toBe(false);
    expect(await consumeReport('vivaha|delhi|2026-11-21', now, pub)).toBe(true);
    expect(await consumeReport('vivaha|delhi|2026-11-21', now, pub)).toBe(true);
    expect(await consumeReport('griha|mumbai|2027-01-01', now, pub)).toBe(false);
    // isEntitled answers "is an unused credit left?", and there is none. Whether THIS report may be shown is the
    // question isReportUnlocked answers (next block). Asking isEntitled for that is what re-locked paid reports.
    expect(await isEntitled('report_single', now, pub)).toBe(false);
    expect(await isReportUnlocked('vivaha|delhi|2026-11-21', now, pub)).toBe(true); // the same report stays unlocked
    await clearEntitlement();
  });
});

describe('the report gate is asked about one report, by its key', () => {
  const A = 'vivaha|2026-11-21|2027-01-20|28.61,77.21', B = 'griha_pravesh|2027-01-01|2027-03-01|19.08,72.88';
  it('a paid report stays unlocked on its second and every later render', async () => {
    const e = mk({ sku: 'report_single', credits: 1 }); await cacheEntitlement(await signToken(e, priv, subtle), e);
    expect(await isReportUnlocked(A, now, pub)).toBe(true);          // first render: a credit is left
    expect(await consumeReport(A, now, pub)).toBe(true);             // ...and is used
    expect(await isReportUnlocked(A, now, pub)).toBe(true);          // second render: still unlocked
    expect(await consumeReport(A, now, pub)).toBe(true);
    expect(await isReportUnlocked(A, now, pub)).toBe(true);          // third render
    expect(await isReportUnlocked(A, now + 5 * 86400_000, pub)).toBe(true); // days later, token still honoured
    await clearEntitlement();
  });
  it('a different report with no credit left is locked', async () => {
    const e = mk({ sku: 'report_single', credits: 1 }); await cacheEntitlement(await signToken(e, priv, subtle), e);
    await consumeReport(A, now, pub);
    expect(await isReportUnlocked(B, now, pub)).toBe(false);
    expect(await isReportUnlocked('', now, pub)).toBe(false);
    // a muhurta credit never opens a naming report
    expect(await isReportUnlocked('naam|2026-10-01|x|43.65,-79.38', now, pub)).toBe(false);
    await clearEntitlement();
  });
  it('naming reports are counted on their own, and stay unlocked the same way', async () => {
    const N = 'naam|2026-10-01|06:15|43.65,-79.38';
    const e = mk({ sku: 'report_single', credits: 1, naam: 1 }); await cacheEntitlement(await signToken(e, priv, subtle), e);
    await consumeReport(A, now, pub);
    expect(await isReportUnlocked(N, now, pub)).toBe(true);
    await consumeReport(N, now, pub);
    expect(await isReportUnlocked(N, now, pub)).toBe(true);
    expect(await isReportUnlocked('naam|2026-10-02|06:15|43.65,-79.38', now, pub)).toBe(false);
    expect(await isReportUnlocked(A, now, pub)).toBe(true);
    await clearEntitlement();
  });
  it('the family plan is unaffected: every report, nothing consumed, but each opened report is listed (review B10 item 45)', async () => {
    const own = new Map<string, any>(); useStore({ async get(k) { return own.get(k); }, async set(k, v) { own.set(k, v); } }); // its own list
    const e = mk(); await cacheEntitlement(await signToken(e, priv, subtle), e);
    expect(await isReportUnlocked(A, now, pub)).toBe(true);
    expect(await consumeReport(A, now, pub, { req: { event: 'vivaha' }, label: 'Wedding', city: 'Delhi' })).toBe(true);
    expect(await isReportUnlocked(A, now, pub)).toBe(true);
    expect(await isReportUnlocked(B, now, pub)).toBe(true);
    expect(await isReportUnlocked('naam|2026-10-01|x|43.65,-79.38', now, pub)).toBe(true);
    expect((await listMyReports()).map(r => r.key)).toEqual([A]); // no credit was used, but the opened report is listed
    expect(await own.get('entitlement|consumed|v1') ?? []).toEqual([]);
    await clearEntitlement(); useStore(null);
  });
  it('needs a token that is still honoured: no token, an expired one or a wrong key locks a consumed report', async () => {
    const e = mk({ sku: 'report_single', credits: 1, exp: nowS + 86400 }); await cacheEntitlement(await signToken(e, priv, subtle), e);
    await consumeReport(A, now, pub);
    expect(await isReportUnlocked(A, now, pub)).toBe(true);
    expect(await cacheState(now, pub)).toBe('fresh');
    expect(await isReportUnlocked(A, now, otherPub)).toBe(false);
    expect(await isReportUnlocked(A, (e.exp + 10) * 1000, pub)).toBe(false);
    expect(await cacheState((e.exp + 10) * 1000, pub)).toBe('expired');
    await clearEntitlement();
    expect(await isReportUnlocked(A, now, pub)).toBe(false);
    expect(await cacheState(now, pub)).toBe('none');
  });
  it('after a refund the token carries fewer credits: the report unlocked last locks again, the earlier one stays', async () => {
    const two = mk({ sku: 'report_single', credits: 2 }); await cacheEntitlement(await signToken(two, priv, subtle), two);
    await consumeReport(A, now, pub); await consumeReport(B, now, pub);
    expect(await isReportUnlocked(A, now, pub)).toBe(true); expect(await isReportUnlocked(B, now, pub)).toBe(true);
    const one = mk({ sku: 'report_single', credits: 1 }); await cacheEntitlement(await signToken(one, priv, subtle), one);
    expect(await isReportUnlocked(A, now, pub)).toBe(true);
    expect(await isReportUnlocked(B, now, pub)).toBe(false);
    await clearEntitlement();
  });
});

describe('"My reports": a used credit remembers what it paid for', () => {
  const req = { event: 'vivaha', from: '2026-11-21', to: '2027-01-20', place: { name: 'New Delhi', lat: 28.6139, lon: 77.209, tz: 'Asia/Kolkata' }, strictness: 'standard' };
  const keyOf = (q: typeof req) => `${q.event}|${q.from}|${q.to}|${q.place.lat.toFixed(2)},${q.place.lon.toFixed(2)}`; // reportKey() in app/main.ts
  const key = keyOf(req);
  it('stores the key, the full request, the event label, the city and the date, once', async () => {
    const e = mk({ sku: 'report_single', credits: 1, naam: 1 }); await cacheEntitlement(await signToken(e, priv, subtle), e);
    expect(await consumeReport(key, now, pub, { req, label: 'Wedding', city: 'New Delhi' })).toBe(true);
    expect(await consumeReport(key, now + 1000, pub, { req, label: 'Wedding', city: 'New Delhi' })).toBe(true); // second render
    const list = await listMyReports();
    expect(list).toHaveLength(1);
    expect(list[0]).toEqual({ key, kind: 'muhurta', req, label: 'Wedding', city: 'New Delhi', createdAt: new Date(now).toISOString() });
    // the stored request reproduces the paid key, so opening it again (also a month later) needs no new credit
    expect(keyOf(list[0].req)).toBe(key);
    expect(await isReportUnlocked(keyOf(list[0].req), now + 30 * 86400_000, pub)).toBe(true);
    // a naming report is listed too, newest first
    const form = { date: '2026-10-01', time: '06:15', city: { name: 'Toronto', lat: 43.6532, lon: -79.3832, tz: 'America/Toronto' }, gender: 'any' };
    expect(await consumeReport('naam|2026-10-01|06:15|43.65,-79.38', now + 2000, pub, { req: form, label: '', city: 'Toronto' })).toBe(true);
    expect((await listMyReports()).map(r => r.kind)).toEqual(['naam', 'muhurta']);
  });
  it('a report that could not use a credit is not listed; one unlocked before this update is listed when opened again', async () => {
    expect(await consumeReport('yatra|2027-02-01|2027-02-10|19.08,72.88', now, pub, { req: { event: 'yatra' }, label: 'Travel', city: 'Mumbai' })).toBe(false);
    expect((await listMyReports()).some(r => r.label === 'Travel')).toBe(false);
    await clearEntitlement();
    const e = mk({ sku: 'report_single', credits: 1 }); await cacheEntitlement(await signToken(e, priv, subtle), e);
    await consumeReport('vahana|2026-12-01|2026-12-31|23.02,72.57', now, pub); // as the old code did: no details kept
    expect((await listMyReports()).some(r => r.key.startsWith('vahana|'))).toBe(false);
    await consumeReport('vahana|2026-12-01|2026-12-31|23.02,72.57', now, pub, { req: { event: 'vahana' }, label: 'Vehicle', city: 'Ahmedabad' });
    expect((await listMyReports()).some(r => r.key.startsWith('vahana|'))).toBe(true);
    await clearEntitlement();
  });
});

describe('shagun_pro (one-time, never consumed)', () => {
  it('unlocks shagun_pro via its flag, via its own sku, and via the family plan; not via report credits', async () => {
    const e = mk({ sku: 'naam_report', naam: 1, shagun: true }); await cacheEntitlement(await signToken(e, priv, subtle), e);
    expect(await isEntitled('shagun_pro', now, pub)).toBe(true);
    expect(await isEntitled('naam_report', now, pub)).toBe(true);
    const e2 = mk({ sku: 'shagun_pro', shagun: true }); await cacheEntitlement(await signToken(e2, priv, subtle), e2);
    expect(await isEntitled('shagun_pro', now, pub)).toBe(true);
    expect(await isEntitled('report_single', now, pub)).toBe(false);
    const e3 = mk({ sku: 'report_single', credits: 3 }); await cacheEntitlement(await signToken(e3, priv, subtle), e3);
    expect(await isEntitled('shagun_pro', now, pub)).toBe(false);
    const e4 = mk(); await cacheEntitlement(await signToken(e4, priv, subtle), e4);
    expect(await isEntitled('shagun_pro', now, pub)).toBe(true);
    await clearEntitlement();
  });
});
