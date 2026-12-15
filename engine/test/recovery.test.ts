// "Paid but not unlocked" recovery, and the small hardening rules, in the parts that run without a browser:
// the Stripe session kept until its claim succeeds, the start-up refresh (and the refund lock), which Play purchases
// are still unclaimed, the price-lookup timeout, the WebView check, the time zone alias and the day roll-over.
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { webcrypto } from 'node:crypto';
import { takePaidSession, pendingPaidSession, keepPaidSession, forgetPaidSession, isFinalClaimError, webOffer, type KeyStore } from '../../app/webpay.ts';
import { refreshIfStale, hasBought, markBought, unclaimedPurchases, withTimeout, isAndroidWebView } from '../../app/billing.ts';
import { signToken, cacheEntitlement, clearEntitlement, loadEntitlement, isReportUnlocked, consumeReport, OFFLINE_GRACE_SECONDS, type Entitlement } from '../../app/entitlement.ts';
import { normTz } from '../../app/cities.ts';
import { rollToday } from '../../app/today-clock.ts';

const memStore = (): KeyStore & { m: Map<string, string> } => { const m = new Map<string, string>(); return { m, getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } }; };
const page = (search: string, hash = '#/report') => {
  const calls: string[] = [];
  return { loc: { search, hash, pathname: '/' } as Location, hist: { replaceState: (_s: unknown, _t: string, url: string) => { calls.push(url); } } as unknown as History, calls };
};
const SESSION = 'cs_live_a1B2c3D4e5F6g7H8';

describe('the paid Stripe session is kept until its claim succeeds', () => {
  it('taking it from the return link stores it in both stores, and cleans the address bar', () => {
    const ses = memStore(), loc = memStore(); const p = page(`?paid=${SESSION}`);
    expect(takePaidSession(p.loc, p.hist, [ses, loc])).toBe(SESSION);
    expect(p.calls).toEqual(['/#/report']);
    expect([...ses.m.values()]).toEqual([SESSION]);
    expect([...loc.m.values()]).toEqual([SESSION]);
    expect(pendingPaidSession([ses, loc])).toBe(SESSION);
  });
  it('survives a reload (no ?paid= any more) and a closed tab (sessionStorage gone)', () => {
    const ses = memStore(), loc = memStore();
    takePaidSession(page(`?paid=${SESSION}`).loc, page('').hist, [ses, loc]);
    const reload = page('');
    expect(takePaidSession(reload.loc, reload.hist, [ses, loc])).toBeNull(); // nothing in the URL now
    expect(pendingPaidSession([ses, loc])).toBe(SESSION);                    // but still pending
    expect(pendingPaidSession([memStore(), loc])).toBe(SESSION);             // a new tab: localStorage still has it
    expect(pendingPaidSession([ses, memStore()])).toBe(SESSION);             // localStorage blocked: the tab still has it
  });
  it('is forgotten only when told (after a successful claim), from both stores', () => {
    const ses = memStore(), loc = memStore();
    keepPaidSession(SESSION, [ses, loc]);
    forgetPaidSession([ses, loc]);
    expect(pendingPaidSession([ses, loc])).toBeNull();
    expect(ses.m.size + loc.m.size).toBe(0);
  });
  it('never stores or returns something that is not a session id; a broken store is skipped', () => {
    const ses = memStore(); const p = page('?paid=%3Cscript%3E');
    expect(takePaidSession(p.loc, p.hist, [ses])).toBeNull();
    expect(ses.m.size).toBe(0);
    keepPaidSession('not-a-session', [ses]); expect(ses.m.size).toBe(0);
    ses.m.set('shubhdate.paidSession', '<b>'); expect(pendingPaidSession([ses])).toBeNull();
    const broken: KeyStore = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
    const ok = memStore();
    expect(() => keepPaidSession(SESSION, [broken, ok])).not.toThrow();
    expect(pendingPaidSession([broken, ok])).toBe(SESSION);
    expect(() => forgetPaidSession([broken, ok])).not.toThrow();
  });
  it('with no browser storage at all (Node) the defaults do not throw', () => {
    const p = page(`?paid=${SESSION}`);
    expect(takePaidSession(p.loc, p.hist, [])).toBe(SESSION);
    expect(pendingPaidSession([])).toBeNull();
  });
  it('a claim is retried after offline, pending, a server error or the rate limit; dropped when the answer is final', () => {
    for (const keep of ['offline', 'pending', 'stripe_error', 'http_500', 'http_503', 'too_many_claims', 'bad_token', 'web_checkout_not_configured']) expect(isFinalClaimError(keep), keep).toBe(false);
    for (const drop of ['not_purchased', 'bad_request', 'claimed_by_other_device']) expect(isFinalClaimError(drop), drop).toBe(true);
    expect(isFinalClaimError(undefined)).toBe(false);
  });
});

describe('the website offer', () => {
  it('a failed lookup says so and is asked again; a real answer is kept', async () => {
    let calls = 0;
    const down = (async () => { calls++; throw new Error('network'); }) as unknown as typeof fetch;
    expect(await webOffer(down)).toMatchObject({ enabled: false, failed: true });
    const err500 = (async () => { calls++; return new Response('{}', { status: 500 }); }) as unknown as typeof fetch;
    expect(await webOffer(err500)).toMatchObject({ enabled: false, failed: true });
    const up = (async () => { calls++; return new Response(JSON.stringify({ enabled: true, prices: { report_single: 'CA$9' } }), { status: 200 }); }) as unknown as typeof fetch;
    expect(await webOffer(up)).toEqual({ enabled: true, prices: { report_single: 'CA$9' } });
    expect(await webOffer(down)).toEqual({ enabled: true, prices: { report_single: 'CA$9' } }); // kept: not asked again
    expect(calls).toBe(3);
  });
});

describe('start-up refresh (refreshIfStale)', () => {
  const subtle = webcrypto.subtle as unknown as SubtleCrypto;
  let pub: JsonWebKey, priv: JsonWebKey;
  const now = 1_800_000_000_000, nowS = Math.floor(now / 1000);
  const URL_ = 'https://worker.test';
  const mk = (over: Partial<Entitlement> = {}): Entitlement => ({ sku: 'report_single', source: 'stripe', exp: 4102444800, iat: nowS - 60, dev: 'dev-1', credits: 1, ...over });
  const worker = (status: number, body: unknown) => { const seen: any[] = []; const fn = (async (url: string, init: any) => { seen.push({ url, body: JSON.parse(init.body) }); return new Response(JSON.stringify(body), { status }); }) as unknown as typeof fetch; return { fn, seen }; };
  const opts = (fetchFn: typeof fetch, over: object = {}) => ({ fetchFn, now, jwk: pub, workerUrl: URL_, online: true, ...over });

  beforeAll(async () => {
    const kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    pub = await subtle.exportKey('jwk', kp.publicKey); priv = await subtle.exportKey('jwk', kp.privateKey);
    const ls = memStore();
    ls.setItem('shubhdate.deviceId', 'dev-1'); // the device the test tokens (mk: dev-1) were issued to
    Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true, writable: true });
  });
  beforeEach(async () => { await clearEntitlement(); markBought(false); });

  it('does nothing for a visitor who never bought (no token, no flag): the Worker is not called', async () => {
    const w = worker(404, { error: 'none' });
    expect(await refreshIfStale(opts(w.fn))).toBe('skipped');
    expect(w.seen).toHaveLength(0);
  });
  it('does nothing while a fresh token is cached and no flag is set; nothing offline', async () => {
    const e = mk(); await cacheEntitlement(await signToken(e, priv, subtle), e);
    const w = worker(200, {});
    expect(await refreshIfStale(opts(w.fn))).toBe('skipped');
    markBought();
    expect(await refreshIfStale(opts(w.fn, { online: false }))).toBe('skipped');
    expect(w.seen).toHaveLength(0);
  });
  it('the "has bought" flag alone is a reason to ask: a purchase paid for but never unlocked here is picked up', async () => {
    markBought(); // set when Stripe sent the buyer back; the claim never got through, the webhook granted it
    const fresh = mk({ iat: nowS });
    const w = worker(200, { token: await signToken(fresh, priv, subtle) });
    expect(await refreshIfStale(opts(w.fn))).toBe('refreshed');
    expect(w.seen[0].url).toBe(`${URL_}/v1/entitlement/refresh`);
    expect(typeof w.seen[0].body.dev).toBe('string');
    expect((await loadEntitlement(now, pub))?.entitlement.credits).toBe(1);
    expect(await isReportUnlocked('vivaha|a|b|1.00,2.00', now, pub)).toBe(true);
  });
  it('a stale token is refreshed', async () => {
    const old = mk({ iat: nowS - OFFLINE_GRACE_SECONDS - 3600 }); await cacheEntitlement(await signToken(old, priv, subtle), old);
    const w = worker(200, { token: await signToken(mk({ iat: nowS, credits: 2 }), priv, subtle) });
    expect(await refreshIfStale(opts(w.fn))).toBe('refreshed');
    expect((await loadEntitlement(now, pub))?.entitlement.credits).toBe(2);
    expect(hasBought()).toBe(true);
  });
  it('an EXPIRED cached token is refreshed too (before, the refresh returned early without a valid token)', async () => {
    const dead = mk({ sku: 'family_annual', exp: nowS - 10, credits: undefined }); await cacheEntitlement(await signToken(dead, priv, subtle), dead);
    expect(await loadEntitlement(now, pub)).toBeNull();
    const renewed = mk({ sku: 'family_annual', exp: nowS + 365 * 86400, iat: nowS, credits: undefined });
    const w = worker(200, { token: await signToken(renewed, priv, subtle) });
    expect(await refreshIfStale(opts(w.fn))).toBe('refreshed');
    expect((await loadEntitlement(now, pub))?.entitlement.sku).toBe('family_annual');
  });
  it('404 from the Worker (refunded / revoked) clears the cached entitlement: the report locks again', async () => {
    const e = mk(); await cacheEntitlement(await signToken(e, priv, subtle), e);
    await consumeReport('vivaha|a|b|1.00,2.00', now, pub);
    expect(await isReportUnlocked('vivaha|a|b|1.00,2.00', now, pub)).toBe(true);
    markBought();
    expect(await refreshIfStale(opts(worker(404, { error: 'none' }).fn))).toBe('cleared');
    expect(await loadEntitlement(now, pub)).toBeNull();
    expect(await isReportUnlocked('vivaha|a|b|1.00,2.00', now, pub)).toBe(false);
    expect(hasBought()).toBe(false); // nothing left to ask about: the next start does not call the Worker
    const w = worker(404, { error: 'none' });
    expect(await refreshIfStale(opts(w.fn))).toBe('skipped'); expect(w.seen).toHaveLength(0);
  });
  it('an explicit "revoked" answer clears as well', async () => {
    const e = mk(); await cacheEntitlement(await signToken(e, priv, subtle), e); markBought();
    expect(await refreshIfStale(opts(worker(410, { error: 'revoked' }).fn))).toBe('cleared');
    expect(await loadEntitlement(now, pub)).toBeNull();
  });
  it('a server error, a bad token or no network keeps the cached entitlement', async () => {
    const e = mk(); await cacheEntitlement(await signToken(e, priv, subtle), e); markBought();
    expect(await refreshIfStale(opts(worker(500, { error: 'boom' }).fn))).toBe('failed');
    expect(await refreshIfStale(opts(worker(429, { error: 'too_many_claims' }).fn))).toBe('failed');
    expect(await refreshIfStale(opts(worker(200, { token: 'not.a.token' }).fn))).toBe('failed');
    const down = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    expect(await refreshIfStale(opts(down))).toBe('failed');
    expect((await loadEntitlement(now, pub))?.entitlement.credits).toBe(1);
    expect(hasBought()).toBe(true);
  });
  it('force asks even with a fresh token and no flag ("Restore purchases")', async () => {
    const e = mk(); await cacheEntitlement(await signToken(e, priv, subtle), e);
    const w = worker(200, { token: await signToken(mk({ iat: nowS, credits: 3 }), priv, subtle) });
    expect(await refreshIfStale(opts(w.fn, { force: true }))).toBe('refreshed');
    expect((await loadEntitlement(now, pub))?.entitlement.credits).toBe(3);
  });
  it('an answer that arrives after a purchase was claimed does not clear or overwrite the new token', async () => {
    markBought();
    const bought = mk({ credits: 1, iat: nowS });
    // the claim finishes while the refresh request is in flight
    const slow404 = (async () => { await cacheEntitlement(await signToken(bought, priv, subtle), bought); return new Response('{"error":"none"}', { status: 404 }); }) as unknown as typeof fetch;
    expect(await refreshIfStale(opts(slow404))).toBe('skipped');
    expect((await loadEntitlement(now, pub))?.entitlement.credits).toBe(1);
    await clearEntitlement();
    const olderAnswer = await signToken(mk({ credits: 1, iat: nowS }), priv, subtle);
    const two = mk({ credits: 2, iat: nowS });
    const slow200 = (async () => { await cacheEntitlement(await signToken(two, priv, subtle), two); return new Response(JSON.stringify({ token: olderAnswer }), { status: 200 }); }) as unknown as typeof fetch;
    expect(await refreshIfStale(opts(slow200))).toBe('skipped');
    expect((await loadEntitlement(now, pub))?.entitlement.credits).toBe(2);
  });
});

describe('Play purchases not yet unlocked on this device', () => {
  const P = (itemId: string) => ({ itemId, purchaseToken: `tok-${itemId}` });
  const ent = (over: Partial<Entitlement>): Entitlement => ({ sku: 'report_single', source: 'play', exp: 4102444800, iat: 1, dev: 'd', ...over });
  it('with no cached entitlement everything Play holds is claimed', () => {
    expect(unclaimedPurchases([P('family_annual'), P('report_single'), P('something_else')], null).map(p => p.itemId)).toEqual(['family_annual', 'report_single']);
  });
  it('a one-time report still held by Play was paid but never claimed (the Worker consumes it on claim)', () => {
    expect(unclaimedPurchases([P('report_single')], ent({ credits: 1 })).map(p => p.itemId)).toEqual(['report_single']);
    expect(unclaimedPurchases([P('naam_report')], ent({ sku: 'family_annual' })).map(p => p.itemId)).toEqual(['naam_report']);
  });
  it('an active plan already in the cache is not claimed again on every start', () => {
    expect(unclaimedPurchases([P('family_annual')], ent({ sku: 'family_annual' }))).toEqual([]);
    expect(unclaimedPurchases([P('shagun_pro')], ent({ sku: 'shagun_pro', shagun: true }))).toEqual([]);
    expect(unclaimedPurchases([P('shagun_pro')], ent({ credits: 1, shagun: true }))).toEqual([]);
  });
  it('a plan Play holds but the cache lacks is claimed', () => {
    expect(unclaimedPurchases([P('family_annual')], ent({ credits: 1 })).map(p => p.itemId)).toEqual(['family_annual']);
    expect(unclaimedPurchases([P('shagun_pro')], ent({ credits: 1 })).map(p => p.itemId)).toEqual(['shagun_pro']);
  });
});

describe('small rules', () => {
  it('withTimeout: a lookup that never answers is given up on; a quick one passes through', async () => {
    await expect(withTimeout(new Promise(() => { /* never */ }), 20)).rejects.toThrow('timeout');
    await expect(withTimeout(Promise.resolve(7), 20)).resolves.toBe(7);
    await expect(withTimeout(Promise.reject(new Error('boom')), 20)).rejects.toThrow('boom');
  });
  it('an Android WebView user agent counts as "inside the Play app"; Chrome, a TWA and iOS do not', () => {
    expect(isAndroidWebView('Mozilla/5.0 (Linux; Android 15; XQ-DC54 Build/68.2.A.2.1; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36')).toBe(true);
    expect(isAndroidWebView('Mozilla/5.0 (Linux; Android 15; XQ-DC54) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36')).toBe(false);
    expect(isAndroidWebView('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148')).toBe(false);
    expect(isAndroidWebView('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36')).toBe(false);
    expect(isAndroidWebView('')).toBe(false); expect(isAndroidWebView(undefined)).toBe(false);
    // A social app's in-app browser is the website, not the Play app: buying on the website stays open there.
    expect(isAndroidWebView('Mozilla/5.0 (Linux; Android 15; Pixel 8 Build/AP3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Instagram 359.0.0.59.89 Android')).toBe(false);
    expect(isAndroidWebView('Mozilla/5.0 (Linux; Android 14; SM-A546E Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/489.0.0.66.81;]')).toBe(false);
  });
  it("India's old zone name reads as Asia/Kolkata; other zones are left alone", () => {
    expect(normTz('Asia/Calcutta')).toBe('Asia/Kolkata');
    expect(normTz('Asia/Kolkata')).toBe('Asia/Kolkata');
    expect(normTz('America/Toronto')).toBe('America/Toronto');
    expect(normTz(undefined)).toBe('');
  });
  it('"Today" moves to the new calendar day, unless the user paged to another date', () => {
    // left open overnight on today's page
    expect(rollToday({ shown: '2026-11-29', today: '2026-11-29' }, '2026-11-30')).toEqual({ shown: '2026-11-30', today: '2026-11-30', changed: true });
    // same day: nothing to do
    expect(rollToday({ shown: '2026-11-29', today: '2026-11-29' }, '2026-11-29')).toEqual({ shown: '2026-11-29', today: '2026-11-29', changed: false });
    // the user was looking at next week: the page stays, but "today" is remembered correctly
    expect(rollToday({ shown: '2026-12-05', today: '2026-11-29' }, '2026-11-30')).toEqual({ shown: '2026-12-05', today: '2026-11-30', changed: false });
    // ...even if the date they paged to happens to be the new today (they chose it; nothing changes on screen)
    expect(rollToday({ shown: '2026-11-30', today: '2026-11-29' }, '2026-11-30')).toEqual({ shown: '2026-11-30', today: '2026-11-30', changed: false });
    // a city change that moves the date back (Toronto after Delhi) follows too
    expect(rollToday({ shown: '2026-11-30', today: '2026-11-30' }, '2026-11-29').shown).toBe('2026-11-29');
  });
});
