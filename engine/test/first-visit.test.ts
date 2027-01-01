// A first visit on a phone, 360 px wide: what a new person meets before the first useful result.
// main.ts builds its screens on a real page, so it cannot be loaded here. These tests read what ships: the screen
// templates in app/main.ts, the stylesheet, and the small pure helpers the screens call.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import UI from '../../i18n/ui.json' with { type: 'json' };
import { firstRunTarget, firstRunGo } from '../../app/first-run.ts';
import { iosBannerDue } from '../../app/nudges.ts';
import { returnsToResults, muhurtaFormStart, deepMonthSearch, type MuhurtaDraft } from '../../app/muhurta-search.ts';

const read = (p: string) => fs.readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const main = read('../../app/main.ts');
const css = read('../../app/styles.css');
const reportCss = read('../../app/report.css');
/** The source of one top-level function of main.ts, from its name to its closing brace at the start of a line. */
const fn = (name: string) => {
  const m = new RegExp(`(?:async )?function ${name}\\([\\s\\S]*?\\n\\}`).exec(main);
  expect(m, `function ${name} in app/main.ts`).not.toBeNull();
  return m![0];
};

describe('first run: the way on is on the first screen', () => {
  const welcome = fn('renderWelcome');
  const at = (s: string) => { const i = welcome.indexOf(s); expect(i, `${s} on the first-run screen`).toBeGreaterThan(-1); return i; };

  it('the home city and the button that starts the app come before the nine languages', () => {
    // Nine language cells in two columns are five rows, about 360 px tall on a phone. With the button under them
    // the first screen showed no way on.
    expect(at('id="w-city"')).toBeLessThan(at('id="w-go"'));
    expect(at('id="w-go"')).toBeLessThan(at('class="lang-grid"'));
    expect(at('class="lang-grid"')).toBeLessThan(at('id="w-region"'));
  });
  it('the language list keeps its heading', () => {
    const between = welcome.slice(at('id="w-go"'), at('class="lang-grid"'));
    expect(between).toContain("t('settings.language')");
  });
  it('on a phone the first-run picture is smaller, so the button stays in view', () => {
    expect(welcome).toContain('class="hero first-run"');
    const rule = /@media \(max-width: 480px\) \{ \.hero\.first-run \.hero-art \{ width: (\d+)px; height: (\d+)px; \} \}/.exec(css);
    expect(rule, 'the phone rule for .hero.first-run .hero-art in app/styles.css').not.toBeNull();
    expect(Number(rule![1])).toBeLessThanOrEqual(140);
    expect(rule![2]).toBe(rule![1]);
  });
});

describe('first run: the button names the screen it opens', () => {
  const welcome = fn('renderWelcome');
  const TARGETS = ['milan', 'naam', 'muhurta', 'festivals', 'shagun'] as const;

  it('reads which screen the link asked for', () => {
    expect(firstRunTarget('#/festivals')).toBe('festivals');
    expect(firstRunTarget('#/festivals/calendar/2027-03')).toBe('festivals');
    expect(firstRunTarget('#/muhurta/vivaha/2027-05')).toBe('muhurta');
    expect(firstRunTarget('#/milan')).toBe('milan');
    expect(firstRunTarget('#/naam')).toBe('naam');
    expect(firstRunTarget('#/shagun/ev/1')).toBe('shagun');
    for (const h of ['', '#/today', '#/settings', '#/report', '#/saved', '#/festivalsx', '/festivals']) expect(firstRunTarget(h), h).toBeNull();
  });
  it('a link to the festivals, a muhurta search, the names or the register no longer gets a button that says "Today"', () => {
    expect(firstRunGo(null).key).toBe('nav.today');
    expect(firstRunGo('milan').key).toBe('milan.title');
    expect(firstRunGo('festivals').key).toBe('fest.title');
    expect(firstRunGo('muhurta').key).toBe('muhurta.title');
    expect(firstRunGo('naam').key).toBe('naam.title');
    expect(firstRunGo('shagun').key).toBe('shagun.title');
    for (const x of TARGETS) expect(firstRunGo(x).key, x).not.toBe('nav.today');
  });
  it('every label is a sentence the app already has, in English, Hindi, Gujarati and Hinglish', () => {
    const U = UI as unknown as Record<string, Record<string, string>>;
    for (const x of [null, ...TARGETS]) {
      const { icon, key } = firstRunGo(x);
      expect(icon.length, key).toBeGreaterThan(0);
      for (const lang of ['en', 'hi', 'gu', 'hinglish']) expect(typeof U[lang][key], `${lang} ${key}`).toBe('string');
    }
  });
  it('the first-run screen asks these two and no longer decides by itself', () => {
    expect(welcome).toContain('const deep = firstRunTarget(location.hash);');
    expect(welcome).toContain('const go = firstRunGo(deep);');
    expect(welcome).toContain('id="w-go">${go.icon} ${t(go.key)}</button>');
    expect(welcome).not.toContain("deep === 'milan' ?");
  });
});

describe('the "Add to Home Screen" note does not cover the tab bar', () => {
  const hint = read('../../public/ios-hint.js');
  const num = (re: RegExp, src: string, what: string) => { const m = re.exec(src); expect(m, what).not.toBeNull(); return Number(m![1]); };

  it('the note and the tab bar really do share the bottom of the window', () => {
    // the shared note: fixed, 12px above the bottom, on top of everything
    expect(hint).toContain("bar.id = 'sakred-ios-hint';");
    expect(hint).toContain("s.bottom = 'calc(12px + env(safe-area-inset-bottom, 0px))';");
    // the app's tab bar: fixed at the very bottom, --tab-h tall
    expect(css).toMatch(/\.tabbar \{ position: fixed; bottom: 0; left: 0; right: 0; height: var\(--tab-h\);/);
    expect(num(/--tab-h: (\d+)px;/, css, '--tab-h')).toBeGreaterThan(12);
  });
  it('once the tab bar is shown, the note sits above it', () => {
    expect(css).toContain('body[data-onboard="1"] #sakred-ios-hint { bottom: calc(var(--tab-h) + 12px + env(safe-area-inset-bottom, 0px)) !important; }');
    // route() sets data-onboard to "1" exactly when it shows the tab bar
    const route = fn('route');
    expect(route).toContain("document.getElementById('tabbar')!.style.display = S.onboarded ? '' : 'none';");
    expect(route).toContain("document.body.dataset.onboard = S.onboarded ? '1' : '0';");
  });
  it('a short message still shows over the note, and the note steps aside for an open sheet', () => {
    const noteZ = num(/s\.zIndex = '(\d+)';/, hint, 'the z-index of the note');
    const toastZ = num(/\.toast \{[^}]*z-index: (\d+);/, css, 'the z-index of .toast');
    expect(toastZ).toBeGreaterThan(noteZ);
    expect(toastZ).toBeLessThanOrEqual(2147483647);
    expect(css).toContain('body:has(#sheet-root .sheet) #sakred-ios-hint { display: none !important; }');
  });
  it('the note is not printed on a report (a fixed bar is repeated on every printed page)', () => {
    const print = reportCss.slice(reportCss.indexOf('@media print {'));
    const hidden = /([^{}]*)\{ display: none !important; \}/.exec(print);
    expect(hidden, 'the list of things a printed report leaves out').not.toBeNull();
    expect(hidden![1]).toContain('body[data-report] .tabbar');
    expect(hidden![1]).toContain('body[data-report] #sakred-ios-hint');
  });
});

describe('Today: the install banner shows only where its words are true', () => {
  it('its words are about an iPhone, in every language', () => {
    const U = UI as unknown as Record<string, Record<string, string>>;
    for (const lang of ['en', 'hi', 'gu', 'hinglish']) expect(U[lang]['ios.banner'], lang).toContain('iPhone');
  });
  it('an iPhone or iPad in a browser tab gets it, until it is closed', () => {
    expect(iosBannerDue({ ios: true, standalone: false, dismissed: false })).toBe(true);
    expect(iosBannerDue({ ios: true, standalone: false, dismissed: true })).toBe(false);
    expect(iosBannerDue({ ios: true, standalone: true, dismissed: false })).toBe(false);
  });
  it('an Android phone or a computer is not told to install on "your iPhone"', () => {
    expect(iosBannerDue({ ios: false, standalone: false, dismissed: false })).toBe(false);
    expect(iosBannerDue({ ios: false, standalone: true, dismissed: false })).toBe(false);
  });
  it('the Today screen asks it', () => {
    expect(fn('renderToday')).toContain("const showInstallBanner = iosBannerDue({ ios: isIos(), standalone: isStandalone(), dismissed: localStorage.getItem(IOS_DISMISS_KEY) === '1' });");
  });
});

describe('Find a muhurta: the ranked days come into view', () => {
  const muhurta = fn('renderMuhurta');

  it('after "Find dates" the list is scrolled to, while it loads and when it is there', () => {
    // The button sits at the end of a long form; the list is drawn under it, behind the tab bar.
    expect(muhurta).toContain('const run = async (show = true) => {');
    const run = muhurta.slice(muhurta.indexOf('const run = async (show = true) => {'), muhurta.indexOf("view.querySelector('#find')"));
    const loading = run.indexOf("t('muhurta.finding')"), first = run.indexOf("if (show) results.scrollIntoView({ behavior: 'smooth', block: 'nearest' });");
    const drawn = run.indexOf('renderResults(results);'), second = run.indexOf("if (show) results.scrollIntoView({ behavior: 'smooth', block: 'start' });");
    expect(loading).toBeGreaterThan(-1);
    expect(first).toBeGreaterThan(loading);
    expect(drawn).toBeGreaterThan(first);
    expect(second).toBeGreaterThan(drawn);
    expect(muhurta).toContain("view.querySelector('#find')!.addEventListener('click', () => { void run(); });");
  });
  it('a month link from a page ("Times for your city in May") shows its results too', () => {
    expect(muhurta).toContain('if (deepFrom) void run();');
  });
  it('"Back to results" lands on the results, not on the top of the form', () => {
    expect(returnsToResults('result')).toBe(true);
    expect(returnsToResults('report')).toBe(true);
    for (const from of ['today', 'muhurta', 'festivals', 'settings', 'saved', '', undefined]) expect(returnsToResults(from), String(from)).toBe(false);
    const route = fn('route');
    expect(route).toContain('const cameFrom = document.body.dataset.route;');
    expect(route.indexOf('const cameFrom = document.body.dataset.route;')).toBeLessThan(route.indexOf("document.body.dataset.route = path || 'today';"));
    expect(route).toContain("case 'muhurta': return renderMuhurta(arg, rest[0], returnsToResults(cameFrom));");
    expect(muhurta).toContain("else if (lastResult) { renderResults(results); if (showResults) results.scrollIntoView({ block: 'start' }); }");
  });
  it('the list stops below the top bar, which stays on screen, and above the tab bar', () => {
    expect(css).toMatch(/\.topbar \{ position: sticky; top: 0;/);
    const m = /#results \{ scroll-margin-top: (\d+)px; scroll-margin-bottom: calc\(var\(--tab-h\) \+ \d+px\); \}/.exec(css);
    expect(m, '#results scroll margins in app/styles.css').not.toBeNull();
    expect(Number(m![1])).toBeGreaterThanOrEqual(64);
  });
});

describe('Find a muhurta: changing the city keeps what was already chosen', () => {
  // Choosing a city draws the screen again (main.ts setCity calls route). The form used to come back as Wedding,
  // today + 60 days, Standard: a person who had picked "Griha Pravesh" and their dates, then their own city, searched
  // for a wedding without noticing.
  const EVENTS = ['vivaha', 'griha_pravesh', 'vahana'];
  const addDays = (iso: string, n: number) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
  const base = { hash: '#/muhurta', events: EVENTS, deepEvent: null, deep: null, draft: null, last: null, today: '2027-01-02', addDays };
  const draft: MuhurtaDraft = { hash: '#/muhurta', event: 'griha_pravesh', from: '2027-03-01', to: '2027-04-15', strictness: 'family', useBirth: false };

  it('a first visit starts as before: the first event, today and 60 days, standard', () => {
    expect(muhurtaFormStart(base)).toEqual({ event: undefined, from: '2027-01-02', to: '2027-03-03', strictness: 'standard', useBirth: true });
  });
  it('with no change on the form, the last search fills it, as before', () => {
    const last = { event: 'vahana', from: '2027-02-01', to: '2027-02-20' };
    expect(muhurtaFormStart({ ...base, last })).toEqual({ event: 'vahana', from: '2027-02-01', to: '2027-02-20', strictness: 'standard', useBirth: true });
  });
  it('what the person chose on the form comes back after the city is changed', () => {
    expect(muhurtaFormStart({ ...base, draft })).toEqual({ event: 'griha_pravesh', from: '2027-03-01', to: '2027-04-15', strictness: 'family', useBirth: false });
    // also over an earlier search
    expect(muhurtaFormStart({ ...base, draft, last: { event: 'vivaha', from: '2027-01-02', to: '2027-03-03' } }).event).toBe('griha_pravesh');
  });
  it('a month link from a page still opens its own event and month, whatever was chosen elsewhere', () => {
    const deep = deepMonthSearch('2027-05', '2027-01-02');
    const r = muhurtaFormStart({ ...base, hash: '#/muhurta/vivaha/2027-05', deepEvent: 'vivaha', deep, draft });
    expect(r).toEqual({ event: 'vivaha', from: '2027-05-01', to: '2027-05-31', strictness: 'standard', useBirth: true });
  });
  it('a change made on that linked form is kept too', () => {
    const deep = deepMonthSearch('2027-05', '2027-01-02');
    const onLink: MuhurtaDraft = { ...draft, hash: '#/muhurta/vivaha/2027-05' };
    expect(muhurtaFormStart({ ...base, hash: '#/muhurta/vivaha/2027-05', deepEvent: 'vivaha', deep, draft: onLink }).event).toBe('griha_pravesh');
  });
  it('an event the app does not have, or a date that is not a date, is not put back', () => {
    const odd: MuhurtaDraft = { ...draft, event: 'nothing', from: '', to: 'soon', strictness: 'x' };
    expect(muhurtaFormStart({ ...base, draft: odd })).toEqual({ event: undefined, from: '2027-01-02', to: '2027-03-03', strictness: 'standard', useBirth: false });
  });
  it('the screen keeps each choice as it is made, and starts from it', () => {
    const muhurta = fn('renderMuhurta');
    expect(main).toContain('let muhurtaDraft: MuhurtaDraft | null = null;');
    expect(muhurta).toContain('const start = muhurtaFormStart({ hash: location.hash, events: packs.map((p: any) => p.id), deepEvent: deepEv, deep, draft: muhurtaDraft, last: lastReq, today: todayIso(), addDays: addIso });');
    expect(muhurta).toContain("for (const id of ['#ev', '#from', '#to', '#strict']) view.querySelector(id)!.addEventListener('change', keepChoices);");
    expect(muhurta).toContain("useBirth?.addEventListener('click', () => { useBirth.classList.toggle('on'); keepChoices(); });");
    for (const v of ['family', 'standard', 'relaxed']) expect(muhurta).toContain(`<option value="${v}" \${start.strictness === '${v}' ? 'selected' : ''}>`);
    // a report opened again from "My reports" brings its own search: the kept choices belong to another one
    expect(fn('openMyReport')).toContain('muhurtaDraft = null;');
  });
});
