import { describe, it, expect } from 'vitest';
import { gunaMilan, type Compatibility } from '../compatibility.ts';
import { localizeMilan } from '../milan-i18n.ts';

// Every pair of pada midpoints plus the eka-pada edge (same nakshatra, Moons under one pada apart): this reaches
// every value and every detail/note code the engine can emit.
const PADA = 360 / 108;
function all(): Compatibility[] {
  const out: Compatibility[] = [];
  const mangal = { bride: null, groom: null, note: 'x' };
  for (let a = 0; a < 108; a++) for (let b = 0; b < 108; b += 3) {
    const g = gunaMilan((a + 0.5) * PADA, (b + 0.5) * PADA);
    out.push({ ...g, ambiguous: false, mangal });
  }
  for (let a = 0; a < 108; a++) out.push({ ...gunaMilan((a + 0.2) * PADA, (a + 0.6) * PADA), ambiguous: false, mangal });
  return out;
}
const pairs = all();
const latin = /[A-Za-z]{3,}/;

describe('Guna Milan in Hindi and Gujarati', () => {
  it('reaches every note code, including the cancellations', () => {
    const codes = new Set(pairs.flatMap(p => p.noteItems.map(n => n.code)));
    for (const c of ['ekaPada', 'nadiSameNak', 'nadiSameRashi', 'nadiDosha', 'bhakootCancelledSame', 'bhakootCancelledFriends', 'bhakootDosha', 'bhakootStrict']) expect(codes).toContain(c);
    for (const p of pairs) expect(p.noteItems.length).toBe(p.notes.length);
  });

  for (const lang of ['hi', 'gu'] as const) {
    it(`${lang}: no English left in names, values, details or notes`, () => {
      for (const p of pairs) {
        const r = localizeMilan(p, lang);
        for (const k of r.kootas) for (const s of [k.name, k.bride, k.groom, k.detail]) expect(s, `${k.id}: ${s}`).not.toMatch(latin);
        for (const n of r.notes) expect(n).not.toMatch(latin);
        expect(r.mangal.note).not.toMatch(latin);
        expect(r.kootas.map(k => k.score)).toEqual(p.kootas.map(k => k.score)); // relabels only
      }
    });
    it(`${lang}: parameters are filled in`, () => {
      for (const p of pairs) {
        const r = localizeMilan(p, lang);
        for (const s of [...r.kootas.map(k => k.detail), ...r.notes]) expect(s).not.toMatch(/\{\w+\}/);
      }
    });
  }

  it('English, Hinglish and the beta languages keep the engine sentences', () => {
    const p = pairs[5];
    expect(localizeMilan(p, 'en')).toBe(p);
    expect(localizeMilan(p, 'hinglish')).toBe(p);
    expect(localizeMilan(p, 'mr').kootas[0].detail).toBe(p.kootas[0].detail);
  });
});
