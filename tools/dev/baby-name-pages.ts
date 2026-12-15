// Builds the "baby names by nakshatra" search pages: one page per birth star (27) and a hub, in English, Hindi and Gujarati
// (84 pages). Everything comes from the same data the app's Naam screen uses: the pada syllable table and curated names in
// engine/namakarana.ts + engine/data/names.json, and the star readings in i18n/nakshatra-readings.json.
// Run: node tools/dev/baby-name-pages.ts   (writes public/baby-names, public/hi/baby-names, public/gu/baby-names)
import { writeFileSync, mkdirSync } from 'node:fs';
import { PADA_SYLLABLES, NAK_LORD, GAND_MOOL, namesFor, type Syllable, type NameEntry } from '../../engine/namakarana.ts';
import { NAKSHATRA_NAMES, RASHI_NAMES } from '../../engine/names.ts';
import { term } from '../../engine/explain.ts';
import READ from '../../i18n/nakshatra-readings.json' with { type: 'json' };
import { FREE_FAQ } from './page-copy.ts';

type L = 'en' | 'hi' | 'gu';
const LANGS: L[] = ['en', 'hi', 'gu'];
const SITE = 'https://shubhdate.sakredstudio.ca';
const PRICE = 'CA$13.99';
const slug = (n: number) => `${NAKSHATRA_NAMES[n - 1].toLowerCase().replace(/\s+/g, '-')}-nakshatra`;
const PRE: Record<L, string> = { en: '', hi: '/hi', gu: '/gu' };
const hubPath = (l: L) => `${PRE[l]}/baby-names/`;
const starPath = (l: L, n: number) => `${PRE[l]}/baby-names/${slug(n)}/`;
const FONT: Record<L, string> = { en: '', hi: '&family=Noto+Sans+Devanagari:wght@400;500;600', gu: '&family=Noto+Sans+Gujarati:wght@400;500;600' };
const SCRIPT_FONT: Record<L, string> = { en: '', hi: "'Noto Sans Devanagari', ", gu: "'Noto Sans Gujarati', " };

const nak = (l: L, n: number) => (l === 'en' ? NAKSHATRA_NAMES[n - 1] : term('nakshatra', n, l));
const rashi = (l: L, r: number) => (l === 'en' ? RASHI_NAMES[r - 1] : term('rashi', r, l));
const NODES: Record<'hi' | 'gu', Record<string, string>> = { hi: { Rahu: 'राहु', Ketu: 'केतु' }, gu: { Rahu: 'રાહુ', Ketu: 'કેતુ' } };
const planet = (l: L, n: number) => (l === 'en' ? NAK_LORD[n - 1] : NODES[l][NAK_LORD[n - 1]] ?? term('planet', NAK_LORD[n - 1], l));
const rashiOfPada = (n: number, p: number) => Math.floor(((n - 1) * 4 + (p - 1)) / 9) + 1;
const rashisOf = (n: number) => [...new Set([1, 2, 3, 4].map(p => rashiOfPada(n, p)))];
const sylText = (l: L, s: Syllable) => (l === 'en' ? s.latin : l === 'hi' ? s.deva : s.gu);
const sylFull = (l: L, s: Syllable) => {
  const one = (x: Syllable | { latin: string; deva: string; gu: string }) => (l === 'en' ? `${x.latin} (${x.deva})` : `${l === 'hi' ? x.deva : x.gu} (${x.latin})`);
  return s.alt ? `${one(s)} ${OR[l]} ${one(s.alt)}` : one(s);
};
const sylShort = (l: L, y: Syllable) => (y.alt ? `${sylText(l, y)}/${sylText(l, y.alt as Syllable)}` : sylText(l, y));
const OR: Record<L, string> = { en: 'or', hi: 'या', gu: 'અથવા' };
const reading = (l: L, n: number) => ((READ as any)[l][n - 1] as string[]);
const list = (l: L, xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${l === 'en' ? 'and' : l === 'hi' ? 'और' : 'અને'} ${xs[xs.length - 1]}`);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const strip = (s: string) => s.replace(/<[^>]+>/g, '');

const distinct = (xs: NameEntry[]) => new Set(xs.map(x => `${x.en}|${x.hi}`)).size;
interface Star { n: number; syls: Syllable[]; boys: NameEntry[][]; girls: NameEntry[][]; nb: number; ng: number; }
const STARS: Star[] = NAKSHATRA_NAMES.map((_, i) => {
  const n = i + 1, syls = PADA_SYLLABLES[i];
  const boys = syls.map(s => namesFor(s, 'boy').boys), girls = syls.map(s => namesFor(s, 'girl').girls);
  return { n, syls, boys, girls, nb: distinct(boys.flat()), ng: distinct(girls.flat()) };
});
/** Distinct names on all 27 star pages (boys and girls counted apart, as names.json keeps them). */
const TOTAL_NAMES = distinct(STARS.flatMap(s => s.boys.flat())) + distinct(STARS.flatMap(s => s.girls.flat()));

// ---------------------------------------------------------------- copy ----------------------------------------------------
const C: Record<L, any> = {
  en: {
    starTitle: (s: Star) => `${nak('en', s.n)} Nakshatra Baby Names: ${list('en', s.syls.map(x => sylShort('en', x)))} | ShubhDate`,
    starDesc: (s: Star) => `Baby names for ${nak('en', s.n)} nakshatra: names starting with ${list('en', s.syls.map(x => sylShort('en', x)))}, by pada, with meanings. ${s.nb} boy and ${s.ng} girl names, free.`,
    starH1: (s: Star) => `${nak('en', s.n)} nakshatra baby names: names starting with ${list('en', s.syls.map(x => sylShort('en', x)))}`,
    starLead: (s: Star) => `A baby born with the Moon in <b>${nak('en', s.n)}</b> traditionally gets a name starting with the syllable of its pada (quarter): <b>${list('en', s.syls.map(x => sylShort('en', x)))}</b>. ${nak('en', s.n)} falls in ${list('en', rashisOf(s.n).map(r => `${rashi('en', r)} rashi`))}. Below are ${s.nb} boy names and ${s.ng} girl names for these syllables, with meanings.`,
    cta: '👶 Find your baby\'s nakshatra and letter', app: 'Get the Android app',
    ctaNote: 'The pada depends on the exact birth time and city. The app works it out, shows the names for that one syllable, and finds naming-ceremony days.',
    sylH: (s: Star) => `${nak('en', s.n)} nakshatra letters by pada`,
    sylCols: ['Pada', 'Syllable', 'Rashi'],
    padaN: (p: number) => `Pada ${p}`,
    namesH: (s: Star, p: number, y: Syllable) => `Names starting with ${y.alt ? `${y.latin} or ${y.alt.latin}` : y.latin} (${nak('en', s.n)} pada ${p})`,
    boys: 'Boy names', girls: 'Girl names',
    noBoys: 'No boy names in our list start with this syllable yet.', noGirls: 'No girl names in our list start with this syllable yet.',
    merged: 'Names for ट, ड, ण, ठ, ढ include names starting with त, द, न, थ, ध, as printed lists do.',
    rare: 'Few names start with this syllable. Many families then choose a name from another syllable of the same nakshatra, or ask their pandit.',
    aboutH: (s: Star) => `About ${nak('en', s.n)} nakshatra`,
    lord: 'Ruling planet', nature: 'Nature',
    gandMool: (s: Star) => `<b>Gand Mool:</b> ${nak('en', s.n)} is one of the six Gand Mool nakshatras (Ashwini, Ashlesha, Magha, Jyeshtha, Mula and Revati). Many families hold a Gand Mool shanti puja for a baby born in it, often on the 27th day, when the Moon returns to the same star. Ask your pandit.`,
    ceremonyH: 'The naming ceremony (namakarana)',
    ceremony: 'Namakarana is usually held on the 11th or 12th day after birth; some families wait until the 16th day or the end of the first month. ShubhDate finds good days from day 11 to day 45 in your own city, avoiding the baby\'s own nakshatra and the days the panchang rules out.',
    reportH: 'The printable Baby Name Report',
    report: `The nakshatra, pada, letter, names and ceremony days are free. For the family there is an optional <b>Baby Name Report</b>: a printable PDF with the baby\'s nakshatra and pada, the naming syllables, the names with meanings, the nature of the birth star and the best naming-ceremony days for your city. It is ${PRICE} on the website (a local price in the Android app), or included in the Family plan, which unlocks every ShubhDate report for a year.`,
    reportCta: 'Find the nakshatra',
    faqH: 'Questions',
    faq: (s: Star) => [
      [`Which letters are used for ${nak('en', s.n)} nakshatra?`, `${list('en', s.syls.map((y, i) => `pada ${i + 1}: ${sylFull('en', y)}`))}.`],
      [`Which rashi is ${nak('en', s.n)} nakshatra?`, rashisOf(s.n).length === 1 ? `All four padas of ${nak('en', s.n)} are in ${rashi('en', rashisOf(s.n)[0])} rashi.` : `${nak('en', s.n)} spans two rashis: ${list('en', [1, 2, 3, 4].map(p => `pada ${p} is ${rashi('en', rashiOfPada(s.n, p))}`))}.`],
      [`How do I know which pada my baby was born in?`, `You need the exact birth time and the city of birth. Enter them in ShubhDate's Naam screen: it gives the nakshatra, the pada and the one syllable to use, and tells you if the birth time is close to the change of pada.`],
      [`Is ${nak('en', s.n)} a Gand Mool nakshatra?`, GAND_MOOL.includes(s.n) ? `Yes. ${nak('en', s.n)} is one of the six Gand Mool nakshatras, and many families hold a Gand Mool shanti puja for the baby.` : `No. The six Gand Mool nakshatras are Ashwini, Ashlesha, Magha, Jyeshtha, Mula and Revati.`],
      FREE_FAQ.en,
    ],
    prev: 'Previous star', next: 'Next star', all: 'All 27 nakshatras',
    hubTitle: 'Baby Names by Nakshatra: Naming Letters for All 27 Stars | ShubhDate',
    hubDesc: 'Naming letters (nama akshar) for all 27 nakshatras, pada by pada, with boy and girl names and meanings. Find your baby\'s nakshatra free.',
    hubH1: 'Baby names by nakshatra: the naming letters of all 27 stars',
    hubLead: `In the Hindu naming tradition each nakshatra has four padas (quarters), and each pada has its own syllable. A baby's name starts with the syllable of the pada the Moon was in at birth. Pick the nakshatra below for its letters and ${TOTAL_NAMES} names with meanings, or let the app work out the nakshatra from the birth time.`,
    hubCols: ['Nakshatra', 'Letters (pada 1 to 4)', 'Rashi'],
    hubHowH: 'How the naming letter is found',
    hubHow: [
      `<b>Birth time and city:</b> they give the Moon's position at birth (sidereal, Lahiri ayanamsha).`,
      `<b>Nakshatra and pada:</b> the 27 nakshatras divide the sky into 108 padas; the Moon is in exactly one of them.`,
      `<b>The syllable:</b> each pada has a traditional syllable, as printed in every panchang (the avakahada table). The name starts with that syllable.`,
      `<b>Near a boundary:</b> if the birth time is close to a change of pada, the app shows both syllables so you can check with the pandit.`,
    ],
    scriptsHub: `<a href="../hi/baby-names/" hreflang="hi" lang="hi">नक्षत्र से शिशु के नाम: हिंदी में</a> · <a href="../gu/baby-names/" hreflang="gu" lang="gu">નક્ષત્ર પ્રમાણે બાળકનાં નામ: ગુજરાતીમાં</a>`,
    footer: 'ShubhDate by Sakred Studio (17899181 CANADA INC.), Toronto. The names are an editorial list, not scripture: each was matched by hand to its syllable; families finalise the name with their pandit.',
    open: 'Open ShubhDate', crumbs: 'Baby names',
    appName: 'ShubhDate baby names by nakshatra',
    more: `Also free in ShubhDate: <a href="{r}vivah-muhurat-2027/">vivah muhurat 2027</a> · <a href="{r}griha-pravesh-muhurat-2027/">griha pravesh muhurat 2027</a> · <a href="{r}kundli-matching/">kundli matching</a>`,
  },
  hi: {
    starTitle: (s: Star) => `${nak('hi', s.n)} नक्षत्र के नाम: ${list('hi', s.syls.map(x => sylShort('hi', x)))} से शुरू होने वाले नाम | ShubhDate`,
    starDesc: (s: Star) => `${nak('hi', s.n)} नक्षत्र में जन्मे बच्चों के नाम: ${list('hi', s.syls.map(x => sylShort('hi', x)))} से शुरू होने वाले नाम, चरण के अनुसार, अर्थ के साथ। ${s.nb} लड़कों और ${s.ng} लड़कियों के नाम, मुफ़्त।`,
    starH1: (s: Star) => `${nak('hi', s.n)} नक्षत्र के नाम: ${list('hi', s.syls.map(x => sylShort('hi', x)))} से शुरू होने वाले नाम`,
    starLead: (s: Star) => `जिस बच्चे के जन्म के समय चंद्रमा <b>${nak('hi', s.n)}</b> नक्षत्र में हो, परंपरा से उसका नाम उसके चरण के अक्षर से शुरू होता है: <b>${list('hi', s.syls.map(x => sylShort('hi', x)))}</b>। ${nak('hi', s.n)} ${list('hi', rashisOf(s.n).map(r => `${rashi('hi', r)} राशि`))} में आता है। नीचे इन अक्षरों से शुरू होने वाले ${s.nb} लड़कों और ${s.ng} लड़कियों के नाम अर्थ के साथ हैं।`,
    cta: '👶 अपने बच्चे का नक्षत्र और अक्षर जानें', app: 'Android ऐप लें',
    ctaNote: 'चरण जन्म के सटीक समय और शहर पर निर्भर करता है। ऐप इसे निकालकर उसी अक्षर के नाम दिखाता है, और नामकरण के शुभ दिन भी ढूँढता है।',
    sylH: (s: Star) => `${nak('hi', s.n)} नक्षत्र के अक्षर, चरण के अनुसार`,
    sylCols: ['चरण', 'अक्षर', 'राशि'],
    padaN: (p: number) => `चरण ${p}`,
    namesH: (s: Star, p: number, y: Syllable) => `${y.alt ? `${y.deva} या ${y.alt.deva}` : y.deva} से शुरू होने वाले नाम (${nak('hi', s.n)} चरण ${p})`,
    boys: 'लड़कों के नाम', girls: 'लड़कियों के नाम',
    noBoys: 'हमारी सूची में अभी इस अक्षर से लड़कों का कोई नाम नहीं है।', noGirls: 'हमारी सूची में अभी इस अक्षर से लड़कियों का कोई नाम नहीं है।',
    merged: 'ट, ड, ण, ठ, ढ के नामों में त, द, न, थ, ध से शुरू होने वाले नाम भी हैं, जैसा छपी हुई सूचियों में होता है।',
    rare: 'इस अक्षर से बहुत कम नाम शुरू होते हैं। ऐसे में कई परिवार उसी नक्षत्र के दूसरे अक्षर से नाम चुनते हैं, या पंडित जी से पूछते हैं।',
    aboutH: (s: Star) => `${nak('hi', s.n)} नक्षत्र के बारे में`,
    lord: 'स्वामी ग्रह', nature: 'स्वभाव',
    gandMool: (s: Star) => `<b>गंडमूल:</b> ${nak('hi', s.n)} छह गंडमूल नक्षत्रों (अश्विनी, आश्लेषा, मघा, ज्येष्ठा, मूल और रेवती) में से एक है। इसमें जन्मे बच्चे के लिए कई परिवार गंडमूल शांति पूजा करते हैं, अक्सर 27वें दिन, जब चंद्रमा फिर उसी नक्षत्र में आता है। अपने पंडित जी से पूछें।`,
    ceremonyH: 'नामकरण संस्कार',
    ceremony: 'नामकरण आमतौर पर जन्म के 11वें या 12वें दिन होता है; कुछ परिवार 16वें दिन या पहले महीने के अंत तक रुकते हैं। ShubhDate आपके शहर के लिए 11वें से 45वें दिन तक के शुभ दिन ढूँढता है, बच्चे के अपने नक्षत्र और पंचांग में वर्जित दिनों को छोड़कर।',
    reportH: 'प्रिंट करने लायक नामकरण रिपोर्ट',
    report: `नक्षत्र, चरण, अक्षर, नाम और नामकरण के दिन मुफ़्त हैं। परिवार के लिए एक वैकल्पिक <b>नामकरण रिपोर्ट</b> है: प्रिंट करने लायक PDF, जिसमें बच्चे का नक्षत्र और चरण, नाम के अक्षर, अर्थ सहित नाम, जन्म नक्षत्र का स्वभाव और आपके शहर में नामकरण के सबसे अच्छे दिन होते हैं। वेबसाइट पर ${PRICE} (Android ऐप में स्थानीय मूल्य), या Family plan में शामिल, जो एक साल तक ShubhDate की हर रिपोर्ट खोलता है।`,
    reportCta: 'नक्षत्र जानें',
    faqH: 'सवाल',
    faq: (s: Star) => [
      [`${nak('hi', s.n)} नक्षत्र के नाम किन अक्षरों से शुरू होते हैं?`, `${list('hi', s.syls.map((y, i) => `चरण ${i + 1}: ${sylFull('hi', y)}`))}।`],
      [`${nak('hi', s.n)} नक्षत्र किस राशि में है?`, rashisOf(s.n).length === 1 ? `${nak('hi', s.n)} के चारों चरण ${rashi('hi', rashisOf(s.n)[0])} राशि में हैं।` : `${nak('hi', s.n)} दो राशियों में फैला है: ${list('hi', [1, 2, 3, 4].map(p => `चरण ${p} ${rashi('hi', rashiOfPada(s.n, p))}`))}।`],
      [`मेरे बच्चे का जन्म किस चरण में हुआ, यह कैसे जानें?`, `इसके लिए जन्म का सटीक समय और जन्म का शहर चाहिए। इन्हें ShubhDate की नाम स्क्रीन में डालें: वह नक्षत्र, चरण और नाम का एक अक्षर बताती है, और यह भी कि जन्म का समय चरण बदलने के पास तो नहीं।`],
      [`क्या ${nak('hi', s.n)} गंडमूल नक्षत्र है?`, GAND_MOOL.includes(s.n) ? `हाँ। ${nak('hi', s.n)} छह गंडमूल नक्षत्रों में से एक है, और कई परिवार बच्चे के लिए गंडमूल शांति पूजा करते हैं।` : `नहीं। छह गंडमूल नक्षत्र हैं: अश्विनी, आश्लेषा, मघा, ज्येष्ठा, मूल और रेवती।`],
      FREE_FAQ.hi,
    ],
    prev: 'पिछला नक्षत्र', next: 'अगला नक्षत्र', all: 'सभी 27 नक्षत्र',
    hubTitle: 'नक्षत्र से शिशु के नाम: सभी 27 नक्षत्रों के नामाक्षर | ShubhDate',
    hubDesc: 'सभी 27 नक्षत्रों के नामाक्षर, चरण के अनुसार, लड़कों और लड़कियों के नाम अर्थ के साथ। अपने बच्चे का नक्षत्र मुफ़्त जानें।',
    hubH1: 'नक्षत्र से शिशु के नाम: सभी 27 नक्षत्रों के नामाक्षर',
    hubLead: `हिंदू नामकरण की परंपरा में हर नक्षत्र के चार चरण होते हैं, और हर चरण का अपना अक्षर। बच्चे का नाम उस चरण के अक्षर से शुरू होता है जिसमें जन्म के समय चंद्रमा था। नीचे नक्षत्र चुनें और उसके अक्षर और अर्थ सहित नाम देखें (कुल ${TOTAL_NAMES} नाम), या ऐप को जन्म समय से नक्षत्र निकालने दें।`,
    hubCols: ['नक्षत्र', 'अक्षर (चरण 1 से 4)', 'राशि'],
    hubHowH: 'नाम का अक्षर कैसे निकलता है',
    hubHow: [
      `<b>जन्म का समय और शहर:</b> इनसे जन्म के समय चंद्रमा की स्थिति निकलती है (निरयण, लाहिरी अयनांश)।`,
      `<b>नक्षत्र और चरण:</b> 27 नक्षत्र आकाश को 108 चरणों में बाँटते हैं; चंद्रमा इनमें से ठीक एक में होता है।`,
      `<b>अक्षर:</b> हर चरण का एक पारंपरिक अक्षर है, जो हर पंचांग में छपा होता है (अवकहड़ा चक्र)। नाम उसी अक्षर से शुरू होता है।`,
      `<b>सीमा के पास:</b> अगर जन्म का समय चरण बदलने के पास हो, तो ऐप दोनों अक्षर दिखाता है ताकि आप पंडित जी से पूछ सकें।`,
    ],
    scriptsHub: `<a href="../../baby-names/" hreflang="en" lang="en">Baby names by nakshatra in English</a> · <a href="../../gu/baby-names/" hreflang="gu" lang="gu">નક્ષત્ર પ્રમાણે બાળકનાં નામ: ગુજરાતીમાં</a>`,
    footer: 'ShubhDate, Sakred Studio (17899181 CANADA INC.), टोरंटो। ये नाम संपादित सूची हैं, शास्त्र नहीं: हर नाम हाथ से उसके अक्षर से मिलाया गया है; नाम परिवार अपने पंडित जी के साथ तय करते हैं।',
    open: 'ShubhDate खोलें', crumbs: 'शिशु के नाम',
    appName: 'ShubhDate नक्षत्र से शिशु के नाम',
    more: `ShubhDate में यह भी मुफ़्त: <a href="{r}vivah-muhurat-2027/">विवाह मुहूर्त 2027</a> · <a href="{r}griha-pravesh-muhurat-2027/">गृह प्रवेश मुहूर्त 2027</a> · <a href="{r}kundli-milan/">कुंडली मिलान</a>`,
  },
  gu: {
    starTitle: (s: Star) => `${nak('gu', s.n)} નક્ષત્રનાં નામ: ${list('gu', s.syls.map(x => sylShort('gu', x)))} પરથી નામ | ShubhDate`,
    starDesc: (s: Star) => `${nak('gu', s.n)} નક્ષત્રમાં જન્મેલાં બાળકોનાં નામ: ${list('gu', s.syls.map(x => sylShort('gu', x)))} પરથી શરૂ થતાં નામ, ચરણ પ્રમાણે, અર્થ સાથે. ${s.nb} છોકરાઓ અને ${s.ng} છોકરીઓનાં નામ, મફત.`,
    starH1: (s: Star) => `${nak('gu', s.n)} નક્ષત્રનાં નામ: ${list('gu', s.syls.map(x => sylShort('gu', x)))} પરથી શરૂ થતાં નામ`,
    starLead: (s: Star) => `જે બાળકના જન્મ સમયે ચંદ્ર <b>${nak('gu', s.n)}</b> નક્ષત્રમાં હોય, પરંપરા પ્રમાણે તેનું નામ તેના ચરણના અક્ષરથી શરૂ થાય છે: <b>${list('gu', s.syls.map(x => sylShort('gu', x)))}</b>. ${nak('gu', s.n)} ${list('gu', rashisOf(s.n).map(r => `${rashi('gu', r)} રાશિ`))}માં આવે છે. નીચે આ અક્ષરોથી શરૂ થતાં ${s.nb} છોકરાઓ અને ${s.ng} છોકરીઓનાં નામ અર્થ સાથે છે.`,
    cta: '👶 તમારા બાળકનું નક્ષત્ર અને અક્ષર જાણો', app: 'Android ઍપ મેળવો',
    ctaNote: 'ચરણ જન્મના ચોક્કસ સમય અને શહેર પર આધાર રાખે છે. ઍપ તે કાઢીને એ જ અક્ષરનાં નામ બતાવે છે, અને નામકરણના શુભ દિવસ પણ શોધે છે.',
    sylH: (s: Star) => `${nak('gu', s.n)} નક્ષત્રના અક્ષર, ચરણ પ્રમાણે`,
    sylCols: ['ચરણ', 'અક્ષર', 'રાશિ'],
    padaN: (p: number) => `ચરણ ${p}`,
    namesH: (s: Star, p: number, y: Syllable) => `${y.alt ? `${y.gu} અથવા ${y.alt.gu}` : y.gu} પરથી શરૂ થતાં નામ (${nak('gu', s.n)} ચરણ ${p})`,
    boys: 'છોકરાઓનાં નામ', girls: 'છોકરીઓનાં નામ',
    noBoys: 'અમારી યાદીમાં હજુ આ અક્ષરથી છોકરાઓનું કોઈ નામ નથી.', noGirls: 'અમારી યાદીમાં હજુ આ અક્ષરથી છોકરીઓનું કોઈ નામ નથી.',
    merged: 'ટ, ડ, ણ, ઠ, ઢનાં નામોમાં ત, દ, ન, થ, ધથી શરૂ થતાં નામ પણ છે, જેમ છાપેલી યાદીઓમાં હોય છે.',
    rare: 'આ અક્ષરથી બહુ ઓછાં નામ શરૂ થાય છે. ત્યારે ઘણા પરિવાર એ જ નક્ષત્રના બીજા અક્ષરથી નામ પસંદ કરે છે, અથવા ગોરમહારાજને પૂછે છે.',
    aboutH: (s: Star) => `${nak('gu', s.n)} નક્ષત્ર વિશે`,
    lord: 'સ્વામી ગ્રહ', nature: 'સ્વભાવ',
    gandMool: (s: Star) => `<b>ગંડમૂળ:</b> ${nak('gu', s.n)} છ ગંડમૂળ નક્ષત્રો (અશ્વિની, આશ્લેષા, મઘા, જ્યેષ્ઠા, મૂળ અને રેવતી)માંનું એક છે. તેમાં જન્મેલા બાળક માટે ઘણા પરિવાર ગંડમૂળ શાંતિ પૂજા કરાવે છે, ઘણી વાર 27મા દિવસે, જ્યારે ચંદ્ર ફરી એ જ નક્ષત્રમાં આવે છે. તમારા ગોરમહારાજને પૂછો.`,
    ceremonyH: 'નામકરણ વિધિ',
    ceremony: 'નામકરણ સામાન્ય રીતે જન્મના 11મા કે 12મા દિવસે થાય છે; કેટલાક પરિવાર 16મા દિવસ કે પહેલા મહિનાના અંત સુધી રાહ જુએ છે. ShubhDate તમારા શહેર માટે 11માથી 45મા દિવસ સુધીના શુભ દિવસ શોધે છે, બાળકનું પોતાનું નક્ષત્ર અને પંચાંગમાં વર્જિત દિવસો છોડીને.',
    reportH: 'છાપી શકાય એવો નામકરણ રિપોર્ટ',
    report: `નક્ષત્ર, ચરણ, અક્ષર, નામ અને નામકરણના દિવસ મફત છે. પરિવાર માટે એક વૈકલ્પિક <b>નામકરણ રિપોર્ટ</b> છે: છાપી શકાય એવી PDF, જેમાં બાળકનું નક્ષત્ર અને ચરણ, નામના અક્ષર, અર્થ સાથે નામ, જન્મ નક્ષત્રનો સ્વભાવ અને તમારા શહેરમાં નામકરણના સૌથી સારા દિવસ હોય છે. વેબસાઇટ પર ${PRICE} (Android ઍપમાં સ્થાનિક કિંમત), અથવા Family planમાં સામેલ, જે એક વર્ષ સુધી ShubhDateનો દરેક રિપોર્ટ ખોલે છે.`,
    reportCta: 'નક્ષત્ર જાણો',
    faqH: 'પ્રશ્નો',
    faq: (s: Star) => [
      [`${nak('gu', s.n)} નક્ષત્રનાં નામ કયા અક્ષરથી શરૂ થાય?`, `${list('gu', s.syls.map((y, i) => `ચરણ ${i + 1}: ${sylFull('gu', y)}`))}.`],
      [`${nak('gu', s.n)} નક્ષત્ર કઈ રાશિમાં છે?`, rashisOf(s.n).length === 1 ? `${nak('gu', s.n)}ના ચારેય ચરણ ${rashi('gu', rashisOf(s.n)[0])} રાશિમાં છે.` : `${nak('gu', s.n)} બે રાશિમાં ફેલાયેલું છે: ${list('gu', [1, 2, 3, 4].map(p => `ચરણ ${p} ${rashi('gu', rashiOfPada(s.n, p))}`))}.`],
      [`મારા બાળકનો જન્મ કયા ચરણમાં થયો તે કેવી રીતે જાણું?`, `તે માટે જન્મનો ચોક્કસ સમય અને જન્મનું શહેર જોઈએ. તે ShubhDateની નામ સ્ક્રીનમાં નાખો: તે નક્ષત્ર, ચરણ અને નામનો એક અક્ષર આપે છે, અને જન્મનો સમય ચરણ બદલાવાની નજીક હોય તો તે પણ કહે છે.`],
      [`${nak('gu', s.n)} ગંડમૂળ નક્ષત્ર છે?`, GAND_MOOL.includes(s.n) ? `હા. ${nak('gu', s.n)} છ ગંડમૂળ નક્ષત્રોમાંનું એક છે, અને ઘણા પરિવાર બાળક માટે ગંડમૂળ શાંતિ પૂજા કરાવે છે.` : `ના. છ ગંડમૂળ નક્ષત્ર છે: અશ્વિની, આશ્લેષા, મઘા, જ્યેષ્ઠા, મૂળ અને રેવતી.`],
      FREE_FAQ.gu,
    ],
    prev: 'પાછલું નક્ષત્ર', next: 'પછીનું નક્ષત્ર', all: 'બધાં 27 નક્ષત્ર',
    hubTitle: 'નક્ષત્ર પ્રમાણે બાળકનાં નામ: બધાં 27 નક્ષત્રના નામાક્ષર | ShubhDate',
    hubDesc: 'બધાં 27 નક્ષત્રના નામાક્ષર, ચરણ પ્રમાણે, છોકરાઓ અને છોકરીઓનાં નામ અર્થ સાથે. તમારા બાળકનું નક્ષત્ર મફત જાણો.',
    hubH1: 'નક્ષત્ર પ્રમાણે બાળકનાં નામ: બધાં 27 નક્ષત્રના નામાક્ષર',
    hubLead: `હિંદુ નામકરણની પરંપરામાં દરેક નક્ષત્રના ચાર ચરણ હોય છે, અને દરેક ચરણનો પોતાનો અક્ષર. બાળકનું નામ તે ચરણના અક્ષરથી શરૂ થાય છે જેમાં જન્મ સમયે ચંદ્ર હતો. નીચે નક્ષત્ર પસંદ કરો અને તેના અક્ષર અને અર્થ સાથે નામ જુઓ (કુલ ${TOTAL_NAMES} નામ), અથવા ઍપને જન્મ સમય પરથી નક્ષત્ર કાઢવા દો.`,
    hubCols: ['નક્ષત્ર', 'અક્ષર (ચરણ 1થી 4)', 'રાશિ'],
    hubHowH: 'નામનો અક્ષર કેવી રીતે નીકળે છે',
    hubHow: [
      `<b>જન્મનો સમય અને શહેર:</b> તેના પરથી જન્મ સમયે ચંદ્રની સ્થિતિ નીકળે છે (નિરયન, લાહિરી અયનાંશ).`,
      `<b>નક્ષત્ર અને ચરણ:</b> 27 નક્ષત્ર આકાશને 108 ચરણમાં વહેંચે છે; ચંદ્ર તેમાંથી બરાબર એકમાં હોય છે.`,
      `<b>અક્ષર:</b> દરેક ચરણનો એક પરંપરાગત અક્ષર છે, જે દરેક પંચાંગમાં છપાય છે (અવકહડા ચક્ર). નામ એ જ અક્ષરથી શરૂ થાય છે.`,
      `<b>સીમાની નજીક:</b> જો જન્મનો સમય ચરણ બદલાવાની નજીક હોય, તો ઍપ બંને અક્ષર બતાવે છે જેથી તમે ગોરમહારાજને પૂછી શકો.`,
    ],
    scriptsHub: `<a href="../../baby-names/" hreflang="en" lang="en">Baby names by nakshatra in English</a> · <a href="../../hi/baby-names/" hreflang="hi" lang="hi">नक्षत्र से शिशु के नाम: हिंदी में</a>`,
    footer: 'ShubhDate, Sakred Studio (17899181 CANADA INC.), ટોરોન્ટો. આ નામ સંપાદિત યાદી છે, શાસ્ત્ર નહીં: દરેક નામ હાથથી તેના અક્ષર સાથે મેળવ્યું છે; નામ પરિવાર પોતાના ગોરમહારાજ સાથે નક્કી કરે છે.',
    open: 'ShubhDate ખોલો', crumbs: 'બાળકનાં નામ',
    appName: 'ShubhDate નક્ષત્ર પ્રમાણે બાળકનાં નામ',
    more: `ShubhDateમાં આ પણ મફત: <a href="{r}lagna-muhurat-2027/">લગ્ન મુહૂર્ત 2027</a> · <a href="{r}griha-pravesh-muhurat-2027/">ગૃહ પ્રવેશ મુહૂર્ત 2027</a> · <a href="{r}guna-melap/">ગુણ મેળાપ</a>`,
  },
};

// ---------------------------------------------------------------- template ------------------------------------------------
function shell(l: L, o: { path: string; alt: (x: L) => string; title: string; desc: string; root: string; ld: object; body: string }): string {
  return `<!doctype html>
<html lang="${l}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(o.title)}</title>
  <meta name="description" content="${esc(o.desc)}">
  <link rel="canonical" href="${SITE}${o.path}">
${LANGS.map(x => `  <link rel="alternate" hreflang="${x}" href="${SITE}${o.alt(x)}">`).join('\n')}
  <link rel="alternate" hreflang="x-default" href="${SITE}${o.alt('en')}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="ShubhDate">
  <meta property="og:url" content="${SITE}${o.path}">
  <meta property="og:title" content="${esc(o.title)}">
  <meta property="og:description" content="${esc(o.desc)}">
  <meta property="og:image" content="${SITE}/icons/icon-512.png">
  <meta name="twitter:card" content="summary">
  <meta name="theme-color" content="#F7F0E3">
  <link rel="icon" href="${o.root}icons/icon-192.png" type="image/png">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600&family=DM+Sans:wght@400;500;600${FONT[l]}&display=swap">
  <script type="application/ld+json">
${JSON.stringify(o.ld, null, 2)}
  </script>
  <style>
    :root { --bg-0: #F7F0E3; --bg-1: #FFFDF8; --gold: #BC8B2C; --gold-dark: #946916; --maroon: #7E2D3D; --text: #251C30; --muted: rgba(37,28,48,0.72); --border: #DCCFB4; --line: #E8DCC4; }
    * { box-sizing: border-box; }
    html { background: var(--bg-0); color: var(--text); font-family: 'DM Sans', ${SCRIPT_FONT[l]}system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
    body { margin: 0; background: radial-gradient(1200px 600px at 50% -10%, #FDF8EE 0%, #F7F0E3 60%); min-height: 100vh; }
    main { max-width: 760px; margin: 0 auto; padding: 24px 22px 56px; }
    .brand { display: flex; align-items: center; gap: 10px; text-decoration: none; color: var(--text); margin-bottom: 14px; }
    .brand img { width: 32px; height: 32px; border-radius: 8px; }
    .brand span { font-family: 'Cormorant Garamond', Georgia, serif; font-size: 24px; }
    .crumbs { font-size: 14px; color: var(--muted); margin: 0 0 18px; }
    h1, h2, h3 { font-family: ${l === 'en' ? "'Cormorant Garamond', Georgia, serif" : `${SCRIPT_FONT[l]}'DM Sans', system-ui, sans-serif`}; font-weight: ${l === 'en' ? 500 : 600}; }
    h1 { font-size: clamp(${l === 'en' ? '30px, 6vw, 44px' : '26px, 5vw, 36px'}); line-height: 1.15; margin: 0 0 8px; }
    .scripts { color: var(--gold-dark); font-size: 15px; margin: 0 0 16px; }
    .lead { font-size: 17px; line-height: 1.6; margin: 0 0 22px; }
    h2 { font-size: ${l === 'en' ? 26 : 22}px; margin: 38px 0 10px; color: var(--maroon); scroll-margin-top: 12px; }
    h3 { font-size: ${l === 'en' ? 19 : 17}px; margin: 18px 0 6px; color: var(--gold-dark); font-family: 'DM Sans', ${SCRIPT_FONT[l]}system-ui, sans-serif; font-weight: 600; }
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
    td.n { font-weight: 600; } td .alt { display: block; font-weight: 400; font-size: 13.5px; color: var(--muted); }
    td.m { color: var(--muted); }
    .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 0 18px; }
    .empty { color: var(--muted); font-size: 14.5px; }
    .kv { margin: 4px 0; } .kv b { color: var(--gold-dark); font-weight: 600; }
    .nav { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin: 34px 0 0; font-size: 15px; }
    .nav a { font-weight: 600; }
    details { border-bottom: 1px solid var(--line); padding: 12px 0; }
    summary { cursor: pointer; font-weight: 600; font-size: 16px; }
    details p { margin: 8px 0 0; }
    footer { margin-top: 44px; color: var(--muted); font-size: 13.5px; line-height: 1.6; }
    a { color: var(--gold-dark); }
    @media (max-width: 560px) { .pair { grid-template-columns: 1fr; } table { font-size: 14px; } }
  </style>
</head>
<body>
<main>
  <a class="brand" href="${o.root}${l === 'en' ? '' : `?lang=${l}`}"><img src="${o.root}icons/mark-84.png" alt="" width="32" height="32"><span>ShubhDate</span></a>
${o.body}
</main>
</body>
</html>
`;
}

const app = (root: string, l: L, hash = '#/naam') => `${root}${l === 'en' ? '' : `?lang=${l}`}${hash}`;
const PLAY = 'https://play.google.com/store/apps/details?id=com.sakredstudio.shubhdate';
const publisher = { '@type': 'Organization', name: 'Sakred Studio (17899181 CANADA INC.)', url: 'https://sakredstudio.ca' };

function nameRows(l: L, xs: NameEntry[]): string {
  return xs.map(x => {
    const main = l === 'en' ? x.en : l === 'hi' ? x.hi : x.gu;
    const sub = l === 'en' ? `${x.hi} · ${x.gu}` : x.en;
    return `          <tr><td class="n">${esc(main)}<span class="alt">${esc(sub)}</span></td><td class="m">${esc(x.m)}</td></tr>`;
  }).join('\n');
}
const nameTable = (l: L, title: string, xs: NameEntry[], none: string) => `      <div>
        <h3>${title}</h3>
${xs.length ? `        <table><tbody>
${nameRows(l, xs)}
        </tbody></table>` : `        <p class="empty">${none}</p>`}
      </div>`;

function starPage(l: L, s: Star): string {
  const c = C[l]; const root = l === 'en' ? '../../' : '../../../';
  const [sym, nature] = reading(l, s.n);
  const faq = c.faq(s) as string[][];
  const prev = s.n === 1 ? 27 : s.n - 1, next = s.n === 27 ? 1 : s.n + 1;
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'WebApplication', name: c.appName, url: `${SITE}/${l === 'en' ? '' : `?lang=${l}`}#/naam`, applicationCategory: 'LifestyleApplication', operatingSystem: 'Web, Android', offers: { '@type': 'Offer', price: '0', priceCurrency: 'CAD' }, publisher },
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: c.crumbs, item: SITE + hubPath(l) }, { '@type': 'ListItem', position: 2, name: `${nak(l, s.n)}`, item: SITE + starPath(l, s.n) }] },
    { '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: strip(a) } })) },
  ] };
  const others = LANGS.filter(x => x !== l).map(x => `<a href="${root}${PRE[x] ? PRE[x].slice(1) + '/' : ''}baby-names/${slug(s.n)}/" hreflang="${x}" lang="${x}">${x === 'en' ? `${NAKSHATRA_NAMES[s.n - 1]} nakshatra names in English` : x === 'hi' ? `${nak('hi', s.n)} नक्षत्र के नाम: हिंदी में` : `${nak('gu', s.n)} નક્ષત્રનાં નામ: ગુજરાતીમાં`}</a>`).join(' · ');
  const sylRows = s.syls.map((y, i) => `        <tr><td>${c.padaN(i + 1)}</td><td class="n">${sylFull(l, y)}</td><td>${rashi(l, rashiOfPada(s.n, i + 1))}</td></tr>`).join('\n');
  const sections = s.syls.map((y, i) => {
    const rare = !s.boys[i].length && !s.girls[i].length ? `\n  <p class="note">${c.rare}</p>` : '';
    const merged = [y, y.alt].some(x => x && /^[टडणठढ]/.test(x.deva)) ? `\n  <p class="note">${c.merged}</p>` : '';
    return `
  <h2 id="p${i + 1}">${c.namesH(s, i + 1, y)}</h2>
  <div class="card">
    <div class="pair">
${nameTable(l, c.boys, s.boys[i], c.noBoys)}
${nameTable(l, c.girls, s.girls[i], c.noGirls)}
    </div>
  </div>${merged}${rare}`;
  }).join('\n');
  const body = `  <p class="crumbs"><a href="../">${c.crumbs}</a> › ${nak(l, s.n)}</p>
  <h1>${c.starH1(s)}</h1>
  <p class="scripts">${others}</p>
  <p class="lead">${c.starLead(s)}</p>
  <div class="ctas">
    <a class="btn btn-gold" href="${app(root, l)}">${c.cta}</a>
    <a class="btn btn-outline" href="${PLAY}" rel="noopener">${c.app}</a>
  </div>
  <p class="note">${c.ctaNote}</p>

  <h2>${c.sylH(s)}</h2>
  <div class="card">
    <table>
      <thead><tr><th>${c.sylCols[0]}</th><th>${c.sylCols[1]}</th><th>${c.sylCols[2]}</th></tr></thead>
      <tbody>
${sylRows}
      </tbody>
    </table>
  </div>
${sections}

  <h2>${c.aboutH(s)}</h2>
  <p>${esc(sym)}</p>
  <p class="kv"><b>${c.lord}:</b> ${planet(l, s.n)}</p>
  <p><b>${c.nature}:</b> ${esc(nature)}</p>${GAND_MOOL.includes(s.n) ? `\n  <p>${c.gandMool(s)}</p>` : ''}

  <h2>${c.ceremonyH}</h2>
  <p>${c.ceremony}</p>

  <h2>${c.reportH}</h2>
  <p>${c.report}</p>
  <div class="ctas"><a class="btn btn-gold" href="${app(root, l)}">${c.reportCta}</a></div>

  <h2>${c.faqH}</h2>
${faq.map(([q, a]) => `  <details><summary>${q}</summary><p>${a}</p></details>`).join('\n')}

  <p class="nav"><a href="../${slug(prev)}/">‹ ${c.prev}: ${nak(l, prev)}</a><a href="../">${c.all}</a><a href="../${slug(next)}/">${c.next}: ${nak(l, next)} ›</a></p>

  <footer>
    ${c.footer}<br>
    ${c.more.replace(/\{r\}/g, l === 'en' ? '../../' : '../../')}<br>
    <a href="${root}${l === 'en' ? '' : `?lang=${l}`}">${c.open}</a> · <a href="${root}privacy.html">Privacy</a> · <a href="${root}refunds.html">Refunds</a>
  </footer>`;
  return shell(l, { path: starPath(l, s.n), alt: x => starPath(x, s.n), title: c.starTitle(s), desc: c.starDesc(s), root, ld, body });
}

function hubPage(l: L): string {
  const c = C[l]; const root = l === 'en' ? '../' : '../../';
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'WebApplication', name: c.appName, url: `${SITE}/${l === 'en' ? '' : `?lang=${l}`}#/naam`, applicationCategory: 'LifestyleApplication', operatingSystem: 'Web, Android', offers: { '@type': 'Offer', price: '0', priceCurrency: 'CAD' }, publisher },
    { '@type': 'ItemList', itemListElement: STARS.map(s => ({ '@type': 'ListItem', position: s.n, name: strip(c.starH1(s)), url: SITE + starPath(l, s.n) })) },
  ] };
  const rows = STARS.map(s => `        <tr><td class="n"><a href="${slug(s.n)}/">${nak(l, s.n)}</a></td><td>${s.syls.map(y => sylText(l, y) + (y.alt ? `/${sylText(l, y.alt as Syllable)}` : '')).join(', ')}</td><td>${rashisOf(s.n).map(r => rashi(l, r)).join(', ')}</td></tr>`).join('\n');
  const body = `  <h1>${c.hubH1}</h1>
  <p class="scripts">${c.scriptsHub}</p>
  <p class="lead">${c.hubLead}</p>
  <div class="ctas">
    <a class="btn btn-gold" href="${app(root, l)}">${c.cta}</a>
    <a class="btn btn-outline" href="${PLAY}" rel="noopener">${c.app}</a>
  </div>
  <p class="note">${c.ctaNote}</p>

  <div class="card">
    <table>
      <thead><tr><th>${c.hubCols[0]}</th><th>${c.hubCols[1]}</th><th>${c.hubCols[2]}</th></tr></thead>
      <tbody>
${rows}
      </tbody>
    </table>
  </div>

  <h2>${c.hubHowH}</h2>
  <ul>
${c.hubHow.map((x: string) => `    <li>${x}</li>`).join('\n')}
  </ul>

  <h2>${c.ceremonyH}</h2>
  <p>${c.ceremony}</p>

  <h2>${c.reportH}</h2>
  <p>${c.report}</p>
  <div class="ctas"><a class="btn btn-gold" href="${app(root, l)}">${c.reportCta}</a></div>

  <footer>
    ${c.footer}<br>
    ${c.more.replace(/\{r\}/g, '../')}<br>
    <a href="${root}${l === 'en' ? '' : `?lang=${l}`}">${c.open}</a> · <a href="${root}privacy.html">Privacy</a> · <a href="${root}refunds.html">Refunds</a>
  </footer>`;
  return shell(l, { path: hubPath(l), alt: hubPath, title: c.hubTitle, desc: c.hubDesc, root, ld, body });
}

for (const l of LANGS) {
  mkdirSync(`public${hubPath(l)}`, { recursive: true });
  writeFileSync(`public${hubPath(l)}index.html`, hubPage(l));
  for (const s of STARS) {
    mkdirSync(`public${starPath(l, s.n)}`, { recursive: true });
    writeFileSync(`public${starPath(l, s.n)}index.html`, starPage(l, s));
  }
}
console.log(`${LANGS.length * 28} pages; names per star: ` + STARS.map(s => `${s.n}:${s.nb}+${s.ng}`).join(' '));
