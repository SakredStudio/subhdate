// Review 2026-12-12, C1–C5, B12 (50, 51, 19, 38/60): the generated search pages, the kundli pages, the deploy workflow
// and the repo's TWA manifest say what is true. Reads the committed files; regenerate pages with the tools/dev scripts.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { FREE_FAQ, PLACE } from '../../tools/dev/page-copy.ts';
import NAMES from '../data/names.json' with { type: 'json' };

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
const ALL = pages('public');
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
    expect(n).toBe(81 + 3 + 3 + 3); // 81 star pages (the 3 hubs have no FAQ), kundli, vivah, griha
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
      ['public/griha-pravesh-muhurat-2027/index.html', 'en'], ['public/hi/griha-pravesh-muhurat-2027/index.html', 'hi'], ['public/gu/griha-pravesh-muhurat-2027/index.html', 'gu']] as const) {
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
