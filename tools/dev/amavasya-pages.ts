// Builds the three "Amavasya 2027" search pages (English, Hindi, Gujarati) from the engine, for New Delhi (IST): every
// Amavasya tithi of the year with its start and end, read from panchang() in engine/panchanga.ts. The date is the day
// on which Amavasya stands at sunrise (the first such day; the day it begins in when it stands at no sunrise). Each
// date was read against Drik Panchang's 2027 Amavasya list for New Delhi (2026-12-25); the generator stops if one differs.
// Run: node tools/dev/amavasya-pages.ts   (writes public/amavasya-2027, public/hi/amavasya-2027, public/gu/amas-2027)
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { PLACE, type L } from './page-copy.ts';
import { YEAR, LANGS, COLS, ui, dayText, whenText, tithiText, tithiRows, cityFaq, freeFaq, render, isMain, type Page, type TithiRow } from './year-pages.ts';

// Drik Panchang, vrats/amavasyadates.html?year=2027, New Delhi: the day it names "<month> Amavasya".
export const DRIK: string[] = ['2027-01-07', '2027-02-06', '2027-03-08', '2027-04-06', '2027-05-06', '2027-06-04', '2027-07-04', '2027-08-02', '2027-08-31', '2027-09-30', '2027-10-29', '2027-11-28', '2027-12-27'];

export const ROWS: TithiRow[] = tithiRows([30]);
/** Dates on which the engine and Drik Panchang differ: [the engine's dates Drik lacks, Drik's dates the engine lacks]. */
export const DIFFERS: [string[], string[]] = [ROWS.map(r => r.date).filter(d => !DRIK.includes(d)), DRIK.filter(d => !ROWS.some(r => r.date === d))];

const n = ROWS.length;
const first = (l: L) => dayText(l, ROWS[0].date), last = (l: L) => dayText(l, ROWS[n - 1].date);

const C: Record<L, { title: string; desc: string; h1: string; lead: string; cta: string; intro: string; conv: string; count: [string, string] }> = {
  en: {
    title: `Amavasya ${YEAR}: New Moon Dates and Tithi Timings, ${PLACE.en} | ShubhDate`,
    desc: `All ${n} Amavasya (new moon) dates of ${YEAR} in ${PLACE.en}, with the time each Amavasya tithi begins and ends.`,
    h1: `Amavasya ${YEAR}: new moon dates and tithi timings`,
    lead: `<b>${n} Amavasya days</b> in ${YEAR}, each with the time the tithi begins and ends in ${PLACE.en}.`,
    cta: '🌑 See today\'s tithi for your city',
    intro: `${n} Amavasya days, month by month.`,
    conv: `<b>${ui('en', 'report.conv.day')}:</b> the day on which Amavasya stands at sunrise in New Delhi; if it stands at no sunrise, the day on which it begins. The tithi often begins on the day before; its start and end are in the table.`,
    count: [`How many Amavasya are there in ${YEAR}?`, `${n}. The first is on ${first('en')} and the last on ${last('en')}, in ${PLACE.en}.`],
  },
  hi: {
    title: `अमावस्या ${YEAR}: तारीखें और तिथि का समय, ${PLACE.hi} | ShubhDate`,
    desc: `${PLACE.hi} के लिए ${YEAR} की सभी ${n} अमावस्या की तारीखें, तिथि के आरम्भ और समाप्ति के समय के साथ।`,
    h1: `अमावस्या ${YEAR}: तारीखें और तिथि का समय`,
    lead: `${YEAR} की <b>${n} अमावस्या</b>, हर एक के ${PLACE.hi} में तिथि के आरम्भ और समाप्त होने के समय के साथ।`,
    cta: '🌑 अपने शहर की आज की तिथि देखें',
    intro: `${n} अमावस्या, महीने के अनुसार।`,
    conv: `<b>${ui('hi', 'report.conv.day')}:</b> वह दिन जिसके सूर्योदय पर नई दिल्ली में अमावस्या हो; अगर वह किसी सूर्योदय पर न हो, तो वह दिन जिसमें वह शुरू होती है। तिथि अक्सर एक दिन पहले शुरू होती है; उसका आरम्भ और समाप्ति तालिका में दी गई है।`,
    count: [`${YEAR} में कितनी अमावस्या हैं?`, `${n}। ${PLACE.hi} में पहली ${first('hi')} को और आख़िरी ${last('hi')} को है।`],
  },
  gu: {
    title: `અમાસ ${YEAR}: તારીખો અને તિથિનો સમય, ${PLACE.gu} | ShubhDate`,
    desc: `${PLACE.gu} માટે ${YEAR}ની બધી ${n} અમાસની તારીખો, તિથિ શરૂ અને પૂરી થવાના સમય સાથે.`,
    h1: `અમાસ ${YEAR}: તારીખો અને તિથિનો સમય`,
    lead: `${YEAR}ની <b>${n} અમાસ</b>, દરેકની તિથિ ${PLACE.gu}માં શરૂ અને પૂરી થવાના સમય સાથે.`,
    cta: '🌑 તમારા શહેરની આજની તિથિ જુઓ',
    intro: `${n} અમાસ, મહિના પ્રમાણે.`,
    conv: `<b>${ui('gu', 'report.conv.day')}:</b> એ દિવસ જેના સૂર્યોદયે નવી દિલ્હીમાં અમાસ હોય; કોઈ સૂર્યોદયે ન હોય, તો એ દિવસ જેમાં તે શરૂ થાય છે. તિથિ ઘણી વાર આગલા દિવસે શરૂ થાય છે; તેની શરૂઆત અને અંત કોષ્ટકમાં આપ્યાં છે.`,
    count: [`${YEAR}માં કેટલી અમાસ છે?`, `${n}. ${PLACE.gu}માં પહેલી ${first('gu')}ના રોજ અને છેલ્લી ${last('gu')}ના રોજ છે.`],
  },
};

export function build(): Page[] {
  if (DIFFERS[0].length || DIFFERS[1].length) throw new Error(`Amavasya dates differ from Drik Panchang: engine only ${DIFFERS[0]}, Drik only ${DIFFERS[1]}. A date that differs must stay off the page: change the page's words before listing fewer than all.`);
  return LANGS.map(l => {
    const c = C[l];
    return render(l, {
      guide: 'amavasya', title: c.title, desc: c.desc, h1: c.h1, lead: c.lead, cta: c.cta, hash: '#/today', intro: c.intro,
      head: [COLS[l].date, COLS[l].tithi, COLS[l].begins, COLS[l].ends],
      rows: ROWS.map(r => [dayText(l, r.date), tithiText(l, r.amanta, r.paksha, r.name), whenText(l, r.start), whenText(l, r.end)]),
      conv: [c.conv], faq: [c.count, cityFaq(l), freeFaq(l)],
    });
  });
}

if (isMain('amavasya-pages.ts')) {
  for (const p of build()) { mkdirSync(dirname(p.path), { recursive: true }); writeFileSync(p.path, p.html); }
  console.log(`${n} Amavasya: ${ROWS.map(r => r.date.slice(5)).join(', ')}`);
}
