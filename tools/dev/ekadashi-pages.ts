// Builds the three "Ekadashi 2027" search pages (English, Hindi, Gujarati) from the engine, for New Delhi (IST).
// Each Ekadashi tithi (its start and end) is read from panchang() in engine/panchanga.ts; the fast date is the engine's
// "Ekadashi (Smarta)" day, festivals() in engine/festivals.ts, as the app's Festivals screen shows it. The date is
// printed only when Drik Panchang's 2027 Ekadashi list for New Delhi (read 2026-12-25) gives the same day; where the
// two differ the row keeps its tithi times and the date is left out. The 24 traditional Ekadashi names are not in the
// app's data, so an Ekadashi is named by its month and paksha (i18n/terms.json).
// Run: node tools/dev/ekadashi-pages.ts   (writes public/ekadashi-2027, public/hi/ekadashi-2027, public/gu/agiyaras-2027)
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { festivals, festivalDefs } from '../../engine/festivals.ts';
import { term } from '../../engine/explain.ts';
import { PLACE, type L } from './page-copy.ts';
import { YEAR, LANGS, DELHI, COLS, ui, day, dayText, whenText, tithiText, tithiRows, cityFaq, freeFaq, render, isMain, type Page, type Faq, type TithiRow } from './year-pages.ts';

// Drik Panchang, vrats/ekadashidates.html?year=2027, New Delhi: its Ekadashi fasting days (the page lists them for Smartas).
export const DRIK: string[] = [
  '2027-01-03', '2027-01-18', '2027-02-02', '2027-02-17', '2027-03-04', '2027-03-18', '2027-04-02', '2027-04-17', '2027-05-02', '2027-05-16',
  '2027-06-01', '2027-06-14', '2027-06-30', '2027-07-14', '2027-07-29', '2027-08-12', '2027-08-28', '2027-09-11', '2027-09-26', '2027-10-11',
  '2027-10-25', '2027-11-10', '2027-11-24', '2027-12-09', '2027-12-23',
];

export interface EkadashiRow extends TithiRow { /** the engine's Ekadashi (Smarta) day */ fast: string; /** Drik Panchang gives the same day */ listed: boolean }
const year = festivals(`${YEAR}-01-01`, `${YEAR}-12-31`, DELHI, { region: 'north' });
const fasts = year.filter(f => f.id === 'ekadashi');
const tithis = tithiRows([11, 26]);
/** One row per Ekadashi fast of the year, with the tithi it belongs to: the last Ekadashi tithi that began before that panchang day ended. */
export const ROWS: EkadashiRow[] = fasts.map(f => {
  const dayEnd = day(f.date).nextSunrise.getTime();
  const t = [...tithis].reverse().find(x => x.start.getTime() < dayEnd);
  if (!t || dayEnd - t.start.getTime() > 3 * 86400000) throw new Error(`no Ekadashi tithi for the fast on ${f.date}`);
  return { ...t, fast: f.date, listed: DRIK.includes(f.date) };
});
/** Left off the page: [the engine's Ekadashi (Smarta) day, the nearest day in Drik Panchang's list]. */
export const LEFT_OUT: [string, string | undefined][] = ROWS.filter(r => !r.listed)
  .map(r => [r.fast, DRIK.find(d => Math.abs(Date.parse(d) - Date.parse(r.fast)) <= 2 * 86400000)]);

const n = ROWS.filter(r => r.listed).length, all = ROWS.length, out = all - n;
const shukla = ROWS.filter(r => r.paksha === 'Shukla').length, krishna = all - shukla;
const dev = year.find(f => f.id === 'devutthani_ekadashi');
const devListed = !!dev && DRIK.includes(dev.date);
const devName = (l: L) => festivalDefs().find(d => d.id === 'devutthani_ekadashi')!.names[l];
const paksha = (l: L, p: 'Shukla' | 'Krishna') => `${l === 'en' ? p : term('paksha', p, l)} ${l === 'en' ? 'paksha' : ui(l, 'today.paksha')}`;

const C: Record<L, { title: string; desc: string; h1: string; lead: string; cta: string; intro: string; under: string; conv: string; count: [string, string]; dev: [string, string] }> = {
  en: {
    title: `Ekadashi ${YEAR}: Dates and Tithi Timings, ${PLACE.en} | ShubhDate`,
    desc: `All ${all} Ekadashi tithis of ${YEAR} in ${PLACE.en} with start and end times, and the Ekadashi (Smarta) date ${out ? `for ${n} of them` : 'of each'}.`,
    h1: `Ekadashi ${YEAR}: dates and tithi timings`,
    lead: `<b>${all} Ekadashi tithis</b> in ${YEAR}, each with the time it begins and ends in ${PLACE.en}, and the Ekadashi (Smarta) date${out ? ` for <b>${n}</b> of them` : ''}.`,
    cta: '🪔 See Ekadashi for your city',
    intro: `${all} Ekadashi tithis, in order.`,
    under: `– : the date is left out for ${out} Ekadashi, where ShubhDate's Ekadashi (Smarta) day and Drik Panchang's differ by a day.`,
    conv: `<b>Ekadashi (Smarta):</b> the date is the day the app lists under "Ekadashi (Smarta)". An Ekadashi can fall on two days by tradition${out ? "; where the date is left out, the tithi's start and end are still given" : ''}.`,
    count: [`How many Ekadashi are there in ${YEAR}?`, `${all}: ${shukla} in ${paksha('en', 'Shukla')} and ${krishna} in ${paksha('en', 'Krishna')}.`],
    dev: [`When is ${devName('en')} in ${YEAR}?`, `${devName('en')} is on ${dev ? dayText('en', dev.date) : ''} in ${PLACE.en}.`],
  },
  hi: {
    title: `एकादशी ${YEAR}: तारीखें और तिथि का समय, ${PLACE.hi} | ShubhDate`,
    desc: `${PLACE.hi} के लिए ${YEAR} की सभी ${all} एकादशी तिथियाँ, ${out ? `आरम्भ और समाप्ति के समय के साथ, और उनमें से ${n} की Ekadashi (Smarta) की तारीख` : 'आरम्भ और समाप्ति के समय और हर एक की Ekadashi (Smarta) की तारीख के साथ'}।`,
    h1: `एकादशी ${YEAR}: तारीखें और तिथि का समय`,
    lead: `${YEAR} की <b>${all} एकादशी तिथियाँ</b>, हर एक के ${PLACE.hi} में आरम्भ और समाप्त होने के समय ${out ? `के साथ, और उनमें से <b>${n}</b> की Ekadashi (Smarta) की तारीख` : 'और Ekadashi (Smarta) की तारीख के साथ'}।`,
    cta: '🪔 अपने शहर की एकादशी देखें',
    intro: `${all} एकादशी तिथियाँ, क्रम से।`,
    under: `– : ${out} एकादशी की तारीख नहीं दी गई, क्योंकि वहाँ ShubhDate का Ekadashi (Smarta) का दिन और दृक पंचांग का दिन एक दिन अलग हैं।`,
    conv: `<b>Ekadashi (Smarta):</b> तारीख वह दिन है जो ऐप "Ekadashi (Smarta)" सूची में दिखाता है। परम्परा के अनुसार एकादशी दो दिन पड़ सकती है${out ? '; जहाँ तारीख नहीं दी गई, वहाँ भी तिथि का आरम्भ और समाप्ति दी गई है' : ''}।`,
    count: [`${YEAR} में कितनी एकादशी हैं?`, `${all}: ${paksha('hi', 'Shukla')} में ${shukla} और ${paksha('hi', 'Krishna')} में ${krishna}।`],
    dev: [`${YEAR} में ${devName('hi')} कब है?`, `${PLACE.hi} में ${devName('hi')} ${dev ? dayText('hi', dev.date) : ''} को है।`],
  },
  gu: {
    title: `અગિયારસ ${YEAR}: તારીખો અને તિથિનો સમય, ${PLACE.gu} | ShubhDate`,
    desc: `${PLACE.gu} માટે ${YEAR}ની બધી ${all} અગિયારસ તિથિઓ, શરૂ અને પૂરી થવાના સમય ${out ? `સાથે, અને તેમાંથી ${n}ની Ekadashi (Smarta)ની તારીખ` : 'અને દરેકની Ekadashi (Smarta)ની તારીખ સાથે'}.`,
    h1: `અગિયારસ ${YEAR}: તારીખો અને તિથિનો સમય`,
    lead: `${YEAR}ની <b>${all} અગિયારસ તિથિઓ</b>, દરેકના ${PLACE.gu}માં શરૂ અને પૂરી થવાના સમય ${out ? `સાથે, અને તેમાંથી <b>${n}</b>ની Ekadashi (Smarta)ની તારીખ` : 'અને Ekadashi (Smarta)ની તારીખ સાથે'}.`,
    cta: '🪔 તમારા શહેરની અગિયારસ જુઓ',
    intro: `${all} અગિયારસ તિથિઓ, ક્રમ પ્રમાણે.`,
    under: `– : ${out} અગિયારસની તારીખ આપી નથી, કારણ કે ત્યાં ShubhDateનો Ekadashi (Smarta)નો દિવસ અને દૃક પંચાંગનો દિવસ એક દિવસ જુદા છે.`,
    conv: `<b>Ekadashi (Smarta):</b> તારીખ એ દિવસ છે જે ઍપ "Ekadashi (Smarta)" યાદીમાં બતાવે છે. પરંપરા મુજબ અગિયારસ બે દિવસ આવી શકે${out ? '; જ્યાં તારીખ આપી નથી, ત્યાં પણ તિથિની શરૂઆત અને અંત આપ્યાં છે' : ''}.`,
    count: [`${YEAR}માં કેટલી અગિયારસ છે?`, `${all}: ${paksha('gu', 'Shukla')}માં ${shukla} અને ${paksha('gu', 'Krishna')}માં ${krishna}.`],
    dev: [`${YEAR}માં ${devName('gu')} ક્યારે છે?`, `${PLACE.gu}માં ${devName('gu')} ${dev ? dayText('gu', dev.date) : ''}ના રોજ છે.`],
  },
};

/** For the "Next Ekadashi" widget (tools/dev/widget-pages.ts): the English page's own title and its Ekadashi (Smarta) line. */
export const EN = { title: C.en.title, conv: C.en.conv };

export function build(): Page[] {
  if (!n) throw new Error('no Ekadashi date is confirmed');
  return LANGS.map(l => {
    const c = C[l];
    const faq: Faq = [c.count, ...(devListed ? [c.dev] : []), cityFaq(l), freeFaq(l)];
    return render(l, {
      guide: 'ekadashi', share: true, title: c.title, desc: c.desc, h1: c.h1, lead: c.lead, cta: c.cta, hash: '#/festivals', intro: c.intro,
      head: [COLS[l].date, COLS[l].tithi, COLS[l].begins, COLS[l].ends],
      rows: ROWS.map(r => [r.listed ? dayText(l, r.fast) : '–', tithiText(l, r.amanta, r.paksha, r.name), whenText(l, r.start), whenText(l, r.end)]),
      under: out ? c.under : undefined,
      conv: [c.conv], faq,
    });
  });
}

if (isMain('ekadashi-pages.ts')) {
  for (const p of build()) { mkdirSync(dirname(p.path), { recursive: true }); writeFileSync(p.path, p.html); }
  console.log(`${all} Ekadashi tithis, ${n} dates listed`);
  for (const [engine, drik] of LEFT_OUT) console.log(`left out: engine ${engine}, Drik Panchang ${drik ?? 'none near'}`);
}
