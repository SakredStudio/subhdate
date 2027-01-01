// Shared by the four 2027 list generators beside this file (festival-pages.ts, ekadashi-pages.ts, purnima-pages.ts,
// amavasya-pages.ts): the New Delhi place, the engine look-ups, the words that come from the app's own i18n files and
// engine/explain.ts, and the page shell (same head as the vivah and griha pages: canonical, hreflang en / hi / gu /
// x-default, FAQPage JSON-LD built from the same list as the visible FAQ, and the guides block from page-copy.ts).
// Nothing here writes a file: each generator exports build() and writes only when it is run with node.
import { panchang, type PanchangDay, type TithiSpan } from '../../engine/panchanga.ts';
import { term, renderCaveat } from '../../engine/explain.ts';
import { MASA_NAMES } from '../../engine/names.ts';
import { civil } from '../../engine/time.ts';
import UI from '../../i18n/ui.json' with { type: 'json' };
import { FREE_FAQ, PLACE_LINE, SITE, GUIDES, guidesBlock, shareButton, shareScript, type L } from './page-copy.ts';

export const YEAR = 2027;
export const LANGS: L[] = ['en', 'hi', 'gu'];
export const DELHI = { lat: 28.6139, lon: 77.209, tz: 'Asia/Kolkata', name: 'New Delhi' };
/** A string of the app's own UI (i18n/ui.json), so these pages say it in the app's words. */
export const ui = (l: L, k: string): string => (UI as any)[l][k];
export type Page = { path: string; html: string };
export type Faq = [string, string][];

// Gregorian month names, as on the vivah and griha pages.
export const MONTHS: Record<L, string[]> = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  hi: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
  gu: ['જાન્યુઆરી', 'ફેબ્રુઆરી', 'માર્ચ', 'એપ્રિલ', 'મે', 'જૂન', 'જુલાઈ', 'ઑગસ્ટ', 'સપ્ટેમ્બર', 'ઑક્ટોબર', 'નવેમ્બર', 'ડિસેમ્બર'],
};
const monthText = (l: L, m: number) => (l === 'en' ? MONTHS.en[m - 1].slice(0, 3) : MONTHS[l][m - 1]);

/** The panchang of a New Delhi day, with North Indian settings like the vivah and griha pages. */
export const day = (date: string): PanchangDay => panchang(date, DELHI, { region: 'north' });
/** '3 Jan, Sunday' / '3 जनवरी, रविवार': a civil date in New Delhi with its weekday. */
export function dayText(l: L, date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${d} ${monthText(l, m)}, ${term('vara', day(date).vara.short, l)}`;
}
/** '2 Jan, 14:24': an instant as New Delhi date and 24-hour time (IST). */
export function whenText(l: L, t: Date): string {
  const c = civil(t, DELHI.tz);
  return `${c.day} ${monthText(l, c.month)}, ${String(c.hour).padStart(2, '0')}:${String(c.minute).padStart(2, '0')}`;
}

/** Which month naming a page uses. English and Hindi: North India (purnimanta), like the engine's default for the
 *  north. Gujarati: Gujarat (amanta), because the app's Gujarati words for the paksha are Sud and Vad. */
export const monthSystem = (l: L): 'purnimanta' | 'amanta' => (l === 'gu' ? 'amanta' : 'purnimanta');
/** Lunar month name for a tithi, from the engine's amanta month name. Purnimanta names the Krishna paksha by the next
 *  month (engine/panchanga.ts purnimantaMonth); the Shukla paksha has the same name in both. */
export function masaName(l: L, amanta: string, paksha: 'Shukla' | 'Krishna'): string {
  const i = MASA_NAMES.indexOf(amanta as any);
  if (i < 0) throw new Error(`unknown month ${amanta}`);
  const name = monthSystem(l) === 'purnimanta' && paksha === 'Krishna' ? MASA_NAMES[(i + 1) % 12] : MASA_NAMES[i];
  return l === 'en' ? name : term('masa', name, l);
}
/** 'Pausha Krishna Ekadashi' / 'पौष कृष्ण एकादशी' / 'માગશર વદ અગિયારસ'. Purnima and Amavasya carry no paksha word. */
export function tithiText(l: L, amanta: string, paksha: 'Shukla' | 'Krishna', tithi: string): string {
  const t = l === 'en' ? tithi : term('tithi', tithi, l);
  if (tithi === 'Purnima' || tithi === 'Amavasya') return `${masaName(l, amanta, paksha)} ${t}`;
  return `${masaName(l, amanta, paksha)} ${l === 'en' ? paksha : term('paksha', paksha, l)} ${t}`;
}

export interface TithiRow {
  /** the tithi's own start and end instants, from panchang() */
  start: Date; end: Date; num: number; name: string; paksha: 'Shukla' | 'Krishna';
  /** the New Delhi days on which the tithi stands at sunrise (none when it is kshaya) */
  sunriseDays: string[];
  /** the first of those days, or, when there is none, the day (sunrise to sunrise) in which the tithi begins */
  date: string;
  /** engine name of the amanta month of `date` */
  amanta: string;
}
/** Every occurrence of the given tithis (1..30) whose day falls in YEAR, in order, read from panchang() day by day. */
export function tithiRows(nums: number[]): TithiRow[] {
  const seen: (TithiRow & { beginDay: string })[] = [];
  for (let t = Date.UTC(YEAR - 1, 11, 28); t <= Date.UTC(YEAR + 1, 0, 3); t += 86400000) {
    const date = new Date(t).toISOString().slice(0, 10);
    const p = day(date);
    p.tithi.forEach((s: TithiSpan, i: number) => {
      if (!nums.includes(s.num)) return;
      // the same tithi is seen from two or three days; its start, found again each day, agrees to well under a minute
      let row = seen.find(x => x.num === s.num && Math.abs(x.start.getTime() - s.start.getTime()) < 3600000);
      if (!row) { row = { start: s.start, end: s.end, num: s.num, name: s.name, paksha: s.paksha, sunriseDays: [], date: '', amanta: '', beginDay: '' }; seen.push(row); }
      if (i === 0) row.sunriseDays.push(date);
      if (s.start.getTime() >= p.sunrise.getTime() && s.start.getTime() < p.nextSunrise.getTime()) row.beginDay = date;
    });
  }
  const out: TithiRow[] = [];
  for (const row of seen.sort((a, b) => a.start.getTime() - b.start.getTime())) {
    const date = row.sunriseDays[0] ?? row.beginDay;
    if (!date.startsWith(`${YEAR}-`)) continue;
    const masa = day(date).masa.amanta;
    if (masa.adhika || masa.kshaya) throw new Error(`adhika or kshaya month on ${date}: these pages have no words for it yet`);
    out.push({ start: row.start, end: row.end, num: row.num, name: row.name, paksha: row.paksha, sunriseDays: row.sunriseDays, date, amanta: masa.name });
  }
  return out;
}

// ---------------------------------------------------------------- shared words --------------------------------------------
/** "Does the date change by city?": the heading the vivah and griha pages use; the answer is PLACE_LINE. */
export const CITY_Q: Record<L, string> = { en: 'Does the date change by city?', hi: 'क्या शहर बदलने से तिथि बदलती है?', gu: 'શહેર બદલાય તો તારીખ બદલાય?' };
/** The same sentence the vivah and griha pages use for their Drik Panchang check. */
export const DRIK_CHECK: Record<L, string> = {
  en: `<b>Checked against Drik Panchang:</b> a date is listed only when Drik Panchang's ${YEAR} list for New Delhi has it too.`,
  hi: `<b>दृक पंचांग से मिलान:</b> कोई तिथि तभी दी गई है जब दृक पंचांग की नई दिल्ली की ${YEAR} की सूची में भी वह हो।`,
  gu: `<b>દૃક પંચાંગ સાથે મેળવણી:</b> કોઈ તારીખ ત્યારે જ આપી છે જ્યારે દૃક પંચાંગની નવી દિલ્હીની ${YEAR}ની યાદીમાં પણ તે હોય.`,
};
/** Which conventions the list uses, in the app's own words: Settings (month naming, sunrise convention) and, where
 *  North Indian month names are shown, the engine's caveat about them (engine/explain.ts renderCaveat). */
export function conventions(l: L, check = DRIK_CHECK[l]): string[] {
  const stop = l === 'hi' ? '।' : '.';
  const month = monthSystem(l) === 'purnimanta'
    ? `<b>${ui(l, 'settings.month')}:</b> ${ui(l, 'settings.north')}${stop} ${renderCaveat('purnimanta_month_name', l)}`
    : `<b>${ui(l, 'settings.month')}:</b> ${ui(l, 'settings.west')}${stop}`;
  return [month, `<b>${ui(l, 'settings.sunrise')}:</b> ${ui(l, 'settings.limb')}${stop}`, check];
}
export const COLS: Record<L, { date: string; tithi: string; begins: string; ends: string }> = {
  en: { date: 'Date (New Delhi)', tithi: 'Tithi', begins: 'Tithi begins', ends: 'Tithi ends' },
  hi: { date: 'तारीख (नई दिल्ली)', tithi: 'तिथि', begins: 'तिथि आरम्भ', ends: 'तिथि समाप्त' },
  gu: { date: 'તારીખ (નવી દિલ્હી)', tithi: 'તિથિ', begins: 'તિથિ શરૂ', ends: 'તિથિ પૂરી' },
};
export const cityFaq = (l: L): [string, string] => [CITY_Q[l], PLACE_LINE[l]];
export const freeFaq = (l: L): [string, string] => FREE_FAQ[l];

// ---------------------------------------------------------------- the page ------------------------------------------------
export interface Spec {
  /** id of this page's guide in page-copy.ts GUIDES (gives the three addresses and the link text) */
  guide: string;
  title: string; desc: string; h1: string; lead: string;
  /** the gold button: its words and the app route it opens */
  cta: string; hash: string;
  /** one sentence above the table; PLACE_LINE follows it */
  intro: string;
  head: string[]; rows: string[][];
  /** an optional line under the table */
  under?: string;
  /** more "Conventions used" items after the shared ones */
  conv: string[];
  faq: Faq;
  /** show the share button (festival and Ekadashi pages) */
  share?: boolean;
  /** a page about one city, in one language, under its guide's address (toronto-pages.ts): its own address, the line that
   *  says whose dates these are, its share message, the link line under the title and its Drik Panchang check.
   *  Its table has no lunar months, so the month-naming line is left out. */
  city?: { path: string; place: string; share: string; others: string; check: string };
}

const FONT: Record<L, string> = { en: '', hi: '&family=Noto+Sans+Devanagari:wght@400;500;600', gu: '&family=Noto+Sans+Gujarati:wght@400;500;600' };
const SCRIPT_FONT: Record<L, string> = { en: '', hi: "'Noto Sans Devanagari', ", gu: "'Noto Sans Gujarati', " };
const ROOT: Record<L, string> = { en: '../', hi: '../../', gu: '../../' };
export const W: Record<L, { app: string; open: string; faqH: string; foot: string; read: (text: string) => string; lang: string }> = {
  en: { app: 'Get the Android app', open: 'Open ShubhDate', faqH: 'Questions', foot: 'ShubhDate by Sakred Studio (17899181 CANADA INC.), Toronto.', read: t => `${t} in English`, lang: 'English' },
  hi: { app: 'Android ऐप लें', open: 'ShubhDate खोलें', faqH: 'सवाल', foot: 'ShubhDate, Sakred Studio (17899181 CANADA INC.), टोरंटो।', read: t => `${t}: हिंदी में पढ़ें`, lang: 'हिंदी' },
  gu: { app: 'Android ઍપ મેળવો', open: 'ShubhDate ખોલો', faqH: 'પ્રશ્નો', foot: 'ShubhDate, Sakred Studio (17899181 CANADA INC.), ટોરોન્ટો.', read: t => `${t}: ગુજરાતીમાં વાંચો`, lang: 'ગુજરાતી' },
};
const PLAY = 'https://play.google.com/store/apps/details?id=com.sakredstudio.shubhdate';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const strip = (s: string) => s.replace(/<[^>]+>/g, '');

/** The address of a guide in a language, e.g. guidePath('ekadashi', 'gu') = '/gu/agiyaras-2027/'. */
export function guidePath(id: string, l: L): string {
  const g = GUIDES.find(x => x.id === id);
  if (!g) throw new Error(`no guide ${id}`);
  return g.path[l];
}

export function render(l: L, s: Spec): Page {
  const g = GUIDES.find(x => x.id === s.guide)!;
  const path = s.city?.path ?? g.path[l]; const url = SITE + path; const root = s.city ? '../'.repeat(path.split('/').length - 2) : ROOT[l];
  const app = `${root}${l === 'en' ? '' : `?lang=${l}`}${s.hash}`;
  const others = s.city ? [] : LANGS.filter(x => x !== l);
  const scripts = s.city?.others ?? others.map(x => `<a href="${root}${g.path[x].slice(1)}" hreflang="${x}" lang="${x}">${W[x].read(g.text[x])}</a>`).join(' · ');
  const footLinks = [`<a href="${root}${l === 'en' ? '' : `?lang=${l}`}">${W[l].open}</a>`,
    ...others.map(x => `<a href="${root}${g.path[x].slice(1)}" hreflang="${x}" lang="${x}">${W[x].lang}</a>`),
    `<a href="${root}privacy.html">Privacy</a>`, `<a href="${root}refunds.html">Refunds</a>`].join(' · ');
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [{ '@type': 'FAQPage', mainEntity: s.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: strip(a) } })) }],
  };
  const html = `<!doctype html>
<html lang="${l}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(s.title)}</title>
  <meta name="description" content="${esc(s.desc)}">
  <link rel="canonical" href="${url}">
${s.city ? '' : `  <link rel="alternate" hreflang="en" href="${SITE}${g.path.en}">
  <link rel="alternate" hreflang="hi" href="${SITE}${g.path.hi}">
  <link rel="alternate" hreflang="gu" href="${SITE}${g.path.gu}">
  <link rel="alternate" hreflang="x-default" href="${SITE}${g.path.en}">
`}  <meta property="og:type" content="website">
  <meta property="og:site_name" content="ShubhDate">
  <meta property="og:url" content="${url}">
  <meta property="og:title" content="${esc(s.title)}">
  <meta property="og:description" content="${esc(s.desc)}">
  <meta property="og:image" content="${SITE}/icons/icon-512.png">
  <meta name="twitter:card" content="summary">
  <meta name="theme-color" content="#F7F0E3">
  <link rel="icon" href="${root}icons/icon-192.png" type="image/png">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600&family=DM+Sans:wght@400;500;600${FONT[l]}&display=swap">
  <script type="application/ld+json">
${JSON.stringify(ld, null, 2)}
  </script>
  <style>
    :root { --bg-0: #F7F0E3; --bg-1: #FFFDF8; --gold: #BC8B2C; --gold-dark: #946916; --maroon: #7E2D3D; --text: #251C30; --muted: rgba(37,28,48,0.72); --border: #DCCFB4; --line: #E8DCC4; }
    * { box-sizing: border-box; }
    html { background: var(--bg-0); color: var(--text); font-family: 'DM Sans', ${SCRIPT_FONT[l]}system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
    body { margin: 0; background: radial-gradient(1200px 600px at 50% -10%, #FDF8EE 0%, #F7F0E3 60%); min-height: 100vh; }
    main { max-width: 760px; margin: 0 auto; padding: 24px 22px 56px; }
    .brand { display: flex; align-items: center; gap: 10px; text-decoration: none; color: var(--text); margin-bottom: 26px; }
    .brand img { width: 32px; height: 32px; border-radius: 8px; }
    .brand span { font-family: 'Cormorant Garamond', Georgia, serif; font-size: 24px; }
    h1, h2 { font-family: ${l === 'en' ? "'Cormorant Garamond', Georgia, serif" : `${SCRIPT_FONT[l]}'DM Sans', system-ui, sans-serif`}; font-weight: ${l === 'en' ? 500 : 600}; }
    h1 { font-size: clamp(${l === 'en' ? '32px, 6vw, 46px' : '27px, 5vw, 38px'}); line-height: 1.15; margin: 0 0 8px; }
    .scripts { color: var(--gold-dark); font-size: 15px; margin: 0 0 16px; }
    .lead { font-size: 17px; line-height: 1.6; margin: 0 0 22px; }
    h2 { font-size: ${l === 'en' ? 26 : 22}px; margin: 38px 0 10px; color: var(--maroon); scroll-margin-top: 12px; }
    p, li { font-size: ${l === 'en' ? 15.5 : 16}px; line-height: 1.65; }
    ul { padding-left: 20px; } li { margin: 7px 0; }
    .ctas { display: flex; flex-wrap: wrap; gap: 10px; margin: 0 0 22px; }
    .btn { display: inline-block; text-decoration: none; font-weight: 600; font-size: 16px; padding: 13px 22px; border-radius: 999px; }
    .btn-gold { background: linear-gradient(180deg, #CFA046, #B07F22); color: #fff; box-shadow: 0 3px 14px rgba(176,127,34,0.3); }
    .btn-outline { border: 1px solid var(--gold); color: var(--gold-dark); background: var(--bg-1); }
    .note { color: var(--muted); font-size: 14px; margin: 6px 0 0; }
    .card { background: var(--bg-1); border: 1px solid var(--border); border-radius: 16px; padding: 14px 18px; margin: 12px 0; box-shadow: 0 2px 12px rgba(37,28,48,0.06); overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 15px; }
    th { text-align: left; font-size: 12.5px; ${l === 'en' ? 'text-transform: uppercase; letter-spacing: 0.05em;' : ''} color: var(--gold-dark); font-weight: 600; padding: 6px 8px 8px 0; border-bottom: 1px solid #C9B58A; }
    td { padding: 9px 8px 9px 0; border-bottom: 1px solid var(--line); vertical-align: top; line-height: 1.45; }
    tr:last-child td { border-bottom: 0; }
    td.d { font-weight: 600; white-space: nowrap; }
    details { border-bottom: 1px solid var(--line); padding: 12px 0; }
    summary { cursor: pointer; font-weight: 600; font-size: 16px; }
    details p { margin: 8px 0 0; }
    footer { margin-top: 44px; color: var(--muted); font-size: 13.5px; line-height: 1.6; }
    a { color: var(--gold-dark); }
    @media (max-width: 480px) { table { font-size: 14px; } td.d { white-space: normal; } }
  </style>
</head>
<body>
<main>
  <a class="brand" href="${s.city ? root : l === 'en' ? '../' : `../../?lang=${l}`}"><img src="${root}icons/mark-84.png" alt="" width="32" height="32"><span>ShubhDate</span></a>

  <h1>${s.h1}</h1>
  <p class="scripts">${scripts}</p>
  <p class="lead">${s.lead}</p>
  <div class="ctas">
    <a class="btn btn-gold" href="${app}">${s.cta}</a>
    <a class="btn btn-outline" href="${PLAY}" rel="noopener">${W[l].app}</a>${s.share ? `\n    ${shareButton(l, s.guide, s.city)}` : ''}
  </div>

  <p>${s.intro} ${s.city?.place ?? PLACE_LINE[l]}</p>
  <div class="card">
    <table>
      <thead><tr>${s.head.map(h => `<th>${h}</th>`).join('')}</tr></thead>
      <tbody>
${s.rows.map(r => `        <tr>${r.map((c, i) => `<td${i === 0 ? ' class="d"' : ''}>${c}</td>`).join('')}</tr>`).join('\n')}
      </tbody>
    </table>
  </div>${s.under ? `\n  <p class="note">${s.under}</p>` : ''}

  <h2>${ui(l, 'report.conventions')}</h2>
  <ul>
${[...conventions(l, s.city?.check).slice(s.city ? 1 : 0), ...s.conv].map(x => `    <li>${x}</li>`).join('\n')}
  </ul>

  <h2>${W[l].faqH}</h2>
${s.faq.map(([q, a]) => `  <details><summary>${q}</summary><p>${a}</p></details>`).join('\n')}

${guidesBlock(l, s.guide, root)}

  <footer>
    ${W[l].foot}<br>
    ${footLinks}
  </footer>
</main>${s.share ? `\n${shareScript(root)}` : ''}
</body>
</html>
`;
  return { path: `public${path}index.html`, html };
}

/** True when a generator file is the script node was started with (so importing it from a test writes nothing). */
export const isMain = (file: string): boolean => (process.argv[1] ?? '').replace(/\\/g, '/').endsWith(`tools/dev/${file}`);
