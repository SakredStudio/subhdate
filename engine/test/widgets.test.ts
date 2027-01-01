// G2-3: the embeddable widgets under public/widget/, written by tools/dev/widget-pages.ts. A widget is a small page
// meant to sit inside another site's <iframe>, with its own script and data file. These tests read the committed
// files and run the scripts and the service worker exactly as shipped.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import * as W from '../../tools/dev/widget-pages.ts';
import * as EKA from '../../tools/dev/ekadashi-pages.ts';
import { PLACE, PLACE_LINE, SITE, guidesBlock } from '../../tools/dev/page-copy.ts';
import { COLS, DELHI, guidePath } from '../../tools/dev/year-pages.ts';
import { panchang } from '../panchanga.ts';
import UI from '../../i18n/ui.json' with { type: 'json' };
import TERMS from '../../i18n/terms.json' with { type: 'json' };

const root = new URL('../../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n');
const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const built = W.build();
const titleOf = (html: string) => unesc(html.match(/<title>(.*?)<\/title>/)![1]);

// ---- a page element that is enough for the widget scripts: getElementById, textContent, hidden ----
type El = { textContent: string; hidden: boolean };
function fakeDoc(html: string) {
  const els = new Map<string, El>();
  for (const m of html.matchAll(/<[a-z0-9]+[^>]*\bid="([^"]+)"([^>]*)>/g)) els.set(m[1], { textContent: '', hidden: /\bhidden\b/.test(m[0]) });
  return { els, getElementById: (id: string) => { const el = els.get(id); if (!el) throw new Error(`the page has no #${id}`); return el; } };
}
/** Runs a widget's script as shipped, at the instant `now`, against its own page and the given data (null: the data
 *  file cannot be fetched). Returns the page elements after the script has settled, and what it asked the network for. */
async function run(dir: string, now: string, data: unknown) {
  const doc = fakeDoc(read(`${dir}/index.html`));
  const asked: string[] = [];
  const fetchFn = async (url: string) => { asked.push(url); if (data === null) throw new Error('offline'); return { ok: true, json: async () => data }; };
  class At extends Date { constructor(...a: any[]) { if (a.length) super(...(a as [any])); else super(now); } }
  new Function('document', 'fetch', 'Date', read(`${dir}/widget.js`))(doc, fetchFn, At);
  await new Promise(r => setTimeout(r, 0)); await new Promise(r => setTimeout(r, 0));
  return { els: doc.els, asked };
}
const fns = <T>(dir: string, names: string): T => new Function('document', 'fetch', `${read(`${dir}/widget.js`)}; return { ${names} };`)(fakeDoc(read(`${dir}/index.html`)), async () => ({ ok: false })) as T;

/** The rules every embedded page follows (hand-off G2, "EMBEDDED PAGES"). `full` is the page it is cut from. */
function expectEmbeddedPage(dir: string, full: string) {
  const html = read(`${dir}/index.html`), js = read(`${dir}/widget.js`);
  expect(html, dir).toContain('<meta name="robots" content="noindex">');
  expect(html.match(/<link rel="canonical" href="(.*?)">/g), dir).toEqual([`<link rel="canonical" href="${full}">`]);
  // one visible link, back to our full page, in a new tab
  const links = [...html.matchAll(/<a\b([^>]*)>/g)].map(m => m[1]);
  expect(links, dir).toEqual([` href="${full}" target="_blank" rel="noopener"`]);
  // no form, no input of any kind, no storage, no cookie, no counter, nothing sent anywhere
  expect(html, dir).not.toMatch(/<(form|input|textarea|select|button)\b/i);
  expect(html.match(/<script\b[^>]*>/g), dir).toEqual(['<script src="widget.js">']);
  expect(html, dir).not.toMatch(/pulse\.js|ios-hint\.js|serviceWorker|manifest\.webmanifest/);
  expect(js, dir).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie|caches\b|sendBeacon|XMLHttpRequest|WebSocket|serviceWorker|import\s*\(|\beval\b/);
  expect(js.match(/fetch\(([^)]*)\)/g), dir).toEqual(["fetch('data.json')"]); // the one request: its own data file, with nothing added to it
  // it asks no other site for anything: the only addresses in the page are the canonical link and the link back
  expect([...html.matchAll(/https?:\/\/[^"'\s<)]+/g)].map(m => m[0]).filter(u => u !== full), dir).toEqual([]);
  expect(js, dir).not.toMatch(/https?:\/\//);
  expect(html, dir).not.toMatch(/\bon[a-z]+="/); // no inline handlers
}

describe('G2-3: the widget files are what the generator writes from the engine', () => {
  it('running tools/dev/widget-pages.ts changes nothing', () => {
    expect(built.length).toBeGreaterThan(0);
    for (const f of built) expect(read(f.path), f.path).toBe(f.text);
  });
  it('every data file is plain JSON with a rows list', () => {
    for (const f of built.filter(x => x.path.endsWith('.json'))) expect(Array.isArray(JSON.parse(f.text).rows), f.path).toBe(true);
  });
});

describe('G2-3a: "Next Ekadashi"', () => {
  const dir = W.EKADASHI_DIR;
  const html = read(`${dir}/index.html`);
  const data = JSON.parse(read(`${dir}/data.json`)) as { place: string; rows: W.EkadashiData[] };
  const fullPage = read(`public${guidePath('ekadashi', 'en')}index.html`);

  it('its rows are the rows of the Ekadashi 2027 page, cell for cell', () => {
    const cells = [...fullPage.matchAll(/<tr><td class="d">(.*?)<\/td><td>(.*?)<\/td><td>(.*?)<\/td><td>(.*?)<\/td><\/tr>/g)].map(m => m.slice(1, 5));
    expect(cells.length).toBe(EKA.ROWS.length);
    expect(data.rows.map(r => [r.date ?? '–', r.tithi, r.begins, r.ends])).toEqual(cells);
    expect(data.place).toBe(PLACE.en);
  });

  it('a fast date is in the data only when Drik Panchang\'s list has the same day; otherwise the row has its tithi times and no date', () => {
    data.rows.forEach((r, i) => {
      const e = EKA.ROWS[i];
      expect(r.fast, e.fast).toBe(e.listed ? e.fast : undefined);
      if (r.fast) expect(EKA.DRIK, r.fast).toContain(r.fast);
      expect(r.endsOn, e.fast).toMatch(/^20\d\d-\d\d-\d\d$/);
      expect(Math.abs(Date.parse(r.endsOn) - Date.parse(e.fast)), e.fast).toBeLessThanOrEqual(2 * 86400000);
    });
    // a row whose date differs from Drik Panchang (none today): the same tithi, its start and end, and no date at all
    const differs = W.ekadashiRow({ ...EKA.ROWS[0], listed: false });
    expect(differs).toEqual({ tithi: data.rows[0].tithi, begins: data.rows[0].begins, ends: data.rows[0].ends, endsOn: data.rows[0].endsOn });
    expect(Object.keys(differs).sort()).toEqual(['begins', 'ends', 'endsOn', 'tithi']);
    expect(JSON.stringify(differs)).not.toContain(data.rows[0].date); // '3 Jan, Sunday' is nowhere in it
  });

  it('the script works out today in New Delhi (UTC+5:30) without the engine', () => {
    const { delhiToday } = fns<{ delhiToday: (d: Date) => string }>(dir, 'delhiToday');
    expect(delhiToday(new Date('2027-01-03T18:29:59Z'))).toBe('2027-01-03'); // 23:59 in New Delhi
    expect(delhiToday(new Date('2027-01-03T18:30:00Z'))).toBe('2027-01-04'); // midnight in New Delhi
    expect(delhiToday(new Date('2027-06-30T23:00:00-04:00'))).toBe('2027-07-01'); // an evening in Toronto is the next morning there
    for (const t of ['2026-12-31T20:00:00Z', '2027-03-14T07:30:00Z', '2027-11-07T06:30:00Z']) {
      expect(delhiToday(new Date(t)), t).toBe(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(t)));
    }
  });

  it('it shows the first Ekadashi whose day is today or later in New Delhi, and moves on at midnight there', async () => {
    const shown = async (now: string) => { const { els } = await run(dir, now, data); return els.get('card')!.hidden ? null : [els.get('date')!.textContent, els.get('tithi')!.textContent, els.get('begins')!.textContent, els.get('ends')!.textContent]; };
    const row = (i: number) => [data.rows[i].date, data.rows[i].tithi, data.rows[i].begins, data.rows[i].ends];
    expect(await shown('2026-12-27T01:00:00Z')).toEqual(row(0)); // before the year starts: the first of 2027
    expect(await shown(`${data.rows[0].fast}T18:29:00Z`)).toEqual(row(0)); // still that day in New Delhi
    expect(await shown(`${data.rows[0].fast}T18:30:00Z`)).toEqual(row(1));
    expect(await shown(`${data.rows[9].fast}T00:00:00Z`)).toEqual(row(9));
    const last = data.rows[data.rows.length - 1];
    expect(await shown(`${last.fast}T12:00:00Z`)).toEqual(row(data.rows.length - 1));
  });

  it('after the last Ekadashi of the year, or when the data cannot be read, only the link back shows', async () => {
    const last = data.rows[data.rows.length - 1];
    const after = await run(dir, `${last.fast}T18:30:00Z`, data);
    expect(after.els.get('card')!.hidden).toBe(true);
    const offline = await run(dir, '2027-02-01T00:00:00Z', null);
    expect(offline.els.get('card')!.hidden).toBe(true);
    expect(offline.asked).toEqual(['data.json']);
    // everything but the link back sits inside the card, which the page hides until the script has a row
    const [card, rest] = html.split('<p class="more">');
    expect(card).toContain('<div id="card" hidden>');
    expect(rest.replace(/<a\b[^>]*>.*?<\/a>/, '').replace(/<[^>]+>/g, '').trim()).toBe('');
  });

  it('a row with no date shows its tithi and times and no date, until the day its tithi ends', async () => {
    const rows = [{ tithi: 'T1', begins: 'B1', ends: 'E1', endsOn: '2027-05-03' }, { ...data.rows[10] }];
    const a = await run(dir, '2027-05-03T10:00:00Z', { rows });
    expect(a.els.get('card')!.hidden).toBe(false);
    expect(a.els.get('date')).toEqual({ textContent: '', hidden: true });
    expect(a.els.get('tithi')!.textContent).toBe('T1');
    expect([a.els.get('begins')!.textContent, a.els.get('ends')!.textContent]).toEqual(['B1', 'E1']);
    const b = await run(dir, '2027-05-03T18:30:00Z', { rows });
    expect(b.els.get('date')).toEqual({ textContent: data.rows[10].date, hidden: false });
  });

  it('the page says New Delhi (IST) and the Ekadashi (Smarta) line in the 2027 page\'s own words, and links back under that page\'s title', () => {
    expect(html).toContain(`<p class="note">${PLACE_LINE.en}</p>`);
    const conv = fullPage.match(/<li>(<b>Ekadashi \(Smarta\):<\/b>.*?)<\/li>/)![1];
    expect(html).toContain(`<p class="note">${conv}</p>`);
    for (const label of [COLS.en.begins, COLS.en.ends]) expect(html).toContain(`<dt>${label}</dt>`);
    expect(html).toContain(`<h1>${W.EKADASHI_NAME}</h1>`);
    expect(W.EKADASHI_NAME).toBe('Next Ekadashi');
    expect(titleOf(html)).toBe(`Next Ekadashi, ${PLACE.en} | ShubhDate`);
    expect(W.EKADASHI_PAGE).toBe(`${SITE}/ekadashi-2027/`);
    expect(unesc(html.match(/<a\b[^>]*>(.*?)<\/a>/)![1])).toBe(titleOf(fullPage));
  });

  it('it follows the rules for an embedded page', () => expectEmbeddedPage(dir, W.EKADASHI_PAGE));
});

describe('G2-3b: "Today\'s panchang"', () => {
  const dir = W.PANCHANG_DIR;
  const html = read(`${dir}/index.html`);
  const data = JSON.parse(read(`${dir}/data.json`)) as { place: string; from: string; to: string; rows: W.PanchangData[] };
  const istClock = (t: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(t);

  it('one row per New Delhi day from 2026-12-27 to 2027-12-31, in order, none missing', () => {
    expect([data.from, data.to, data.place]).toEqual(['2026-12-27', '2027-12-31', PLACE.en]);
    expect(data.rows.length).toBe(370);
    data.rows.forEach((r, i) => expect(r.d, `row ${i}`).toBe(new Date(Date.parse('2026-12-27T00:00:00Z') + i * 86400000).toISOString().slice(0, 10)));
    for (const r of data.rows) { expect(r.sunrise, r.d).toMatch(/^0[5-7]:[0-5]\d$/); expect(r.sunset, r.d).toMatch(/^1[7-9]:[0-5]\d$/); }
  });

  it('for three fixed days the row is what panchang() gives for New Delhi: the tithi and nakshatra at sunrise, sunrise and sunset', () => {
    for (const date of ['2026-12-27', '2027-06-15', '2027-12-31']) {
      const p = panchang(date, DELHI, { region: 'north' });
      const r = data.rows.find(x => x.d === date)!;
      const t = p.tithi.find(x => x.atSunrise)!, n = p.nakshatra.find(x => x.atSunrise)!;
      expect(t.start.getTime() <= p.sunrise.getTime() && p.sunrise.getTime() < t.end.getTime(), date).toBe(true);
      expect(r.tithi, date).toBe(t.name === 'Purnima' || t.name === 'Amavasya' ? t.name : `${t.paksha} ${t.name}`);
      expect(r.nakshatra, date).toBe(n.name);
      expect(r.sunrise, date).toBe(istClock(p.sunrise));
      expect(r.sunset, date).toBe(istClock(p.sunset));
      expect(r.day, date).toBe(`${Number(date.slice(8))} ${new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))} ${date.slice(0, 4)}, ${new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))}`);
      expect(W.panchangRow(date), date).toEqual(r);
    }
  });

  it('every name is one the app already has: tithi, paksha and weekday from i18n/terms.json, nakshatra from the engine', () => {
    const T = TERMS as any;
    const tithis = Object.values(T.tithi.en) as string[], pakshas = Object.values(T.paksha.en) as string[];
    const stars = new Set(data.rows.map(r => r.nakshatra));
    expect(stars.size).toBe(27);
    for (const r of data.rows) {
      const words = r.tithi.split(' ');
      expect(tithis, r.d).toContain(words[words.length - 1]);
      if (words.length === 2) expect(pakshas, r.d).toContain(words[0]); else expect(['Purnima', 'Amavasya'], r.d).toContain(r.tithi);
      expect(T.vara.en, r.d).toContain(r.day.split(', ')[1]);
    }
    expect(data.rows.filter(r => r.tithi === 'Purnima').length).toBeGreaterThanOrEqual(12);
    expect(data.rows.filter(r => r.tithi === 'Amavasya').length).toBeGreaterThanOrEqual(12);
  });

  it('it shows today\'s row in New Delhi time and changes at midnight there', async () => {
    const shown = async (now: string) => { const { els } = await run(dir, now, data); return els.get('card')!.hidden ? null : ['day', 'tithi', 'nakshatra', 'sunrise', 'sunset'].map(id => els.get(id)!.textContent); };
    const row = (d: string) => { const r = data.rows.find(x => x.d === d)!; return [r.day, r.tithi, r.nakshatra, r.sunrise, r.sunset]; };
    expect(await shown('2026-12-26T18:30:00Z')).toEqual(row('2026-12-27')); // the first minute of the first day
    expect(await shown('2027-06-14T18:29:59Z')).toEqual(row('2027-06-14'));
    expect(await shown('2027-06-14T18:30:00Z')).toEqual(row('2027-06-15'));
    expect(await shown('2027-06-15T03:00:00-04:00')).toEqual(row('2027-06-15')); // 3 am in Toronto is 12:30 pm in New Delhi
    expect(await shown('2027-12-31T18:29:00Z')).toEqual(row('2027-12-31')); // the last minute of the last day
  });

  it('before the first day, after the last day, or when the data cannot be read, only the line with the link shows', async () => {
    for (const now of ['2026-12-26T18:29:00Z', '2027-12-31T18:30:00Z', '2028-03-01T00:00:00Z']) expect((await run(dir, now, data)).els.get('card')!.hidden, now).toBe(true);
    const offline = await run(dir, '2027-02-01T00:00:00Z', null);
    expect(offline.els.get('card')!.hidden).toBe(true);
    expect(offline.asked).toEqual(['data.json']);
    expect(html).toContain('<div id="card" hidden>');
  });

  it('the page: the app\'s own labels, the given line under it with the link to the app\'s home page, New Delhi (IST)', () => {
    const U = (UI as any).en;
    for (const [k, id] of [['today.tithi', 'tithi'], ['today.nakshatra', 'nakshatra'], ['today.sunrise', 'sunrise'], ['today.sunset', 'sunset']]) expect(html).toContain(`<dt>${U[k]}</dt><dd id="${id}"></dd>`);
    expect(html).toContain(`<h1>${W.PANCHANG_NAME}</h1>`);
    expect(W.PANCHANG_NAME).toBe("Today's panchang");
    expect(titleOf(html)).toBe(`Today's panchang, ${PLACE.en} | ShubhDate`);
    const more = html.match(/<p class="more">(.*?)<\/p>/)![1];
    expect(more.replace(/<[^>]+>/g, '')).toBe('For New Delhi (IST). Open ShubhDate for your own city.');
    expect(more).toContain(`<a href="${SITE}/" target="_blank" rel="noopener">Open ShubhDate</a>`);
    expect(W.PANCHANG_PAGE).toBe(read('app/index.html').match(/<link rel="canonical" href="(.*?)"/)![1]); // the app's home page
    // the browser page reads the data file only: no engine, no module, no build step
    expect(html).not.toMatch(/type="module"|assets\//);
    expect(read('vite.config.ts')).not.toContain('widget');
  });

  it('it follows the rules for an embedded page', () => expectEmbeddedPage(dir, W.PANCHANG_PAGE));
});

describe('G2-3c: the page that hands out the code, public/widgets/', () => {
  const html = read('public/widgets/index.html');
  const body = html.slice(html.indexOf('<body>'));
  const codes = [...body.matchAll(/<pre><code>([\s\S]*?)<\/code><\/pre>/g)].map(m => unesc(m[1]));

  it('a normal page: English, its own canonical address, indexed, in sitemap.xml once', () => {
    expect(html).toContain('<html lang="en">');
    expect(html.match(/<link rel="canonical" href="(.*?)">/g)).toEqual([`<link rel="canonical" href="${SITE}/widgets/">`]);
    expect(html).not.toMatch(/noindex/);
    expect(read('public/sitemap.xml').split(`<loc>${SITE}/widgets/</loc>`).length - 1).toBe(1);
    expect(html).not.toMatch(/<script\b/); // nothing to run: the code is plain text to copy
    expect(html).not.toMatch(/<(form|input|textarea|select|button)\b/i);
  });

  it('the heading and the sentence under it are the given words', () => {
    expect(body).toContain('<h1>ShubhDate widgets for temple and community sites</h1>');
    expect(body).toContain('<p class="lead">Free to use. Copy the code into your page; the widget runs on our site and stores nothing.</p>');
    expect(titleOf(html)).toBe(W.WIDGETS_H1);
    expect(html).toContain(`<meta name="description" content="${W.WIDGETS_LEAD}">`);
    expect(body).toContain(`<p>${PLACE_LINE.en}</p>`); // both widgets are for New Delhi; the page says so in the 2027 pages' own line
  });

  it('the code for each widget, as shown: an iframe with a title and loading="lazy" on a widget that exists, then one line with a link to our full page', () => {
    expect(codes).toEqual([W.EKADASHI_CODE, W.PANCHANG_CODE]);
    const want = [[W.EKADASHI_DIR, W.EKADASHI_PAGE, W.EKADASHI_NAME], [W.PANCHANG_DIR, W.PANCHANG_PAGE, W.PANCHANG_NAME]];
    codes.forEach((code, i) => {
      const [dir, full, name] = want[i];
      const lines = code.split('\n');
      expect(lines.length, name).toBe(2);
      const frame = lines[0].match(/^<iframe ([^>]*)><\/iframe>$/)![1];
      const attrs = Object.fromEntries([...frame.matchAll(/([a-z-]+)="([^"]*)"/g)].map(m => [m[1], m[2]]));
      expect(Object.keys(attrs), name).toEqual(['src', 'title', 'width', 'height', 'loading', 'style']); // no sandbox, no allow
      expect(attrs.src, name).toBe(`${SITE}${dir.slice('public'.length)}/`);
      expect(existsSync(new URL(`${dir}/index.html`, root)), name).toBe(true); // GitHub Pages serves a folder's index.html at the folder address
      expect(attrs.title, name).toBe(`${name}, ${PLACE.en}`);
      expect(attrs.loading, name).toBe('lazy');
      expect(Number(attrs.width), name).toBe(320);
      expect(Number(attrs.height), name).toBeGreaterThanOrEqual(200);
      const link = lines[1].match(/^<p><a href="([^"]*)">(.*?)<\/a><\/p>$/)!;
      expect(link[1], name).toBe(full);
      // the link text is the full page's own title
      const fullFile = full === `${SITE}/` ? 'app/index.html' : `public${full.slice(SITE.length)}index.html`;
      expect(link[2], name).toBe(read(fullFile).match(/<title>(.*?)<\/title>/)![1]);
      expect(body, name).toContain(`<h2>${name}</h2>`);
    });
  });

  it('a link to each full page, the guides block and the usual footer', () => {
    expect(body).toContain(`<p class="note"><a href="../ekadashi-2027/">${read('public/ekadashi-2027/index.html').match(/<title>(.*?)<\/title>/)![1]}</a></p>`);
    expect(body).toContain(`<p class="note"><a href="../">${read('app/index.html').match(/<title>(.*?)<\/title>/)![1]}</a></p>`);
    expect(body).toContain(`${guidesBlock('en', 'widgets', '../')}\n\n  <footer>`);
    expect(body).toContain('ShubhDate by Sakred Studio (17899181 CANADA INC.), Toronto.');
    for (const href of [...body.matchAll(/<a\b[^>]*href="(\.\.\/[^"#?]*)"/g)].map(m => m[1])) {
      const p = href.slice(3);
      const file = p === '' ? 'app/index.html' : p.endsWith('/') ? `public/${p}index.html` : `public/${p}`;
      expect(existsSync(new URL(file, root)), href).toBe(true);
    }
    expect(html).not.toMatch(/[$₹€£]|\bCAD\b|\bINR\b|\bRs\b/); // no price
  });
});

// The whole of public/sw.js, run against a fake cache and network (as engine/test/sw-shell.test.ts does).
describe('G2-3: the service worker never saves a widget page, its script or its data file', () => {
  const sw = read('public/sw.js');
  const ORIGIN = 'https://shubhdate.test';
  function boot() {
    const listeners: Record<string, (e: any) => void> = {};
    const store = new Map<string, unknown>();
    const keyOf = (k: any) => new URL(typeof k === 'string' ? k : k.url, `${ORIGIN}/`).pathname;
    const self = { addEventListener: (n: string, f: (e: any) => void) => { listeners[n] = f; }, location: { origin: ORIGIN }, registration: { scope: `${ORIGIN}/` }, skipWaiting() { /* none */ }, clients: { claim() { /* none */ } } };
    const caches = { open: async () => ({ put: async (k: any, v: unknown) => { store.set(keyOf(k), v); }, addAll: async () => { /* none */ } }), match: async (k: any) => store.get(keyOf(k)), keys: async () => [] as string[] };
    const res = () => { const r: any = { ok: true, redirected: false, status: 200, type: 'basic', clone() { return { ...r }; } }; return r; };
    new Function('self', 'caches', 'fetch', sw)(self, caches, async () => res());
    /** Sends one request through the fetch handler. True when the service worker answered it itself. */
    const ask = async (path: string, mode: 'navigate' | 'no-cors' | 'cors') => {
      let handled = false;
      listeners.fetch({ request: { method: 'GET', url: `${ORIGIN}${path}`, mode }, respondWith: (p: Promise<unknown>) => { handled = true; p.catch(() => null); } });
      await new Promise(r => setTimeout(r, 0)); await new Promise(r => setTimeout(r, 0));
      return handled;
    };
    return { store, ask };
  }
  const widgetFiles = built.filter(f => f.path.startsWith('public/widget/')).map(f => f.path.slice('public'.length).replace(/index\.html$/, ''));

  it('every widget file goes straight to the network and nothing is stored; any other file of the site still is', async () => {
    const s = boot();
    expect(widgetFiles.length).toBe(6);
    for (const p of widgetFiles) {
      expect(await s.ask(p, p.endsWith('/') ? 'navigate' : p.endsWith('.json') ? 'cors' : 'no-cors'), p).toBe(false);
      if (p.endsWith('/')) expect(await s.ask(`${p}index.html`, 'navigate'), p).toBe(false);
    }
    expect([...s.store.keys()]).toEqual([]);
    // the check has teeth: the same handler does answer and save another same-origin file
    expect(await s.ask('/assets/index-abc.js', 'no-cors')).toBe(true);
    expect([...s.store.keys()]).toEqual(['/assets/index-abc.js']);
    expect(await s.ask('/', 'navigate')).toBe(true);
  });

  it('the rule is the address, and the precache list holds no widget file', () => {
    const rules = sw.slice(sw.indexOf('/* SHELL-RULES-START'), sw.indexOf('/* SHELL-RULES-END */'));
    const { isWidget } = new Function(`${rules}; return { isWidget };`)() as { isWidget: (pathname: string, scopePath: string) => boolean };
    for (const p of widgetFiles) expect(isWidget(p, '/'), p).toBe(true);
    for (const p of ['/', '/index.html', '/ekadashi-2027/', '/widgets/', '/privacy.html', '/assets/widget/x.js']) expect(isWidget(p, '/'), p).toBe(false);
    expect(isWidget('/subhdate/widget/next-ekadashi/', '/subhdate/')).toBe(true); // a sub-path scope works the same way
    expect(sw.match(/const SHELL = \[(.*?)\];/)![1]).not.toContain('widget');
    // The cache name is not pinned here: this job did not raise it (no file on the precache list changed), and
    // engine/test/sw-shell.test.ts holds its value, which moves with every app release on main.
    expect(sw).toMatch(/const VERSION = 'shubhdate-v\d+';/);
  });

  it('no widget address is in sitemap.xml', () => {
    expect(read('public/sitemap.xml')).not.toContain('/widget/');
  });
});
