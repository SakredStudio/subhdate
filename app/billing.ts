// Google Play Billing through the Digital Goods API + Payment Request, available only inside the Play-installed TWA
// (Chrome 101+ with the androidbrowserhelper billing bridge). Everything is feature-detected; on the web nothing is
// sold and nothing links to a paywall (Play policy §4). Flow: PaymentRequest.show() -> purchaseToken ->
// Worker /v1/entitlement/claim (verifies with the Play Developer API, acknowledges/consumes) -> signed token cached locally.
import { WORKER_URL, IS_PLACEHOLDER } from './config.ts';
import { ENTITLEMENT_PUBLIC_KEY_JWK } from './config.ts';
import { getDeviceId, cacheEntitlement, clearEntitlement, cacheState, cachedJws, verifyToken, loadEntitlement, CONSUMABLE_SKUS, type Sku, type Entitlement } from './entitlement.ts';

export const PLAY_BILLING_METHOD = 'https://play.google.com/billing';
export const PACKAGE_NAME = 'com.sakredstudio.shubhdate';
/** Google Play's own subscription management page for this app (cancel, pause, change). */
export const MANAGE_SUBSCRIPTIONS_URL = 'https://play.google.com/store/account/subscriptions?sku=family_annual&package=com.sakredstudio.shubhdate';
/** Open Google Play's subscription page. Inside the Play-installed app an intent URL hands it to the Play Store app
 *  (a plain link stays in the in-app browser and can look like nothing happened). */
export function openManageSubscriptions(): void {
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) { location.href = 'intent://play.google.com/store/account/subscriptions?sku=family_annual&package=com.sakredstudio.shubhdate#Intent;scheme=https;package=com.android.vending;S.browser_fallback_url=' + encodeURIComponent(MANAGE_SUBSCRIPTIONS_URL) + ';end'; return; }
  window.open(MANAGE_SUBSCRIPTIONS_URL, '_blank', 'noopener');
}
export const SKUS: Sku[] = ['report_single', 'family_annual', 'naam_report', 'shagun_pro'];

export interface ProductDetails { itemId: Sku; title: string; description: string; price: { currency: string; value: string }; type?: string; subscriptionPeriod?: string; }
interface DigitalGoodsService { getDetails(ids: string[]): Promise<ProductDetails[]>; listPurchases(): Promise<{ itemId: string; purchaseToken: string }[]>; consume?(purchaseToken: string): Promise<void>; }

/** Reject when `p` has not settled after `ms` (a Play lookup that never answers must not hold a screen back). */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const h = setTimeout(() => reject(new Error('timeout')), ms);
    p.then(v => { clearTimeout(h); resolve(v); }, e => { clearTimeout(h); reject(e); });
  });
}
/** An Android WebView ("; wv)" in the user agent) that is NOT a social app's in-app browser. The Play app falls
 *  back to a plain WebView when Chrome is missing; Play Billing does not work there, and nothing else may be sold
 *  inside an app installed from Play. Instagram, Facebook, WhatsApp and the like also browse in a WebView, but a
 *  visitor arriving from a post there is on the website and may buy on it, so those are left out. */
const IN_APP_BROWSER = /Instagram|FBAN|FBAV|FB_IAB|WhatsApp|Line\/|Twitter|TikTok|musical_ly|Snapchat|Pinterest|LinkedInApp|GSA\//;
export const isAndroidWebView = (ua: string | null | undefined): boolean => /Android/i.test(ua ?? '') && /; wv\)/.test(ua ?? '') && !IN_APP_BROWSER.test(ua ?? '');

let svc: DigitalGoodsService | null | undefined;
async function service(): Promise<DigitalGoodsService | null> {
  if (svc !== undefined) return svc;
  const w = window as any;
  if (!('getDigitalGoodsService' in w)) { svc = null; return null; }
  try { svc = await withTimeout<DigitalGoodsService>(w.getDigitalGoodsService(PLAY_BILLING_METHOD), 5000); }
  catch (e: any) { svc = e?.message === 'timeout' ? undefined : null; } // a slow bridge is asked again next time
  return svc ?? null;
}
/** True only inside the Play TWA with the billing bridge. */
export async function isPlayBillingAvailable(): Promise<boolean> {
  if (typeof window === 'undefined' || !('getDigitalGoodsService' in window) || !('PaymentRequest' in window)) return false;
  return (await service()) !== null;
}
/** Like isPlayBillingAvailable, but tells a bridge that did not answer in time ('unknown', asked again next time)
 *  apart from one that is not there ('no'). main.ts never takes 'unknown' as "not the Play app" (review B2). */
export async function playBillingState(): Promise<'yes' | 'no' | 'unknown'> {
  if (typeof window === 'undefined' || !('getDigitalGoodsService' in window) || !('PaymentRequest' in window)) return 'no';
  const s = await service();
  return s ? 'yes' : svc === undefined ? 'unknown' : 'no';
}
const priceCache = new Map<string, ProductDetails>();
/** Play's localised prices for the given SKUs (empty when unavailable). A screen asks only for what it sells, a price
 *  found once is kept for the page's lifetime, and the whole lookup gives up after `timeoutMs`. */
export async function listProducts(ids: Sku[] = SKUS, timeoutMs = 8000): Promise<ProductDetails[]> {
  const s = await service(); if (!s) return [];
  const deadline = Date.now() + timeoutMs;
  // One SKU per call: Play rejects the whole request if any id is unknown (e.g. a product still propagating),
  // which used to hide every price. Each product now shows up as soon as Play knows it.
  const out: ProductDetails[] = []; const errors: string[] = [];
  for (const id of ids) {
    const hit = priceCache.get(id); if (hit) { out.push(hit); continue; }
    const left = deadline - Date.now(); if (left <= 0) { errors.push(`${id}: timeout`); continue; }
    try { const d = await withTimeout(s.getDetails([id]), left); if (d.length) { for (const p of d) priceCache.set(p.itemId, p); out.push(...d); } else errors.push(`${id}: empty`); }
    catch (e: any) { errors.push(`${id}: ${e?.name ?? ''} ${e?.message ?? e}`.trim()); }
  }
  if (!out.length && deadline - Date.now() > 0) { try { const all = await withTimeout(s.getDetails(ids), deadline - Date.now()); for (const p of all) priceCache.set(p.itemId, p); out.push(...all); if (!all.length) errors.push('all: empty'); } catch (e: any) { errors.push(`all: ${e?.name ?? ''} ${e?.message ?? e}`.trim()); } }
  lastLookup = { at: Date.now(), found: out.map(p => p.itemId), errors };
  return out;
}
/** Diagnostics for Settings: which products Play returned on the last lookup. */
export let lastLookup: { at: number; found: string[]; errors: string[] } | null = null;
export async function listPurchases(): Promise<{ itemId: string; purchaseToken: string }[]> {
  const s = await service(); if (!s) return [];
  try { return await s.listPurchases(); } catch { return []; }
}
export function formatPrice(p: ProductDetails): string {
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: p.price.currency }).format(Number(p.price.value)); } catch { return `${p.price.currency} ${p.price.value}`; }
}

export class PurchaseError extends Error { constructor(public code: string, message?: string) { super(message ?? code); } }

// "This device has bought something": set after any successful claim or a return from checkout. While it is set the
// app asks the Worker for the current entitlement on every start (refreshIfStale), which is how a purchase that was
// paid but never unlocked here is found again, and how a refund locks the report.
const BOUGHT_KEY = 'shubhdate.hasBought';
export function hasBought(): boolean { try { return localStorage.getItem(BOUGHT_KEY) === '1'; } catch { return false; } }
export function markBought(on = true): void { try { if (on) localStorage.setItem(BOUGHT_KEY, '1'); else localStorage.removeItem(BOUGHT_KEY); } catch { /* storage blocked */ } }

/** Send a purchase token to the Worker; returns the verified entitlement after caching its token. */
export async function claim(sku: Sku, purchaseToken: string): Promise<Entitlement> {
  if (IS_PLACEHOLDER(WORKER_URL)) throw new PurchaseError('WorkerNotConfigured');
  const res = await fetch(`${WORKER_URL}/v1/entitlement/claim`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ purchaseToken, sku, dev: getDeviceId(), packageName: PACKAGE_NAME }) });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new PurchaseError(body.error ?? `http_${res.status}`);
  const payload = await verifyToken(body.token);
  if (!payload) throw new PurchaseError('bad_token');
  await cacheEntitlement(body.token, payload);
  markBought();
  return payload;
}

/** Buy a SKU inside the Play app. Resolves with the entitlement once the Worker has verified the purchase. */
export async function purchase(sku: Sku): Promise<Entitlement> {
  if (!(await isPlayBillingAvailable())) throw new PurchaseError('PlayBillingUnavailable');
  if (IS_PLACEHOLDER(WORKER_URL)) throw new PurchaseError('WorkerNotConfigured');
  const request = new PaymentRequest(
    [{ supportedMethods: PLAY_BILLING_METHOD, data: { sku } }],
    { total: { label: sku, amount: { currency: 'INR', value: '0' } } }, // Play ignores the total; it uses the Console price
  );
  let response: PaymentResponse;
  try { response = await request.show(); }
  catch (e: any) { throw new PurchaseError(e?.name === 'AbortError' ? 'cancelled' : 'show_failed', e?.message); }
  const token: string | undefined = (response.details as any)?.purchaseToken ?? (response.details as any)?.token;
  if (!token) { await response.complete('fail'); throw new PurchaseError('no_token'); }
  try {
    const ent = await claim(sku, token);
    await response.complete('success');
    if (sku === 'report_single' || sku === 'naam_report') { const s = await service(); try { await s?.consume?.(token); } catch { /* the Worker already consumed it server-side */ } }
    return ent;
  } catch (e) {
    await response.complete('fail').catch(() => null);
    throw e;
  }
}

/** Re-claim purchases Play still holds for this Google account on this phone (a purchase that was paid but never
 *  unlocked, a reinstall). Returns how many were restored. */
export async function restorePurchases(list?: { itemId: string; purchaseToken: string }[]): Promise<number> {
  list ??= await listPurchases(); let n = 0;
  for (const p of list) {
    if (!SKUS.includes(p.itemId as Sku)) continue;
    try {
      await claim(p.itemId as Sku, p.purchaseToken); n++;
      if (CONSUMABLE_SKUS.includes(p.itemId as Sku)) { const s = await service(); try { await s?.consume?.(p.purchaseToken); } catch { /* the Worker already consumed it server-side */ } }
    } catch { /* already claimed by another device or voided */ }
  }
  return n;
}
/** Which of the purchases Play holds are not reflected in the cached entitlement yet. A one-time report still listed
 *  by Play was paid but never claimed (the Worker consumes it on claim); a plan is missing when the cache has none. */
export function unclaimedPurchases(list: { itemId: string; purchaseToken: string }[], cur: Entitlement | null): { itemId: string; purchaseToken: string }[] {
  return list.filter(p => {
    if (!SKUS.includes(p.itemId as Sku)) return false;
    if (!cur) return true;
    if (CONSUMABLE_SKUS.includes(p.itemId as Sku)) return true;
    if (cur.sku === 'family_annual') return false;
    if (p.itemId === 'family_annual') return true;
    return p.itemId === 'shagun_pro' && !cur.shagun && cur.sku !== 'shagun_pro';
  });
}
/** App start inside the Play app: quietly claim what Play holds and this device has not unlocked yet. */
export async function restoreSilently(): Promise<number> {
  if (!(await isPlayBillingAvailable().catch(() => false))) return 0;
  const list = await listPurchases(); if (!list.length) return 0;
  const cur = await loadEntitlement().catch(() => null);
  const todo = unclaimedPurchases(list, cur?.entitlement ?? null);
  return todo.length ? restorePurchases(todo) : 0;
}

export type RefreshResult = 'skipped' | 'refreshed' | 'cleared' | 'failed';
export interface RefreshOpts { force?: boolean; fetchFn?: typeof fetch; now?: number; jwk?: JsonWebKey | null; workerUrl?: string; online?: boolean; }
/** Ask the Worker for this device's current entitlement when there is a reason to: the cached token is past the
 *  offline grace period, or no longer honoured (expired), or this device has bought something (hasBought), or the
 *  caller forces it. A fresh token replaces the cache. A 404 means the Worker holds nothing for this device any
 *  more (refunded, revoked, or forgotten): the cached entitlement is cleared, so a refunded report locks again. */
export async function refreshIfStale(o: RefreshOpts = {}): Promise<RefreshResult> {
  const url = o.workerUrl ?? WORKER_URL, jwk = o.jwk === undefined ? ENTITLEMENT_PUBLIC_KEY_JWK : o.jwk, now = o.now ?? Date.now();
  const online = o.online ?? (typeof navigator === 'undefined' || navigator.onLine !== false);
  if (IS_PLACEHOLDER(url) || !online) return 'skipped';
  const state = await cacheState(now, jwk);
  if (!o.force && state !== 'stale' && state !== 'expired' && !hasBought()) return 'skipped';
  // The answer describes the device as it was when we asked. If a purchase was claimed meanwhile (its token is newer
  // than this answer), the answer is dropped rather than allowed to overwrite or clear that token.
  const asked = await cachedJws();
  const superseded = async () => (await cachedJws()) !== asked;
  try {
    const res = await (o.fetchFn ?? fetch)(`${url}/v1/entitlement/refresh`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dev: getDeviceId() }) });
    const body: any = await res.json().catch(() => ({}));
    if (res.status === 404 || body?.error === 'revoked') { if (await superseded()) return 'skipped'; await clearEntitlement(); markBought(false); return 'cleared'; }
    if (!res.ok) return 'failed';
    const payload = await verifyToken(body.token, jwk);
    if (!payload) return 'failed';
    if (await superseded()) return 'skipped';
    await cacheEntitlement(body.token, payload);
    markBought();
    return 'refreshed';
  } catch { return 'failed'; /* offline or Worker down: keep honouring the cached token until it expires */ }
}

/** Ask the Worker to forget this device: its entitlement rows and push subscriptions. Purchases stay with the Google
 *  account and come back with "Restore purchases". Best effort; offline it simply resolves. */
export async function forgetDevice(): Promise<void> {
  if (IS_PLACEHOLDER(WORKER_URL)) return;
  try { await fetch(`${WORKER_URL}/v1/device/forget`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ dev: getDeviceId() }) }); } catch { /* offline */ }
}
