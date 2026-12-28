// The service worker's rule for what may become the cached app shell (public/sw.js). The two functions are plain
// JavaScript between SHELL-RULES markers in sw.js; they are evaluated here exactly as shipped.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import UI from '../../i18n/ui.json' with { type: 'json' };

const sw = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');
const rules = sw.slice(sw.indexOf('/* SHELL-RULES-START'), sw.indexOf('/* SHELL-RULES-END */'));
const { isAppShell, shouldCacheShell } = new Function(`${rules}; return { isAppShell, shouldCacheShell };`)() as {
  isAppShell: (pathname: string, scopePath: string) => boolean;
  shouldCacheShell: (pathname: string, scopePath: string, res: { ok: boolean; redirected: boolean } | null) => boolean;
};
const ok = { ok: true, redirected: false };

describe('service worker: what may replace the cached app shell', () => {
  it('the app root and index.html, answered cleanly', () => {
    expect(shouldCacheShell('/', '/', ok)).toBe(true);
    expect(shouldCacheShell('/index.html', '/', ok)).toBe(true);
    expect(shouldCacheShell('/subhdate/', '/subhdate/', ok)).toBe(true); // a sub-path scope works the same way
    expect(shouldCacheShell('/subhdate/index.html', '/subhdate/', ok)).toBe(true);
  });
  it('never another page of the site: refunds.html and privacy.html used to overwrite the app', () => {
    for (const p of ['/refunds.html', '/privacy.html', '/manifest.webmanifest', '/some/other/page', '/subhdate']) expect(shouldCacheShell(p, '/', ok), p).toBe(false);
    expect(isAppShell('/refunds.html', '/')).toBe(false);
    expect(shouldCacheShell('/', '/subhdate/', ok)).toBe(false);
  });
  it('never an error page or a redirected response', () => {
    expect(shouldCacheShell('/', '/', { ok: false, redirected: false })).toBe(false); // 404 / 500 / opaque
    expect(shouldCacheShell('/', '/', { ok: true, redirected: true })).toBe(false);   // e.g. a captive portal or a host redirect
    expect(shouldCacheShell('/', '/', null)).toBe(false);
  });
  it('the fetch handler uses the rule, and the cache version and the ?v= stamps match what ships', () => {
    expect(sw).toContain("const VERSION = 'shubhdate-v47'"); // v47: one line under the Graha card on Today points at the "Ask your chart" idea page. v46: our own line icons in the tab bar. v45: the garland sits inside the top bar; the moon mark no longer covers the tithi word. v44: the garland's address starts at the site root (it was looked for under /assets/ on the built site). v43: month calendar on the Festivals page, garland along the top on a computer screen. v42: Festivals page shows the closest three of each kind, with View more. v41: first-run Today button on a #/today link. v40: sunrise and sunset day curve on the desktop rail. v39: zodiac wheel in the desktop background. v38: Purnima and reminder choices. v37: saved festival lists worked out again. v36: festival and Ekadashi day rules. v35: company phone on the refunds page. v34: "Open in the app" buy line (v33: review B/C fixes, privacy and refunds pages precached)
    expect(sw).toMatch(/if \(shouldCacheShell\(url\.pathname, scopePath, res\)\) \{[^}]*c\.put\('\.\/index\.html'/);
    expect(sw.match(/c\.put\('\.\/index\.html'/g)).toHaveLength(1); // the only place the shell is written
    const html = readFileSync(new URL('../../app/index.html', import.meta.url), 'utf8');
    expect(html).toContain('pulse.js?v=24');
    expect(html).toContain('ios-hint.js?v=27'); // changed in v27, so its stamp moved with the cache version
    expect(html).not.toMatch(/\?v=(?!24\b|27\b)\d+/);
  });
});

// The whole of sw.js, run against a fake cache and network: what its fetch handler really stores and serves.
describe('service worker: the navigation handler, run as shipped', () => {
  const ORIGIN = 'https://shubhdate.test';
  type Res = { ok: boolean; redirected: boolean; status: number; type: string; body: string; clone(): Res };
  const res = (body: string, over: Partial<Res> = {}): Res => { const r: Res = { ok: true, redirected: false, status: 200, type: 'basic', body, clone() { return { ...r }; }, ...over }; return r; };
  function boot(network: (url: string) => Res | Error) {
    const listeners: Record<string, (e: any) => void> = {};
    const store = new Map<string, Res>();
    const keyOf = (k: any) => new URL(typeof k === 'string' ? k : k.url, `${ORIGIN}/`).pathname;
    const self = { addEventListener: (n: string, f: (e: any) => void) => { listeners[n] = f; }, location: { origin: ORIGIN }, registration: { scope: `${ORIGIN}/` }, skipWaiting() { /* none */ }, clients: { claim() { /* none */ } } };
    const caches = { open: async () => ({ put: async (k: any, v: Res) => { store.set(keyOf(k), v); }, addAll: async () => { /* none */ } }), match: async (k: any) => store.get(keyOf(k)), keys: async () => [] as string[] };
    const fetchFn = async (req: any) => { const r = network(req.url); if (r instanceof Error) throw r; return r; };
    new Function('self', 'caches', 'fetch', sw)(self, caches, fetchFn);
    const navigate = async (path: string): Promise<Res | undefined> => {
      let answer: Promise<Res | undefined> | undefined;
      listeners.fetch({ request: { method: 'GET', url: `${ORIGIN}${path}`, mode: 'navigate' }, respondWith: (p: Promise<Res | undefined>) => { answer = p; } });
      const out = await answer; await new Promise(r => setTimeout(r, 0)); // let the cache write settle
      return out;
    };
    return { store, navigate };
  }
  it('opening the app caches it as the shell; opening refunds.html or privacy.html afterwards leaves the shell alone', async () => {
    const sw1 = boot(url => res(url.endsWith('/refunds.html') ? 'REFUNDS' : url.endsWith('/privacy.html') ? 'PRIVACY' : 'APP'));
    expect((await sw1.navigate('/'))?.body).toBe('APP');
    expect(sw1.store.get('/index.html')?.body).toBe('APP');
    expect((await sw1.navigate('/refunds.html'))?.body).toBe('REFUNDS');
    expect((await sw1.navigate('/privacy.html'))?.body).toBe('PRIVACY');
    expect(sw1.store.get('/index.html')?.body).toBe('APP'); // before v24 this was 'PRIVACY'
    expect((await sw1.navigate('/?paid=cs_test_x'))?.body).toBe('APP'); // the app root with a query string is still the app
    expect(sw1.store.get('/index.html')?.body).toBe('APP');
  });
  it('an error page or a redirected answer for the app root is passed through but never cached', async () => {
    let mode: 'ok' | 'error' | 'redirect' = 'ok';
    const sw2 = boot(() => mode === 'ok' ? res('APP') : mode === 'error' ? res('SERVER ERROR', { ok: false, status: 503 }) : res('LOGIN PAGE', { redirected: true }));
    await sw2.navigate('/index.html');
    mode = 'error'; expect((await sw2.navigate('/'))?.body).toBe('SERVER ERROR');
    expect(sw2.store.get('/index.html')?.body).toBe('APP');
    mode = 'redirect'; expect((await sw2.navigate('/'))?.body).toBe('LOGIN PAGE');
    expect(sw2.store.get('/index.html')?.body).toBe('APP');
  });
  it('offline: the app gets the cached shell; another page falls back to the shell when it has no copy of its own', async () => {
    let online = true;
    const sw3 = boot(() => online ? res('APP') : new Error('offline'));
    await sw3.navigate('/');
    online = false;
    expect((await sw3.navigate('/'))?.body).toBe('APP');
    expect((await sw3.navigate('/refunds.html'))?.body).toBe('APP');
    sw3.store.set('/refunds.html', res('REFUNDS (precached)'));
    expect((await sw3.navigate('/refunds.html'))?.body).toBe('REFUNDS (precached)');
  });
});

describe('strings near purchases', () => {
  const U = UI as unknown as Record<string, Record<string, string>>;
  const NEW = ['buy.loading', 'buy.failed', 'buy.retry', 'buy.none', 'report.scopeNote', 'naam.scopeNote', 'report.playRefund', 'pay.errTitle', 'pay.errOffline', 'pay.errPending', 'pay.errOtherDevice', 'pay.errOther', 'pay.errSafe', 'pay.startTitle', 'pay.errStart', 'pay.restoredOk', 'pay.restoredNone', 'pay.pendingWeb', 'myReports.title', 'myReports.note'];
  it('every new string exists in English, Hindi and Gujarati', () => {
    for (const lang of ['en', 'hi', 'gu']) for (const k of NEW) expect(U[lang][k], `${lang} ${k}`).toBeTruthy();
    for (const lang of ['hi', 'gu']) for (const k of NEW) expect(U[lang][k], `${lang} ${k} is translated`).not.toBe(U.en[k]);
    for (const lang of ['en', 'hi', 'gu']) expect(U[lang]['pay.errOther']).toContain('{err}');
  });
  it('the stale fallback lines are gone from every language', () => {
    for (const lang of Object.keys(U)) { if (typeof U[lang] !== 'object' || Array.isArray(U[lang])) continue; expect(U[lang]['report.playOnly'], lang).toBeUndefined(); expect(U[lang]['naam.locked'], lang).toBeUndefined(); }
    expect(JSON.stringify(UI)).not.toMatch(/coming update|optional purchase inside the Play app/);
  });
  it('no language still promises that Restore brings every purchase back', () => {
    for (const lang of ['en', 'hi', 'gu', 'hinglish']) {
      expect(U[lang]['settings.purchasesNote'], lang).toContain('office@sakredstudio.ca');
      expect(U[lang]['settings.deleteConfirm'], lang).toContain('PDF');
    }
    expect(U.en['settings.purchasesNote']).not.toContain('brings them back on a new phone');
    expect(U.en['settings.deleteConfirm']).not.toContain('Purchases are not lost');
    expect(U.en['report.playNote']).toContain('download the PDF');
    expect(U.en['report.playNote']).not.toContain('unlocks this event');
  });
});
