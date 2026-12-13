// Every curated baby name must start with the naming syllable it is filed under, in Hindi AND Gujarati spelling.
// (Review 12 Dec 2026, A4: Geet/Geeta/Geetika were the only names offered for गे, Meet and Meera for मे, and so on.)
//
// What counts as "starts with the syllable" (the conventions printed name lists use, and the ones names.json states):
//  - the consonant is the syllable's own, or its retroflex/dental pair (ट/त, ड/द, ण/न, ष/श, ठ/थ, ढ/ध), as the
//    syllable keys in names.json merge them;
//  - the vowel is the syllable's vowel, short or long (ि/ी, ु/ू, अ/आ); a diphthong is filed under its first sound as
//    in its Latin spelling: ऐ/ै and औ/ौ under an "a" syllable (Vaibhav, Gaurav), औ/ौ also under an "o" syllable
//    (Koushik, Bhoumik); ऐ under an "e" syllable;
//  - a name that opens with a consonant cluster (श्र, ध्र, प्र) or a consonant + ृ (धृ, वृ) is filed by its first
//    consonant; ऋ at the very start is read "ri" or "ru", so it counts as र + i or u.
// Anything else (गी under गे, पू under पो, झि under झ) fails.
import { describe, it, expect } from 'vitest';
import { PADA_SYLLABLES, type Syllable } from '../namakarana.ts';
import NAMES from '../data/names.json' with { type: 'json' };

const VIRAMA = '्', NUKTA = '़', VOCALIC_R_SIGN = 'ृ';
const isCons = (c: string | undefined) => { const x = c?.codePointAt(0) ?? 0; return (x >= 0x915 && x <= 0x939) || (x >= 0x958 && x <= 0x95F); };
const MATRA: Record<string, string> = { 'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au' };
const INDEP: Record<string, string> = { 'अ': 'a', 'आ': 'a', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au' };
const PAIR: Record<string, string> = { 'ट': 'त', 'ड': 'द', 'ण': 'न', 'ष': 'श', 'ठ': 'थ', 'ढ': 'ध' };
const base = (c: string) => PAIR[c] ?? c;
/** Gujarati and Devanagari share one Unicode layout, 0x180 apart. */
const gujToDeva = (s: string) => [...s].map(c => { const x = c.codePointAt(0)!; return x >= 0xA80 && x <= 0xAFF ? String.fromCodePoint(x - 0x180) : c; }).join('');

interface Onset { cons: string; cluster: string; vowel: string | null }
/** The first akshara of a Devanagari word: its first consonant, the whole consonant cluster, and the vowel after it
 *  (null when the vowel is not checked: a cluster or a vocalic r). */
function onset(word: string): Onset {
  const cs = [...word.normalize('NFC')];
  if (cs[0] === 'ऋ') return { cons: 'र', cluster: 'र', vowel: 'ri' };
  if (INDEP[cs[0]]) return { cons: '', cluster: '', vowel: INDEP[cs[0]] };
  let i = 0, cluster = '';
  while (isCons(cs[i])) {
    cluster += cs[i++]; if (cs[i] === NUKTA) cluster += cs[i++];
    if (cs[i] === VIRAMA && isCons(cs[i + 1])) { cluster += cs[i++]; continue; }
    break;
  }
  const cons = cluster ? cluster[0] : '';
  const isCluster = cluster.includes(VIRAMA);
  if (isCluster || cs[i] === VOCALIC_R_SIGN) return { cons, cluster, vowel: null };
  return { cons, cluster, vowel: MATRA[cs[i]] ?? 'a' };
}
const ALLOWED: Record<string, string[]> = { a: ['a', 'ai', 'au'], i: ['i'], u: ['u'], e: ['e', 'ai'], o: ['o', 'au'] };

/** Does the Devanagari word start with the syllable? */
function startsWithSyllable(word: string, sylDeva: string): boolean {
  const n = onset(word), s = onset(sylDeva);
  if (s.cons === '') return n.cons === '' && n.vowel !== null && ALLOWED[s.vowel!].includes(n.vowel); // अ, ई, उ, ए, ओ
  if (s.cluster.includes(VIRAMA)) return n.cluster.startsWith(s.cluster); // ज्ञ
  if (base(n.cons) !== base(s.cons)) return false;
  if (n.vowel === null) return true;
  if (n.vowel === 'ri') return s.vowel === 'i' || s.vowel === 'u';
  return ALLOWED[s.vowel!].includes(n.vowel);
}

/** All syllables (with the Shravana / Uttara Bhadrapada variants) filed under one names.json key. */
const syllablesFor = (key: string): Syllable[] =>
  PADA_SYLLABLES.flat().flatMap(s => [s, s.alt as Syllable | undefined]).filter((s): s is Syllable => !!s && s.latin === key);

const DATA = NAMES as unknown as { boys: Record<string, { en: string; hi: string; gu: string }[]>; girls: Record<string, { en: string; hi: string; gu: string }[]> };

describe('the syllable rule itself', () => {
  it('accepts short and long vowels, merged pairs, diphthongs and clusters as printed lists do', () => {
    expect(startsWithSyllable('मिहिर', 'मी')).toBe(true);
    expect(startsWithSyllable('शालिनी', 'ष')).toBe(true);
    expect(startsWithSyllable('वैभव', 'वा')).toBe(true);
    expect(startsWithSyllable('कौशिक', 'को')).toBe(true);
    expect(startsWithSyllable('श्रेया', 'ष')).toBe(true);
    expect(startsWithSyllable('ऋषि', 'री')).toBe(true);
    expect(startsWithSyllable('ज्ञानेश', 'ज्ञ')).toBe(true);
    expect(startsWithSyllable('ईशान', 'ई')).toBe(true);
    expect(startsWithSyllable('इंद्र', 'ई')).toBe(true);
  });
  it('rejects a different vowel or consonant', () => {
    expect(startsWithSyllable('गीत', 'गे')).toBe(false);
    expect(startsWithSyllable('पूनम', 'पो')).toBe(false);
    expect(startsWithSyllable('पहल', 'पे')).toBe(false);
    expect(startsWithSyllable('झिलमिल', 'झ')).toBe(false);
    expect(startsWithSyllable('ऋषि', 'रा')).toBe(false);
    expect(startsWithSyllable('मीरा', 'ना')).toBe(false);
  });
});

describe('names.json: every name starts with the syllable it is filed under', () => {
  for (const g of ['boys', 'girls'] as const) {
    it(`${g}: Hindi and Gujarati spellings`, () => {
      const bad: string[] = [];
      for (const [key, list] of Object.entries(DATA[g])) {
        const syls = syllablesFor(key);
        expect(syls.length, `names.json key ${key} is not a pada syllable`).toBeGreaterThan(0);
        for (const n of list) {
          if (!syls.some(s => startsWithSyllable(n.hi, s.deva))) bad.push(`${key} (${syls.map(s => s.deva).join('/')}): ${n.en} ${n.hi}`);
          if (!syls.some(s => startsWithSyllable(gujToDeva(n.gu), s.deva))) bad.push(`${key} (${syls.map(s => s.gu).join('/')}): ${n.en} ${n.gu}`);
        }
      }
      expect(bad).toEqual([]);
    });
  }
  it('no name is listed twice for the same syllable and gender', () => {
    const dup: string[] = [];
    for (const g of ['boys', 'girls'] as const) for (const [key, list] of Object.entries(DATA[g])) {
      const seen = new Set<string>();
      for (const n of list) { if (seen.has(n.hi)) dup.push(`${g} ${key} ${n.en}`); seen.add(n.hi); }
    }
    expect(dup).toEqual([]);
  });
  it("Toral is a girl's name, not in the boys' list", () => {
    expect(DATA.boys.To.map(n => n.en)).not.toContain('Toral');
  });
});
