// The buy block inside a locked report card, shared by the Muhurta Report and the Naming Report. The screen paints
// first with a "Loading price…" line; this fills the block afterwards: Google Play's buttons inside the Play app,
// the website's Stripe buttons on the website, and a plain "could not load, try again" line when the prices did not
// arrive. A failed purchase or claim opens the error sheet that stays (ctx.payError, built in main.ts), not a toast.
import { isPlayBillingAvailable, listProducts, purchase, restorePurchases, formatPrice, PurchaseError, type ProductDetails } from '../billing.ts';
import type { Sku } from '../entitlement.ts';
import type { WebShop, BackScreen } from '../webpay.ts';
import { webBuyHtml, wireWebBuy } from './web-buy.ts';

type T = (k: string, p?: Record<string, string | number>) => string;
/** What went wrong with a purchase or its confirmation, and how to try the same thing again. */
export interface PayErr {
  err: string; retry?: () => void;
  /** 'start': the payment page never opened, so nothing was paid. Otherwise a payment may exist and was not confirmed. */
  stage?: 'start';
}
export type Offer = { kind: 'play'; products: ProductDetails[] } | { kind: 'web'; shop: WebShop } | { kind: 'failed' } | { kind: 'none' };

/** Where this report can be bought right now. `webShop` rejects when the website's prices could not be loaded, or
 *  when this is the Play app without its billing bridge; it resolves null when the website sells nothing. */
export async function loadOffer(ids: Sku[], webShop?: () => Promise<WebShop | null>): Promise<Offer> {
  try {
    if (await isPlayBillingAvailable()) { const products = await listProducts(ids); return products.length ? { kind: 'play', products } : { kind: 'failed' }; }
  } catch { return { kind: 'failed' }; }
  try { const shop = (await webShop?.()) ?? null; return shop ? { kind: 'web', shop } : { kind: 'none' }; }
  catch { return { kind: 'failed' }; }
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
    // Buy -> Worker claim -> cached token -> re-render unlocked. "Try again" first re-checks what Play already holds
    // (a payment that went through but was not confirmed), and only opens Google Play's sheet again if there is nothing.
    const buy = async (sku: Sku, btn: HTMLButtonElement, again: boolean) => {
      btn.disabled = true;
      try {
        if (again && (await restorePurchases()) > 0) { o.toast(t('report.unlocked')); o.onUnlocked(); return; }
        await purchase(sku); o.toast(t('report.unlocked')); o.onUnlocked();
      } catch (e: any) {
        btn.disabled = false;
        if (!(e instanceof PurchaseError && e.code === 'cancelled')) fail(e, () => { void buy(sku, btn, true); });
      }
    };
    for (const btn of Array.from(slot.querySelectorAll<HTMLButtonElement>('[data-buy]'))) btn.addEventListener('click', () => { void buy(btn.dataset.buy as Sku, btn, false); });
    slot.querySelector('[data-restore]')?.addEventListener('click', async () => { const n = await restorePurchases(); o.toast(t('report.restored', { n: String(n) })); if (n) o.onUnlocked(); });
    return;
  }
  if (offer.kind === 'web') {
    const html = webBuyHtml(offer.shop, o.single, o.singleLabelKey, t, o.scopeKey);
    if (html) { slot.innerHTML = html; wireWebBuy(slot, offer.shop, o.back, { t, toast: o.toast, payError: o.payError, onUnlocked: o.onUnlocked }); return; }
  }
  if (offer.kind === 'failed') {
    slot.innerHTML = `<p class="small muted">${t('buy.failed')}</p>${row(`<button class="btn btn-outline btn-small" data-retry type="button">${t('buy.retry')}</button>`)}`;
    slot.querySelector('[data-retry]')!.addEventListener('click', () => { void fillBuySlot(o); });
    return;
  }
  slot.innerHTML = `<p class="small muted">${t('buy.none')}</p>`;
}
