// The "Ask your chart" line (demand test, 28 Dec 2026): English only, on Today only, and never inside the Play app.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

const main = fs.readFileSync(new URL('../../app/main.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

describe('the "Ask your chart" line', () => {
  it('is an idea, points at the live page and shows in English only', () => {
    expect(main).toContain("const GRAHA_URL = 'https://graha.sakredstudio.ca/';");
    expect(main).toContain('const ASK_CHART_URL = `${GRAHA_URL}ask-your-chart`;');
    expect(main).toMatch(/const askChartLine = \(\) => S\.lang === 'en' \? `[^`]*An idea we are testing: /);
  });
  it('is written only after the Play app check, on Today', () => {
    const fn = /async function mountGrahaPromo[\s\S]*?\n}/.exec(main)![0];
    expect(fn.indexOf('await isPlayApp()) return;')).toBeGreaterThan(0);
    expect(fn.indexOf('askChartLine()')).toBeGreaterThan(fn.indexOf('await isPlayApp()) return;'));
    expect(fn).toContain("medium === 'today' ? askChartLine() : ''");
    expect(main.split('askChartLine()').length).toBe(2);
  });
});
