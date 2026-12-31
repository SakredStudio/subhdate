// Each Festivals card ends with one plain line on how its day is chosen (fest.how.<id>).
// The `source` text in festivals.json is written for developers and must never reach that card (30 Dec 2026:
// Makar Sankranti showed "(so Makar Sankranti 2027-01-15)" under the correct Toronto date, 14 January).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { festivalDefs } from '../festivals.ts';
import UI from '../../i18n/ui.json' with { type: 'json' };

const LANGS = ['en', 'hi', 'gu'] as const;
const cards = festivalDefs().filter(d => !d.recurring).map(d => d.id);

describe('how each festival day is chosen', () => {
  it('covers the eleven festivals that get a card', () => { expect(cards).toHaveLength(11); });
  for (const lang of LANGS) for (const id of cards) it(`${lang}: ${id} has a plain line`, () => {
    const s = (UI as any)[lang][`fest.how.${id}`];
    expect(typeof s).toBe('string'); expect(s.length).toBeGreaterThan(10);
    expect(s).not.toMatch(/\d|research|UNVERIFIED|Drik|§|\[|section|sources/i);
    if (lang !== 'en') expect(s).not.toMatch(/[A-Za-z]/);
  });
  it('the card uses that line, not the source text', () => {
    const main = readFileSync(new URL('../../app/main.ts', import.meta.url), 'utf8');
    const card = main.slice(main.indexOf('const festCard ='), main.indexOf('const ekRow ='));
    expect(card).toContain('fest.how.${f.id}'); expect(card).not.toContain('f.source');
  });
});
