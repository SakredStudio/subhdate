// A first visit on a phone, 360 px wide: what a new person meets before the first useful result.
// main.ts builds its screens on a real page, so it cannot be loaded here. These tests read what ships: the screen
// templates in app/main.ts, the stylesheet, and the small pure helpers the screens call.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import UI from '../../i18n/ui.json' with { type: 'json' };
import { firstRunTarget, firstRunGo } from '../../app/first-run.ts';

const read = (p: string) => fs.readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const main = read('../../app/main.ts');
const css = read('../../app/styles.css');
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
