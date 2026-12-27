// The calendar view of the Festivals page: the HTML it prints for a month.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { calendarHtml, dayDetail, firstPick, viewSwitch, neighbour, monthKey, type CalMonth, type CalDay, type CalText } from '../../app/festival-calendar.ts';
import UI from '../../i18n/ui.json' with { type: 'json' };

const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const en = (UI as any).en;
const x: CalText = { esc, t: (k, v) => String(en[k] ?? k).replace(/\{(\w+)\}/g, (_, n) => String(v?.[n] ?? '')), monthTitle: (y, m) => `M${m} ${y}`, fmtDate: iso => `D:${iso}` };

function month(year = 2027, mo = 1, firstDow = 5, n = 31): CalMonth {
  const days: CalDay[] = Array.from({ length: n }, (_, i) => ({
    date: `${year}-${String(mo).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`, day: i + 1, dow: (firstDow + i) % 7,
    tithi: `T${i + 1}`, tithiFull: `Shukla T${i + 1}`, nakshatra: `N${i + 1}`, moon: null, fests: [],
  }));
  return { year, month: mo, days, weekdays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(s => ({ en: s, local: s + 'day' })), masa: ['Pausha', 'Magha'], samvat: { system: 'vikram', years: [2083] } };
}

describe('calendarHtml', () => {
  const m = month();
  m.days[13].fests = [{ id: 'makar', name: 'Makar <b>Sankranti</b>', vrat: false }];
  m.days[1].fests = [{ id: 'ekadashi', name: 'Ekadashi', vrat: true }];
  m.days[20].moon = 'full';
  const html = calendarHtml(m, '2027-01-10', '2027-01-14', x);
  it('prints one button for each day and blanks to fill the weeks', () => {
    expect(html.match(/<button type="button" role="gridcell"/g)).toHaveLength(31);
    expect(html.match(/class="cal-cell empty"/g)).toHaveLength(5 + 6); // five before Friday the 1st, six after Sunday the 31st
    expect(html.match(/role="columnheader"/g)).toHaveLength(7);
  });
  it('tints a festival day, marks a fast day, today and the picked day', () => {
    expect(html).toMatch(/class="cal-cell fest sel" data-date="2027-01-14"/);
    expect(html).toMatch(/class="cal-cell vrat" data-date="2027-01-02"/);
    expect(html).toMatch(/class="cal-cell sun today" data-date="2027-01-10"/);
    expect(html).toMatch(/data-date="2027-01-21"[^>]*>[\s\S]*?🌕/);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
  });
  it('never prints a name as HTML', () => {
    expect(html).not.toContain('<b>Sankranti</b>');
    expect(html).toContain('Makar &lt;b&gt;Sankranti&lt;/b&gt;');
  });
  it('names the month, its lunar months and the year, and links the months beside it', () => {
    expect(html).toContain('<h2 class="cal-title">M1 2027</h2>');
    expect(html).toContain('Pausha – Magha · Vikram Samvat 2083');
    expect(html).toContain('href="#/festivals/calendar/2026-12"');
    expect(html).toContain('href="#/festivals/calendar/2027-02"');
    expect(html).toContain(`aria-label="${en['cal.prev']}"`); expect(html).toContain(`aria-label="${en['cal.next']}"`);
  });
  it('shows the picked day under the grid', () => {
    expect(html).toMatch(/id="cal-detail"[^>]*><div class="cal-detail-date">D:2027-01-14<\/div>/);
  });
  it('drops a weekday name that only repeats the English one, and keeps another language', () => {
    expect(html).not.toContain('cal-wd-local'); // "Sunday" starts with "Sun"
    const gu = month(); gu.weekdays = gu.weekdays.map(w => ({ en: w.en, local: 'રવિ' }));
    expect(calendarHtml(gu, '2027-01-10', '2027-01-10', x).match(/class="cal-wd-local">રવિ</g)).toHaveLength(7);
  });
  it('offers "This month" only when today is in another month', () => {
    expect(html).not.toContain('cal-back');
    expect(calendarHtml(m, '2026-12-27', '2027-01-14', x)).toContain(`class="btn btn-outline btn-small">${en['cal.thisMonth']}</a>`);
  });
  it('says Shaka for the south', () => {
    const s = month(); s.samvat = { system: 'shaka', years: [1948, 1949] };
    expect(calendarHtml(s, '2027-01-10', '2027-01-10', x)).toContain('Shaka Samvat 1948–1949');
  });
});

describe('small parts', () => {
  it('picks today, else the first festival day, else the 1st', () => {
    const m = month();
    expect(firstPick(m, '2027-01-09')).toBe('2027-01-09');
    expect(firstPick(m, '2026-12-27')).toBe('2027-01-01');
    m.days[1].fests = [{ id: 'ekadashi', name: 'Ekadashi', vrat: true }];
    m.days[13].fests = [{ id: 'makar', name: 'Makar Sankranti', vrat: false }];
    expect(firstPick(m, '2026-12-27')).toBe('2027-01-14'); // a monthly fast is not what opens the page
  });
  it('lists a day\'s festivals, or says there is none', () => {
    const d = month().days[0];
    expect(dayDetail(d, x)).toContain(en['cal.none']);
    const f = { ...d, moon: 'new' as const, fests: [{ id: 'a', name: 'A & B', vrat: false }, { id: 'purnima', name: 'Purnima', vrat: true }] };
    const h = dayDetail(f, x);
    expect(h).toContain('🌑 D:2027-01-01'); expect(h).toContain('<div class="cal-detail-fest">A &amp; B</div>'); expect(h).toContain('<div class="cal-detail-fest vrat">Purnima</div>');
    expect(h).not.toContain(en['cal.none']);
    expect(h).toContain('Shukla T1'); expect(h).toContain('N1');
  });
  it('steps months across a year end', () => {
    expect(neighbour(2026, 12, 1)).toBe('2027-01'); expect(neighbour(2027, 1, -1)).toBe('2026-12'); expect(monthKey(2027, 3)).toBe('2027-03');
  });
  it('marks the open view in the switch', () => {
    expect(viewSwitch('calendar', x)).toMatch(/href="#\/festivals\/calendar" class="seg on" aria-current="page"/);
    expect(viewSwitch('list', x)).toMatch(/href="#\/festivals" class="seg on" aria-current="page"/);
  });
});

describe('wiring, texts and the garland', () => {
  const main = readFileSync(new URL('../../app/main.ts', import.meta.url), 'utf8');
  it('the Festivals route opens the calendar and both views carry the switch', () => {
    expect(main).toContain("case 'festivals': return renderFestivals(arg, rest[0]);");
    expect(main).toContain("if (sub === 'calendar') return renderFestCalendar(monthArg);");
    expect(main.match(/viewSwitch\('list', calText\(\)\)/g)).toHaveLength(2);
    expect(main).toContain("viewSwitch('calendar', calText())");
    expect(main).toContain('parseMonth(monthArg) ?? parseMonth(today.slice(0, 7))!');
  });
  it('every new text is in the four full languages', () => {
    for (const lang of ['en', 'hi', 'gu', 'hinglish']) for (const k of ['fest.viewList', 'fest.viewCalendar', 'cal.prev', 'cal.next', 'cal.thisMonth', 'cal.vikram', 'cal.shaka', 'cal.hint', 'cal.none', 'cal.atSunrise'])
      expect((UI as any)[lang][k], `${lang} ${k}`).toBeTruthy();
    for (const lang of ['en', 'hi', 'gu', 'hinglish']) { expect((UI as any)[lang]['cal.vikram']).toContain('{n}'); expect((UI as any)[lang]['cal.shaka']).toContain('{n}'); }
  });
  it('the garland is our own file, sits inside the top bar, and shows only on a wide screen', () => {
    const html = readFileSync(new URL('../../app/index.html', import.meta.url), 'utf8');
    expect(html).toMatch(/<header class="topbar">\s*<a href="#\/today" class="brand">[\s\S]*?<\/a>\s*<div class="garland" aria-hidden="true"><\/div>\s*<div class="top-actions">/);
    expect(html.match(/class="garland"/g)).toHaveLength(1);
    expect(existsSync(new URL('../../public/garland.svg', import.meta.url))).toBe(true);
    const svg = readFileSync(new URL('../../public/garland.svg', import.meta.url), 'utf8');
    expect(svg).not.toMatch(/<script|<image|href="http|xlink:href="http|<foreignObject/);
    const css = readFileSync(new URL('../../app/styles.css', import.meta.url), 'utf8');
    // The built stylesheet lives in /assets/, so a relative address would look for /assets/garland.svg (seen live, 27 Dec 2026).
    expect(css).toContain("url('/garland.svg')");
    expect(css).not.toMatch(/url\(['"]?\.\.?\//);
    expect(css).toMatch(/\n\.garland \{ display: none; \}\n@media \(min-width: 1100px\) \{\n  \.garland \{ display: block;/);
  });
});
