// The three kundli matching pages (public/kundli-matching, public/hi/kundli-milan, public/gu/guna-melap) are written by
// hand, but their FAQ is built here from ONE list per language: the visible <details> block AND the FAQPage JSON-LD.
// Google requires marked-up questions to be on the page, word for word (review C5).
// The block of links just above the footer (the other guides, the studio page, Sakred Graha) is written here too, from
// guidesBlock() in page-copy.ts, so these three pages carry the same block as the generated ones.
// Run: node tools/dev/kundli-faq.ts   (rewrites only the FAQ parts and that block of the three pages)
import { readFileSync, writeFileSync } from 'node:fs';
import { FREE_FAQ, guidesBlock, type L } from './page-copy.ts';

const PAGE: Record<L, string> = { en: 'public/kundli-matching/index.html', hi: 'public/hi/kundli-milan/index.html', gu: 'public/gu/guna-melap/index.html' };

export const KUNDLI_FAQ: Record<L, [string, string][]> = {
  en: [
    ['How many gunas are needed for marriage?', 'Many families treat 18 out of 36 as the minimum. Drik Panchang reads 17 to 20 as a middling match, 21 to 30 as very good and 31 or more as excellent, and reads the total more strictly when Bhakoot scores 0. The score is one input; many families also ask their pandit.'],
    FREE_FAQ.en,
    ['Does it score the way Drik Panchang does?', 'Yes. It gives the raw 36-point Ashtakoota score the way Drik Panchang scores it, including its Nadi and Bhakoot exceptions. This was checked against Drik Panchang on 245 test pairs of births in December 2026.'],
    ['What if the birth time is not known?', 'The match still works from the date and city. If the Moon changed nakshatra or sign on that day, ShubhDate says so, because the score may change; add the birth time for an exact result. Mangal dosha needs the birth time.'],
    ['Are our birth details sent anywhere?', 'No. Both births are worked out on your own phone or computer and stay there. There is no account.'],
    ['Which ayanamsa does it use?', 'Lahiri (Chitrapaksha), the one most Indian panchangs use. Moon positions are verified against Swiss Ephemeris.'],
  ],
  hi: [
    ['विवाह के लिए कितने गुण मिलने चाहिए?', 'कई परिवार 36 में से 18 गुणों को न्यूनतम मानते हैं। दृक पंचांग 17 से 20 को मध्यम, 21 से 30 को बहुत अच्छा और 31 या अधिक को उत्तम मानता है, और भकूट 0 होने पर कुल गुणों को अधिक सख्ती से पढ़ता है। गुण एक आधार है; कई परिवार अपने पंडित जी से भी पूछते हैं।'],
    FREE_FAQ.hi,
    ['क्या यह दृक पंचांग की तरह गुण गिनता है?', 'हाँ। यह 36 गुणों का अष्टकूट स्कोर उसी तरह गिनता है जैसे दृक पंचांग गिनता है, नाड़ी और भकूट के अपवादों सहित। दिसंबर 2026 में इसे दृक पंचांग से 245 परीक्षण जोड़ियों पर जाँचा गया।'],
    ['जन्म का समय पता न हो तो?', 'मिलान जन्म तिथि और शहर से भी हो जाता है। अगर उस दिन चंद्रमा का नक्षत्र या राशि बदली हो, तो ShubhDate बता देता है कि स्कोर बदल सकता है; सटीक परिणाम के लिए जन्म का समय डालें। मंगल दोष के लिए जन्म का समय ज़रूरी है।'],
    ['क्या हमारा जन्म विवरण कहीं भेजा जाता है?', 'नहीं। दोनों का हिसाब आपके अपने फ़ोन या कंप्यूटर पर होता है और जानकारी वहीं रहती है। कोई खाता नहीं बनता।'],
    ['कौन-सा अयनांश इस्तेमाल होता है?', 'लाहिड़ी (चित्रापक्ष), जो ज़्यादातर भारतीय पंचांग इस्तेमाल करते हैं। चंद्रमा की स्थिति Swiss Ephemeris से जाँची गई है।'],
  ],
  gu: [
    ['લગ્ન માટે કેટલા ગુણ મળવા જોઈએ?', 'ઘણા પરિવારો 36 માંથી 18 ગુણને લઘુતમ ગણે છે. દૃક પંચાંગ 17 થી 20 ને મધ્યમ, 21 થી 30 ને ખૂબ સારો અને 31 કે વધુને ઉત્તમ ગણે છે, અને ભકૂટ 0 હોય ત્યારે કુલ ગુણને વધુ કડકાઈથી વાંચે છે. ગુણ એક આધાર છે; ઘણા પરિવારો પોતાના પંડિતજીને પણ પૂછે છે.'],
    FREE_FAQ.gu,
    ['શું તે દૃક પંચાંગની રીતે ગુણ ગણે છે?', 'હા. તે 36 ગુણનો અષ્ટકૂટ સ્કોર એ જ રીતે ગણે છે જેમ દૃક પંચાંગ ગણે છે, નાડી અને ભકૂટના અપવાદો સહિત. ડિસેમ્બર 2026માં તેને દૃક પંચાંગ સાથે 245 પરીક્ષણ જોડીઓ પર ચકાસવામાં આવ્યો.'],
    ['જન્મ સમય ખબર ન હોય તો?', 'મેળાપ જન્મ તારીખ અને શહેરથી પણ થઈ જાય છે. જો તે દિવસે ચંદ્રનું નક્ષત્ર કે રાશિ બદલાઈ હોય, તો ShubhDate જણાવે છે કે સ્કોર બદલાઈ શકે છે; ચોક્કસ પરિણામ માટે જન્મ સમય નાખો. મંગળ દોષ માટે જન્મ સમય જરૂરી છે.'],
    ['શું અમારી જન્મ વિગતો ક્યાંય મોકલાય છે?', 'ના. બંનેની ગણતરી તમારા પોતાના ફોન કે કમ્પ્યુટર પર થાય છે અને વિગતો ત્યાં જ રહે છે. કોઈ ખાતું બનતું નથી.'],
    ['કયો અયનાંશ વપરાય છે?', 'લાહિરી (ચિત્રાપક્ષ), જે મોટા ભાગના ભારતીય પંચાંગ વાપરે છે. ચંદ્રની સ્થિતિ Swiss Ephemeris સાથે ચકાસેલી છે.'],
  ],
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const LD = /(<script type="application\/ld\+json">\n)([\s\S]*?)(\n\s*<\/script>)/;
const DETAILS = /(?:  <details>.*<\/details>\n)+/;

export function withFaq(html: string, faq: [string, string][]): string {
  const ld = html.match(LD);
  const block = html.match(DETAILS);
  if (!ld || !block) throw new Error('FAQ markers not found');
  const data = JSON.parse(ld[2]);
  const node = data['@graph'].find((x: any) => x['@type'] === 'FAQPage');
  node.mainEntity = faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } }));
  const json = JSON.stringify(data, null, 2).split('\n').map(x => `  ${x}`).join('\n');
  const details = faq.map(([q, a]) => `  <details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>\n`).join('');
  return html.replace(LD, `$1${json.replace(/\$/g, '$$$$')}$3`).replace(DETAILS, details.replace(/\$/g, '$$$$'));
}

const GUIDES_BLOCK = /  <aside class="guides">[\s\S]*?<\/aside>\n\n/;
/** Put the guides block just above the footer, replacing the one already there. */
export function withGuides(html: string, l: L): string {
  const block = `${guidesBlock(l, 'kundli', l === 'en' ? '../' : '../../')}\n\n`;
  if (GUIDES_BLOCK.test(html)) return html.replace(GUIDES_BLOCK, () => block);
  if (!html.includes('  <footer>')) throw new Error('footer not found');
  return html.replace('  <footer>', () => `${block}  <footer>`);
}

if (import.meta.main ?? process.argv[1]?.replace(/\\/g, '/').endsWith('tools/dev/kundli-faq.ts')) {
  for (const l of ['en', 'hi', 'gu'] as L[]) {
    const raw = readFileSync(PAGE[l], 'utf8'); const crlf = raw.includes('\r\n'); // the hi and gu pages were saved with CRLF
    const out = withGuides(withFaq(raw.replace(/\r\n/g, '\n'), KUNDLI_FAQ[l]), l);
    writeFileSync(PAGE[l], crlf ? out.replace(/\n/g, '\r\n') : out);
  }
  console.log('kundli FAQ and guides block written: 3 pages');
}
