import { describe, it, expect } from 'vitest';
import R from '../../i18n/nakshatra-readings.json' with { type: 'json' };

describe('nakshatra readings (Compatibility Report)', () => {
  it('has all 27 nakshatras, each with symbol/deity, nature and partnership lines, in en, hi and gu', () => {
    for (const lang of ['en', 'hi', 'gu'] as const) {
      const list = (R as any)[lang] as string[][];
      expect(list).toHaveLength(27);
      for (const e of list) { expect(e).toHaveLength(3); for (const s of e) expect(s.trim().length).toBeGreaterThan(10); }
    }
  });
  it('keeps the symbol line first (English names the symbol and the deity)', () => {
    for (const e of R.en) expect(e[0]).toMatch(/^Symbol: .+ · Deity: .+/);
  });
});
