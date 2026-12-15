// How a janma pada is shown (Naming and Guna Milan screens, their reports, Settings). Review 2026-12-12 R14: with no
// birth time the Moon crosses about four padas in a day, so the engine marks the pada unknown (`padaKnown: false`) and
// lists every pada it touched (`padas`). Then no single pada may be shown as the birth pada.
type T = (k: string, p?: Record<string, string | number>) => string;
export interface PadaSide { pada: number; padaKnown?: boolean; padas?: number[] }

/** True when the engine knows the birth pada (older payloads without the field count as known). */
export const padaKnown = (x: PadaSide) => x.padaKnown !== false;
/** The padas the Moon can have been in: just the birth pada when it is known. */
export const possiblePadas = (x: PadaSide): number[] => padaKnown(x) ? [x.pada] : (x.padas?.length ? x.padas : [x.pada]);
/** Is this pada marked as (a possible) birth pada? */
export const isBirthPada = (x: PadaSide, p: number) => possiblePadas(x).includes(p);
/** "Pada 3", or "pada not known (no birth time): padas 2, 3 possible". */
export function padaText(x: PadaSide, t: T): string {
  return padaKnown(x) ? `${t('naam.pada')} ${x.pada}` : t('naam.padaUnknown', { padas: possiblePadas(x).join(', ') });
}

/** Review R5: names.json files ट/त, ड/द, ण/न, ठ/थ, ढ/ध under one key, as printed lists do. True when the syllable
 *  (or its alternative) starts with one of the retroflex letters, so the screen says so under the names. */
const RETROFLEX = /^[टठडढणટઠડઢણ]/;
export interface SylLike { deva: string; gu?: string; alt?: { deva: string; gu?: string } }
export const isRetroflex = (s: SylLike | null | undefined): boolean =>
  !!s && (RETROFLEX.test(s.deva) || RETROFLEX.test(s.gu ?? '') || (!!s.alt && (RETROFLEX.test(s.alt.deva) || RETROFLEX.test(s.alt.gu ?? ''))));

/** The total lowest and highest a missing birth time allows ([min, max]; {min, max} accepted too), or null. */
export function milanRange(r: { total: number; uncertain?: unknown[]; totalRange?: [number, number] | { min: number; max: number } }): [number, number] | null {
  if (!r.uncertain?.length || !r.totalRange) return null;
  const tr = r.totalRange as any;
  const lo = Array.isArray(tr) ? tr[0] : tr.min, hi = Array.isArray(tr) ? tr[1] : tr.max;
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo === hi) return null;
  return [lo, hi];
}
/** The total as shown: "36", or "36, or 21–36 depending on birth times". */
export function milanTotalText(r: { total: number; uncertain?: unknown[]; totalRange?: any }, t: T, fmt: (n: number) => string = String): string {
  const range = milanRange(r);
  return range ? t('milan.totalRange', { total: fmt(r.total), min: fmt(range[0]), max: fmt(range[1]) }) : fmt(r.total);
}
