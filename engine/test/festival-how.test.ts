// Each Festivals card ends with one plain line on how its day is chosen (fest.how.<id>).
// The `source` text in festivals.json is written for developers and must never reach that card (30 Dec 2026:
// Makar Sankranti showed "(so Makar Sankranti 2027-01-15)" under the correct Toronto date, 14 January).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { festivalDefs, festivals } from '../festivals.ts';
import UI from '../../i18n/ui.json' with { type: 'json' };

const LANGS = ['en', 'hi', 'gu'] as const;
const cards = festivalDefs().filter(d => !d.recurring).map(d => d.id);

describe('how each festival day is chosen', () => {
  it('covers the sixteen festivals that get a card', () => { expect(cards).toHaveLength(16); });
  for (const lang of LANGS) for (const id of cards) it(`${lang}: ${id} has a plain line`, () => {
    const s = (UI as any)[lang][`fest.how.${id}`];
    expect(typeof s).toBe('string'); expect(s.length).toBeGreaterThan(10);
    expect(s).not.toMatch(/\d|research|UNVERIFIED|Drik|§|\[|section|sources/i);
    if (lang !== 'en') expect(s).not.toMatch(/[A-Za-z]/);
  });
  it('names every puja window of 2026 to 2028 in words, in each language', () => {
    const toronto = { lat: 43.7001, lon: -79.4163, tz: 'America/Toronto', name: 'Toronto' };
    const labels = new Set<string>();
    for (const y of [2026, 2027, 2028]) for (const f of festivals(`${y}-01-01`, `${y}-12-31`, toronto, { withDiaspora: false })) if (f.window) labels.add(f.window.label);
    expect([...labels].sort()).toEqual(['aparahna', 'day', 'madhyahna', 'moonrise', 'nishita', 'pradosha', 'punya_kaal', 'purvahna', 'rakhi']);
    for (const lang of LANGS) for (const l of labels) {
      const s = (UI as any)[lang][`fest.win.${l}`];
      expect(typeof s, `${lang} ${l}`).toBe('string'); expect(s).not.toContain('_');
      if (lang !== 'en') expect(s).not.toMatch(/[A-Za-z]/);
    }
  });
  it('the lines with a time or a date are in every language, with the same placeholder', () => {
    for (const [k, ph] of [['fest.bhadraRakhi', '{time}'], ['fest.alsoVaishnava', '{date}']]) for (const lang of [...LANGS, 'hinglish']) expect((UI as any)[lang][k].match(/\{\w+\}/g), `${lang} ${k}`).toEqual([ph]);
  });
  it('the card uses that line, not the source text', () => {
    const main = readFileSync(new URL('../../app/main.ts', import.meta.url), 'utf8');
    const card = main.slice(main.indexOf('const festCard ='), main.indexOf('const ekRow ='));
    expect(card).toContain('fest.how.${f.id}'); expect(card).not.toContain('f.source');
    expect(card).toContain('fest.win.${f.window.label}'); expect(card).not.toContain('esc(f.window.label)');
  });
});
