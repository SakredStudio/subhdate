// Review 2026-12-12, C1–C5, B12 (50, 51, 19, 38/60): the generated search pages, the kundli pages, the deploy workflow
// and the repo's TWA manifest say what is true. Reads the committed files; regenerate pages with the tools/dev scripts.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { FREE_FAQ, PLACE, GUIDES, GUIDES_LEAD, STUDIO_URL, GRAHA_URL, guidesBlock, type L } from '../../tools/dev/page-copy.ts';
import NAMES from '../data/names.json' with { type: 'json' };
import UI from '../../i18n/ui.json' with { type: 'json' };
import TERMS from '../../i18n/terms.json' with { type: 'json' };
import { SITE, PLACE_LINE } from '../../tools/dev/page-copy.ts';
import { day, masaName, tithiText, guidePath } from '../../tools/dev/year-pages.ts';
import * as FEST from '../../tools/dev/festival-pages.ts';
import * as EKA from '../../tools/dev/ekadashi-pages.ts';
import * as PUR from '../../tools/dev/purnima-pages.ts';
import * as AMA from '../../tools/dev/amavasya-pages.ts';
import { festivalDefs } from '../festivals.ts';
import { renderCaveat } from '../explain.ts';

const root = new URL('../../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8');
function pages(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(new URL(dir, root), { withFileTypes: true })) {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) out.push(...pages(p)); else if (e.name === 'index.html') out.push(p);
  }
  return out;
}
// G2-3: the embeddable widgets (public/widget/...) and the page that hands out their code (public/widgets/) are not
// search pages of a guide; the widgets say noindex. engine/test/widgets.test.ts checks them.
const ALL = pages('public').filter(p => !p.startsWith('public/widget/') && !p.startsWith('public/widgets/'));
const unesc = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const faqLd = (html: string) => {
  const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  const g = m ? JSON.parse(m[1])['@graph'] ?? [] : [];
  return (g.find((x: any) => x['@type'] === 'FAQPage')?.mainEntity ?? []).map((q: any) => [q.name, q.acceptedAnswer.text]);
};
const faqShown = (html: string) => [...html.matchAll(/<details><summary>(.*?)<\/summary><p>(.*?)<\/p><\/details>/g)].map(m => [unesc(m[1]), unesc(m[2])]);

describe('search pages', () => {
  it('found the pages (84 baby-name, 3 kundli, 3 vivah, 3 griha)', () => expect(ALL.length).toBeGreaterThanOrEqual(93));

  it('C5: every FAQPage question and answer is on the page, word for word, and the other way round', () => {
    for (const p of ALL) {
      const html = read(p).replace(/\r\n/g, '\n'); const ld = faqLd(html);
      if (!ld.length) continue;
      expect(faqShown(html), p).toEqual(ld);
    }
  });

  it('C1: one answer on what is paid, everywhere; no page says only one report is paid', () => {
    let n = 0;
    for (const p of ALL) {
      const html = read(p);
      expect(html, p).not.toMatch(/Only the printable|केवल प्रिंट करने लायक|માત્ર છાપી શકાય|Only the printable report/);
      const l = /^public\/(hi|gu)\//.exec(p)?.[1] as 'hi' | 'gu' | undefined;
      const free = faqLd(html.replace(/\r\n/g, '\n')).find(([q]: string[]) => q === FREE_FAQ[l ?? 'en'][0]);
      if (free) { expect(free[1], p).toBe(FREE_FAQ[l ?? 'en'][1]); n++; }
    }
    expect(n).toBe(81 + 3 + 3 + 3 + 12 + 1); // 81 star pages (the 3 hubs have no FAQ), kundli, vivah, griha, the twelve 2027 list pages (G1-5) and the Toronto page
  });

  it('C2: no bare "Matches Drik Panchang"; 245 is always "test pairs"', () => {
    for (const p of [...ALL, 'store/listing-en.md']) {
      const s = read(p);
      expect(s, p).not.toMatch(/Matches Drik Panchang|same raw score/i);
      if (/kundli-matching|listing-en/.test(p)) for (const m of s.matchAll(/245[^.]{0,20}/g)) expect(m[0], p).toMatch(/245 test pairs/);
    }
  });

  it('C3: the 2027 date lists say New Delhi (IST) in the title, description and above every table', () => {
    for (const [p, l] of [['public/vivah-muhurat-2027/index.html', 'en'], ['public/hi/vivah-muhurat-2027/index.html', 'hi'], ['public/gu/lagna-muhurat-2027/index.html', 'gu'],
      ['public/griha-pravesh-muhurat-2027/index.html', 'en'], ['public/hi/griha-pravesh-muhurat-2027/index.html', 'hi'], ['public/gu/griha-pravesh-muhurat-2027/index.html', 'gu'],
      ...['festivals', 'ekadashi', 'purnima', 'amavasya'].flatMap(id => (['en', 'hi', 'gu'] as const).map(l => [`public${guidePath(id, l)}index.html`, l] as const))] as const) {
      const html = read(p);
      expect(html.match(/<title>(.*?)<\/title>/)![1], p).toContain(PLACE[l]);
      const desc = html.match(/<meta name="description" content="(.*?)">/)![1];
      expect(desc, p).toContain(PLACE[l]);
      expect(desc, p).not.toMatch(/your own city|अपने शहर|તમારા શહેર/);
      const tables = html.split('<table>').slice(1);
      expect(tables.length, p).toBeGreaterThan(0);
      for (const before of html.split('<div class="card">\n    <table>').slice(0, -1)) expect(before.slice(-400), p).toContain(PLACE[l]);
    }
  });

  it('C4: the language pages no longer promise the app opens in Hindi or Gujarati', () => {
    for (const p of ALL) expect(read(p), p).not.toMatch(/ऐप हिंदी में खुलता है|ગુજરાતીમાં ખૂલે છે|opens in Hindi|opens in Gujarati/);
  });

  it('B12/50: the hi and gu star pages name the ruling planet in their own script', () => {
    for (const p of ALL.filter(x => /^public\/(hi|gu)\/baby-names\/.+-nakshatra\//.test(x))) {
      const line = read(p).match(/<p class="kv"><b>[^<]*<\/b>(.*?)<\/p>/)![1];
      expect(line, p).not.toMatch(/[A-Za-z]/);
    }
  });

  it('B12/51: the hub counts each name once (names.json holds the distinct names)', () => {
    const distinct = (['boys', 'girls'] as const).reduce((a, g) => a + new Set(Object.values((NAMES as any)[g]).flat().map((x: any) => `${x.en}|${x.hi}`)).size, 0);
    for (const p of ['public/baby-names/index.html', 'public/hi/baby-names/index.html', 'public/gu/baby-names/index.html']) expect(read(p), p).toContain(`${distinct} `);
  });

  it('R5: a star page with a retroflex syllable says its list includes the dental letters', () => {
    const html = read('public/baby-names/purva-phalguni-nakshatra/index.html');
    expect(html).toContain('Names for ट, ड, ण, ठ, ढ include names starting with त, द, न, थ, ध, as printed lists do.');
  });
});

// G1-4: one block near the foot of every search page links to the other guides in the same language, to ShubhDate's page
// on the studio site and to Sakred Graha. It is written by guidesBlock() in tools/dev/page-copy.ts.
describe('G1-4: the guides block near the foot of every search page', () => {
  const langOf = (p: string): L => (/^public\/(hi|gu)\//.exec(p)?.[1] as L | undefined) ?? 'en';
  const address = (p: string) => p.slice('public'.length, -'index.html'.length); // '/hi/baby-names/ashwini-nakshatra/'
  const guideOf = (p: string) => GUIDES.find(g => address(p).startsWith(g.path[langOf(p)]));
  const rootOf = (p: string) => '../'.repeat(address(p).split('/').length - 2);

  it('every page belongs to one guide and carries the block once, word for word, just above the footer', () => {
    for (const p of ALL) {
      const html = read(p).replace(/\r\n/g, '\n'); const l = langOf(p); const g = guideOf(p);
      expect(g, p).toBeTruthy();
      expect(html, p).toContain(`${guidesBlock(l, g!.id, rootOf(p))}\n\n  <footer>`);
      expect(html.split('<aside class="guides">').length - 1, p).toBe(1);
    }
  });

  it('the block links to every other guide in the page\'s own language, to the studio page and to Sakred Graha', () => {
    for (const l of ['en', 'hi', 'gu'] as L[]) for (const self of GUIDES) {
      const block = guidesBlock(l, self.id, '../');
      for (const g of GUIDES) {
        if (g === self) expect(block, `${l} ${self.id}`).not.toContain(`href="../${g.path[l].slice(1)}"`);
        else expect(block, `${l} ${self.id}`).toContain(`<a href="../${g.path[l].slice(1)}">${g.text[l]}</a>`);
      }
      expect(block).toContain(`<a href="${STUDIO_URL}">`);
      expect(block).toContain(`<a href="${GRAHA_URL}">Sakred Graha</a>`);
      expect(block).toContain((UI as any)[l]['graha.body']); // Graha in the app's own words about it
      expect(block).toContain(GUIDES_LEAD[l]);
      expect(block, 'no price').not.toMatch(/[$₹€£]|CAD|INR|\bRs\b/);
    }
    expect(STUDIO_URL).toBe('https://www.sakredstudio.ca/apps/shubhdate');
    expect(GRAHA_URL).toBe('https://graha.sakredstudio.ca');
  });

  it('every guide address is a page that exists in public/, in all three languages', () => {
    for (const g of GUIDES) for (const l of ['en', 'hi', 'gu'] as L[]) {
      expect(g.path[l], g.id).toMatch(l === 'en' ? /^\/[a-z0-9-]+\/$/ : new RegExp(`^/${l}/[a-z0-9-]+/$`));
      expect(existsSync(new URL(`public${g.path[l]}index.html`, root)), `${g.id} ${l}`).toBe(true);
    }
  });

  it('Hindi and Gujarati link texts use only words the app already has in its i18n files', () => {
    for (const l of ['hi', 'gu'] as const) {
      const have = JSON.stringify((UI as any)[l]) + JSON.stringify(TERMS);
      for (const g of GUIDES) for (const w of g.text[l].split(/\s+/).filter(x => !/^\d+$/.test(x))) expect(have.includes(w), `${l} ${g.id}: ${w}`).toBe(true);
    }
  });
});

// G1-5: "Hindu festivals 2027", "Ekadashi 2027", "Purnima 2027" and "Amavasya 2027" in English, Hindi and Gujarati, written by
// tools/dev/festival-pages.ts, ekadashi-pages.ts, purnima-pages.ts and amavasya-pages.ts (shared shell: year-pages.ts).
describe('G1-5: the four 2027 lists in three languages', () => {
  const LISTS = [['festivals', FEST], ['ekadashi', EKA], ['purnima', PUR], ['amavasya', AMA]] as const;
  const LANGS3 = ['en', 'hi', 'gu'] as const;
  const built = LISTS.flatMap(([, g]) => g.build());
  const file = (id: string, l: L) => `public${guidePath(id, l)}index.html`;

  it('twelve new pages (106 in all, with the Toronto page); each committed page is exactly what its generator writes from the engine', () => {
    expect(built.map(p => p.path).sort()).toEqual(LISTS.flatMap(([id]) => LANGS3.map(l => file(id, l))).sort());
    for (const p of built) expect(read(p.path), p.path).toBe(p.html);
    expect(ALL.length).toBe(106);
  });

  it('the head: canonical is the page\'s own address as GitHub Pages serves it, hreflang en, hi, gu and x-default', () => {
    for (const [id] of LISTS) for (const l of LANGS3) {
      const html = read(file(id, l));
      expect(html, `${id} ${l}`).toContain(`<html lang="${l}">`);
      expect(html.match(/<link rel="canonical" href="(.*?)">/g), `${id} ${l}`).toEqual([`<link rel="canonical" href="${SITE}${guidePath(id, l)}">`]);
      for (const x of LANGS3) expect(html, `${id} ${l}`).toContain(`<link rel="alternate" hreflang="${x}" href="${SITE}${guidePath(id, x)}">`);
      expect(html, `${id} ${l}`).toContain(`<link rel="alternate" hreflang="x-default" href="${SITE}${guidePath(id, 'en')}">`);
      for (const x of LANGS3.filter(y => y !== l)) expect(html, `${id} ${l}`).toContain(`href="${'../'.repeat(l === 'en' ? 1 : 2)}${guidePath(id, x).slice(1)}" hreflang="${x}"`);
    }
  });

  it('a date is on a page only when Drik Panchang\'s New Delhi list has it too; the dates that differ are left out', () => {
    // festivals: all eleven that were read agree; the five added on 30 Dec 2026 wait until their 2027 dates are read there
    expect(FEST.LEFT_OUT.map(([id, , drik]) => [id, drik])).toEqual(['raksha_bandhan', 'janmashtami', 'ganesh_chaturthi', 'navratri', 'dussehra'].map(id => [id, undefined]));
    expect(FEST.ROWS.length).toBe(11);
    for (const f of FEST.ROWS) expect(FEST.DRIK[f.id], f.id).toBe(f.date);
    const holi = festivalDefs().find(d => d.id === 'holi')!;
    for (const l of LANGS3) expect(read(file('festivals', l)), l).toContain(`>${holi.names[l]}<`);
    // Ekadashi: 25 tithis, every fast date agrees
    expect(EKA.LEFT_OUT).toEqual([]);
    expect(EKA.ROWS.length).toBe(25);
    for (const r of EKA.ROWS) expect(r.listed, r.fast).toBe(EKA.DRIK.includes(r.fast));
    for (const l of LANGS3) {
      const html = read(file('ekadashi', l));
      expect(html, l).not.toContain('<td class="d">–</td>');
      expect(html.match(/<td class="d">/g)?.length, l).toBe(25);
    }
    // Purnima and Amavasya: every date agrees
    expect(PUR.DIFFERS).toEqual([[], []]);
    expect(PUR.ROWS.map(r => r.date)).toEqual(PUR.DRIK);
    expect(AMA.DIFFERS).toEqual([[], []]);
    expect(AMA.ROWS.map(r => r.date)).toEqual(AMA.DRIK);
    for (const l of LANGS3) { expect(read(file('purnima', l)).match(/<td class="d">/g)?.length, l).toBe(12); expect(read(file('amavasya', l)).match(/<td class="d">/g)?.length, l).toBe(13); }
  });

  it('a tithi row is the tithi panchang() gives: it stands at sunrise on its date, or begins within that day', () => {
    for (const [rows, num] of [[PUR.ROWS, [15]], [AMA.ROWS, [30]], [EKA.ROWS, [11, 26]]] as const) for (const r of rows) {
      const p = day(r.date);
      expect((num as readonly number[]).includes(r.num), r.date).toBe(true);
      expect(p.tithi.some(s => s.num === r.num), r.date).toBe(true);
      if (r.sunriseDays.length) { expect(r.sunriseDays[0], r.date).toBe(r.date); expect(p.tithi[0].num, r.date).toBe(r.num); }
      else { expect(r.start.getTime(), r.date).toBeGreaterThanOrEqual(p.sunrise.getTime()); expect(r.end.getTime(), r.date).toBeLessThanOrEqual(p.nextSunrise.getTime()); }
      expect(r.end.getTime()).toBeGreaterThan(r.start.getTime());
    }
  });

  it('month naming: English and Hindi use the engine\'s purnimanta name and say so in the app\'s words; Gujarati uses amanta', () => {
    for (const r of [...PUR.ROWS, ...AMA.ROWS, ...EKA.ROWS]) {
      expect(masaName('en', r.amanta, r.paksha), r.date).toBe(day(r.date).masa.purnimanta.name);
      expect(r.amanta, r.date).toBe(day(r.date).masa.amanta.name);
    }
    for (const d of festivalDefs().filter(x => x.purnimantaName)) { // the North Indian names the engine's own data gives
      const f = FEST.ENGINE.find(x => x.id === d.id)!; const [masa, paksha, tithi] = f.tithiLabel!.split(' ');
      expect(tithiText('en', masa, paksha as 'Shukla' | 'Krishna', tithi), d.id).toBe(d.purnimantaName);
    }
    expect(masaName('gu', 'Ashwina', 'Krishna')).toBe((TERMS as any).masa.gu[6]); // આસો: Gujarat keeps the amanta name
    expect(masaName('hi', 'Ashwina', 'Krishna')).toBe((TERMS as any).masa.hi[7]); // कार्तिक
    for (const [id] of LISTS) {
      for (const l of ['en', 'hi'] as const) { const html = read(file(id, l)); expect(html, `${id} ${l}`).toContain(renderCaveat('purnimanta_month_name', l)); expect(html, `${id} ${l}`).toContain((UI as any)[l]['settings.north']); }
      const gu = read(file(id, 'gu')); expect(gu, id).toContain((UI as any).gu['settings.west']); expect(gu, id).not.toContain((UI as any).gu['settings.north']);
      for (const l of LANGS3) expect(read(file(id, l)), `${id} ${l}`).toContain(`<h2>${(UI as any)[l]['report.conventions']}</h2>`);
    }
  });

  it('festival, tithi, paksha and month names on the Hindi and Gujarati pages are the app\'s own', () => {
    for (const l of ['hi', 'gu'] as const) {
      const fest = read(file('festivals', l));
      for (const f of FEST.ROWS) expect(fest, `${l} ${f.id}`).toContain(`<td>${festivalDefs().find(d => d.id === f.id)!.names[l]}</td>`);
      for (const [id, tithi] of [['ekadashi', 'Ekadashi'], ['purnima', 'Purnima'], ['amavasya', 'Amavasya']] as const) {
        const cells = [...read(file(id, l)).matchAll(/<tr><td class="d">.*?<\/td><td>(.*?)<\/td>/g)].map(m => m[1]);
        expect(cells.length, `${l} ${id}`).toBeGreaterThan(0);
        for (const c of cells) {
          const words = c.split(' ');
          expect((TERMS as any).masa[l], c).toContain(words[0]);
          expect(words[words.length - 1], c).toBe((TERMS as any).tithi[l][tithi]);
          if (words.length === 3) expect(Object.values((TERMS as any).paksha[l]), c).toContain(words[1]);
        }
      }
    }
  });

  it('what is free and paid is said only in the FREE_FAQ words, and no price is named', () => {
    for (const [id] of LISTS) for (const l of LANGS3) {
      const html = read(file(id, l)); const body = html.slice(html.indexOf('<body>'));
      expect(html, `${id} ${l}`).not.toMatch(/[$₹€£]|\bCAD\b|\bINR\b|\bRs\b|"price"|"offers"/);
      expect(body.split(FREE_FAQ[l][1]).length - 1, `${id} ${l}`).toBe(1);
      // outside that answer and the guides block (whose words are checked in G1-4) nothing speaks of free, paid, plans or reports
      expect(body.replace(FREE_FAQ[l][0], '').replace(FREE_FAQ[l][1], '').replace(/<aside class="guides">[\s\S]*?<\/aside>/, ''), `${id} ${l}`).not.toMatch(/\bpaid\b|\bfree\b|सशुल्क|मुफ़्त|પૈસાથી|મફત|Family plan|report|रिपोर्ट|રિપોર્ટ/i);
      expect(html, `${id} ${l}`).toContain(PLACE_LINE[l]);
    }
  });

  it('sitemap.xml: 110 addresses (G2-3c added /widgets/, then the Toronto page), each once, the twelve new ones among them, and every address is a file the site serves', () => {
    const locs = [...read('public/sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
    expect(locs.length).toBe(110);
    expect(new Set(locs).size).toBe(110);
    for (const [id] of LISTS) for (const l of LANGS3) expect(locs, `${id} ${l}`).toContain(`${SITE}${guidePath(id, l)}`);
    for (const loc of locs) {
      expect(loc.startsWith(`${SITE}/`), loc).toBe(true);
      const path = loc.slice(SITE.length);
      // GitHub Pages serves a folder's index.html at the folder address; the home page is the built app (app/index.html)
      const served = path === '/' ? 'app/index.html' : path.endsWith('/') ? `public${path}index.html` : `public${path}`;
      expect(existsSync(new URL(served, root)), loc).toBe(true);
    }
  });

  it('the service worker does not precache a search page (its shell list is unchanged)', () => {
    const sw = read('public/sw.js');
    const shell = sw.match(/const SHELL = \[(.*?)\];/)![1];
    expect(shell).toBe("'./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/mark-84.png', './hero.webp', './report-lotus.webp', './privacy.html', './refunds.html', './pulse.js', './ios-hint.js'");
    for (const g of GUIDES) for (const l of LANGS3) expect(sw, g.id).not.toContain(g.path[l].slice(1, -1));
  });
});

describe('B12/19: a pull request never cancels a main deploy', () => {
  const wf = read('.github/workflows/deploy.yml');
  it('the run group includes the event, PR runs alone are cancelled, deploys are never cancelled', () => {
    expect(wf).toMatch(/group: build-\$\{\{ github\.event_name \}\}-\$\{\{ github\.ref \}\}/);
    expect(wf).toMatch(/cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}/);
    expect(wf).toMatch(/group: pages-deploy\n\s+cancel-in-progress: false/);
    expect(wf).not.toMatch(/group: pages\n/);
  });
});

describe('B12/38, 60: the repo TWA manifest matches the shipped 1.0.3', () => {
  it('webview fallback, version code at least 4', () => {
    expect(existsSync(new URL('twa/twa-manifest.json', root))).toBe(true);
    const m = JSON.parse(read('twa/twa-manifest.json'));
    expect(m.fallbackType).toBe('webview');
    expect(m.appVersionCode).toBeGreaterThanOrEqual(4);
    expect(m.appVersionName).toBe('1.0.3');
  });
});

// Review 2026-12-12 R7, R10, R15, R16, R19, L3: the privacy pages say what the purchase code sends and keeps.
describe('privacy wording matches the purchase code', () => {
  const privacy = read('public/privacy.html'), about = read('app/screens/about.ts');
  it('privacy.html and the in-app screen list the same facts', () => {
    for (const s of ["Google's order number", 'one-way hash of the purchase token', 'Stripe keeps them with the payment', 'the server does not store it', 'current prices', '90 days', 'first 8 characters of the device id', 'Delete my data']) {
      expect(privacy, s).toContain(s);
    }
    for (const s of ["Google's order number", 'Stripe keeps them with the payment', 'the server does not store it', 'current prices', '90 days', 'first 8 characters of the device id', 'Delete my data']) expect(about, s).toContain(s);
    for (const s of [privacy, about]) expect(s).not.toMatch(/never receives|only a one-way hash of the token and that id|The only network requests/);
    expect(privacy).toContain('Effective 2026-12-15');
  });
  it('the refunds page and the Stripe checkout terms carry the company phone number', () => {
    const refunds = read('public/refunds.html');
    expect(refunds.match(/365-517-0055/g)?.length).toBe(2);
    expect(refunds).toContain('href="tel:+13655170055"');
    const terms = read('worker/src/web.ts').match(/CHECKOUT_TERMS = '([^']*)'/)?.[1] ?? '';
    expect(terms).toContain('office@sakredstudio.ca, 365-517-0055.');
    expect(terms.length).toBeLessThanOrEqual(1200); // Stripe's limit for the note above the Pay button
  });
  it('refunds, listing and Data safety no longer understate it', () => {
    expect(read('public/refunds.html')).not.toMatch(/contains no personal details/);
    expect(read('store/listing-en.md')).not.toMatch(/Only anonymous counts are kept/);
    expect(read('store/data-safety.md')).toMatch(/\| Financial info → \*\*Purchase history\*\*[^|]*\| \*\*Yes\*\* \| No \|/);
  });
  it('R17, R18: one set of accuracy and language claims', () => {
    expect(about).toContain('17 hand-read Drik Panchang pages');
    expect(read('store/listing-en.md')).toContain('Hindi, Gujarati and English in full; Hinglish mostly; Marathi, Tamil, Telugu, Bengali and Kannada menus only (beta).');
  });
});
