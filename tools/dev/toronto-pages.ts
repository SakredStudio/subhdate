// Builds "Hindu festivals 2027 in Toronto" (English) from the engine: festivals() in engine/festivals.ts for Toronto, beside
// the New Delhi date of the same festival. The dates were compared by hand with Drik Panchang's page for Toronto
// (eleven on 2026-12-30, the five of August to October on 2026-12-31) and all agreed; its list is not stored here. The page sits under the English festival guide's address.
// Run: node tools/dev/toronto-pages.ts   (writes public/hindu-festivals-2027/toronto)
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { festivals, type FestivalResult } from '../../engine/festivals.ts';
import { panchang } from '../../engine/panchanga.ts';
import { term } from '../../engine/explain.ts';
import { civil } from '../../engine/time.ts';
import { YEAR, MONTHS, CITY_Q, ui, freeFaq, guidePath, render, isMain, type Page, type Faq } from './year-pages.ts';

export const TORONTO = { lat: 43.6532, lon: -79.3832, tz: 'America/Toronto', name: 'Toronto' };
export const PATH = `${guidePath('festivals', 'en')}toronto/`;
/** Every festival the engine finds in the year for Toronto, the Ekadashi and Purnima lists aside (they have their own pages). */
const ENGINE: FestivalResult[] = festivals(`${YEAR}-01-01`, `${YEAR}-12-31`, TORONTO, { region: 'north' }).filter(f => f.id !== 'ekadashi' && f.id !== 'purnima');
/** The festivals whose Toronto date was compared by hand with Drik Panchang: the page says each one was, so no other is listed. */
export const CHECKED = ['makar_sankranti', 'vasant_panchami', 'maha_shivaratri', 'holika_dahan', 'holi',
  'raksha_bandhan', 'janmashtami', 'ganesh_chaturthi', 'navratri', 'dussehra', 'karwa_chauth', 'dhanteras', 'diwali', 'govardhan', 'bhai_dooj', 'devutthani_ekadashi'];
export const ROWS = ENGINE.filter(f => CHECKED.includes(f.id));
/** In the app, not on this page yet; the line under the table names them. */
export const NOT_YET = ENGINE.filter(f => !CHECKED.includes(f.id));
export const EARLIER = ROWS.filter(f => f.diaspora!.differs);

/** 'Thursday 28 October' */
export function longDay(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${term('vara', panchang(date, TORONTO, { region: 'north' }).vara.short, 'en')} ${d} ${MONTHS.en[m - 1]}`;
}
const shortDay = (date: string) => { const [, m, d] = date.split('-').map(Number); return `${d} ${MONTHS.en[m - 1].slice(0, 3)}`; };
/** '6:14 p.m.' on Toronto's clock */
export function clock(t: Date): string {
  const c = civil(t, TORONTO.tz);
  return `${c.hour % 12 || 12}:${String(c.minute).padStart(2, '0')} ${c.hour < 12 ? 'a.m.' : 'p.m.'}`;
}
const dayOf = (t: Date) => { const c = civil(t, TORONTO.tz); return `${c.year}-${String(c.month).padStart(2, '0')}-${String(c.day).padStart(2, '0')}`; };
/** The app's puja window in the app's words. A window that is simply the whole day says nothing, so it is left out. */
export function timeText(f: FestivalResult): string {
  const w = f.window;
  if (!w || w.label === 'day') return '';
  if (w.label === 'moonrise') return `Moonrise ${clock(w.start)}`;
  const next = dayOf(w.start) !== f.date ? ` (${shortDay(dayOf(w.start))})` : '';
  return `${ui('en', `fest.win.${w.label}`)} ${clock(w.start)} to ${clock(w.end)}${next}`;
}

const n = ROWS.length;
const get = (id: string) => ROWS.find(f => f.id === id)!;
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen'];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
export const PLACE_TORONTO = 'Dates and times are for Toronto, on Toronto\'s clock.';

function notYet(): string {
  const names = NOT_YET.map(f => f.names.en.replace(/ begins$| \(.*\)$/, ''));
  if (!names.length) return '';
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
  return `${list} ${names.length > 1 ? 'are' : 'is'} in the app, but not in this list yet. `;
}

function faq(): Faq {
  const diwali = get('diwali'), sankranti = get('makar_sankranti');
  const amavasya = panchang(diwali.date, TORONTO, { region: 'north' }).tithi.find(t => t.num === 30)!;
  return [
    [`When is Diwali in Toronto in ${YEAR}?`, `Diwali (Lakshmi Puja) is on ${longDay(diwali.date)} ${YEAR} in Toronto. The puja window that evening is ${timeText(diwali)}.`],
    [`Why is Diwali a day earlier in Toronto than in New Delhi?`, `Diwali is kept on the evening when Amavasya is running after sunset. In Toronto, Amavasya begins at ${clock(amavasya.start)} on ${longDay(dayOf(amavasya.start))}, so it is already running that evening. In New Delhi it is already night by then, so Diwali is kept the next evening, ${longDay(diwali.diaspora!.delhiDate)}.`],
    [`When is Makar Sankranti in Toronto in ${YEAR}?`, `Makar Sankranti is on ${longDay(sankranti.date)} ${YEAR} in Toronto. The Sun enters Makara at ${clock(sankranti.instant!)}.`],
    ['Are the dates the same in Mississauga and Brampton?', 'Yes. The dates are the same in Mississauga, Brampton, Markham, Vaughan and Scarborough. The times differ by two minutes at most.'],
    [CITY_Q.en, 'Yes, it can. These dates are for Toronto. The app works out your own city.'],
    freeFaq('en'),
  ];
}

export function build(): Page[] {
  if (EARLIER.some(f => f.date >= f.diaspora!.delhiDate)) throw new Error('a date is later than New Delhi\'s: the page says "a day earlier"');
  return [render('en', {
    guide: 'festivals', share: true,
    city: {
      path: PATH, place: PLACE_TORONTO, share: `Hindu festivals ${YEAR}: dates for Toronto. Check your own city on ShubhDate.`,
      others: `<a href="../">Hindu festivals ${YEAR}: dates for New Delhi</a>`,
      check: '<b>Checked against Drik Panchang:</b> each date was compared by hand with its page for Toronto on 30 and 31 December 2026, and all of them agree.',
    },
    title: `Hindu Festivals ${YEAR} in Toronto: Dates and Puja Times | ShubhDate`,
    desc: `${n} Hindu festival dates for Toronto in ${YEAR}, with puja times. Diwali is ${longDay(get('diwali').date)}. ${cap(WORDS[EARLIER.length])} dates are a day earlier than in New Delhi.`,
    h1: `Hindu festivals ${YEAR} in Toronto`,
    lead: `<b>${cap(WORDS[EARLIER.length])} of these ${n} festivals fall a day earlier in Toronto than in New Delhi</b>, and Diwali is one of them: ${longDay(get('diwali').date)}.`,
    cta: '🪔 See the festivals for your city', hash: '#/festivals',
    intro: `${n} festival dates for ${YEAR}.`,
    head: ['Date in Toronto', ui('en', 'today.festival'), 'New Delhi'],
    rows: ROWS.map(f => [longDay(f.date).replace(' ', ', '), `${f.names.en}${timeText(f) ? `<br><span class="note">${timeText(f)}</span>` : ''}`, f.diaspora!.differs ? `<b>${shortDay(f.diaspora!.delhiDate).replace(' ', '&nbsp;')}</b>` : 'Same day']),
    under: `${notYet()}A temple may keep a festival on another day, so check with yours.`,
    conv: ['<b>Times:</b> the time under a festival is its puja window. Pradosha is the evening from sunset, Nishita is around midnight, Purvahna is the forenoon, Madhyahna is the middle of the day, Aparahna is the afternoon, Punya kaal is the time after the Sun enters Makara, and Rakhi time is the time for tying the rakhi, after Bhadra.'],
    faq: faq(),
  })];
}

if (isMain('toronto-pages.ts')) {
  for (const p of build()) { mkdirSync(dirname(p.path), { recursive: true }); writeFileSync(p.path, p.html); }
  for (const f of ROWS) console.log(f.date, f.diaspora!.delhiDate, f.id, timeText(f));
}
