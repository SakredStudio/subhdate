// Review 12 Dec 2026 (REVIEW-2026-12-12.md), app items fixed on 15 Dec: B1(a), B2, B5 (3, 22, 23), B8, B10 + C6.
// Each block fails on the code before the fix.
import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import { webcrypto } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { recipLinkHtml } from '../../app/screens/shagun.ts';
import { playAppDetector, playAppMarked, isOwnAppReferrer, hasStartMarker, TWA_FLAG, type PlayEnv, type BillingState } from '../../app/play-detect.ts';
import { isAndroidWebView } from '../../app/billing.ts';
import { searchMatchesSettings, searchedPlace } from '../../app/muhurta-search.ts';
import { signToken, cacheEntitlement, clearEntitlement, loadEntitlement, isReportUnlocked, reportAccess, consumeReport, creditsRemaining, listMyReports, useStore, pruneConsumed, OFFLINE_GRACE_SECONDS, type Entitlement } from '../../app/entitlement.ts';
import { dayKey } from '../../app/engine-client.ts';
import { loadNames, saveNames } from '../../app/screens/report.ts';
import { buildReport } from '../report.ts';

const memStore = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, String(v)); }, removeItem: (k: string) => { m.delete(k); }, clear: () => m.clear() }; };
const ESC = (s: any) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const T = (k: string, p?: Record<string, string | number>) => { let s = k === 'shagun.recipCta' ? 'What to give back at {title}' : k; if (p) for (const [a, v] of Object.entries(p)) s = s.replace(`{${a}}`, String(v)); return s; };

describe('B1(a): an imported Shagun event title cannot inject HTML', () => {
  it('the "What to give back at …" link escapes the title', () => {
    const html = recipLinkHtml({ t: T, esc: ESC }, { id: 'e1', title: '<img src=x onerror="window.__pwn=1">' }, true);
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=&quot;window.__pwn=1&quot;&gt;');
    expect(recipLinkHtml({ t: T, esc: ESC }, undefined, true)).toContain('#/shagun/recip/');
    expect(recipLinkHtml({ t: T, esc: ESC }, undefined, false)).toBe('');
  });
});

describe('B2: Play-app detection', () => {
  const CHROME = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
  const env = (o: Partial<PlayEnv> & { bill?: BillingState[] } = {}): { e: PlayEnv; calls: () => number } => {
    const bills = o.bill ?? ['no']; let n = 0;
    return { e: { referrer: '', search: '', ua: CHROME, local: memStore(), isWebView: isAndroidWebView, billing: async () => bills[Math.min(n++, bills.length - 1)], ...o }, calls: () => n };
  };
  it('a link opened from WhatsApp, Gmail or the Google app is the website (it may buy there)', async () => {
    for (const ref of ['android-app://com.whatsapp/', 'android-app://com.google.android.gm/', 'android-app://com.google.android.googlequicksearchbox/', 'android-app://com.sakredstudio.shubhdate.evil/']) {
      const { e } = env({ referrer: ref });
      expect(await playAppDetector(() => e)(), ref).toBe('no');
      expect(e.local!.getItem(TWA_FLAG)).toBeNull();
    }
  });
  it("the app's own referrer, or the start URL marker ?src=twa, is the Play app, and it is kept for later loads", async () => {
    expect(isOwnAppReferrer('android-app://com.sakredstudio.shubhdate')).toBe(true);
    expect(isOwnAppReferrer('android-app://com.sakredstudio.shubhdate/')).toBe(true);
    expect(hasStartMarker('?src=twa')).toBe(true); expect(hasStartMarker('?lang=hi&src=twa')).toBe(true); expect(hasStartMarker('?src=web')).toBe(false);
    for (const o of [{ referrer: 'android-app://com.sakredstudio.shubhdate/' }, { search: '?src=twa' }]) {
      const { e, calls } = env(o);
      expect(await playAppDetector(() => e)()).toBe('yes');
      expect(calls()).toBe(0); // Google Play is not even asked
      // a reload, a notification launch: no referrer, no marker, but the kept flag
      const later = env({ local: e.local });
      expect(await playAppDetector(() => later.e)()).toBe('yes');
    }
  });
  it('after "Delete my data" with a slow billing bridge: never cached as "not the Play app"', async () => {
    const { e, calls } = env({ bill: ['unknown', 'unknown', 'yes'] });
    const state = playAppDetector(() => e);
    expect(await state()).toBe('unknown'); // the caller sells nothing on 'unknown'
    expect(await state()).toBe('unknown');
    expect(await state()).toBe('yes');      // asked again each time, until it answers
    expect(calls()).toBe(3);
    const web = env({ bill: ['unknown', 'no'] }); const s2 = playAppDetector(() => web.e);
    expect(await s2()).toBe('unknown'); expect(await s2()).toBe('no'); expect(await s2()).toBe('no'); expect(web.calls()).toBe(2);
  });
  it('an Android WebView still counts; a social app in-app browser does not', () => {
    expect(playAppMarked(env({ ua: 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36' }).e)).toBe(true);
    expect(playAppMarked(env({ ua: 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36 Instagram 300.0' }).e)).toBe(false);
  });
  it('main.ts no longer accepts any android-app:// referrer, and the wipe writes the Play-app flag back', () => {
    const main = readFileSync(join(__dirname, '../../app/main.ts'), 'utf8');
    expect(main).not.toMatch(/startsWith\('android-app:\/\/'\)/);
    expect(main).toMatch(/localStorage\.setItem\(TWA_FLAG, '1'\)/);
  });
});

describe('B5 item 3: results belong to the city that was searched', () => {
  const TORONTO = { name: 'Toronto', lat: 43.6532, lon: -79.3832, tz: 'America/Toronto' };
  const DELHI = { name: 'New Delhi', lat: 28.6139, lon: 77.209, tz: 'Asia/Kolkata' };
  const req = { place: TORONTO, region: 'diaspora', sunrise: 'limb' };
  it('a city, tradition or sunrise change makes the kept results stale', () => {
    expect(searchMatchesSettings(req, { city: TORONTO, region: 'diaspora', sunrise: 'limb' })).toBe(true);
    expect(searchMatchesSettings(req, { city: DELHI, region: 'diaspora', sunrise: 'limb' })).toBe(false);
    expect(searchMatchesSettings(req, { city: TORONTO, region: 'north', sunrise: 'limb' })).toBe(false);
    expect(searchMatchesSettings(req, { city: TORONTO, region: 'diaspora', sunrise: 'center' })).toBe(false);
    expect(searchMatchesSettings(null, { city: TORONTO, region: 'diaspora', sunrise: 'limb' })).toBe(false);
  });
  it('Save and Share label a result with the searched city, not the current home city', () => {
    expect(searchedPlace(req)).toEqual(TORONTO);
    const main = readFileSync(join(__dirname, '../../app/main.ts'), 'utf8');
    const result = main.slice(main.indexOf('async function renderResult('), main.indexOf('function downloadIcs('));
    expect(result).not.toMatch(/place: place\(\)/);
    expect(result).not.toMatch(/city: S\.city\.name/);
  });
});

describe('B5 item 23: the Muhurta report follows the user\'s month system', () => {
  const TORONTO = { name: 'Toronto', lat: 43.6532, lon: -79.3832, tz: 'America/Toronto' };
  const base = { event: 'vivaha' as const, from: '2027-01-10', to: '2027-02-28', place: TORONTO, region: 'diaspora' as const, strictness: 'standard' as const };
  it('a diaspora family on Purnimanta gets a Purnimanta report (cover, pandit page)', () => {
    const m = buildReport(base, { lang: 'en', monthSystem: 'purnimanta' });
    expect(m.cover.monthSystem).toBe('purnimanta');
    expect(m.pandit.conventions.monthSystem).toMatch(/^purnimanta/);
    for (const mo of m.pandit.moments) expect(mo.limbs.find(l => l.kind === 'masa')!.en).toMatch(/\(purnimanta\)$/);
    // the same, sent inside the search (as main.ts does)
    expect(buildReport({ ...base, monthSystem: 'purnimanta' } as any, { lang: 'en' }).cover.monthSystem).toBe('purnimanta');
  });
  it('without a month system the old default stays (Amanta outside the north)', () => {
    expect(buildReport(base, { lang: 'en' }).cover.monthSystem).toBe('amanta');
  });
});

describe('B10 item 57: the Today cache key', () => {
  const place = { lat: 43.6532, lon: -79.3832, tz: 'America/Toronto' };
  const opts = { sunrise: 'limb', region: 'diaspora', monthSystem: 'purnimanta' };
  const birth = (p: any) => ({ date: '1990-05-01', time: '06:30', place: p });
  it('changes with the birth city and with the month system', () => {
    const a = dayKey('2027-01-15', place, opts, 'en', birth({ lat: 43.65, lon: -79.38, tz: 'America/Toronto' }));
    const b = dayKey('2027-01-15', place, opts, 'en', birth({ lat: 28.61, lon: 77.21, tz: 'Asia/Kolkata' }));
    expect(a).not.toBe(b);
    expect(dayKey('2027-01-15', place, opts, 'en', null)).not.toBe(dayKey('2027-01-15', place, { ...opts, monthSystem: 'amanta' }, 'en', null));
    expect(dayKey('2027-01-15', place, opts, 'en', null)).toBe(dayKey('2027-01-15', place, { ...opts }, 'en', undefined));
  });
});

describe('B10 item 44: names on a Muhurta report belong to that report', () => {
  beforeAll(() => { Object.defineProperty(globalThis, 'localStorage', { value: memStore(), configurable: true, writable: true }); });
  it('names typed on report B do not appear on report A', () => {
    saveNames('vivaha|A', { person1: 'Asha', person2: 'Rohan' });
    saveNames('vivaha|B', { person1: 'Priya', person2: 'Vikram' });
    expect(loadNames('vivaha|A')).toEqual({ person1: 'Asha', person2: 'Rohan' });
    expect(loadNames('vivaha|B')).toEqual({ person1: 'Priya', person2: 'Vikram' });
    expect(loadNames('vivaha|C')).toEqual({});
    saveNames('vivaha|A', {}); expect(loadNames('vivaha|A')).toEqual({});
  });
});

describe('B8 + B10: the report gate and credit bookkeeping', () => {
  const subtle = webcrypto.subtle as unknown as SubtleCrypto;
  let pub: JsonWebKey, priv: JsonWebKey;
  const now = 1_800_000_000_000, nowS = Math.floor(now / 1000);
  const mk = (over: Partial<Entitlement> = {}): Entitlement => ({ sku: 'report_single', source: 'stripe', exp: 4102444800, iat: nowS - 60, dev: 'dev-1', credits: 1, ...over });
  const put = async (e: Entitlement) => cacheEntitlement(await signToken(e, priv, subtle), e);
  const A = 'vivaha|2027-01-01|2027-02-01|28.61,77.21', M = 'milan|1990-01-01|x|1992-02-02|y', C = 'griha_pravesh|2027-03-01|2027-04-01|19.08,72.88';
  beforeAll(async () => {
    const kp = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    pub = await subtle.exportKey('jwk', kp.publicKey); priv = await subtle.exportKey('jwk', kp.privateKey);
    (globalThis as any).crypto ??= webcrypto;
  });
  beforeEach(async () => {
    const ls = memStore(); ls.setItem('shubhdate.deviceId', 'dev-1');
    Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true, writable: true });
    const m = new Map<string, any>(); useStore({ async get(k) { return m.get(k); }, async set(k, v) { m.set(k, v); } });
  });
  afterEach(async () => { await clearEntitlement(); useStore(null); });

  it('B8: a token copied from another browser (another device id) is not honoured', async () => {
    await put(mk({ dev: 'someone-else', credits: 3 }));
    expect(await loadEntitlement(now, pub)).toBeNull();
    expect(await isReportUnlocked(A, now, pub)).toBe(false);
    expect(await consumeReport(A, now, pub)).toBe(false);
  });
  it('B8: a stale token keeps a paid report open but cannot spend an unused credit', async () => {
    await put(mk({ credits: 2 }));
    expect(await consumeReport(A, now, pub)).toBe(true);
    const later = now + (OFFLINE_GRACE_SECONDS + 3600) * 1000; // refresh has not succeeded for over 7 days
    expect(await isReportUnlocked(A, later, pub)).toBe(true);
    expect(await reportAccess(C, later, pub)).toBe('locked');
    expect(await consumeReport(C, later, pub)).toBe(false);
    expect(await isReportUnlocked(C, now, pub)).toBe(true); // once refreshed it can again
  });
  it('B5 item 22: an unused credit is reported as "credit" (asked first), a paid report as "open"', async () => {
    await put(mk({ credits: 1 }));
    expect(await reportAccess(A, now, pub)).toBe('credit');
    expect(await consumeReport(A, now, pub)).toBe(true);
    expect(await reportAccess(A, now, pub)).toBe('open');
    expect(await reportAccess(C, now, pub)).toBe('locked');
  });
  it('C6 / items 24, 59: Settings counts credits LEFT, not credits ever bought', async () => {
    await put(mk({ credits: 1, naam: 1 }));
    expect(await creditsRemaining(now, pub)).toEqual({ report: 1, naam: 1 });
    await consumeReport(A, now, pub);
    expect(await creditsRemaining(now, pub)).toEqual({ report: 0, naam: 1 });
    await put(mk({ sku: 'family_annual', credits: undefined, exp: nowS + 86400 }));
    expect(await creditsRemaining(now, pub)).toBeNull();
  });
  it('item 14: two tabs spending the last credit at the same moment: only one report opens', async () => {
    // a store as slow as IndexedDB: every read and write waits, so the two calls interleave
    const m = new Map<string, any>(); const wait = () => new Promise(r => setTimeout(r, 5));
    useStore({ async get(k) { await wait(); return m.get(k); }, async set(k, v) { await wait(); m.set(k, v); } });
    await put(mk({ credits: 1 }));
    const r = await Promise.all([consumeReport(A, now, pub), consumeReport(M, now, pub)]);
    expect(r.filter(Boolean)).toHaveLength(1);
    expect((m.get('entitlement|consumed|v1') as string[]).length).toBe(1);
  });
  it('item 15: after a refund of one of two credits, the next purchase unlocks a NEW report', async () => {
    await put(mk({ credits: 2 }));
    await consumeReport(A, now, pub); await consumeReport(M, now, pub);
    await put(mk({ credits: 1 })); // refund: the token cannot say which purchase; the report used last locks
    expect(await isReportUnlocked(A, now, pub)).toBe(true);
    expect(await isReportUnlocked(M, now, pub)).toBe(false);
    await put(mk({ credits: 2 })); // a new purchase
    expect(await isReportUnlocked(C, now, pub)).toBe(true);
    expect(await consumeReport(C, now, pub)).toBe(true);
    expect(pruneConsumed([A, M, 'naam|x', C], mk({ credits: 1, naam: 0 }))).toEqual([A]);
  });
  it('item 45: a report opened under a Family plan is listed under My reports', async () => {
    await put(mk({ sku: 'family_annual', credits: undefined, exp: nowS + 86400 }));
    expect(await consumeReport(M, now, pub, { req: { bride: {}, groom: {} }, label: '', city: 'Delhi' })).toBe(true);
    expect((await listMyReports()).map(r => r.key)).toEqual([M]);
  });
});

describe('B8: the QA switch is only in dev builds', () => {
  const files = (dir: string): string[] => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? (f === 'vendor' ? [] : files(p)) : p.endsWith('.ts') ? [p] : []; });
  it('every read of shubhdate.devReport is behind import.meta.env.DEV', () => {
    const reads = files(join(__dirname, '../../app')).flatMap(p => readFileSync(p, 'utf8').split('\n').filter(l => /getItem\('shubhdate\.devReport'\)/.test(l)).map(l => ({ p, l })));
    expect(reads.length).toBeGreaterThan(0);
    for (const { p, l } of reads) expect(l, p).toMatch(/import\.meta\.env\.DEV &&/);
  });
});
