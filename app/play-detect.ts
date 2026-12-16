// Is this page the ShubhDate app installed from Google Play (the TWA)? Inside it only Google Play Billing may sell,
// so the website's Stripe buttons and the Graha card (a site that sells through Stripe) must never show there.
// Review 12 Dec 2026, B2:
// - only the app's OWN referrer counts (android-app://com.sakredstudio.shubhdate). A link tapped in WhatsApp, Gmail or
//   the Google app opens Chrome with that app's android-app:// referrer; that visitor is on the website and may buy.
// - the TWA's start URL carries "?src=twa". Either marker is kept in localStorage, so a reload, a notification launch
//   or "Delete my data" (main.ts writes the flag back after the wipe) still knows. Each start writes it again.
// - an Android WebView ("; wv)") counts too: the Play app falls back to one when Chrome is missing.
// - with no marker, Google Play Billing decides. A bridge that did not answer in time is NOT taken as "not the Play
//   app" and not kept: the caller treats it as the Play app for now (sells nothing) and asks again next time.
// Note: a TWA shares Chrome's storage for the site, so on a phone that has the Play app, the website opened in Chrome
// also counts as the Play app (no Stripe buttons there; the buyer buys in the app). That is the safe side for Play.
export type PlayAppState = 'yes' | 'no' | 'unknown';
export type BillingState = 'yes' | 'no' | 'unknown';
export interface FlagStore { getItem(k: string): string | null; setItem(k: string, v: string): void; }
export interface PlayEnv {
  referrer: string | null | undefined;
  search: string | null | undefined;
  ua: string | null | undefined;
  local: FlagStore | null;
  isWebView: (ua: string | null | undefined) => boolean;
  /** Google Play Billing: 'yes' = the bridge answered, 'no' = not there, 'unknown' = it did not answer in time */
  billing: () => Promise<BillingState>;
}
export const TWA_FLAG = 'shubhdate.twa';
export const TWA_START_PARAM = 'src';
export const TWA_START_VALUE = 'twa';
const OWN_REFERRER = /^android-app:\/\/com\.sakredstudio\.shubhdate(?:[/?#]|$)/;

/** The launch referrer is the Play app itself (not another app that opened a link in Chrome). */
export const isOwnAppReferrer = (ref: string | null | undefined): boolean => OWN_REFERRER.test(ref ?? '');
/** The address carries the TWA start-URL marker "?src=twa". */
export function hasStartMarker(search: string | null | undefined): boolean {
  try { return new URLSearchParams(search ?? '').get(TWA_START_PARAM) === TWA_START_VALUE; } catch { return false; }
}
/** True when something on this page says "Play app" without asking Google Play. A marker found now is kept. */
export function playAppMarked(env: PlayEnv): boolean {
  const now = hasStartMarker(env.search) || isOwnAppReferrer(env.referrer);
  if (now) { try { env.local?.setItem(TWA_FLAG, '1'); } catch { /* storage blocked */ } return true; }
  let kept = false;
  try { kept = env.local?.getItem(TWA_FLAG) === '1'; } catch { /* storage blocked */ }
  return kept || env.isWebView(env.ua);
}
/** The website in a Chrome tab on a phone that has the Play app: only the kept flag says "Play app" (it was written
 *  by the app, which shares Chrome's storage); this page has no start marker, no own-app referrer and runs in a
 *  normal browser tab (the Play app runs "standalone"). Nothing can be bought in the tab, so the buy block offers to
 *  open the app instead of a false "check your connection". Soul's phone test, 15 Dec 2026. */
export function chromeTabWithApp(env: Pick<PlayEnv, 'referrer' | 'search' | 'local'> & { inBrowserTab: boolean }): boolean {
  if (!env.inBrowserTab || hasStartMarker(env.search) || isOwnAppReferrer(env.referrer)) return false;
  try { return env.local?.getItem(TWA_FLAG) === '1'; } catch { return false; }
}
/** Opens the installed Play app from Chrome on Android (an intent link); without the app, Chrome goes to its Play page. */
export const OPEN_APP_URL = `intent://shubhdate.sakredstudio.ca/?${TWA_START_PARAM}=${TWA_START_VALUE}#Intent;scheme=https;package=com.sakredstudio.shubhdate;S.browser_fallback_url=${encodeURIComponent('https://play.google.com/store/apps/details?id=com.sakredstudio.shubhdate')};end`;
/** A cached answer per page load. 'unknown' (a slow billing bridge) is never cached. */
export function playAppDetector(env: () => PlayEnv): () => Promise<PlayAppState> {
  let known: 'yes' | 'no' | null = null;
  return async () => {
    if (known) return known;
    const e = env();
    if (playAppMarked(e)) return (known = 'yes');
    const b = await e.billing().catch((): BillingState => 'no');
    if (b === 'unknown') return 'unknown';
    return (known = b);
  };
}
