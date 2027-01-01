// Builds the three "Hindu festivals 2027" search pages (English, Hindi, Gujarati) from the engine: festivals() in
// engine/festivals.ts, for New Delhi (IST). A festival is listed only when the engine AND Drik Panchang's 2027 calendar
// for New Delhi (read 2026-12-25 and 2026-12-31) give the same date. Festival names come from engine/data/festivals.json, tithi and
// month names from i18n/terms.json. The Ekadashi fasts and the Purnimas have their own pages (ekadashi-pages.ts, purnima-pages.ts).
// Run: node tools/dev/festival-pages.ts   (writes public/hindu-festivals-2027, public/hi/tyohar-2027, public/gu/tahevar-2027)
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { festivals, type FestivalResult } from '../../engine/festivals.ts';
import { PLACE, type L } from './page-copy.ts';
import { YEAR, LANGS, DELHI, COLS, ui, dayText, tithiText, cityFaq, freeFaq, render, isMain, type Page, type Faq } from './year-pages.ts';

// Drik Panchang, calendars/hindu/hinducalendar.html?year=2027 (Devutthana Ekadashi: vrats/ekadashidates.html?year=2027),
// New Delhi: the date it gives for each festival the engine knows. A festival added to
// the engine stays off the pages until its date has been read there by hand: then add the date here, and its id to CHECKED in
// toronto-pages.ts, and run both generators. (Raksha Bandhan, Janmashtami, Ganesh Chaturthi, Navratri, Dussehra: 2026-12-31.)
export const DRIK: Record<string, string> = {
  makar_sankranti: '2027-01-15', vasant_panchami: '2027-02-11', maha_shivaratri: '2027-03-06', holika_dahan: '2027-03-21', holi: '2027-03-22',
  raksha_bandhan: '2027-08-17', janmashtami: '2027-08-25', ganesh_chaturthi: '2027-09-04', navratri: '2027-09-30', dussehra: '2027-10-09',
  karwa_chauth: '2027-10-18', dhanteras: '2027-10-27', diwali: '2027-10-29', govardhan: '2027-10-30', bhai_dooj: '2027-10-31', devutthani_ekadashi: '2027-11-10',
};

/** Every festival the engine finds in the year, the Ekadashi fasts aside. */
export const ENGINE: FestivalResult[] = festivals(`${YEAR}-01-01`, `${YEAR}-12-31`, DELHI, { region: 'north' }).filter(f => f.id !== 'ekadashi' && f.id !== 'purnima');
/** The ones on the page: the engine's date is the date Drik Panchang gives. */
export const ROWS: FestivalResult[] = ENGINE.filter(f => DRIK[f.id] === f.date);
/** Left off the page: [festival id, the engine's date, Drik Panchang's date (if it lists the festival)]. */
export const LEFT_OUT: [string, string, string | undefined][] = ENGINE.filter(f => DRIK[f.id] !== f.date).map(f => [f.id, f.date, DRIK[f.id]]);

const name = (l: L, f: FestivalResult) => f.names[l] ?? f.names.en;
/** 'Kartika Krishna Chaturthi' in the page's month naming; a sankranti has no tithi. */
function tithiOf(l: L, f: FestivalResult): string {
  if (f.rule === 'sankranti' || !f.tithiLabel) return '–';
  const [masa, paksha, tithi] = f.tithiLabel.split(' ');
  return tithiText(l, masa, paksha as 'Shukla' | 'Krishna', tithi);
}
const n = ROWS.length;
const names = (l: L) => ROWS.map(f => name(l, f)).join(', ');
const ASK = ['diwali', 'maha_shivaratri', 'karwa_chauth']; // the FAQ asks for these, when they are on the page

const C: Record<L, { title: string; desc: string; h1: string; lead: string; cta: string; intro: string; when: (f: FestivalResult) => [string, string] }> = {
  en: {
    title: `Hindu Festivals ${YEAR}: Dates and Tithis, ${PLACE.en} | ShubhDate`,
    desc: `${n} Hindu festival dates for ${YEAR} in ${PLACE.en}, each with its tithi: ${names('en')}.`,
    h1: `Hindu festivals ${YEAR}: dates and tithis`,
    lead: `<b>${n} festival days</b> in ${YEAR}, worked out from the panchang rules for ${PLACE.en}, each with its tithi.`,
    cta: '🪔 See the festivals for your city',
    intro: `The ${n} festival dates of ${YEAR}.`,
    when: f => [`When is ${name('en', f)} in ${YEAR}?`, `${name('en', f)} is on ${dayText('en', f.date)} in ${PLACE.en}.`],
  },
  hi: {
    title: `हिंदू त्योहार ${YEAR}: तारीखें और तिथियाँ, ${PLACE.hi} | ShubhDate`,
    desc: `${PLACE.hi} के लिए ${YEAR} के ${n} त्योहारों की तारीखें, तिथि के साथ: ${names('hi')}।`,
    h1: `हिंदू त्योहार ${YEAR}: तारीखें और तिथियाँ`,
    lead: `${YEAR} के <b>${n} त्योहार</b>, ${PLACE.hi} के लिए पंचांग नियमों से गणना, हर एक की तिथि के साथ।`,
    cta: '🪔 अपने शहर के त्योहार देखें',
    intro: `${YEAR} के ${n} त्योहारों की तारीखें।`,
    when: f => [`${YEAR} में ${name('hi', f)} कब है?`, `${PLACE.hi} में ${name('hi', f)} ${dayText('hi', f.date)} को है।`],
  },
  gu: {
    title: `હિંદુ તહેવાર ${YEAR}: તારીખો અને તિથિઓ, ${PLACE.gu} | ShubhDate`,
    desc: `${PLACE.gu} માટે ${YEAR}ના ${n} તહેવારોની તારીખો, તિથિ સાથે: ${names('gu')}.`,
    h1: `હિંદુ તહેવાર ${YEAR}: તારીખો અને તિથિઓ`,
    lead: `${YEAR}ના <b>${n} તહેવાર</b>, ${PLACE.gu} માટે પંચાંગના નિયમોથી ગણેલા, દરેકની તિથિ સાથે.`,
    cta: '🪔 તમારા શહેરના તહેવાર જુઓ',
    intro: `${YEAR}ના ${n} તહેવારોની તારીખો.`,
    when: f => [`${YEAR}માં ${name('gu', f)} ક્યારે છે?`, `${PLACE.gu}માં ${name('gu', f)} ${dayText('gu', f.date)}ના રોજ છે.`],
  },
};

export function build(): Page[] {
  if (!n) throw new Error('no festival is confirmed');
  return LANGS.map(l => {
    const c = C[l];
    const faq: Faq = [...ROWS.filter(f => ASK.includes(f.id)).sort((a, b) => ASK.indexOf(a.id) - ASK.indexOf(b.id)).map(c.when), cityFaq(l), freeFaq(l)];
    return render(l, {
      guide: 'festivals', share: true, title: c.title, desc: c.desc, h1: c.h1, lead: c.lead, cta: c.cta, hash: '#/festivals', intro: c.intro,
      head: [COLS[l].date, ui(l, 'today.festival'), COLS[l].tithi],
      rows: ROWS.map(f => [dayText(l, f.date), name(l, f), tithiOf(l, f)]),
      under: l === 'en' ? '<a href="toronto/">Hindu festivals 2027 in Toronto</a>: the same festivals with Toronto\'s own dates and puja times.' : undefined,
      conv: [], faq,
    });
  });
}

if (isMain('festival-pages.ts')) {
  for (const p of build()) { mkdirSync(dirname(p.path), { recursive: true }); writeFileSync(p.path, p.html); }
  console.log(`${n} festivals: ${ROWS.map(f => `${f.date} ${f.id}`).join(', ')}`);
  for (const [id, engine, drik] of LEFT_OUT) console.log(`left out: ${id}, engine ${engine}, Drik Panchang ${drik ?? 'not read'}`);
}
