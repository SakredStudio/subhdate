// The Festivals page: the closest three dates of each kind are shown, the rest sit behind "View more".
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { nearest, moreBlock, FEST_SHOWN } from '../../app/festival-list.ts';
import UI from '../../i18n/ui.json' with { type: 'json' };

const d = (date: string, id = 'x') => ({ date, id });

describe('nearest', () => {
  it('shows three by default', () => { expect(FEST_SHOWN).toBe(3); });
  it('keeps today, drops earlier days, and splits after the third', () => {
    const list = [d('2026-12-24'), d('2026-12-26'), d('2026-12-27'), d('2027-01-03'), d('2027-01-14'), d('2027-02-01')];
    const r = nearest(list, '2026-12-27');
    expect(r.shown.map(f => f.date)).toEqual(['2026-12-27', '2027-01-03', '2027-01-14']);
    expect(r.rest.map(f => f.date)).toEqual(['2027-02-01']);
  });
  it('sorts by date, so the closest come first even from an unsorted list', () => {
    const r = nearest([d('2027-03-01'), d('2027-01-01'), d('2027-02-01'), d('2027-01-15')], '2026-12-27');
    expect(r.shown.map(f => f.date)).toEqual(['2027-01-01', '2027-01-15', '2027-02-01']);
    expect(r.rest.map(f => f.date)).toEqual(['2027-03-01']);
  });
  it('gives an empty rest when three or fewer are coming', () => {
    expect(nearest([d('2027-01-01'), d('2027-01-02')], '2026-12-27')).toEqual({ shown: [d('2027-01-01'), d('2027-01-02')], rest: [] });
    expect(nearest([d('2026-01-01')], '2026-12-27')).toEqual({ shown: [], rest: [] });
  });
  it('does not change the list it was given', () => {
    const list = [d('2027-03-01'), d('2027-01-01')]; nearest(list, '2026-12-27');
    expect(list.map(f => f.date)).toEqual(['2027-03-01', '2027-01-01']);
  });
});

describe('moreBlock', () => {
  it('prints nothing when there is nothing more', () => { expect(moreBlock('a', '', 0, 'More', 'Less')).toBe(''); });
  it('hides the rest and names it on the button', () => {
    const h = moreBlock('fest-more-ek', '<div class="row">r</div>', 9, 'View more (9)', 'View less');
    expect(h).toContain('<div id="fest-more-ek" hidden><div class="row">r</div></div>');
    expect(h).toContain('data-more="fest-more-ek"');
    expect(h).toContain('aria-expanded="false"');
    expect(h).toContain('aria-controls="fest-more-ek"');
    expect(h).toContain('>View more (9)</button>');
    expect(h).toContain('data-less-text="View less"');
  });
});

describe('the Festivals screen uses them', () => {
  const main = readFileSync(new URL('../../app/main.ts', import.meta.url), 'utf8');
  it('splits festivals, Ekadashi and Purnima, and wires the buttons', () => {
    expect(main).toMatch(/const main = nearest\(.*const ek = nearest\(.*const pu = nearest\(/);
    for (const id of ['fest-more-main', 'fest-more-ek', 'fest-more-pu']) expect(main).toContain(`more('${id}'`);
    expect(main).toContain('wireMore(view);');
  });
  it('has both button texts in the four full languages, with the count in "more"', () => {
    for (const lang of ['en', 'hi', 'gu', 'hinglish']) {
      const u = (UI as any)[lang];
      expect(u['fest.more'], lang).toContain('{n}');
      expect(u['fest.less'], lang).toBeTruthy();
    }
  });
});
