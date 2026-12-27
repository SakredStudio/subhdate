// Display helpers for strings that come from engine data files.
// Source citations are written for developers ("research/02 §3.3 [S]"); users see a readable form.
// Evidence-grade tags ([S], [P-digest], [M] …) are internal; flagged rows are already marked with ⚠ in the UI.
export function humanSource(s: string): string {
  return s
    .replace(/research\/0?2\s*/g, 'Vedic sources, ')
    .replace(/research\/0?3\s*/g, 'Technical sources, ')
    .replace(/research\/0?\d\s*/g, 'Sources, ')
    .replace(/§\s*/g, 'section ')
    .replace(/\[[A-Za-z0-9-]+\](\/\[[A-Za-z0-9-]+\])*/g, '')
    .replace(/\/(?=UNVERIFIED)/g, ' ')
    .replace(/\s*,\s*section/g, ', section')
    .replace(/\s+([;:,.)])/g, '$1')
    .replace(/\(\s+/g, '(')
    .replace(/\s{2,}/g, ' ')
    .replace(/[;:,]\s*$/, '')
    .trim();
}

/** A calendar date ("2027-01-15") as text, e.g. "Fri, 15 Jan 2027". The date is a day, not an instant, so it is
 *  printed in UTC, where it was built: formatting in the phone's own zone printed the next day at UTC+12/+13
 *  (New Zealand, Fiji). Review 12 Dec 2026, A1. */
/** Today's date (YYYY-MM-DD) on the device's own calendar, not UTC: in Toronto after 7 p.m. (8 p.m. in summer) UTC is
 *  already tomorrow, and in India before 5:30 a.m. it is still yesterday (review 2026-12-12, Shagun date slips). */
export function localIsoDate(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** A calendar month as text, e.g. "January 2027", in the same languages as fmtIsoDate. */
export function fmtIsoMonth(year: number, month: number, lang: string): string {
  const locale = lang === 'hi' || lang === 'mr' ? 'hi-IN' : lang === 'gu' ? 'gu-IN' : 'en-GB';
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, 1, 12)));
}

export function fmtIsoDate(iso: string, lang: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const locale = lang === 'hi' || lang === 'mr' ? 'hi-IN' : lang === 'gu' ? 'gu-IN' : 'en-GB';
  return new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d, 12)));
}
