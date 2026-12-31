// "Hindu festivals 2027 in Toronto" (tools/dev/toronto-pages.ts).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { build, ROWS, NOT_YET, EARLIER, PATH, TORONTO, clock, timeText } from '../../tools/dev/toronto-pages.ts';
import { ROWS as DELHI_ROWS } from '../../tools/dev/festival-pages.ts';
import { FREE_FAQ, PLACE_LINE, SITE } from '../../tools/dev/page-copy.ts';
import { festivals, festivalDefs } from '../festivals.ts';
import { panchang } from '../panchanga.ts';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const html = read(`public${PATH}index.html`);

describe('the Toronto festival page', () => {
  it('is exactly what its generator writes from the engine', () => {
    const [p] = build(); expect(p.path).toBe(`public${PATH}index.html`); expect(html).toBe(p.html);
  });
  it('the eleven dates, compared by hand with Drik Panchang for Toronto on 30 December 2026', () => {
    expect(ROWS.map(f => `${f.id} ${f.date}`)).toEqual(['makar_sankranti 2027-01-14', 'vasant_panchami 2027-02-11', 'maha_shivaratri 2027-03-06', 'holika_dahan 2027-03-21', 'holi 2027-03-22',
      'karwa_chauth 2027-10-18', 'dhanteras 2027-10-26', 'diwali 2027-10-28', 'govardhan 2027-10-29', 'bhai_dooj 2027-10-30', 'devutthani_ekadashi 2027-11-09']);
  });
  it('the New Delhi column is the New Delhi page, and six dates are exactly one day earlier', () => {
    for (const f of ROWS) expect(DELHI_ROWS.find(d => d.id === f.id)!.date, f.id).toBe(f.diaspora!.delhiDate);
    expect(EARLIER.length).toBe(6);
    for (const f of EARLIER) expect(Date.parse(f.diaspora!.delhiDate) - Date.parse(f.date), f.id).toBe(86400000);
    expect(html).toContain('Six of these 11 festivals fall a day earlier');
  });
  it('the other GTA cities named share the dates, and their times differ by two minutes at most', () => {
    for (const [name, lat, lon] of [['Mississauga', 43.589, -79.6441], ['Brampton', 43.7315, -79.7624], ['Markham', 43.8561, -79.337], ['Vaughan', 43.8361, -79.4983], ['Scarborough', 43.7764, -79.2318]] as const) {
      expect(html).toContain(name);
      const there = festivals('2027-01-01', '2027-12-31', { lat, lon, tz: TORONTO.tz, name }, { region: 'north', withDiaspora: false });
      for (const f of ROWS) {
        const g = there.find(x => x.id === f.id)!; expect(g.date, `${name} ${f.id}`).toBe(f.date);
        if (f.window) for (const k of ['start', 'end'] as const) expect(Math.abs(+g.window![k] - +f.window[k]), `${name} ${f.id}`).toBeLessThan(120000);
      }
    }
  }, 30000);
  it('why Diwali differs: Amavasya runs after sunset on the 28th in Toronto, but begins after nightfall in New Delhi', () => {
    const t = panchang('2027-10-28', TORONTO, { region: 'north' }), a = t.tithi.find(x => x.num === 30)!;
    expect(clock(a.start)).toBe('11:18 a.m.'); expect(+a.start).toBeLessThan(+t.sunset); expect(+a.end).toBeGreaterThan(+t.sunset);
    const d = (x: string) => panchang(x, { lat: 28.6139, lon: 77.209, tz: 'Asia/Kolkata', name: 'New Delhi' });
    expect(+a.start - +d('2027-10-28').sunset).toBeGreaterThan(3 * 3600000);
    expect(+a.end).toBeGreaterThan(+d('2027-10-29').sunset);
  });
  it('times are on Toronto\'s clock, in winter and in summer time', () => {
    const at = (id: string) => timeText(ROWS.find(f => f.id === id)!);
    expect(at('diwali')).toBe('Pradosha 6:14 p.m. to 8:38 p.m.');
    expect(at('maha_shivaratri')).toBe('Nishita 12:03 a.m. to 12:53 a.m. (7 Mar)');
    expect(clock(new Date('2027-01-14T17:00:00Z'))).toBe('12:00 p.m.'); expect(clock(new Date('2027-07-14T04:05:00Z'))).toBe('12:05 a.m.');
  });
  it('names the festivals the app has and this page does not, and every other one is in the table', () => {
    // not compared with Drik Panchang for 2027 yet (CHECKED in toronto-pages.ts, DRIK in festival-pages.ts)
    expect(NOT_YET.map(f => f.id)).toEqual(['raksha_bandhan', 'janmashtami', 'ganesh_chaturthi', 'navratri', 'dussehra']);
    expect(html).toContain('Raksha Bandhan, Krishna Janmashtami, Ganesh Chaturthi, Sharad Navratri and Dussehra are in the app, but not in this list yet.');
    expect([...ROWS, ...NOT_YET].map(f => f.id).sort()).toEqual(festivalDefs().filter(d => !d.recurring).map(d => d.id).sort());
  });
  it('no month-naming line, because the table has no lunar months', () => { expect(html).not.toMatch(/purnimanta/); });
  it('its own address, no language twins, one share button that says Toronto', () => {
    expect(html).toContain(`<link rel="canonical" href="${SITE}${PATH}">`); expect(html).not.toContain('hreflang');
    const b = [...html.matchAll(/data-share-url="([^"]*)" data-share-text="([^"]*)"/g)]; expect(b).toHaveLength(1);
    expect(b[0][1]).toBe(SITE + PATH); expect(b[0][2]).toContain('dates for Toronto'); expect(b[0][2]).not.toContain('New Delhi');
    expect(html).not.toContain(PLACE_LINE.en); expect(html).toContain('src="../../page-share.js?v=1"');
  });
  it('the New Delhi page links here, and only the free-and-paid answer speaks of free or paid', () => {
    expect(read('public/hindu-festivals-2027/index.html')).toContain('<a href="toronto/">');
    const body = html.slice(html.indexOf('<body>')).replace(FREE_FAQ.en[0], '').replace(FREE_FAQ.en[1], '').replace(/<aside class="guides">[\s\S]*?<\/aside>/, '');
    expect(body).not.toMatch(/\bpaid\b|\bfree\b|\bplan\b|report|[$₹€£]/i);
  });
});
