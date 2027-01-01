// The Muhurta screen keeps the last search (lastReq) and its results (lastResult) while the user moves around the
// app. Review 12 Dec 2026, B5 item 3: after a city change the old results were listed again in the NEW city's zone,
// and Save / Share / the calendar file labelled them with the new city. Results now belong to the search that made
// them: they are dropped when the home city, tradition or sunrise convention no longer match it, and every time and
// label on them comes from the searched place.
export interface SearchPlace { name?: string; lat: number; lon: number; tz: string }
export interface SearchReq { place: SearchPlace; region?: string; sunrise?: string }
export interface HomeSettings { city: SearchPlace; region: string; sunrise: string }

/** True while the settings still describe the place and conventions the search was run with. */
export function searchMatchesSettings(req: SearchReq | null | undefined, s: HomeSettings): boolean {
  if (!req?.place) return false;
  const p = req.place, c = s.city;
  return p.lat === c.lat && p.lon === c.lon && p.tz === c.tz && (req.region ?? s.region) === s.region && (req.sunrise ?? s.sunrise) === s.sunrise;
}
/** The place a saved or shared result belongs to: the searched one (never the home city chosen after the search). */
export function searchedPlace(req: SearchReq): { name: string; lat: number; lon: number; tz: string } {
  return { name: req.place.name ?? `${req.place.lat.toFixed(2)}, ${req.place.lon.toFixed(2)}`, lat: req.place.lat, lon: req.place.lon, tz: req.place.tz };
}

/** A month deep link, #/muhurta/<event>/<YYYY-MM> (the Vivah and Griha Pravesh Muhurat pages: "Times for your city in
 *  May"). Review 2026-12-12 finding 63: it used to search 45 days from the 1st with day windows only and 12 days at
 *  most, a narrower search than the page's own list for that month. Now it searches that month only (from the 1st, or
 *  today in the current month, to the last day), night windows included, every day of the month listed.
 *  A month already over falls back to 45 days from today (the normal search). Null when `month` is not YYYY-MM. */
export interface DeepMonthSearch { from: string; to: string; monthOnly: boolean; includeNight?: true; maxDays?: number }
export function deepMonthSearch(month: string | undefined, today: string): DeepMonthSearch | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month ?? '');
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]);
  const first = `${month}-01`;
  const last = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
  if (last < today) {
    const [ty, tm, td] = today.split('-').map(Number);
    return { from: today, to: new Date(Date.UTC(ty, tm - 1, td + 45)).toISOString().slice(0, 10), monthOnly: false };
  }
  return { from: first < today ? today : first, to: last, monthOnly: true, includeNight: true, maxDays: 31 };
}

/** "Back to results" on a day's page and on the report both lead to the Muhurta screen. Coming from one of those two
 *  screens the ranked days are shown at once; from anywhere else (a tab, a link) the screen opens at its form. */
export function returnsToResults(fromRoute: string | null | undefined): boolean {
  return fromRoute === 'result' || fromRoute === 'report';
}

/** What the person has chosen on the Muhurta form, kept as each choice is made (main.ts). `hash` is the address the
 *  form was open at, so choices made on the plain screen never replace what a page's month link asks for. */
export interface MuhurtaDraft { hash: string; event: string; from: string; to: string; strictness: string; useBirth: boolean }
export interface MuhurtaFormStart { event: string | undefined; from: string; to: string; strictness: string; useBirth: boolean }
const STRICTNESS = ['family', 'standard', 'relaxed'];
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/** What the Muhurta form shows when it is drawn. Choosing a city draws the whole screen again; before this, the
 *  form then came back as the first event, today + 60 days and Standard, and a person who had chosen the event and
 *  dates first and the city last searched for the wrong thing. Order: the choices kept at this address; else the
 *  month link's event and month; else the last search; else the defaults. `event` undefined = the first in the list. */
export function muhurtaFormStart(o: {
  hash: string; events: string[]; deepEvent: string | null; deep: DeepMonthSearch | null; draft: MuhurtaDraft | null;
  last: { event?: string; from?: string; to?: string } | null | undefined; today: string; addDays: (iso: string, days: number) => string;
}): MuhurtaFormStart {
  const d = o.draft && o.draft.hash === o.hash ? o.draft : null;
  const day = (s: string | undefined) => (s && ISO_DAY.test(s) ? s : undefined);
  const event = (d && o.events.includes(d.event) ? d.event : undefined) ?? o.deepEvent ?? o.last?.event;
  const from = day(d?.from) ?? o.deep?.from ?? o.last?.from ?? o.today;
  const to = day(d?.to) ?? (o.deep ? o.deep.to : o.last?.to ?? o.addDays(from, 60));
  return { event, from, to, strictness: d && STRICTNESS.includes(d.strictness) ? d.strictness : 'standard', useBirth: d ? d.useBirth : true };
}
