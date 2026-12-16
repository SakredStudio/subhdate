// Soul's phone test, 15 Dec 2026: on a phone that has the Play app, the website in Chrome showed "Prices could not be
// loaded. Check your connection" on the Naming and Muhurta reports. The app shares Chrome's storage, so its kept flag
// makes the tab count as the Play app (no Stripe there) while Chrome has no Play Billing. The buy block now says the
// report is bought in the app and links to it. Inside the app, or with any live app marker, nothing changes.
import { describe, it, expect } from 'vitest';
import { chromeTabWithApp, OPEN_APP_URL, TWA_FLAG } from '../../app/play-detect.ts';
import { loadOffer } from '../../app/screens/buy-slot.ts';
import { PurchaseError } from '../../app/billing.ts';

const store = (flag: boolean) => ({ getItem: (k: string) => (flag && k === TWA_FLAG ? '1' : null), setItem: () => {} });

describe('chromeTabWithApp', () => {
  it('is true only for a browser tab with the kept flag and no live marker', () => {
    expect(chromeTabWithApp({ referrer: 'android-app://com.google.android.gm/', search: '', local: store(true), inBrowserTab: true })).toBe(true);
  });
  it('is false inside the Play app (standalone, start marker or own referrer)', () => {
    expect(chromeTabWithApp({ referrer: '', search: '', local: store(true), inBrowserTab: false })).toBe(false);
    expect(chromeTabWithApp({ referrer: '', search: '?src=twa', local: store(true), inBrowserTab: true })).toBe(false);
    expect(chromeTabWithApp({ referrer: 'android-app://com.sakredstudio.shubhdate', search: '', local: store(true), inBrowserTab: true })).toBe(false);
  });
  it('is false on a phone without the app (no kept flag) and when storage is blocked', () => {
    expect(chromeTabWithApp({ referrer: '', search: '', local: store(false), inBrowserTab: true })).toBe(false);
    expect(chromeTabWithApp({ referrer: '', search: '', local: { getItem: () => { throw new Error('blocked'); }, setItem: () => {} }, inBrowserTab: true })).toBe(false);
    expect(chromeTabWithApp({ referrer: '', search: '', local: null, inBrowserTab: true })).toBe(false);
  });
  it('the open-app link targets the app package and falls back to its Play page', () => {
    expect(OPEN_APP_URL.startsWith('intent://shubhdate.sakredstudio.ca/?src=twa#Intent;scheme=https;package=com.sakredstudio.shubhdate;')).toBe(true);
    expect(decodeURIComponent(OPEN_APP_URL)).toContain('S.browser_fallback_url=https://play.google.com/store/apps/details?id=com.sakredstudio.shubhdate');
    expect(OPEN_APP_URL.endsWith(';end')).toBe(true);
  });
});

describe('loadOffer', () => {
  const noBilling = async () => false;
  it("gives 'app' when the shop says use_app", async () => {
    expect(await loadOffer(['naam_report'], async () => { throw new PurchaseError('use_app'); }, noBilling)).toEqual({ kind: 'app' });
  });
  it("still gives 'failed' for other errors (Play app without billing, offline)", async () => {
    expect(await loadOffer(['naam_report'], async () => { throw new PurchaseError('PlayBillingUnavailable'); }, noBilling)).toEqual({ kind: 'failed' });
    expect(await loadOffer(['naam_report'], async () => { throw new PurchaseError('offline'); }, noBilling)).toEqual({ kind: 'failed' });
  });
  it('Play Billing still wins when it is there', async () => {
    const p = { itemId: 'naam_report' } as any;
    expect(await loadOffer(['naam_report'], async () => { throw new PurchaseError('use_app'); }, async () => true, async () => [p])).toEqual({ kind: 'play', products: [p] });
  });
});
