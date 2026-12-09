// Builds the three "Vivah Muhurat 2027" search pages (English, Hindi, Gujarati) from the engine.
// A date is listed only when ShubhDate's engine AND Drik Panchang's 2027 list (New Delhi, read 2026-12-06) both call it
// a wedding day, so a family comparing with Drik never finds a date here that Drik rejects.
// Run: node tools/dev/vivah-pages.ts   (writes public/vivah-muhurat-2027, public/hi/vivah-muhurat-2027, public/gu/lagna-muhurat-2027)
import { writeFileSync, mkdirSync } from 'node:fs';
import { scoreDay, loadPack } from '../../engine/muhurta.ts';
import { term } from '../../engine/explain.ts';

const YEAR = 2027;
const DELHI = { lat: 28.6139, lon: 77.209, tz: 'Asia/Kolkata', name: 'New Delhi' };
// Drik Panchang, shubh-marriage-dates-with-muhurat.html?year=2027, New Delhi: day numbers it lists as vivah muhurat.
const DRIK: Record<number, number[]> = {
  1: [15, 18, 19, 20, 24, 26, 27, 30, 31], 2: [2, 3, 9, 10, 11, 14, 15, 21, 22, 25, 26, 27, 28], 3: [1, 2, 3, 4, 9, 10, 14],
  4: [18, 19, 21, 23, 24, 25, 26, 27, 28], 5: [4, 7, 9, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 30, 31],
  6: [1, 5, 9, 10, 11, 12, 13, 15, 16, 17, 19, 20, 21, 26, 27, 28], 7: [1, 7, 8, 9, 11, 12], 8: [], 9: [], 10: [],
  11: [10, 11, 15, 16, 20, 21, 23, 24, 25, 26, 29], 12: [2, 7, 8, 9, 12, 13, 14],
};

type Row = { date: string; m: number; d: number; vara: string; naks: string[]; tithis: { paksha: string; name: string }[] };
const pack = loadPack('vivaha');
const rows: Row[] = [];
for (let t = Date.UTC(YEAR, 0, 1); t <= Date.UTC(YEAR, 11, 31); t += 86400000) {
  const date = new Date(t).toISOString().slice(0, 10);
  const m = +date.slice(5, 7), d = +date.slice(8, 10);
  if (!DRIK[m].includes(d)) continue;
  const r = scoreDay(pack, date, { event: 'vivaha', from: date, to: date, place: DELHI, region: 'north', includeNight: true, windowsPerDay: 6 }, null);
  const good = r.windows.filter(w => w.reasons.some(x => x.code === 'nakshatra_vivaha') && !w.reasons.some(x => /rikta|tithi_avoid|pushya/.test(x.code)));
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
const PATHS: Record<L, string> = { en: '/vivah-muhurat-2027/', hi: '/hi/vivah-muhurat-2027/', gu: '/gu/lagna-muhurat-2027/' };
const ROOT: Record<L, string> = { en: '../', hi: '../../', gu: '../../' };
const APP = (l: L, hash: string) => `${ROOT[l]}${l === 'en' ? '' : `?lang=${l}`}${hash}`;
const FONT: Record<L, string> = { en: '', hi: '&family=Noto+Sans+Devanagari:wght@400;500;600', gu: '&family=Noto+Sans+Gujarati:wght@400;500;600' };
const SCRIPT_FONT: Record<L, string> = { en: '', hi: "'Noto Sans Devanagari', ", gu: "'Noto Sans Gujarati', " };
const n = rows.length;
const count = (m: number) => byMonth(m).length;
const best = [...Array(12).keys()].map(i => i + 1).sort((a, b) => count(b) - count(a)).slice(0, 2);

// ---------------------------------------------------------------- copy ----------------------------------------------------
const C: Record<L, any> = {
  en: {
    title: `Vivah Muhurat ${YEAR}: All Shubh Marriage Dates by Month | ShubhDate`,
    desc: `All ${n} shubh vivah muhurat dates for ${YEAR}, month by month, with nakshatra and tithi. No wedding dates August to October. Free wedding times for your own city.`,
    h1: `Vivah muhurat ${YEAR}: every shubh marriage date, month by month`,
    scripts: `<a href="../hi/vivah-muhurat-2027/" hreflang="hi" lang="hi">विवाह मुहूर्त 2027: हिंदी में पढ़ें</a> · <a href="../gu/lagna-muhurat-2027/" hreflang="gu" lang="gu">લગ્ન મુહૂર્ત 2027: ગુજરાતીમાં વાંચો</a>`,
    lead: `<b>${n} wedding days</b> in ${YEAR}, each with its nakshatra and tithi. Every date here is one that ShubhDate's muhurta engine and Drik Panchang <b>both</b> list for a wedding (New Delhi). There are <b>no wedding dates from mid-July to 9 November</b>, and none during Kharmas.`,
    cta: '💍 Find the wedding time in your city', app: 'Get the Android app',
    ctaNote: 'The app gives the actual muhurta windows (start and end times) for your city, and can also check them against the bride\'s or groom\'s birth star.',
    glance: `${YEAR} at a glance`, glanceSub: 'Wedding days per month',
    none: 'none',
    monthH: (m: number) => `Vivah muhurat ${MONTHS.en[m - 1]} ${YEAR}`,
    cols: ['Date', 'Nakshatra', 'Tithi'],
    timesFor: (m: number) => `Times for your city in ${MONTHS.en[m - 1]} ›`,
    monthIntro: (m: number, k: number) => `${k} wedding ${k === 1 ? 'day' : 'days'} in ${MONTHS.en[m - 1]} ${YEAR}.`,
    noneH: 'Months with no wedding dates',
    noneList: [
      `<b>Kharmas (Sun in Dhanu or Meena):</b> until Makar Sankranti in mid-January, from 15 March to 14 April, and again from 16 December ${YEAR}. Weddings are not held while the Sun is in these signs.`,
      `<b>Chaturmas:</b> from Devshayani Ekadashi (14 July) to Devutthana Ekadashi (10 November), when Vishnu is said to sleep. Marriage dates start again right after it.`,
      `<b>Shukra asta and Guru asta:</b> Venus is set (too close to the Sun) from July into September, and Jupiter from mid-August to mid-September. A wedding needs both planets visible.`,
      `So <b>August, September and October ${YEAR} have no vivah muhurat</b> at all, and July has only its first day.`,
    ],
    howH: 'How the dates were chosen',
    how: [
      `<b>Nakshatra:</b> one of the 11 classical wedding stars: Rohini, Mrigashira, Magha, Uttara Phalguni, Hasta, Swati, Anuradha, Mula, Uttara Ashadha, Uttara Bhadrapada and Revati.`,
      `<b>Tithi:</b> no Rikta tithi (Chaturthi, Navami, Chaturdashi), no Ashtami, Purnima or Amavasya.`,
      `<b>Nothing blocking:</b> no Kharmas, Chaturmas, Venus or Jupiter combust, eclipse, Bhadra, Vyatipata or Vaidhriti, and no prohibited yoga or karana over the day.`,
      `<b>Checked against Drik Panchang:</b> a date is listed only when Drik Panchang's ${YEAR} list for New Delhi has it too. Some panchangs add a few more days (on Navami or Chaturdashi, or in early July); ask your pandit about those.`,
      `<b>Night muhurats:</b> as in every panchang, a day runs from sunrise to the next sunrise, so a date's muhurat can fall after midnight, before the next sunrise.`,
    ],
    cityH: 'Does the date change by city?',
    city: `Almost never in India: these dates hold for most cities, but the <b>times</b> shift with sunrise, and a date that is good for only a few hours in Delhi can drop out elsewhere. For example, 19 April is a wedding day in Delhi but not in Ahmedabad. Outside India (Canada, the US, the UK) the times are worked out for your city and time zone, and a date can move by a day. Open the app with your city to see the windows.`,
    lagnaH: 'Lagna and the bride\'s and groom\'s birth stars',
    lagna: `Like Drik Panchang's list, these are <b>panchang-shuddhi</b> dates: the day itself is right. The exact lagna for the pheras is set by your pandit. In ShubhDate you can add a birth date to check each window against that person's Tara bala and Chandrashtama.`,
    reportH: 'The printable Muhurta Report',
    report: `The dates and times are free. For the family and the pandit there is an optional <b>Muhurta Report</b>: a printable PDF with the best wedding days in your range, the window times for your city, why each day was chosen, and what was avoided. It is CA$6.99 on the website (a local price in the Android app), or included in the Family plan, which unlocks every ShubhDate report for a year.`,
    reportCta: 'Search wedding dates',
    matchLine: `Haven't matched the kundlis yet? <a href="../kundli-matching/">Free kundli matching (Guna Milan out of 36)</a> comes first. Moving into a new home? See <a href="../griha-pravesh-muhurat-2027/">griha pravesh muhurat 2027</a>.`,
    faqH: 'Questions',
    faq: [
      [`Which month has the most wedding dates in ${YEAR}?`, `${MONTHS.en[best[0] - 1]} (${count(best[0])} days), then ${MONTHS.en[best[1] - 1]} (${count(best[1])} days).`],
      [`Are there marriage dates in August, September or October ${YEAR}?`, `No. Chaturmas runs from 14 July to 10 November, and Venus and Jupiter are set for part of that time, so there is no vivah muhurat in those three months.`],
      [`When do wedding dates start again after Chaturmas in ${YEAR}?`, `Right after Devutthana Ekadashi: the first ${YEAR} date after it is ${dayText('en', byMonth(11)[0])}.`],
      [`Is there a wedding muhurat in Kharmas?`, `No. Kharmas, while the Sun is in Dhanu or Meena, has no vivah muhurat. In ${YEAR} it ends in mid-January, runs from 15 March to 14 April, and starts again on 16 December.`],
      [`Is ShubhDate free?`, `Yes. The dates, the window times for your city and the reasons are free, with no account. Only the printable Muhurta Report is paid.`],
    ],
    footer: `ShubhDate by Sakred Studio (17899181 CANADA INC.), Toronto. Also in ShubhDate: daily panchang, kundli matching, griha pravesh muhurta and <a href="../baby-names/">baby names by nakshatra</a>.`,
    footLinks: `<a href="../">Open ShubhDate</a> · <a href="../hi/vivah-muhurat-2027/" hreflang="hi" lang="hi">हिंदी</a> · <a href="../gu/lagna-muhurat-2027/" hreflang="gu" lang="gu">ગુજરાતી</a> · <a href="../privacy.html">Privacy</a> · <a href="../refunds.html">Refunds</a>`,
    appName: `ShubhDate wedding muhurta (vivah muhurat ${YEAR})`,
  },
  hi: {
    title: `विवाह मुहूर्त ${YEAR}: महीने के अनुसार सभी शुभ विवाह तिथियाँ | ShubhDate`,
    desc: `${YEAR} की सभी ${n} शुभ विवाह तिथियाँ, नक्षत्र और तिथि के साथ, महीने के अनुसार। अगस्त से अक्टूबर तक कोई मुहूर्त नहीं। अपने शहर का समय मुफ़्त देखें।`,
    h1: `विवाह मुहूर्त ${YEAR}: हर शुभ विवाह तिथि, महीने के अनुसार`,
    scripts: `<a href="../../vivah-muhurat-2027/" hreflang="en" lang="en">Vivah muhurat 2027 in English</a> · <a href="../../gu/lagna-muhurat-2027/" hreflang="gu" lang="gu">લગ્ન મુહૂર્ત 2027: ગુજરાતીમાં વાંચો</a>`,
    lead: `${YEAR} में <b>${n} विवाह के दिन</b>, हर एक का नक्षत्र और तिथि। यहाँ हर तिथि ऐसी है जिसे ShubhDate का मुहूर्त इंजन और दृक पंचांग <b>दोनों</b> विवाह के लिए बताते हैं (नई दिल्ली)। <b>जुलाई के बीच से 9 नवंबर तक</b> और खरमास में कोई विवाह मुहूर्त नहीं है।`,
    cta: '💍 अपने शहर का विवाह मुहूर्त देखें', app: 'Android ऐप लें',
    ctaNote: 'ऐप आपके शहर के लिए मुहूर्त का असली समय (शुरू और अंत) देता है, और वर या कन्या के जन्म नक्षत्र से भी जाँच सकता है।',
    glance: `${YEAR} एक नज़र में`, glanceSub: 'हर महीने विवाह के दिन',
    none: 'कोई नहीं',
    monthH: (m: number) => `${MONTHS.hi[m - 1]} ${YEAR} विवाह मुहूर्त`,
    cols: ['तारीख', 'नक्षत्र', 'तिथि'],
    timesFor: (m: number) => `${MONTHS.hi[m - 1]} में अपने शहर का समय ›`,
    monthIntro: (m: number, k: number) => `${MONTHS.hi[m - 1]} ${YEAR} में विवाह के ${k} दिन।`,
    noneH: 'जिन महीनों में विवाह मुहूर्त नहीं है',
    noneList: [
      `<b>खरमास (सूर्य धनु या मीन में):</b> जनवरी के बीच मकर संक्रांति तक, 15 मार्च से 14 अप्रैल तक, और फिर 16 दिसंबर ${YEAR} से। सूर्य इन राशियों में हो तो विवाह नहीं होते।`,
      `<b>चातुर्मास:</b> देवशयनी एकादशी (14 जुलाई) से देवउठनी एकादशी (10 नवंबर) तक, जब भगवान विष्णु योगनिद्रा में माने जाते हैं। इसके ठीक बाद विवाह मुहूर्त फिर शुरू होते हैं।`,
      `<b>शुक्र अस्त और गुरु अस्त:</b> जुलाई से सितंबर तक शुक्र अस्त है (सूर्य के बहुत पास), और अगस्त के बीच से सितंबर के बीच तक गुरु। विवाह के लिए दोनों ग्रहों का उदित होना ज़रूरी है।`,
      `इसलिए <b>अगस्त, सितंबर और अक्टूबर ${YEAR} में कोई विवाह मुहूर्त नहीं</b> है, और जुलाई में केवल पहला दिन।`,
    ],
    howH: 'तिथियाँ कैसे चुनी गईं',
    how: [
      `<b>नक्षत्र:</b> विवाह के 11 शास्त्रीय नक्षत्रों में से एक: रोहिणी, मृगशिरा, मघा, उत्तरा फाल्गुनी, हस्त, स्वाति, अनुराधा, मूल, उत्तराषाढ़ा, उत्तर भाद्रपद और रेवती।`,
      `<b>तिथि:</b> रिक्ता तिथि (चतुर्थी, नवमी, चतुर्दशी) नहीं, और अष्टमी, पूर्णिमा या अमावस्या नहीं।`,
      `<b>कोई बाधा नहीं:</b> खरमास, चातुर्मास, शुक्र या गुरु अस्त, ग्रहण, भद्रा, व्यतीपात या वैधृति नहीं, और दिन पर कोई वर्जित योग या करण नहीं।`,
      `<b>दृक पंचांग से मिलान:</b> कोई तिथि तभी दी गई है जब दृक पंचांग की नई दिल्ली की ${YEAR} की सूची में भी वह हो। कुछ पंचांग कुछ दिन और जोड़ते हैं (नवमी या चतुर्दशी पर, या जुलाई की शुरुआत में); उनके बारे में अपने पंडित जी से पूछें।`,
      `<b>रात के मुहूर्त:</b> हर पंचांग की तरह दिन एक सूर्योदय से अगले सूर्योदय तक गिना जाता है, इसलिए किसी तिथि का मुहूर्त आधी रात के बाद, अगले सूर्योदय से पहले भी हो सकता है।`,
    ],
    cityH: 'क्या शहर बदलने से तिथि बदलती है?',
    city: `भारत में लगभग कभी नहीं: ज़्यादातर शहरों के लिए ये तिथियाँ वही रहती हैं, पर सूर्योदय के साथ <b>समय</b> बदलता है, और जो दिन दिल्ली में कुछ ही घंटे शुभ है वह कहीं और छूट सकता है। जैसे 19 अप्रैल दिल्ली में विवाह का दिन है, अहमदाबाद में नहीं। भारत के बाहर (कनाडा, अमेरिका, ब्रिटेन) समय आपके शहर और टाइम ज़ोन से निकाला जाता है, और तिथि एक दिन खिसक सकती है। अपने शहर के साथ ऐप खोलकर समय देखें।`,
    lagnaH: 'लग्न और वर-कन्या के जन्म नक्षत्र',
    lagna: `दृक पंचांग की सूची की तरह ये <b>पंचांग शुद्धि</b> की तिथियाँ हैं: दिन अपने आप में ठीक है। फेरों का सटीक लग्न आपके पंडित जी तय करते हैं। ShubhDate में जन्म तिथि डालकर आप हर मुहूर्त को उस व्यक्ति के तारा बल और चंद्राष्टम से भी जाँच सकते हैं।`,
    reportH: 'प्रिंट करने लायक मुहूर्त रिपोर्ट',
    report: `तिथियाँ और समय मुफ़्त हैं। परिवार और पंडित जी के लिए एक वैकल्पिक <b>मुहूर्त रिपोर्ट</b> है: प्रिंट करने लायक PDF, जिसमें आपकी चुनी अवधि के सबसे अच्छे विवाह के दिन, आपके शहर का समय, हर दिन क्यों चुना गया और किन बातों से बचा गया, सब होता है। वेबसाइट पर CA$6.99 (Android ऐप में स्थानीय मूल्य), या Family plan में शामिल, जो एक साल तक ShubhDate की हर रिपोर्ट खोलता है।`,
    reportCta: 'विवाह की तिथियाँ खोजें',
    matchLine: `कुंडली अभी नहीं मिलाई? पहले <a href="../kundli-milan/">मुफ़्त कुंडली मिलान (36 में से गुण)</a> करें। नए घर में जा रहे हैं? <a href="../griha-pravesh-muhurat-2027/">गृह प्रवेश मुहूर्त 2027</a> देखें।`,
    faqH: 'सवाल',
    faq: [
      [`${YEAR} में किस महीने में सबसे ज़्यादा विवाह मुहूर्त हैं?`, `${MONTHS.hi[best[0] - 1]} (${count(best[0])} दिन), फिर ${MONTHS.hi[best[1] - 1]} (${count(best[1])} दिन)।`],
      [`क्या अगस्त, सितंबर या अक्टूबर ${YEAR} में विवाह मुहूर्त है?`, `नहीं। चातुर्मास 14 जुलाई से 10 नवंबर तक है, और इस दौरान कुछ समय शुक्र और गुरु अस्त हैं, इसलिए इन तीन महीनों में कोई विवाह मुहूर्त नहीं है।`],
      [`${YEAR} में चातुर्मास के बाद विवाह मुहूर्त कब से शुरू होते हैं?`, `देवउठनी एकादशी के ठीक बाद: उसके बाद ${YEAR} की पहली तिथि ${dayText('hi', byMonth(11)[0])} है।`],
      [`क्या खरमास में विवाह मुहूर्त होता है?`, `नहीं। खरमास में, जब सूर्य धनु या मीन में हो, विवाह मुहूर्त नहीं होता। ${YEAR} में यह जनवरी के बीच खत्म होता है, 15 मार्च से 14 अप्रैल तक रहता है, और 16 दिसंबर से फिर शुरू होता है।`],
      [`क्या ShubhDate मुफ़्त है?`, `हाँ। तिथियाँ, आपके शहर का समय और कारण मुफ़्त हैं, बिना खाते के। केवल प्रिंट करने लायक मुहूर्त रिपोर्ट सशुल्क है।`],
    ],
    footer: `ShubhDate, Sakred Studio (17899181 CANADA INC.), टोरंटो। ShubhDate में और भी: रोज़ का पंचांग, कुंडली मिलान, गृह प्रवेश मुहूर्त और <a href="../baby-names/">नक्षत्र से बच्चों के नाम</a>।`,
    footLinks: `<a href="../../?lang=hi">ShubhDate खोलें</a> · <a href="../../gu/lagna-muhurat-2027/" hreflang="gu" lang="gu">ગુજરાતી</a> · <a href="../../vivah-muhurat-2027/" hreflang="en" lang="en">English</a> · <a href="../../privacy.html">Privacy</a> · <a href="../../refunds.html">Refunds</a>`,
    appName: `ShubhDate विवाह मुहूर्त ${YEAR}`,
  },
  gu: {
    title: `લગ્ન મુહૂર્ત ${YEAR}: મહિના પ્રમાણે બધી શુભ લગ્ન તારીખો | ShubhDate`,
    desc: `${YEAR}ની બધી ${n} શુભ લગ્ન તારીખો, નક્ષત્ર અને તિથિ સાથે, મહિના પ્રમાણે. ઑગસ્ટથી ઑક્ટોબર સુધી કોઈ મુહૂર્ત નથી. તમારા શહેરનો સમય મફત જુઓ.`,
    h1: `લગ્ન મુહૂર્ત ${YEAR}: દરેક શુભ લગ્ન તારીખ, મહિના પ્રમાણે`,
    scripts: `<a href="../../vivah-muhurat-2027/" hreflang="en" lang="en">Vivah muhurat 2027 in English</a> · <a href="../../hi/vivah-muhurat-2027/" hreflang="hi" lang="hi">विवाह मुहूर्त 2027: हिंदी में पढ़ें</a>`,
    lead: `${YEAR}માં <b>લગ્નના ${n} દિવસ</b>, દરેકનું નક્ષત્ર અને તિથિ સાથે. અહીં દરેક તારીખ એવી છે જેને ShubhDateનું મુહૂર્ત એન્જિન અને દૃક પંચાંગ <b>બંને</b> લગ્ન માટે આપે છે (નવી દિલ્હી). <b>જુલાઈના મધ્યથી 9 નવેમ્બર સુધી</b> અને કમૂરતામાં કોઈ લગ્ન મુહૂર્ત નથી.`,
    cta: '💍 તમારા શહેરનું લગ્ન મુહૂર્ત જુઓ', app: 'Android ઍપ મેળવો',
    ctaNote: 'ઍપ તમારા શહેર માટે મુહૂર્તનો સાચો સમય (શરૂ અને અંત) આપે છે, અને વર કે કન્યાના જન્મ નક્ષત્ર સાથે પણ ચકાસી શકે છે.',
    glance: `${YEAR} એક નજરે`, glanceSub: 'દર મહિને લગ્નના દિવસ',
    none: 'એકેય નહીં',
    monthH: (m: number) => `${MONTHS.gu[m - 1]} ${YEAR} લગ્ન મુહૂર્ત`,
    cols: ['તારીખ', 'નક્ષત્ર', 'તિથિ'],
    timesFor: (m: number) => `${MONTHS.gu[m - 1]}માં તમારા શહેરનો સમય ›`,
    monthIntro: (m: number, k: number) => `${MONTHS.gu[m - 1]} ${YEAR}માં લગ્નના ${k} દિવસ.`,
    noneH: 'જે મહિનાઓમાં લગ્ન મુહૂર્ત નથી',
    noneList: [
      `<b>કમૂરતાં (સૂર્ય ધન કે મીનમાં):</b> જાન્યુઆરીના મધ્યમાં ઉત્તરાયણ (મકર સંક્રાંતિ) સુધી, 15 માર્ચથી 14 એપ્રિલ સુધી, અને ફરી 16 ડિસેમ્બર ${YEAR}થી. સૂર્ય આ રાશિઓમાં હોય ત્યારે લગ્ન થતાં નથી.`,
      `<b>ચાતુર્માસ:</b> દેવપોઢી એકાદશી (14 જુલાઈ)થી દેવઊઠી એકાદશી (10 નવેમ્બર) સુધી, જ્યારે ભગવાન વિષ્ણુ યોગનિદ્રામાં હોય છે એમ મનાય છે. તેના તરત પછી લગ્ન મુહૂર્ત ફરી શરૂ થાય છે.`,
      `<b>શુક્ર અસ્ત અને ગુરુ અસ્ત:</b> જુલાઈથી સપ્ટેમ્બર સુધી શુક્ર અસ્ત છે (સૂર્યની ખૂબ નજીક), અને ઑગસ્ટના મધ્યથી સપ્ટેમ્બરના મધ્ય સુધી ગુરુ. લગ્ન માટે બંને ગ્રહનો ઉદય જરૂરી છે.`,
      `તેથી <b>ઑગસ્ટ, સપ્ટેમ્બર અને ઑક્ટોબર ${YEAR}માં કોઈ લગ્ન મુહૂર્ત નથી</b>, અને જુલાઈમાં માત્ર પહેલો દિવસ.`,
    ],
    howH: 'તારીખો કેવી રીતે પસંદ થઈ',
    how: [
      `<b>નક્ષત્ર:</b> લગ્નનાં 11 શાસ્ત્રીય નક્ષત્રોમાંથી એક: રોહિણી, મૃગશીર્ષ, મઘા, ઉત્તરા ફાલ્ગુની, હસ્ત, સ્વાતિ, અનુરાધા, મૂળ, ઉત્તરાષાઢા, ઉત્તરા ભાદ્રપદ અને રેવતી.`,
      `<b>તિથિ:</b> રિક્તા તિથિ (ચોથ, નોમ, ચૌદસ) નહીં, અને આઠમ, પૂનમ કે અમાસ નહીં.`,
      `<b>કોઈ અડચણ નહીં:</b> કમૂરતાં, ચાતુર્માસ, શુક્ર કે ગુરુ અસ્ત, ગ્રહણ, ભદ્રા, વ્યતીપાત કે વૈધૃતિ નહીં, અને દિવસ પર કોઈ વર્જિત યોગ કે કરણ નહીં.`,
      `<b>દૃક પંચાંગ સાથે મેળવણી:</b> કોઈ તારીખ ત્યારે જ આપી છે જ્યારે દૃક પંચાંગની નવી દિલ્હીની ${YEAR}ની યાદીમાં પણ તે હોય. કેટલાંક પંચાંગ થોડા વધુ દિવસ ઉમેરે છે (નોમ કે ચૌદસે, અથવા જુલાઈની શરૂઆતમાં); તે વિશે તમારા ગોરમહારાજને પૂછો.`,
      `<b>રાતનાં મુહૂર્ત:</b> દરેક પંચાંગની જેમ દિવસ એક સૂર્યોદયથી બીજા સૂર્યોદય સુધી ગણાય છે, તેથી કોઈ તારીખનું મુહૂર્ત અડધી રાત પછી, બીજા સૂર્યોદય પહેલાં પણ હોઈ શકે.`,
    ],
    cityH: 'શહેર બદલાય તો તારીખ બદલાય?',
    city: `ભારતમાં લગભગ ક્યારેય નહીં: મોટા ભાગનાં શહેરો માટે આ તારીખો એ જ રહે છે, પણ સૂર્યોદય સાથે <b>સમય</b> બદલાય છે, અને જે દિવસ દિલ્હીમાં થોડા કલાક જ શુભ હોય તે બીજે છૂટી શકે. જેમ કે 19 એપ્રિલ દિલ્હીમાં લગ્નનો દિવસ છે, અમદાવાદમાં નહીં. ભારત બહાર (કૅનેડા, અમેરિકા, યુકે) સમય તમારા શહેર અને ટાઇમ ઝોન પરથી કાઢવામાં આવે છે, અને તારીખ એક દિવસ ખસી શકે. તમારા શહેર સાથે ઍપ ખોલીને સમય જુઓ.`,
    lagnaH: 'ફેરાનું લગ્ન અને વર-કન્યાનાં જન્મ નક્ષત્ર',
    lagna: `દૃક પંચાંગની યાદીની જેમ આ <b>પંચાંગ શુદ્ધિ</b>ની તારીખો છે: દિવસ પોતે બરાબર છે. ફેરાનું ચોક્કસ લગ્ન તમારા ગોરમહારાજ નક્કી કરે છે. ShubhDateમાં જન્મ તારીખ નાખીને તમે દરેક મુહૂર્તને તે વ્યક્તિના તારા બળ અને ચંદ્રાષ્ટમ સાથે પણ ચકાસી શકો છો.`,
    reportH: 'છાપી શકાય એવો મુહૂર્ત રિપોર્ટ',
    report: `તારીખો અને સમય મફત છે. પરિવાર અને ગોરમહારાજ માટે એક વૈકલ્પિક <b>મુહૂર્ત રિપોર્ટ</b> છે: છાપી શકાય એવી PDF, જેમાં તમે પસંદ કરેલા ગાળાના સૌથી સારા લગ્નના દિવસ, તમારા શહેરનો સમય, દરેક દિવસ કેમ પસંદ થયો અને શું ટાળ્યું, બધું હોય છે. વેબસાઇટ પર CA$6.99 (Android ઍપમાં સ્થાનિક કિંમત), અથવા Family planમાં સામેલ, જે એક વર્ષ સુધી ShubhDateનો દરેક રિપોર્ટ ખોલે છે.`,
    reportCta: 'લગ્નની તારીખો શોધો',
    matchLine: `કુંડળી હજુ મેળવી નથી? પહેલાં <a href="../guna-melap/">મફત ગુણ મેળાપ (36માંથી ગુણ)</a> કરો. નવા ઘરમાં જાઓ છો? <a href="../griha-pravesh-muhurat-2027/">ગૃહ પ્રવેશ મુહૂર્ત 2027</a> જુઓ.`,
    faqH: 'પ્રશ્નો',
    faq: [
      [`${YEAR}માં કયા મહિનામાં સૌથી વધુ લગ્ન મુહૂર્ત છે?`, `${MONTHS.gu[best[0] - 1]} (${count(best[0])} દિવસ), પછી ${MONTHS.gu[best[1] - 1]} (${count(best[1])} દિવસ).`],
      [`ઑગસ્ટ, સપ્ટેમ્બર કે ઑક્ટોબર ${YEAR}માં લગ્ન મુહૂર્ત છે?`, `ના. ચાતુર્માસ 14 જુલાઈથી 10 નવેમ્બર સુધી છે, અને તે દરમિયાન થોડો સમય શુક્ર અને ગુરુ અસ્ત છે, તેથી આ ત્રણ મહિનામાં કોઈ લગ્ન મુહૂર્ત નથી.`],
      [`${YEAR}માં ચાતુર્માસ પછી લગ્ન મુહૂર્ત ક્યારથી શરૂ થાય છે?`, `દેવઊઠી એકાદશીના તરત પછી: તે પછી ${YEAR}ની પહેલી તારીખ ${dayText('gu', byMonth(11)[0])} છે.`],
      [`કમૂરતામાં લગ્ન મુહૂર્ત હોય?`, `ના. કમૂરતાંમાં, જ્યારે સૂર્ય ધન કે મીનમાં હોય, લગ્ન મુહૂર્ત હોતું નથી. ${YEAR}માં તે જાન્યુઆરીના મધ્યમાં પૂરાં થાય છે, 15 માર્ચથી 14 એપ્રિલ સુધી રહે છે, અને 16 ડિસેમ્બરથી ફરી શરૂ થાય છે.`],
      [`ShubhDate મફત છે?`, `હા. તારીખો, તમારા શહેરનો સમય અને કારણો મફત છે, ખાતા વગર. માત્ર છાપી શકાય એવો મુહૂર્ત રિપોર્ટ પૈસાથી છે.`],
    ],
    footer: `ShubhDate, Sakred Studio (17899181 CANADA INC.), ટોરોન્ટો. ShubhDateમાં બીજું પણ: રોજનું પંચાંગ, ગુણ મેળાપ, ગૃહ પ્રવેશ મુહૂર્ત અને <a href="../baby-names/">નક્ષત્ર પરથી બાળકોનાં નામ</a>.`,
    footLinks: `<a href="../../?lang=gu">ShubhDate ખોલો</a> · <a href="../../hi/vivah-muhurat-2027/" hreflang="hi" lang="hi">हिंदी</a> · <a href="../../vivah-muhurat-2027/" hreflang="en" lang="en">English</a> · <a href="../../privacy.html">Privacy</a> · <a href="../../refunds.html">Refunds</a>`,
    appName: `ShubhDate લગ્ન મુહૂર્ત ${YEAR}`,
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
      { '@type': 'WebApplication', name: c.appName, url: `${SITE}/${l === 'en' ? '' : `?lang=${l}`}#/muhurta/vivaha/${YEAR}-${String(firstMonth).padStart(2, '0')}`, applicationCategory: 'LifestyleApplication', operatingSystem: 'Web, Android', offers: { '@type': 'Offer', price: '0', priceCurrency: 'CAD' }, publisher: { '@type': 'Organization', name: 'Sakred Studio (17899181 CANADA INC.)', url: 'https://sakredstudio.ca' } },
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
  <p class="more"><a href="${APP(l, `#/muhurta/vivaha/${YEAR}-${String(m).padStart(2, '0')}`)}">${c.timesFor(m)}</a></p>`).join('\n');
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
    <a class="btn btn-gold" href="${APP(l, `#/muhurta/vivaha/${YEAR}-${String(firstMonth).padStart(2, '0')}`)}">${c.cta}</a>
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
  <div class="ctas"><a class="btn btn-gold" href="${APP(l, `#/muhurta/vivaha/${YEAR}-${String(firstMonth).padStart(2, '0')}`)}">${c.reportCta}</a></div>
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
