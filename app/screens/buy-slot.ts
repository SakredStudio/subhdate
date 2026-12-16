// The buy block inside a locked report card, shared by the Muhurta Report and the Naming Report. The screen paints
// first with a "Loading price…" line; this fills the block afterwards: Google Play's buttons inside the Play app,
// the website's Stripe buttons on the website, and a plain "could not load, try again" line when the prices did not
// arrive. A failed purchase or claim opens the error sheet that stays (ctx.payError, built in main.ts), not a toast.
import { isPlayBillingAvailable, listProducts, purchase, restorePurchases, refreshIfStale, formatPrice, PurchaseError, type ProductDetails, type RefreshResult } from '../billing.ts';
import { loadEntitlement, type Sku, type Entitlement } from '../entitlement.ts';
import type { WebShop, BackScreen } from '../webpay.ts';
import { webBuyHtml, wireWebBuy } from './web-buy.ts';
import { OPEN_APP_URL } from '../play-detect.ts';

type T = (k: string, p?: Record<string, string | number>) => string;
/** What went wrong with a purchase or its confirmation, and how to try the same thing again. */
export interface PayErr {
  err: string; retry?: () => void;
  /** 'start': the payment page never opened, so nothing was paid. Otherwise a payment may exist and was not confirmed. */
  stage?: 'start';
}
export type Offer = { kind: 'play'; products: ProductDetails[] } | { kind: 'web'; shop: WebShop } | { kind: 'app' } | { kind: 'failed' } | { kind: 'none' };

/** Where this report can be bought right now. `webShop` rejects when the website's prices could not be loaded, or
 *  when this is the Play app without its billing bridge; it resolves null when the website sells nothing. It rejects
 *  with code 'use_app' on the website in Chrome on a phone that has the Play app: the buyer buys in the app. */
export async function loadOffer(ids: Sku[], webShop?: () => Promise<WebShop | null>, billing: () => Promise<boolean> = isPlayBillingAvailable, list: (ids: Sku[]) => Promise<ProductDetails[]> = listProducts): Promise<Offer> {
  try {
    if (await billing()) { const products = await list(ids); return products.length ? { kind: 'play', products } : { kind: 'failed' }; }
  } catch { return { kind: 'failed' }; }
  try { const shop = (await webShop?.()) ?? null; return shop ? { kind: 'web', shop } : { kind: 'none' }; }
  catch (e: any) { return e?.code === 'use_app' ? { kind: 'app' } : { kind: 'failed' }; }
}

/** How much of one product the device's entitlement shows, as a number that only grows when a purchase of it lands:
 *  report credits ever bought (the Worker counts every one), or 1 for an active plan. */
export function holding(e: Entitlement | null | undefined, sku: Sku, nowMs = Date.now()): number {
  if (!e) return 0;
  switch (sku) {
    case 'report_single': return e.credits ?? 0;
    case 'naam_report': return e.naam ?? 0;
    case 'family_annual': return e.sku === 'family_annual' && e.exp * 1000 > nowMs ? 1 : 0;
    case 'shagun_pro': return e.shagun || e.sku === 'shagun_pro' ? 1 : 0;
  }
}
/** The Play calls a purchase needs, replaceable in tests. `refresh` asks the Worker what this device owns now. */
export interface PlayDeps { restore: () => Promise<number>; refresh: () => Promise<RefreshResult>; current: () => Promise<Entitlement | null>; buy: (sku: Sku) => Promise<unknown>; }
const PLAY: PlayDeps = {
  restore: () => restorePurchases(),
  refresh: () => refreshIfStale({ force: true }),
  current: async () => (await loadEntitlement().catch(() => null))?.entitlement ?? null,
  buy: sku => purchase(sku),
};
/** Buy in the Play app. `again` = "Try again" after a purchase whose answer may have been lost: Google Play's sheet
 *  opens a second time only when neither Play nor the Worker holds the earlier payment. The Worker consumes a report
 *  purchase when it claims it, so Play alone no longer lists it; the Worker's answer is compared with what the device
 *  showed before the first try (`before`, see holding()). If the Worker cannot be asked, Play is not opened again
 *  ("Trying again will not charge you twice" stays true). Review 12 Dec 2026, A3. */
export async function playBuy(sku: Sku, again: boolean, before: number, d: PlayDeps = PLAY): Promise<'bought' | 'found'> {
  if (again) {
    if ((await d.restore()) > 0) return 'found';
    const r = await d.refresh();
    if (holding(await d.current(), sku) > before) return 'found';
    if (r !== 'refreshed' && r !== 'cleared') throw new PurchaseError('offline');
  }
  await d.buy(sku);
  return 'bought';
}
/** The card's "Restore purchases" in the Play app: what Play still holds, then the Worker's answer (a purchase it
 *  already claimed and consumed). Returns how many purchases came back. */
export async function playRestore(skus: Sku[], d: PlayDeps = PLAY): Promise<number> {
  const count = (e: Entitlement | null) => skus.reduce((n, s) => n + holding(e, s), 0);
  const before = count(await d.current());
  const n = await d.restore();
  if (n > 0) return n;
  await d.refresh();
  return Math.max(0, count(await d.current()) - before);
}

export const buyLoadingHtml = (t: T) => `<p class="small muted" data-buy-loading>${t('buy.loading')}</p>`;

export interface BuySlotOpts {
  slot: HTMLElement;
  /** the one-time product this card sells; the Family plan is offered beside it */
  single: 'report_single' | 'naam_report';
  /** button label for the one-time product, with {price} */
  singleLabelKey: string;
  /** the line that says what one purchase covers, e.g. 'report.scopeNote' */
  scopeKey: string;
  back: BackScreen;
  t: T; toast: (m: string) => void;
  payError?: (e: PayErr) => void;
  webShop?: () => Promise<WebShop | null>;
  isCurrent?: () => boolean;
  /** re-render the screen after a purchase or a restore */
  onUnlocked: () => void;
}

export async function fillBuySlot(o: BuySlotOpts): Promise<void> {
  const { slot, t } = o;
  const row = (inner: string) => `<div class="row" style="border:0;gap:8px;flex-wrap:wrap;justify-content:flex-start;margin-top:8px">${inner}</div>`;
  slot.innerHTML = buyLoadingHtml(t);
  const offer = await loadOffer([o.single, 'family_annual'], o.webShop);
  if (o.isCurrent?.() === false || !slot.isConnected) return;
  const fail = (e: any, retry: () => void) => {
    const err = String(e?.code ?? e?.message ?? 'error');
    // Google Play's sheet never opened (or billing is not there): nothing was paid. Anything later may have been.
    const stage = ['show_failed', 'PlayBillingUnavailable', 'WorkerNotConfigured'].includes(err) ? 'start' as const : undefined;
    if (o.payError) o.payError({ err, retry, stage }); else o.toast(t('report.buyFailed', { err }));
  };

  if (offer.kind === 'play') {
    const one = offer.products.find(p => p.itemId === o.single), fam = offer.products.find(p => p.itemId === 'family_annual');
    slot.innerHTML = `${row(`${one ? `<button class="btn btn-gold btn-small" data-buy="${o.single}">${t(o.singleLabelKey, { price: formatPrice(one) })}</button>` : ''}${fam ? `<button class="btn btn-outline btn-small" data-buy="family_annual">${t('report.buyFamily', { price: formatPrice(fam) })}</button>` : ''}<button class="btn btn-outline btn-small" data-restore>${t('report.restore')}</button>`)}
      <p class="small muted">${t(o.scopeKey)} ${t('report.playNote')}</p>
      <p class="small muted">${t('report.playRefund')} <a href="refunds.html" target="_blank" rel="noopener">${t('report.webRefundLink')}</a></p>`;
    // Buy -> Worker claim -> cached token -> re-render unlocked. "Try again" first re-checks what Play and the Worker
    // already hold (a payment that went through but was not confirmed), and only opens Google Play's sheet again if
    // neither has it (playBuy). `before` is what the device showed when the buyer first tapped.
    const buy = async (sku: Sku, btn: HTMLButtonElement, again: boolean, before: number) => {
      btn.disabled = true;
      try {
        await playBuy(sku, again, before); o.toast(t('report.unlocked')); o.onUnlocked();
      } catch (e: any) {
        btn.disabled = false;
        if (e instanceof PurchaseError && e.code === 'cancelled') return;
        // Google Play's sheet never opened: nothing was paid, so "Try again" may go straight back to Play.
        const nothingPaid = ['show_failed', 'PlayBillingUnavailable', 'WorkerNotConfigured'].includes(String(e?.code ?? e?.message));
        fail(e, () => { void buy(sku, btn, !nothingPaid, before); });
      }
    };
    for (const btn of Array.from(slot.querySelectorAll<HTMLButtonElement>('[data-buy]'))) btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      btn.disabled = true; // a second tap while the entitlement is read must not start a second purchase
      const sku = btn.dataset.buy as Sku;
      void buy(sku, btn, false, holding(await PLAY.current(), sku));
    });
    slot.querySelector('[data-restore]')?.addEventListener('click', async () => { const n = await playRestore([o.single, 'family_annual']); o.toast(t('report.restored', { n: String(n) })); if (n) o.onUnlocked(); });
    return;
  }
  if (offer.kind === 'web') {
    const html = webBuyHtml(offer.shop, o.single, o.singleLabelKey, t, o.scopeKey);
    if (html) { slot.innerHTML = html; wireWebBuy(slot, offer.shop, o.back, { t, toast: o.toast, payError: o.payError, onUnlocked: o.onUnlocked }); return; }
  }
  if (offer.kind === 'app') {
    slot.innerHTML = `<p class="small muted">${t('buy.useApp')}</p>${row(`<a class="btn btn-gold btn-small" data-open-app href="${OPEN_APP_URL}">${t('buy.openApp')}</a>`)}`;
    return;
  }
  if (offer.kind === 'failed') {
    slot.innerHTML = `<p class="small muted">${t('buy.failed')}</p>${row(`<button class="btn btn-outline btn-small" data-retry type="button">${t('buy.retry')}</button>`)}`;
    slot.querySelector('[data-retry]')!.addEventListener('click', () => { void fillBuySlot(o); });
    return;
  }
  slot.innerHTML = `<p class="small muted">${t('buy.none')}</p>`;
}
