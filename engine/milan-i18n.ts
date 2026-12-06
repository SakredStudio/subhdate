// Guna Milan in the user's language: koota names, the values each koota compares, the detail line and the dosha
// notes. The engine keeps English (it is what the tests and the Drik check read); this only relabels for display.
// Words live in i18n/milan.json; nakshatra, rashi and planet names come from terms.json through term().

import type { Compatibility, KootaScore } from './compatibility.ts';
import { term, type Lang } from './explain.ts';
import MILAN from '../i18n/milan.json' with { type: 'json' };

const M = MILAN as any;

/** Dictionary for whole sentences: Hindi and Gujarati only (Hinglish and the beta languages keep English). */
const sentenceLang = (lang: Lang): 'hi' | 'gu' | null => (lang === 'hi' ? 'hi' : lang === 'gu' ? 'gu' : null);
/** Dictionary for single words: Marathi reads the Hindi (Devanagari) words, as term() does. */
const wordLang = (lang: Lang): 'hi' | 'gu' | null => (lang === 'hi' || lang === 'mr' ? 'hi' : lang === 'gu' ? 'gu' : null);

function fill(tpl: string, params: Record<string, string | number> | undefined, lang: Lang): string {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => {
    const v = params?.[k];
    if (v == null) return '';
    return k === 'lb' || k === 'lg' ? term('planet', String(v), lang) : String(v);
  });
}

/** One koota's two values (bride, groom) in the user's language. */
function value(k: KootaScore, v: string, lang: Lang): string {
  const l = wordLang(lang);
  if (!l) return v;
  switch (k.id) {
    case 'tara': return term('nakshatra', v, lang);
    case 'grahaMaitri': return term('planet', v, lang);
    case 'bhakoot': return term('rashi', v, lang);
    default: return M[l][k.id]?.[v] ?? v;
  }
}

export function localizeMilan<T extends Compatibility>(r: T, lang: Lang): T {
  const w = wordLang(lang), s = sentenceLang(lang);
  if (!w) return r;
  const kootas = r.kootas.map(k => ({
    ...k,
    name: M[w].koota[k.id] ?? k.name,
    bride: value(k, k.bride, lang),
    groom: value(k, k.groom, lang),
    detail: s && k.code && M[s].detail[k.code] ? fill(M[s].detail[k.code], k.params, lang) : k.detail,
  }));
  const notes = s
    ? r.noteItems.map((n, i) => (M[s].note[n.code] ? fill(M[s].note[n.code], n.params, lang) : r.notes[i]))
    : r.notes;
  const mangal = s ? { ...r.mangal, note: M[s].mangalNote } : r.mangal;
  return { ...r, kootas, notes, mangal };
}
