// Builds the embeddable widgets (G2-3): small pages meant to sit inside another site's <iframe>, each with its own
// script and data file, all under public/widget/. Every date and time comes from the engine; the browser page never
// loads the engine, it reads the data file only.
//   public/widget/next-ekadashi/  index.html, widget.js, data.json  ("Next Ekadashi")
//   public/widget/panchang-today/ index.html, widget.js, data.json  ("Today's panchang")
// A widget page stores nothing, sets no cookie, counts nothing and has no form. It says noindex, its canonical link is
// the full page it is cut from, and it carries one visible link back that opens in a new tab.
// public/sw.js leaves every address under widget/ alone, so none of these files is ever saved by the service worker.
// Run: node tools/dev/widget-pages.ts   (engine/test/widgets.test.ts fails when the files are not what this writes)
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { civil } from '../../engine/time.ts';
import { term } from '../../engine/explain.ts';
import { PLACE, PLACE_LINE, SITE } from './page-copy.ts';
import { DELHI, COLS, MONTHS, ui, day, dayText, whenText, tithiText, guidePath, isMain } from './year-pages.ts';
import { ROWS, EN as EKADASHI_EN, type EkadashiRow } from './ekadashi-pages.ts';

export type Out = { path: string; text: string };
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const pad = (n: number) => String(n).padStart(2, '0');
/** The civil date in New Delhi of an instant, 'YYYY-MM-DD'. */
const delhiDate = (t: Date): string => { const c = civil(t, DELHI.tz); return `${c.year}-${pad(c.month)}-${pad(c.day)}`; };
/** A data file: one row per line, so a changed date shows as one changed line. */
const dataFile = (head: Record<string, string>, rows: object[]): string =>
  `{\n${Object.entries(head).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},\n`).join('')}  "rows": [\n${rows.map(r => `    ${JSON.stringify(r)}`).join(',\n')}\n  ]\n}\n`;

// ---------------------------------------------------------------- the widget page shell ----------------------------------
/** The look of the 2027 pages (their colours), with fonts the visitor's device already has: an embedded page asks no
 *  other site for anything. */
const STYLE = `    :root { --bg-1: #FFFDF8; --gold-dark: #946916; --maroon: #7E2D3D; --text: #251C30; --muted: rgba(37,28,48,0.72); --border: #DCCFB4; --line: #E8DCC4; }
    * { box-sizing: border-box; }
    html { background: var(--bg-1); color: var(--text); font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
    body { margin: 0; }
    main { border: 1px solid var(--border); border-radius: 14px; padding: 14px 16px; }
    h1 { font-family: Georgia, 'Times New Roman', serif; font-weight: 500; font-size: 20px; line-height: 1.2; margin: 0 0 8px; color: var(--maroon); }
    .big { font-size: 22px; font-weight: 600; line-height: 1.25; margin: 0 0 2px; }
    .sub { font-size: 15.5px; margin: 0 0 8px; }
    dl { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 0 0 10px; font-size: 14.5px; }
    dt { color: var(--gold-dark); font-weight: 600; }
    dd { margin: 0; }
    .note { color: var(--muted); font-size: 12.5px; line-height: 1.5; margin: 6px 0 0; }
    .more { font-size: 13.5px; line-height: 1.5; margin: 10px 0 0; }
    #card:not([hidden]) + .more { border-top: 1px solid var(--line); padding-top: 10px; }
    a { color: var(--gold-dark); }
    [hidden] { display: none; }`;

interface Widget { title: string; canonical: string; card: string; more: string }
function page(w: Widget): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(w.title)}</title>
  <meta name="robots" content="noindex">
  <link rel="canonical" href="${w.canonical}">
  <style>
${STYLE}
  </style>
</head>
<body>
<main>
  <div id="card" hidden>
${w.card}
  </div>
  <p class="more">${w.more}</p>
</main>
<script src="widget.js"></script>
</body>
</html>
`;
}

// ---------------------------------------------------------------- 3a: Next Ekadashi --------------------------------------
export const EKADASHI_DIR = 'public/widget/next-ekadashi';
export const EKADASHI_NAME = 'Next Ekadashi';
/** The full page this widget is cut from, and the one link back: the English Ekadashi 2027 page under its own title. */
export const EKADASHI_PAGE = `${SITE}${guidePath('ekadashi', 'en')}`;

/** One row of the data file. A fast date Drik Panchang does not confirm is not in the file at all: such a row has its
 *  tithi's start and end and no `fast` and no `date`, exactly as the 2027 page prints "–" for it. `endsOn` is the
 *  New Delhi day on which the tithi ends; the widget uses it only to know when a row with no date is over. */
export interface EkadashiData { fast?: string; date?: string; tithi: string; begins: string; ends: string; endsOn: string }
export const ekadashiRow = (r: EkadashiRow): EkadashiData => ({
  ...(r.listed ? { fast: r.fast, date: dayText('en', r.fast) } : {}),
  tithi: tithiText('en', r.amanta, r.paksha, r.name), begins: whenText('en', r.start), ends: whenText('en', r.end), endsOn: delhiDate(r.end),
});
export const ekadashiRows = (): EkadashiData[] => ROWS.map(ekadashiRow);

const EKADASHI_JS = `// ShubhDate widget "Next Ekadashi" (public/widget/next-ekadashi/). Written by tools/dev/widget-pages.ts: change it there.
// It reads data.json, which holds the Ekadashi rows of the 2027 page (New Delhi), and shows the first one whose day is
// today or later in New Delhi. It stores nothing, sets no cookie and sends nothing anywhere.

/** Today's civil date in New Delhi as 'YYYY-MM-DD'. India has one time zone, UTC+5:30, with no daylight saving time. */
function delhiToday(now) {
  return new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10);
}
/** The first row that is not over: its fast date, or (for a row with no date) the day its tithi ends, is today or later. */
function nextRow(rows, today) {
  for (var i = 0; i < rows.length; i++) if ((rows[i].fast || rows[i].endsOn) >= today) return rows[i];
  return null;
}
/** Fills the card and shows it. With no row left (after the last Ekadashi of the year) the card stays hidden. */
function show(doc, row) {
  if (!row) return;
  var set = function (id, text) { var el = doc.getElementById(id); el.textContent = text || ''; el.hidden = !text; };
  set('date', row.date);
  set('tithi', row.tithi);
  set('begins', row.begins);
  set('ends', row.ends);
  doc.getElementById('card').hidden = false;
}
fetch('data.json')
  .then(function (res) { return res.ok ? res.json() : null; })
  .then(function (data) { if (data) show(document, nextRow(data.rows, delhiToday(new Date()))); })
  .catch(function () { /* the link back is already on the page */ });
`;

function ekadashiFiles(): Out[] {
  const html = page({
    title: `${EKADASHI_NAME}, ${PLACE.en} | ShubhDate`,
    canonical: EKADASHI_PAGE,
    card: `    <h1>${EKADASHI_NAME}</h1>
    <p class="big" id="date" hidden></p>
    <p class="sub" id="tithi"></p>
    <dl>
      <dt>${COLS.en.begins}</dt><dd id="begins"></dd>
      <dt>${COLS.en.ends}</dt><dd id="ends"></dd>
    </dl>
    <p class="note">${PLACE_LINE.en}</p>
    <p class="note">${EKADASHI_EN.conv}</p>`,
    more: `<a href="${EKADASHI_PAGE}" target="_blank" rel="noopener">${esc(EKADASHI_EN.title)}</a>`,
  });
  return [
    { path: `${EKADASHI_DIR}/index.html`, text: html },
    { path: `${EKADASHI_DIR}/widget.js`, text: EKADASHI_JS },
    { path: `${EKADASHI_DIR}/data.json`, text: dataFile({ place: PLACE.en }, ekadashiRows()) },
  ];
}

// ---------------------------------------------------------------- 3b: Today's panchang -----------------------------------
export const PANCHANG_DIR = 'public/widget/panchang-today';
export const PANCHANG_NAME = "Today's panchang";
/** The full page this widget is cut from, and the one link back: the app's home page. */
export const PANCHANG_PAGE = `${SITE}/`;
/** First and last day in the data file (New Delhi days). After the last day the widget shows only its last line. */
export const PANCHANG_FROM = '2026-12-27', PANCHANG_TO = '2027-12-31';

/** One day of the data file: what panchang() gives for New Delhi with North Indian settings. `tithi` and `nakshatra`
 *  are the ones that hold at sunrise, as a panchang names a day; times are New Delhi clock times (IST). */
export interface PanchangData { d: string; day: string; tithi: string; nakshatra: string; sunrise: string; sunset: string }
const clock = (t: Date): string => { const c = civil(t, DELHI.tz); return `${pad(c.hour)}:${pad(c.minute)}`; };
export function panchangRow(date: string): PanchangData {
  const p = day(date);
  const [y, m, d] = date.split('-').map(Number);
  const t = p.tithi[0], n = p.nakshatra[0];
  if (!t.atSunrise || !n.atSunrise) throw new Error(`no tithi or nakshatra at sunrise on ${date}`);
  const tithi = term('tithi', t.name, 'en');
  return {
    d: date,
    day: `${d} ${MONTHS.en[m - 1].slice(0, 3)} ${y}, ${term('vara', p.vara.short, 'en')}`,
    tithi: t.name === 'Purnima' || t.name === 'Amavasya' ? tithi : `${term('paksha', t.paksha, 'en')} ${tithi}`,
    nakshatra: term('nakshatra', n.name, 'en'),
    sunrise: clock(p.sunrise), sunset: clock(p.sunset),
  };
}
export function panchangRows(): PanchangData[] {
  const out: PanchangData[] = [];
  for (let t = Date.parse(`${PANCHANG_FROM}T00:00:00Z`); t <= Date.parse(`${PANCHANG_TO}T00:00:00Z`); t += 86400000) out.push(panchangRow(new Date(t).toISOString().slice(0, 10)));
  return out;
}

const PANCHANG_JS = `// ShubhDate widget "Today's panchang" (public/widget/panchang-today/). Written by tools/dev/widget-pages.ts: change it there.
// It reads data.json, which holds one row per New Delhi day worked out by ShubhDate's engine, and shows today's row.
// It stores nothing, sets no cookie and sends nothing anywhere.

/** Today's civil date in New Delhi as 'YYYY-MM-DD'. India has one time zone, UTC+5:30, with no daylight saving time. */
function delhiToday(now) {
  return new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10);
}
/** The row of that day, or null when the data file has none (before its first day or after its last). */
function rowOf(rows, today) {
  for (var i = 0; i < rows.length; i++) if (rows[i].d === today) return rows[i];
  return null;
}
/** Fills the card and shows it. With no row for today the card stays hidden. */
function show(doc, row) {
  if (!row) return;
  var set = function (id, text) { doc.getElementById(id).textContent = text; };
  set('day', row.day);
  set('tithi', row.tithi);
  set('nakshatra', row.nakshatra);
  set('sunrise', row.sunrise);
  set('sunset', row.sunset);
  doc.getElementById('card').hidden = false;
}
fetch('data.json')
  .then(function (res) { return res.ok ? res.json() : null; })
  .then(function (data) { if (data) show(document, rowOf(data.rows, delhiToday(new Date()))); })
  .catch(function () { /* the line with the link is already on the page */ });
`;

function panchangFiles(): Out[] {
  const html = page({
    title: `${PANCHANG_NAME}, ${PLACE.en} | ShubhDate`,
    canonical: PANCHANG_PAGE,
    card: `    <h1>${PANCHANG_NAME}</h1>
    <p class="big" id="day"></p>
    <dl>
      <dt>${ui('en', 'today.tithi')}</dt><dd id="tithi"></dd>
      <dt>${ui('en', 'today.nakshatra')}</dt><dd id="nakshatra"></dd>
      <dt>${ui('en', 'today.sunrise')}</dt><dd id="sunrise"></dd>
      <dt>${ui('en', 'today.sunset')}</dt><dd id="sunset"></dd>
    </dl>`,
    more: `For ${PLACE.en}. <a href="${PANCHANG_PAGE}" target="_blank" rel="noopener">Open ShubhDate</a> for your own city.`,
  });
  return [
    { path: `${PANCHANG_DIR}/index.html`, text: html },
    { path: `${PANCHANG_DIR}/widget.js`, text: PANCHANG_JS },
    { path: `${PANCHANG_DIR}/data.json`, text: dataFile({ place: PLACE.en, from: PANCHANG_FROM, to: PANCHANG_TO }, panchangRows()) },
  ];
}

// ---------------------------------------------------------------- all files ----------------------------------------------
export function build(): Out[] {
  return [...ekadashiFiles(), ...panchangFiles()];
}

if (isMain('widget-pages.ts')) {
  for (const f of build()) { mkdirSync(dirname(f.path), { recursive: true }); writeFileSync(f.path, f.text); console.log(f.path); }
}
