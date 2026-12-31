// Copy shared by every search-page generator (vivah, griha, baby names, kundli FAQ, and the four 2027 lists), so a page
// can never say something about what is paid that another page contradicts. Change it here, then run every generator:
//   node tools/dev/vivah-pages.ts; node tools/dev/griha-pages.ts; node tools/dev/baby-name-pages.ts; node tools/dev/kundli-faq.ts
//   node tools/dev/festival-pages.ts; node tools/dev/ekadashi-pages.ts; node tools/dev/purnima-pages.ts; node tools/dev/amavasya-pages.ts
import UI from '../../i18n/ui.json' with { type: 'json' };

export type L = 'en' | 'hi' | 'gu';

/** The one "Is ShubhDate free?" answer. Paid today: the printable reports (Muhurta, Compatibility, Baby Name), the Family
 *  plan and Shagun Register Pro (`app/billing.ts` SKUS). */
export const FREE_FAQ: Record<L, [string, string]> = {
  en: ['Is ShubhDate free?', 'Yes, with no account. The dates, times, names, scores and reasons are free. Printable reports, the Family plan and Shagun Register Pro are paid.'],
  hi: ['क्या ShubhDate मुफ़्त है?', 'हाँ, बिना खाते के। तिथियाँ, समय, नाम, गुण और कारण मुफ़्त हैं। प्रिंट करने लायक रिपोर्ट, Family plan और शगुन रजिस्टर Pro सशुल्क हैं।'],
  gu: ['ShubhDate મફત છે?', 'હા, ખાતા વગર. તારીખો, સમય, નામ, ગુણ અને કારણો મફત છે. છાપી શકાય એવા રિપોર્ટ, Family plan અને ચાંદલા નોંધ Pro પૈસાથી છે.'],
};

/** The 2027 date lists are New Delhi days (sunrise to sunrise, IST). */
export const PLACE: Record<L, string> = { en: 'New Delhi (IST)', hi: 'नई दिल्ली (IST)', gu: 'નવી દિલ્હી (IST)' };
/** The line above every date table. */
export const PLACE_LINE: Record<L, string> = {
  en: `Dates for ${PLACE.en}. In Canada, the US or the UK a date can move by a day; the app works out your own city.`,
  hi: `तिथियाँ ${PLACE.hi} की हैं। कनाडा, अमेरिका या ब्रिटेन में तिथि एक दिन खिसक सकती है; ऐप आपके अपने शहर का हिसाब करता है।`,
  gu: `તારીખો ${PLACE.gu}ની છે. કૅનેડા, અમેરિકા કે યુકેમાં તારીખ એક દિવસ ખસી શકે; ઍપ તમારા પોતાના શહેરની ગણતરી કરે છે.`,
};

// ---- The block near the foot of every search page: the other ShubhDate guides, the studio's page, Sakred Graha ----
const ui = (l: L, k: string): string => (UI as any)[l][k];

export const SITE = 'https://shubhdate.sakredstudio.ca';
/** ShubhDate's page on the studio site (slug `shubhdate` in the studio repo's src/data/apps.ts). */
export const STUDIO_URL = 'https://www.sakredstudio.ca/apps/shubhdate';
export const GRAHA_URL = 'https://graha.sakredstudio.ca';

/** Every guide (search page family): its address per language, as GitHub Pages serves it, and its link text.
 *  Hindi and Gujarati link texts use only words the app already has in i18n/ui.json or i18n/terms.json
 *  (engine/test/search-pages.test.ts checks that). */
export const GUIDES: { id: string; path: Record<L, string>; text: Record<L, string> }[] = [
  { id: 'vivah', path: { en: '/vivah-muhurat-2027/', hi: '/hi/vivah-muhurat-2027/', gu: '/gu/lagna-muhurat-2027/' }, text: { en: 'Vivah muhurat 2027', hi: 'विवाह मुहूर्त 2027', gu: 'લગ્ન મુહૂર્ત 2027' } },
  { id: 'griha', path: { en: '/griha-pravesh-muhurat-2027/', hi: '/hi/griha-pravesh-muhurat-2027/', gu: '/gu/griha-pravesh-muhurat-2027/' }, text: { en: 'Griha pravesh muhurat 2027', hi: 'गृह प्रवेश मुहूर्त 2027', gu: 'ગૃહ પ્રવેશ મુહૂર્ત 2027' } },
  { id: 'kundli', path: { en: '/kundli-matching/', hi: '/hi/kundli-milan/', gu: '/gu/guna-melap/' }, text: { en: 'Kundli matching', hi: 'कुंडली मिलान', gu: 'ગુણ મેળાપ' } },
  { id: 'names', path: { en: '/baby-names/', hi: '/hi/baby-names/', gu: '/gu/baby-names/' }, text: { en: ui('en', 'naam.title'), hi: ui('hi', 'naam.title'), gu: ui('gu', 'naam.title') } },
  // The four 2027 lists (festival-pages.ts, ekadashi-pages.ts, purnima-pages.ts, amavasya-pages.ts). The Hindi and
  // Gujarati words are the app's own: fest.title in i18n/ui.json and the tithi names in i18n/terms.json.
  { id: 'festivals', path: { en: '/hindu-festivals-2027/', hi: '/hi/tyohar-2027/', gu: '/gu/tahevar-2027/' }, text: { en: 'Hindu festivals 2027', hi: `${ui('hi', 'fest.title')} 2027`, gu: `${ui('gu', 'fest.title')} 2027` } },
  { id: 'ekadashi', path: { en: '/ekadashi-2027/', hi: '/hi/ekadashi-2027/', gu: '/gu/agiyaras-2027/' }, text: { en: 'Ekadashi 2027', hi: 'एकादशी 2027', gu: 'અગિયારસ 2027' } },
  { id: 'purnima', path: { en: '/purnima-2027/', hi: '/hi/purnima-2027/', gu: '/gu/punam-2027/' }, text: { en: 'Purnima 2027', hi: 'पूर्णिमा 2027', gu: 'પૂનમ 2027' } },
  { id: 'amavasya', path: { en: '/amavasya-2027/', hi: '/hi/amavasya-2027/', gu: '/gu/amas-2027/' }, text: { en: 'Amavasya 2027', hi: 'अमावस्या 2027', gu: 'અમાસ 2027' } },
];
/** The words before the guide links (they were the baby-name pages' "more" line). */
export const GUIDES_LEAD: Record<L, string> = { en: 'Also free in ShubhDate:', hi: 'ShubhDate में यह भी मुफ़्त:', gu: 'ShubhDateમાં આ પણ મફત:' };

/** The block. `self` is the id of the guide the page belongs to (it is not linked to itself); `root` is the relative
 *  path from the page to the site root ('../', '../../' or '../../../'). Sakred Graha is described with the app's own
 *  line about it (i18n/ui.json graha.label and graha.body); no price is named. */
export function guidesBlock(l: L, self: string, root: string): string {
  const links = GUIDES.filter(g => g.id !== self).map(g => `<a href="${root}${g.path[l].slice(1)}">${g.text[l]}</a>`).join(' · ');
  return `  <aside class="guides">
    <p class="note"><b>${GUIDES_LEAD[l]}</b> ${links}</p>
    <p class="note"><b>${ui(l, 'graha.label')}:</b> <a href="${STUDIO_URL}">ShubhDate · Sakred Studio</a> · <a href="${GRAHA_URL}">Sakred Graha</a>. ${ui(l, 'graha.body')}</p>
  </aside>`;
}

// ---- the share button on the festival, Ekadashi and wedding-date pages (public/page-share.js) ----
export const SHARE_LABEL: Record<L, string> = { en: 'Share these dates', hi: 'ये तारीखें साझा करें', gu: 'આ તારીખો શેર કરો' };
/** The message that goes with the link. It says the dates are New Delhi's, because the page's list is. */
const SHARE_TEXT: Record<L, (what: string) => string> = {
  en: what => `${what}: dates for New Delhi. Check your own city on ShubhDate.`,
  hi: what => `${what}: नई दिल्ली की तारीखें। अपना शहर ShubhDate पर देखें।`,
  gu: what => `${what}: નવી દિલ્હીની તારીખો. તમારું શહેર ShubhDate પર જુઓ.`,
};
export const shareText = (l: L, guide: string): string => SHARE_TEXT[l](GUIDES.find(g => g.id === guide)!.text[l]);
/** `city` is for a page about one city: its own address and message. */
export function shareButton(l: L, guide: string, city?: { path: string; share: string }): string {
  const url = SITE + (city?.path ?? GUIDES.find(g => g.id === guide)!.path[l]);
  const text = city?.share ?? shareText(l, guide);
  return `<a class="btn btn-outline" href="https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}" target="_blank" rel="noopener" data-share-url="${url}" data-share-text="${text}">${SHARE_LABEL[l]}</a>`;
}
export const shareScript = (root: string): string => `<script src="${root}page-share.js?v=1" defer></script>`;
