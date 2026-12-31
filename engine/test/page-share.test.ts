// The share button on the festival, Ekadashi and wedding-date pages (tools/dev/page-copy.ts, public/page-share.js).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { SITE, SHARE_LABEL, shareText, type L } from '../../tools/dev/page-copy.ts';
import { guidePath, LANGS } from '../../tools/dev/year-pages.ts';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const page = (id: string, l: L) => read(`public${guidePath(id, l)}index.html`);
const button = (html: string) => [...html.matchAll(/<a [^>]*data-share-url="([^"]*)"[^>]*>([^<]*)<\/a>/g)];

describe('share button', () => {
  for (const id of ['festivals', 'ekadashi', 'vivah']) for (const l of LANGS) it(`${id} ${l}: one button, its own address, New Delhi said`, () => {
    const html = page(id, l); const url = SITE + guidePath(id, l);
    const found = button(html); expect(found).toHaveLength(1);
    expect(found[0][1]).toBe(url); expect(found[0][2]).toBe(SHARE_LABEL[l]);
    expect(html).toContain(`<link rel="canonical" href="${url}">`);
    const text = shareText(l, id);
    expect(found[0][0]).toContain(`data-share-text="${text}"`);
    expect(text).toMatch({ en: /New Delhi/, hi: /नई दिल्ली/, gu: /નવી દિલ્હી/ }[l]);
    const wa = new URL(/href="([^"]*)"/.exec(found[0][0])![1]);
    expect(wa.origin).toBe('https://wa.me'); expect(wa.searchParams.get('text')).toBe(`${text} ${url}`);
    expect(html.match(/page-share\.js/g)).toHaveLength(1);
    expect(html).toContain(`src="${'../'.repeat(l === 'en' ? 1 : 2)}page-share.js?v=1" defer`);
  });
  it('is not on the other list pages', () => { for (const id of ['purnima', 'amavasya', 'griha']) for (const l of LANGS) expect(page(id, l)).not.toContain('page-share'); });

  // run the real file with a stand-in page
  function run(share?: (d: any) => Promise<void>) {
    let click: any; const opened: string[] = [];
    const a = { href: 'https://wa.me/?text=x', dataset: { shareText: 'T', shareUrl: 'U' }, addEventListener: (_: string, f: any) => { click = f; } };
    vm.runInNewContext(read('public/page-share.js'), { document: { title: 'D', querySelectorAll: () => [a] }, navigator: share ? { share } : {}, window: { open: (u: string) => opened.push(u) } });
    return { click, opened };
  }
  const press = async (click: any) => { let stopped = false; click({ preventDefault: () => { stopped = true; } }); await new Promise(r => setTimeout(r, 0)); return stopped; };
  it('without a share menu the plain WhatsApp link is left alone', () => expect(run().click).toBeUndefined());
  it('with one, it opens the menu with this page', async () => {
    const got: any[] = []; const { click, opened } = run(async d => { got.push({ ...d }); });
    expect(await press(click)).toBe(true); expect(got).toEqual([{ title: 'D', text: 'T', url: 'U' }]); expect(opened).toEqual([]);
  });
  it('closing the menu does nothing; a real failure falls back to WhatsApp', async () => {
    const closed = run(() => Promise.reject({ name: 'AbortError' })); await press(closed.click); expect(closed.opened).toEqual([]);
    const failed = run(() => Promise.reject({ name: 'NotAllowedError' })); await press(failed.click); expect(failed.opened).toEqual(['https://wa.me/?text=x']);
  });
});
