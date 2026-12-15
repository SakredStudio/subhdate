// Copy shared by every search-page generator (vivah, griha, baby names, kundli FAQ), so a page can never say something
// about what is paid that another page contradicts. Change it here, then run every generator:
//   node tools/dev/vivah-pages.ts; node tools/dev/griha-pages.ts; node tools/dev/baby-name-pages.ts; node tools/dev/kundli-faq.ts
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
