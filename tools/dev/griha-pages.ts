// Builds the three "Griha Pravesh Muhurat 2027" search pages (English, Hindi, Gujarati) from the engine.
// A date is listed only when ShubhDate's engine AND Drik Panchang's 2027 list (New Delhi, read 2026-12-08) both call it
// a griha pravesh day, with one of Drik's eight nakshatras, so a family comparing with Drik never finds a date here that
// Drik rejects. Run: node tools/dev/griha-pages.ts
//   (writes public/griha-pravesh-muhurat-2027, public/hi/griha-pravesh-muhurat-2027, public/gu/griha-pravesh-muhurat-2027)
import { writeFileSync, mkdirSync } from 'node:fs';
import { scoreDay, loadPack } from '../../engine/muhurta.ts';
import { term } from '../../engine/explain.ts';

const YEAR = 2027;
const DELHI = { lat: 28.6139, lon: 77.209, tz: 'Asia/Kolkata', name: 'New Delhi' };
// Drik Panchang, shubh-dates/griha-pravesh-dates-with-muhurat.html?year=2027, New Delhi: day numbers it lists.
const DRIK: Record<number, number[]> = {
  1: [1], 2: [10, 11, 15, 22, 24, 25, 27], 3: [3, 4, 10, 11, 15, 22, 24, 26, 27, 31], 4: [1], 5: [7, 8, 15, 17, 20, 21, 24, 31],
  6: [5, 14, 16, 21, 26], 7: [], 8: [], 9: [], 10: [], 11: [1, 4, 5, 10, 11, 12, 15, 22], 12: [2, 8, 9, 13, 22],
};
// Drik's griha pravesh nakshatras: the Dhruva four and the Mridu four.
const NAKS = ['Rohini', 'Mrigashira', 'Uttara Phalguni', 'Chitra', 'Anuradha', 'Uttara Ashadha', 'Uttara Bhadrapada', 'Revati'];

type Row = { date: string; m: number; d: number; vara: string; naks: string[]; tithis: { paksha: string; name: string }[] };
const pack = loadPack('griha_pravesh');
const rows: Row[] = [];
for (let t = Date.UTC(YEAR, 0, 1); t <= Date.UTC(YEAR, 11, 31); t += 86400000) {
  const date = new Date(t).toISOString().slice(0, 10);
  const m = +date.slice(5, 7), d = +date.slice(8, 10);
  if (!DRIK[m].includes(d)) continue;
  const r = scoreDay(pack, date, { event: 'griha_pravesh', from: date, to: date, place: DELHI, region: 'north', includeNight: true, windowsPerDay: 6 } as any, null);
  const good = r.windows.filter(w => NAKS.includes(w.nakshatra) && !/Ashtami/.test(w.tithi) && !w.reasons.some(x => /rikta|purnima|vara_avoid|nakshatra_not_griha|ugra/.test(x.code)));
  if (!good.length) continue;
  const tithis = [...new Set(good.map(w => w.tithi))].map(s => { const [paksha, name] = s.split(' '); return { paksha, name }; });
  rows.push({ date, m, d, vara: r.vara, naks: [...new Set(good.map(w => w.nakshatra))], tithis });
}
const byMonth = (m: number) => rows.filter(r => r.m === m);

type L = 'en' | 'hi' | 'gu';
const MONTHS: Record<L, string[]> = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  hi: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
  gu: ['જાન્યુઆરી', 'ફેબ્રુઆરી', 'માર્ચ', 'એપ્રિલ', 'મે', 'જૂન', 'જુલાઈ', 'ઑગસ્ટ', 'સપ્ટેમ્બર', 'ઑક્ટોબર', 'નવેમ્બર', 'ડિસેમ્બર'],
};
const tithiText = (l: L, ts: Row['tithis']) => {
  if (l === 'en') return ts.map((x, i) => (i && x.paksha === ts[i - 1].paksha ? x.name : `${x.paksha} ${x.name}`)).join(', ');
  return ts.map((x, i) => (i && x.paksha === ts[i - 1].paksha ? term('tithi', x.name, l) : `${term('paksha', x.paksha, l)} ${term('tithi', x.name, l)}`)).join(', ');
};
const nakText = (l: L, ns: string[]) => ns.map(n => (l === 'en' ? n : term('nakshatra', n, l))).join(', ');
const dayText = (l: L, r: Row) => {
  const vara = term('vara', r.vara, l === 'en' ? 'en' : l);
  return l === 'en' ? `${r.d} ${MONTHS.en[r.m - 1].slice(0, 3)}, ${vara}` : `${r.d} ${MONTHS[l][r.m - 1]}, ${vara}`;
};

const SITE = 'https://shubhdate.sakredstudio.ca';
const PATHS: Record<L, string> = { en: '/griha-pravesh-muhurat-2027/', hi: '/hi/griha-pravesh-muhurat-2027/', gu: '/gu/griha-pravesh-muhurat-2027/' };
const ROOT: Record<L, string> = { en: '../', hi: '../../', gu: '../../' };
const APP = (l: L, hash: string) => `${ROOT[l]}${l === 'en' ? '' : `?lang=${l}`}${hash}`;
const FONT: Record<L, string> = { en: '', hi: '&family=Noto+Sans+Devanagari:wght@400;500;600', gu: '&family=Noto+Sans+Gujarati:wght@400;500;600' };
const SCRIPT_FONT: Record<L, string> = { en: '', hi: "'Noto Sans Devanagari', ", gu: "'Noto Sans Gujarati', " };
const n = rows.length;
const count = (m: number) => byMonth(m).length;
const best = [...Array(12).keys()].map(i => i + 1).sort((a, b) => count(b) - count(a)).slice(0, 2);
const afterChaturmas = byMonth(11)[0];

// ---------------------------------------------------------------- copy ----------------------------------------------------
const C: Record<L, any> = {
  en: {
    title: `Griha Pravesh Muhurat ${YEAR}: All Shubh House-Warming Dates | ShubhDate`,
    desc: `All ${n} griha pravesh muhurat dates for ${YEAR}, month by month, with nakshatra and tithi. No dates July to early November. Free times for your own city.`,
    h1: `Griha pravesh muhurat ${YEAR}: every shubh date to enter a new home`,
    scripts: `<a href="../hi/griha-pravesh-muhurat-2027/" hreflang="hi" lang="hi">गृह प्रवेश मुहूर्त 2027: हिंदी में पढ़ें</a> · <a href="../gu/griha-pravesh-muhurat-2027/" hreflang="gu" lang="gu">ગૃહ પ્રવેશ મુહૂર્ત 2027: ગુજરાતીમાં વાંચો</a>`,
    lead: `<b>${n} griha pravesh days</b> in ${YEAR}, each with its nakshatra and tithi. Every date here is one that ShubhDate's muhurta engine and Drik Panchang <b>both</b> list for entering a new home (New Delhi). There are <b>no dates from July to early November</b>, and none during Kharmas.`,
    cta: '🏠 Find the griha pravesh time in your city', app: 'Get the Android app',
    ctaNote: 'The app gives the actual muhurta windows (start and end times) for your city, and can also check them against the owner\'s birth star.',
    glance: `${YEAR} at a glance`, glanceSub: 'Griha pravesh days per month',
    none: 'none',
    monthH: (m: number) => `Griha pravesh muhurat ${MONTHS.en[m - 1]} ${YEAR}`,
    cols: ['Date', 'Nakshatra', 'Tithi'],
    timesFor: (m: number) => `Times for your city in ${MONTHS.en[m - 1]} ›`,
    monthIntro: (m: number, k: number) => `${k} griha pravesh ${k === 1 ? 'day' : 'days'} in ${MONTHS.en[m - 1]} ${YEAR}.`,
    noneH: 'Months with no griha pravesh dates',
    noneList: [
      `<b>January:</b> Kharmas (Sun in Dhanu) until Makar Sankranti on 14 January, then the month of Pausha until 6 February. Neither is used for entering a new home.`,
      `<b>Mid-March to mid-April:</b> Kharmas again while the Sun is in Meena (15 March to 14 April). Drik Panchang still lists a few days in late March; ShubhDate leaves them out, so ask your pandit if you want one of those. Then Chaitra (7 April to 6 May) is not a griha pravesh month.`,
      `<b>July to early November:</b> Ashadha from 5 July, then Chaturmas from Devshayani Ekadashi (14 July) to Devutthana Ekadashi (10 November). Venus is also set from late July to early September. The first date after it is ${dayText('en', afterChaturmas)}.`,
      `<b>Late December:</b> Kharmas starts again on 16 December ${YEAR}.`,
    ],
    howH: 'How the dates were chosen',
    how: [
      `<b>Nakshatra:</b> one of the eight stars used for a new home: the fixed (Dhruva) Rohini, Uttara Phalguni, Uttara Ashadha and Uttara Bhadrapada, and the soft (Mridu) Mrigashira, Chitra, Anuradha and Revati.`,
      `<b>Tithi:</b> no Rikta tithi (Chaturthi, Navami, Chaturdashi), no Ashtami, Purnima or Amavasya.`,
      `<b>Weekday:</b> never a Sunday or a Tuesday.`,
      `<b>Month:</b> Magha, Phalguna, Vaishakha and Jyeshtha are the best months; Kartika and Margashirsha after Chaturmas also work.`,
      `<b>Nothing blocking:</b> no Kharmas, Chaturmas, Venus or Jupiter combust, eclipse, Bhadra, Vyatipata or Vaidhriti.`,
      `<b>Checked against Drik Panchang:</b> a date is listed only when Drik Panchang's ${YEAR} list for New Delhi has it too.`,
      `<b>Night muhurats:</b> as in every panchang, a day runs from sunrise to the next sunrise, so a date's muhurat can fall after midnight, before the next sunrise.`,
    ],
    cityH: 'Does the date change by city?',
    city: `Rarely in India: these dates hold for most cities, but the <b>times</b> shift with sunrise, and a date that is good for only an hour or two in Delhi can drop out elsewhere. Outside India (Canada, the US, the UK) the times are worked out for your city and time zone, and a date can move by a day. Open the app with your city to see the windows.`,
    lagnaH: 'Lagna, Vastu Shanti and the owner\'s birth star',
    lagna: `Like Drik Panchang's list, these are <b>panchang-shuddhi</b> dates: the day itself is right. Many families also want a fixed (sthira) lagna for the moment of crossing the threshold, and a Vastu Shanti puja before or on the day; your pandit sets both. In ShubhDate you can add the owner's birth date to check each window against their Tara bala and Chandrashtama.`,
    reportH: 'The printable Muhurta Report',
    report: `The dates and times are free. For the family and the pandit there is an optional <b>Muhurta Report</b>: a printable PDF with the best griha pravesh days in your range, the window times for your city, why each day was chosen, and what was avoided. It is CA$6.99 on the website (a local price in the Android app), or included in the Family plan, which unlocks every ShubhDate report for a year.`,
    reportCta: 'Search griha pravesh dates',
    matchLine: `Planning a wedding too? See <a href="../vivah-muhurat-2027/">every vivah muhurat of ${YEAR}</a>.`,
    faqH: 'Questions',
    faq: [
      [`Which month has the most griha pravesh dates in ${YEAR}?`, `${MONTHS.en[best[0] - 1]} (${count(best[0])} days), then ${MONTHS.en[best[1] - 1]} (${count(best[1])} days).`],
      [`Is there a griha pravesh muhurat in July, August, September or October ${YEAR}?`, `No. Ashadha and then Chaturmas (14 July to 10 November) are not used for entering a new home, and Venus is set for part of that time.`],
      [`Can I do griha pravesh on a Saturday?`, `Drik Panchang allows Saturday and so does ShubhDate, though some families in North India skip it. Sunday and Tuesday are never used.`],
      [`Is there a griha pravesh muhurat in Kharmas?`, `No. While the Sun is in Dhanu or Meena, no new home is entered. In ${YEAR} Kharmas ends on 14 January, runs from 15 March to 14 April, and starts again on 16 December.`],
      [`Is ShubhDate free?`, `Yes. The dates, the window times for your city and the reasons are free, with no account. Only the printable Muhurta Report is paid.`],
    ],
    footer: `ShubhDate by Sakred Studio (17899181 CANADA INC.), Toronto. Also in ShubhDate: daily panchang, kundli matching, vivah muhurat and <a href="../baby-names/">baby names by nakshatra</a>.`,
    footLinks: `<a href="../">Open ShubhDate</a> · <a href="../hi/griha-pravesh-muhurat-2027/" hreflang="hi" lang="hi">हिंदी</a> · <a href="../gu/griha-pravesh-muhurat-2027/" hreflang="gu" lang="gu">ગુજરાતી</a> · <a href="../privacy.html">Privacy</a> · <a href="../refunds.html">Refunds</a>`,
    appName: `ShubhDate griha pravesh muhurta (${YEAR})`,
  },
  hi: {
    title: `गृह प्रवेश मुहूर्त ${YEAR}: महीने के अनुसार सभी शुभ तिथियाँ | ShubhDate`,
    desc: `${YEAR} की सभी ${n} गृह प्रवेश मुहूर्त तिथियाँ, नक्षत्र और तिथि के साथ, महीने के अनुसार। जुलाई से नवंबर की शुरुआत तक कोई मुहूर्त नहीं। अपने शहर का समय मुफ़्त देखें।`,
    h1: `गृह प्रवेश मुहूर्त ${YEAR}: नए घर में प्रवेश की हर शुभ तिथि`,
    scripts: `<a href="../../griha-pravesh-muhurat-2027/" hreflang="en" lang="en">Griha pravesh muhurat 2027 in English</a> · <a href="../../gu/griha-pravesh-muhurat-2027/" hreflang="gu" lang="gu">ગૃહ પ્રવેશ મુહૂર્ત 2027: ગુજરાતીમાં વાંચો</a>`,
    lead: `${YEAR} में <b>गृह प्रवेश के ${n} दिन</b>, हर एक का नक्षत्र और तिथि। यहाँ हर तिथि ऐसी है जिसे ShubhDate का मुहूर्त इंजन और दृक पंचांग <b>दोनों</b> नए घर में प्रवेश के लिए बताते हैं (नई दिल्ली)। <b>जुलाई से नवंबर की शुरुआत तक</b> और खरमास में कोई मुहूर्त नहीं है।`,
    cta: '🏠 अपने शहर का गृह प्रवेश मुहूर्त देखें', app: 'Android ऐप लें',
    ctaNote: 'ऐप आपके शहर के लिए मुहूर्त का असली समय (शुरू और अंत) देता है, और घर के मालिक के जन्म नक्षत्र से भी जाँच सकता है।',
    glance: `${YEAR} एक नज़र में`, glanceSub: 'हर महीने गृह प्रवेश के दिन',
    none: 'कोई नहीं',
    monthH: (m: number) => `${MONTHS.hi[m - 1]} ${YEAR} गृह प्रवेश मुहूर्त`,
    cols: ['तारीख', 'नक्षत्र', 'तिथि'],
    timesFor: (m: number) => `${MONTHS.hi[m - 1]} में अपने शहर का समय ›`,
    monthIntro: (m: number, k: number) => `${MONTHS.hi[m - 1]} ${YEAR} में गृह प्रवेश के ${k} दिन।`,
    noneH: 'जिन महीनों में गृह प्रवेश मुहूर्त नहीं है',
    noneList: [
      `<b>जनवरी:</b> 14 जनवरी को मकर संक्रांति तक खरमास (सूर्य धनु में), फिर 6 फ़रवरी तक पौष मास। दोनों में नए घर में प्रवेश नहीं होता।`,
      `<b>मार्च के बीच से अप्रैल के बीच तक:</b> सूर्य मीन में होने से फिर खरमास (15 मार्च से 14 अप्रैल)। दृक पंचांग मार्च के अंत में कुछ दिन फिर भी देता है; ShubhDate उन्हें छोड़ देता है, इसलिए उनमें से कोई दिन चाहिए तो पंडित जी से पूछें। फिर चैत्र (7 अप्रैल से 6 मई) गृह प्रवेश का महीना नहीं है।`,
      `<b>जुलाई से नवंबर की शुरुआत तक:</b> 5 जुलाई से आषाढ़, फिर देवशयनी एकादशी (14 जुलाई) से देवउठनी एकादशी (10 नवंबर) तक चातुर्मास। जुलाई के अंत से सितंबर की शुरुआत तक शुक्र भी अस्त है। इसके बाद पहली तिथि ${dayText('hi', afterChaturmas)} है।`,
      `<b>दिसंबर का अंत:</b> 16 दिसंबर ${YEAR} से फिर खरमास शुरू होता है।`,
    ],
    howH: 'तिथियाँ कैसे चुनी गईं',
    how: [
      `<b>नक्षत्र:</b> नए घर के आठ नक्षत्रों में से एक: ध्रुव (स्थिर) नक्षत्र रोहिणी, उत्तरा फाल्गुनी, उत्तराषाढ़ा और उत्तर भाद्रपद, और मृदु नक्षत्र मृगशिरा, चित्रा, अनुराधा और रेवती।`,
      `<b>तिथि:</b> रिक्ता तिथि (चतुर्थी, नवमी, चतुर्दशी) नहीं, और अष्टमी, पूर्णिमा या अमावस्या नहीं।`,
      `<b>वार:</b> रविवार और मंगलवार कभी नहीं।`,
      `<b>मास:</b> माघ, फाल्गुन, वैशाख और ज्येष्ठ सबसे अच्छे महीने हैं; चातुर्मास के बाद कार्तिक और मार्गशीर्ष भी चलते हैं।`,
      `<b>कोई बाधा नहीं:</b> खरमास, चातुर्मास, शुक्र या गुरु अस्त, ग्रहण, भद्रा, व्यतीपात या वैधृति नहीं।`,
      `<b>दृक पंचांग से मिलान:</b> कोई तिथि तभी दी गई है जब दृक पंचांग की नई दिल्ली की ${YEAR} की सूची में भी वह हो।`,
      `<b>रात के मुहूर्त:</b> हर पंचांग की तरह दिन एक सूर्योदय से अगले सूर्योदय तक गिना जाता है, इसलिए किसी तिथि का मुहूर्त आधी रात के बाद, अगले सूर्योदय से पहले भी हो सकता है।`,
    ],
    cityH: 'क्या शहर बदलने से तिथि बदलती है?',
    city: `भारत में कम ही: ज़्यादातर शहरों के लिए ये तिथियाँ वही रहती हैं, पर सूर्योदय के साथ <b>समय</b> बदलता है, और जो दिन दिल्ली में घंटे-दो घंटे ही शुभ है वह कहीं और छूट सकता है। भारत के बाहर (कनाडा, अमेरिका, ब्रिटेन) समय आपके शहर और टाइम ज़ोन से निकाला जाता है, और तिथि एक दिन खिसक सकती है। अपने शहर के साथ ऐप खोलकर समय देखें।`,
    lagnaH: 'लग्न, वास्तु शांति और मालिक का जन्म नक्षत्र',
    lagna: `दृक पंचांग की सूची की तरह ये <b>पंचांग शुद्धि</b> की तिथियाँ हैं: दिन अपने आप में ठीक है। कई परिवार दहलीज़ पार करने के समय स्थिर लग्न, और उसी दिन या पहले वास्तु शांति पूजा भी चाहते हैं; दोनों आपके पंडित जी तय करते हैं। ShubhDate में मालिक की जन्म तिथि डालकर आप हर मुहूर्त को उनके तारा बल और चंद्राष्टम से भी जाँच सकते हैं।`,
    reportH: 'प्रिंट करने लायक मुहूर्त रिपोर्ट',
    report: `तिथियाँ और समय मुफ़्त हैं। परिवार और पंडित जी के लिए एक वैकल्पिक <b>मुहूर्त रिपोर्ट</b> है: प्रिंट करने लायक PDF, जिसमें आपकी चुनी अवधि के गृह प्रवेश के सबसे अच्छे दिन, आपके शहर का समय, हर दिन क्यों चुना गया और किन बातों से बचा गया, सब होता है। वेबसाइट पर CA$6.99 (Android ऐप में स्थानीय मूल्य), या Family plan में शामिल, जो एक साल तक ShubhDate की हर रिपोर्ट खोलता है।`,
    reportCta: 'गृह प्रवेश की तिथियाँ खोजें',
    matchLine: `घर में शादी भी है? ${YEAR} के <a href="../vivah-muhurat-2027/">सभी विवाह मुहूर्त</a> देखें।`,
    faqH: 'सवाल',
    faq: [
      [`${YEAR} में किस महीने में सबसे ज़्यादा गृह प्रवेश मुहूर्त हैं?`, `${MONTHS.hi[best[0] - 1]} (${count(best[0])} दिन), फिर ${MONTHS.hi[best[1] - 1]} (${count(best[1])} दिन)।`],
      [`क्या जुलाई, अगस्त, सितंबर या अक्टूबर ${YEAR} में गृह प्रवेश मुहूर्त है?`, `नहीं। आषाढ़ और फिर चातुर्मास (14 जुलाई से 10 नवंबर) में नए घर में प्रवेश नहीं होता, और इस दौरान कुछ समय शुक्र अस्त भी है।`],
      [`क्या शनिवार को गृह प्रवेश कर सकते हैं?`, `दृक पंचांग शनिवार को मानता है और ShubhDate भी, हालाँकि उत्तर भारत में कुछ परिवार इसे छोड़ते हैं। रविवार और मंगलवार कभी नहीं।`],
      [`क्या खरमास में गृह प्रवेश मुहूर्त होता है?`, `नहीं। जब सूर्य धनु या मीन में हो, नए घर में प्रवेश नहीं होता। ${YEAR} में खरमास 14 जनवरी को खत्म होता है, 15 मार्च से 14 अप्रैल तक रहता है, और 16 दिसंबर से फिर शुरू होता है।`],
      [`क्या ShubhDate मुफ़्त है?`, `हाँ। तिथियाँ, आपके शहर का समय और कारण मुफ़्त हैं, बिना खाते के। केवल प्रिंट करने लायक मुहूर्त रिपोर्ट सशुल्क है।`],
    ],
    footer: `ShubhDate, Sakred Studio (17899181 CANADA INC.), टोरंटो। ShubhDate में और भी: रोज़ का पंचांग, कुंडली मिलान, विवाह मुहूर्त और <a href="../baby-names/">नक्षत्र से बच्चों के नाम</a>।`,
    footLinks: `<a href="../../?lang=hi">ShubhDate खोलें</a> · <a href="../../gu/griha-pravesh-muhurat-2027/" hreflang="gu" lang="gu">ગુજરાતી</a> · <a href="../../griha-pravesh-muhurat-2027/" hreflang="en" lang="en">English</a> · <a href="../../privacy.html">Privacy</a> · <a href="../../refunds.html">Refunds</a>`,
    appName: `ShubhDate गृह प्रवेश मुहूर्त ${YEAR}`,
  },
  gu: {
    title: `ગૃહ પ્રવેશ મુહૂર્ત ${YEAR}: મહિના પ્રમાણે બધી શુભ તારીખો | ShubhDate`,
    desc: `${YEAR}ની બધી ${n} ગૃહ પ્રવેશ મુહૂર્ત તારીખો, નક્ષત્ર અને તિથિ સાથે, મહિના પ્રમાણે. જુલાઈથી નવેમ્બરની શરૂઆત સુધી કોઈ મુહૂર્ત નથી. તમારા શહેરનો સમય મફત જુઓ.`,
    h1: `ગૃહ પ્રવેશ મુહૂર્ત ${YEAR}: નવા ઘરમાં પ્રવેશની દરેક શુભ તારીખ`,
    scripts: `<a href="../../griha-pravesh-muhurat-2027/" hreflang="en" lang="en">Griha pravesh muhurat 2027 in English</a> · <a href="../../hi/griha-pravesh-muhurat-2027/" hreflang="hi" lang="hi">गृह प्रवेश मुहूर्त 2027: हिंदी में पढ़ें</a>`,
    lead: `${YEAR}માં <b>ગૃહ પ્રવેશના ${n} દિવસ</b>, દરેકનું નક્ષત્ર અને તિથિ સાથે. અહીં દરેક તારીખ એવી છે જેને ShubhDateનું મુહૂર્ત એન્જિન અને દૃક પંચાંગ <b>બંને</b> નવા ઘરમાં પ્રવેશ માટે આપે છે (નવી દિલ્હી). <b>જુલાઈથી નવેમ્બરની શરૂઆત સુધી</b> અને કમૂરતામાં કોઈ મુહૂર્ત નથી.`,
    cta: '🏠 તમારા શહેરનું ગૃહ પ્રવેશ મુહૂર્ત જુઓ', app: 'Android ઍપ મેળવો',
    ctaNote: 'ઍપ તમારા શહેર માટે મુહૂર્તનો સાચો સમય (શરૂ અને અંત) આપે છે, અને ઘરના માલિકના જન્મ નક્ષત્ર સાથે પણ ચકાસી શકે છે.',
    glance: `${YEAR} એક નજરે`, glanceSub: 'દર મહિને ગૃહ પ્રવેશના દિવસ',
    none: 'એકેય નહીં',
    monthH: (m: number) => `${MONTHS.gu[m - 1]} ${YEAR} ગૃહ પ્રવેશ મુહૂર્ત`,
    cols: ['તારીખ', 'નક્ષત્ર', 'તિથિ'],
    timesFor: (m: number) => `${MONTHS.gu[m - 1]}માં તમારા શહેરનો સમય ›`,
    monthIntro: (m: number, k: number) => `${MONTHS.gu[m - 1]} ${YEAR}માં ગૃહ પ્રવેશના ${k} દિવસ.`,
    noneH: 'જે મહિનાઓમાં ગૃહ પ્રવેશ મુહૂર્ત નથી',
    noneList: [
      `<b>જાન્યુઆરી:</b> 14 જાન્યુઆરીએ ઉત્તરાયણ (મકર સંક્રાંતિ) સુધી કમૂરતાં (સૂર્ય ધનમાં), પછી 6 ફેબ્રુઆરી સુધી પોષ માસ. બંનેમાં નવા ઘરમાં પ્રવેશ થતો નથી.`,
      `<b>માર્ચના મધ્યથી એપ્રિલના મધ્ય સુધી:</b> સૂર્ય મીનમાં હોવાથી ફરી કમૂરતાં (15 માર્ચથી 14 એપ્રિલ). દૃક પંચાંગ માર્ચના અંતમાં થોડા દિવસ તોય આપે છે; ShubhDate તે છોડી દે છે, તેથી તેમાંથી કોઈ દિવસ જોઈએ તો ગોરમહારાજને પૂછો. પછી ચૈત્ર (7 એપ્રિલથી 6 મે) ગૃહ પ્રવેશનો મહિનો નથી.`,
      `<b>જુલાઈથી નવેમ્બરની શરૂઆત સુધી:</b> 5 જુલાઈથી અષાઢ, પછી દેવપોઢી એકાદશી (14 જુલાઈ)થી દેવઊઠી એકાદશી (10 નવેમ્બર) સુધી ચાતુર્માસ. જુલાઈના અંતથી સપ્ટેમ્બરની શરૂઆત સુધી શુક્ર પણ અસ્ત છે. તે પછી પહેલી તારીખ ${dayText('gu', afterChaturmas)} છે.`,
      `<b>ડિસેમ્બરનો અંત:</b> 16 ડિસેમ્બર ${YEAR}થી ફરી કમૂરતાં શરૂ થાય છે.`,
    ],
    howH: 'તારીખો કેવી રીતે પસંદ થઈ',
    how: [
      `<b>નક્ષત્ર:</b> નવા ઘર માટેનાં આઠ નક્ષત્રમાંથી એક: ધ્રુવ (સ્થિર) નક્ષત્ર રોહિણી, ઉત્તરા ફાલ્ગુની, ઉત્તરાષાઢા અને ઉત્તરા ભાદ્રપદ, અને મૃદુ નક્ષત્ર મૃગશીર્ષ, ચિત્રા, અનુરાધા અને રેવતી.`,
      `<b>તિથિ:</b> રિક્તા તિથિ (ચોથ, નોમ, ચૌદસ) નહીં, અને આઠમ, પૂનમ કે અમાસ નહીં.`,
      `<b>વાર:</b> રવિવાર અને મંગળવાર ક્યારેય નહીં.`,
      `<b>માસ:</b> મહા, ફાગણ, વૈશાખ અને જેઠ સૌથી સારા મહિના છે; ચાતુર્માસ પછી કારતક અને માગશર પણ ચાલે.`,
      `<b>કોઈ અડચણ નહીં:</b> કમૂરતાં, ચાતુર્માસ, શુક્ર કે ગુરુ અસ્ત, ગ્રહણ, ભદ્રા, વ્યતીપાત કે વૈધૃતિ નહીં.`,
      `<b>દૃક પંચાંગ સાથે મેળવણી:</b> કોઈ તારીખ ત્યારે જ આપી છે જ્યારે દૃક પંચાંગની નવી દિલ્હીની ${YEAR}ની યાદીમાં પણ તે હોય.`,
      `<b>રાતનાં મુહૂર્ત:</b> દરેક પંચાંગની જેમ દિવસ એક સૂર્યોદયથી બીજા સૂર્યોદય સુધી ગણાય છે, તેથી કોઈ તારીખનું મુહૂર્ત અડધી રાત પછી, બીજા સૂર્યોદય પહેલાં પણ હોઈ શકે.`,
    ],
    cityH: 'શહેર બદલાય તો તારીખ બદલાય?',
    city: `ભારતમાં ભાગ્યે જ: મોટા ભાગનાં શહેરો માટે આ તારીખો એ જ રહે છે, પણ સૂર્યોદય સાથે <b>સમય</b> બદલાય છે, અને જે દિવસ દિલ્હીમાં કલાક-બે કલાક જ શુભ હોય તે બીજે છૂટી શકે. ભારત બહાર (કૅનેડા, અમેરિકા, યુકે) સમય તમારા શહેર અને ટાઇમ ઝોન પરથી કાઢવામાં આવે છે, અને તારીખ એક દિવસ ખસી શકે. તમારા શહેર સાથે ઍપ ખોલીને સમય જુઓ.`,
    lagnaH: 'લગ્ન, વાસ્તુ શાંતિ અને માલિકનું જન્મ નક્ષત્ર',
    lagna: `દૃક પંચાંગની યાદીની જેમ આ <b>પંચાંગ શુદ્ધિ</b>ની તારીખો છે: દિવસ પોતે બરાબર છે. ઘણા પરિવાર ઉંબરો ઓળંગવાના સમયે સ્થિર લગ્ન, અને તે દિવસે કે પહેલાં વાસ્તુ શાંતિ પૂજા પણ ઇચ્છે છે; બંને તમારા ગોરમહારાજ નક્કી કરે છે. ShubhDateમાં માલિકની જન્મ તારીખ નાખીને તમે દરેક મુહૂર્તને તેમના તારા બળ અને ચંદ્રાષ્ટમ સાથે પણ ચકાસી શકો છો.`,
    reportH: 'છાપી શકાય એવો મુહૂર્ત રિપોર્ટ',
    report: `તારીખો અને સમય મફત છે. પરિવાર અને ગોરમહારાજ માટે એક વૈકલ્પિક <b>મુહૂર્ત રિપોર્ટ</b> છે: છાપી શકાય એવી PDF, જેમાં તમે પસંદ કરેલા ગાળાના ગૃહ પ્રવેશના સૌથી સારા દિવસ, તમારા શહેરનો સમય, દરેક દિવસ કેમ પસંદ થયો અને શું ટાળ્યું, બધું હોય છે. વેબસાઇટ પર CA$6.99 (Android ઍપમાં સ્થાનિક કિંમત), અથવા Family planમાં સામેલ, જે એક વર્ષ સુધી ShubhDateનો દરેક રિપોર્ટ ખોલે છે.`,
    reportCta: 'ગૃહ પ્રવેશની તારીખો શોધો',
    matchLine: `ઘરમાં લગ્ન પણ છે? ${YEAR}નાં <a href="../lagna-muhurat-2027/">બધાં લગ્ન મુહૂર્ત</a> જુઓ.`,
    faqH: 'પ્રશ્નો',
    faq: [
      [`${YEAR}માં કયા મહિનામાં સૌથી વધુ ગૃહ પ્રવેશ મુહૂર્ત છે?`, `${MONTHS.gu[best[0] - 1]} (${count(best[0])} દિવસ), પછી ${MONTHS.gu[best[1] - 1]} (${count(best[1])} દિવસ).`],
      [`જુલાઈ, ઑગસ્ટ, સપ્ટેમ્બર કે ઑક્ટોબર ${YEAR}માં ગૃહ પ્રવેશ મુહૂર્ત છે?`, `ના. અષાઢ અને પછી ચાતુર્માસ (14 જુલાઈથી 10 નવેમ્બર)માં નવા ઘરમાં પ્રવેશ થતો નથી, અને તે દરમિયાન થોડો સમય શુક્ર પણ અસ્ત છે.`],
      [`શનિવારે ગૃહ પ્રવેશ કરી શકાય?`, `દૃક પંચાંગ શનિવાર માન્ય રાખે છે અને ShubhDate પણ, જોકે ઉત્તર ભારતમાં કેટલાક પરિવાર તે છોડે છે. રવિવાર અને મંગળવાર ક્યારેય નહીં.`],
      [`કમૂરતામાં ગૃહ પ્રવેશ મુહૂર્ત હોય?`, `ના. સૂર્ય ધન કે મીનમાં હોય ત્યારે નવા ઘરમાં પ્રવેશ થતો નથી. ${YEAR}માં કમૂરતાં 14 જાન્યુઆરીએ પૂરાં થાય છે, 15 માર્ચથી 14 એપ્રિલ સુધી રહે છે, અને 16 ડિસેમ્બરથી ફરી શરૂ થાય છે.`],
      [`ShubhDate મફત છે?`, `હા. તારીખો, તમારા શહેરનો સમય અને કારણો મફત છે, ખાતા વગર. માત્ર છાપી શકાય એવો મુહૂર્ત રિપોર્ટ પૈસાથી છે.`],
    ],
    footer: `ShubhDate, Sakred Studio (17899181 CANADA INC.), ટોરોન્ટો. ShubhDateમાં બીજું પણ: રોજનું પંચાંગ, ગુણ મેળાપ, લગ્ન મુહૂર્ત અને <a href="../baby-names/">નક્ષત્ર પરથી બાળકોનાં નામ</a>.`,
    footLinks: `<a href="../../?lang=gu">ShubhDate ખોલો</a> · <a href="../../hi/griha-pravesh-muhurat-2027/" hreflang="hi" lang="hi">हिंदी</a> · <a href="../../griha-pravesh-muhurat-2027/" hreflang="en" lang="en">English</a> · <a href="../../privacy.html">Privacy</a> · <a href="../../refunds.html">Refunds</a>`,
    appName: `ShubhDate ગૃહ પ્રવેશ મુહૂર્ત ${YEAR}`,
  },
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const strip = (s: string) => s.replace(/<[^>]+>/g, '');
const firstMonth = rows[0].m;

function page(l: L): string {
  const c = C[l]; const url = SITE + PATHS[l];
  const months = [...Array(12).keys()].map(i => i + 1);
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebApplication', name: c.appName, url: `${SITE}/${l === 'en' ? '' : `?lang=${l}`}#/muhurta/griha_pravesh/${YEAR}-${String(firstMonth).padStart(2, '0')}`, applicationCategory: 'LifestyleApplication', operatingSystem: 'Web, Android', offers: { '@type': 'Offer', price: '0', priceCurrency: 'CAD' }, publisher: { '@type': 'Organization', name: 'Sakred Studio (17899181 CANADA INC.)', url: 'https://sakredstudio.ca' } },
      { '@type': 'FAQPage', mainEntity: c.faq.map(([q, a]: string[]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: strip(a) } })) },
    ],
  };
  const glance = months.map(m => `<a class="mo${count(m) ? '' : ' empty'}" href="${count(m) ? `#m${m}` : '#none'}"><span>${MONTHS[l][m - 1]}</span><b>${count(m) || '–'}</b></a>`).join('');
  const sections = months.filter(m => count(m)).map(m => `
  <h2 id="m${m}">${c.monthH(m)}</h2>
  <p>${c.monthIntro(m, count(m))}</p>
  <div class="card">
    <table>
      <thead><tr><th>${c.cols[0]}</th><th>${c.cols[1]}</th><th>${c.cols[2]}</th></tr></thead>
      <tbody>
${byMonth(m).map(r => `        <tr><td class="d">${dayText(l, r)}</td><td>${nakText(l, r.naks)}</td><td>${tithiText(l, r.tithis)}</td></tr>`).join('\n')}
      </tbody>
    </table>
  </div>
  <p class="more"><a href="${APP(l, `#/muhurta/griha_pravesh/${YEAR}-${String(m).padStart(2, '0')}`)}">${c.timesFor(m)}</a></p>`).join('\n');
  return `<!doctype html>
<html lang="${l}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(c.title)}</title>
  <meta name="description" content="${esc(c.desc)}">
  <link rel="canonical" href="${url}">
  <link rel="alternate" hreflang="en" href="${SITE}${PATHS.en}">
  <link rel="alternate" hreflang="hi" href="${SITE}${PATHS.hi}">
  <link rel="alternate" hreflang="gu" href="${SITE}${PATHS.gu}">
  <link rel="alternate" hreflang="x-default" href="${SITE}${PATHS.en}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="ShubhDate">
  <meta property="og:url" content="${url}">
  <meta property="og:title" content="${esc(c.title)}">
  <meta property="og:description" content="${esc(c.desc)}">
  <meta property="og:image" content="${SITE}/icons/icon-512.png">
  <meta name="twitter:card" content="summary">
  <meta name="theme-color" content="#F7F0E3">
  <link rel="icon" href="${ROOT[l]}icons/icon-192.png" type="image/png">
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
    .ctas { display: flex; flex-wrap: wrap; gap: 10px; margin: 0 0 10px; }
    .btn { display: inline-block; text-decoration: none; font-weight: 600; font-size: 16px; padding: 13px 22px; border-radius: 999px; }
    .btn-gold { background: linear-gradient(180deg, #CFA046, #B07F22); color: #fff; box-shadow: 0 3px 14px rgba(176,127,34,0.3); }
    .btn-outline { border: 1px solid var(--gold); color: var(--gold-dark); background: var(--bg-1); }
    .note { color: var(--muted); font-size: 14px; margin: 6px 0 0; }
    .card { background: var(--bg-1); border: 1px solid var(--border); border-radius: 16px; padding: 14px 18px; margin: 12px 0; box-shadow: 0 2px 12px rgba(37,28,48,0.06); }
    table { width: 100%; border-collapse: collapse; font-size: 15px; }
    th { text-align: left; font-size: 12.5px; ${l === 'en' ? 'text-transform: uppercase; letter-spacing: 0.05em;' : ''} color: var(--gold-dark); font-weight: 600; padding: 6px 8px 8px 0; border-bottom: 1px solid #C9B58A; }
    td { padding: 9px 8px 9px 0; border-bottom: 1px solid var(--line); vertical-align: top; line-height: 1.45; }
    tr:last-child td { border-bottom: 0; }
    td.d { font-weight: 600; white-space: nowrap; }
    .more { margin: 4px 0 0; font-size: 15px; } .more a { font-weight: 600; }
    .months { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; }
    .mo { display: block; text-decoration: none; color: var(--text); background: var(--bg-1); border: 1px solid var(--border); border-radius: 12px; padding: 9px 11px; }
    .mo span { display: block; font-size: 13.5px; color: var(--muted); }
    .mo b { font-family: 'Cormorant Garamond', Georgia, serif; font-size: 26px; font-weight: 600; color: var(--maroon); }
    .mo.empty { background: transparent; border-style: dashed; } .mo.empty b { color: var(--muted); }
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
  <a class="brand" href="${l === 'en' ? '../' : `../../?lang=${l}`}"><img src="${ROOT[l]}icons/mark-84.png" alt="" width="32" height="32"><span>ShubhDate</span></a>

  <h1>${c.h1}</h1>
  <p class="scripts">${c.scripts}</p>
  <p class="lead">${c.lead}</p>
  <div class="ctas">
    <a class="btn btn-gold" href="${APP(l, `#/muhurta/griha_pravesh/${YEAR}-${String(firstMonth).padStart(2, '0')}`)}">${c.cta}</a>
    <a class="btn btn-outline" href="https://play.google.com/store/apps/details?id=com.sakredstudio.shubhdate" rel="noopener">${c.app}</a>
  </div>
  <p class="note">${c.ctaNote}</p>

  <h2>${c.glance}</h2>
  <p class="note" style="margin:0 0 10px">${c.glanceSub}</p>
  <div class="months">${glance}</div>
${sections}

  <h2 id="none">${c.noneH}</h2>
  <ul>
${c.noneList.map((x: string) => `    <li>${x}</li>`).join('\n')}
  </ul>

  <h2>${c.howH}</h2>
  <ul>
${c.how.map((x: string) => `    <li>${x}</li>`).join('\n')}
  </ul>

  <h2>${c.cityH}</h2>
  <p>${c.city}</p>

  <h2>${c.lagnaH}</h2>
  <p>${c.lagna}</p>

  <h2>${c.reportH}</h2>
  <p>${c.report}</p>
  <div class="ctas"><a class="btn btn-gold" href="${APP(l, `#/muhurta/griha_pravesh/${YEAR}-${String(firstMonth).padStart(2, '0')}`)}">${c.reportCta}</a></div>
  <p>${c.matchLine}</p>

  <h2>${c.faqH}</h2>
${c.faq.map(([q, a]: string[]) => `  <details><summary>${q}</summary><p>${a}</p></details>`).join('\n')}

  <footer>
    ${c.footer}<br>
    ${c.footLinks}
  </footer>
</main>
</body>
</html>
`;
}

for (const l of ['en', 'hi', 'gu'] as L[]) {
  const dir = `public${PATHS[l]}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}index.html`, page(l));
}
console.log(`${n} dates: ` + [...Array(12).keys()].map(i => `${MONTHS.en[i].slice(0, 3)} ${count(i + 1)}`).join(', '));
