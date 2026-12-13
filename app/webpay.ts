// Website purchases through Stripe Checkout. Only ever offered outside the Play app: Google Play requires Play
// Billing for anything sold inside an app installed from Play (billing.ts), so main.ts builds a WebShop only when
// isPlayApp() is false. Flow: Worker /v1/web/checkout -> Stripe's hosted page -> back to "/?paid=<session>#/report"
// -> Worker /v1/web/claim checks the session with Stripe and returns the same signed token a Play purchase gets.
// Privacy: the Worker receives the anonymous device id and the product; card and e-mail stay with Stripe.
import { WORKER_URL, IS_PLACEHOLDER } from './config.ts';
import { getDeviceId, cacheEntitlement, verifyToken, type Sku, type Entitlement } from './entitlement.ts';
import { PurchaseError, markBought } from './billing.ts';

/** The screen Stripe sends the buyer back to (the Worker accepts only these). */
export type BackScreen = 'report' | 'naam' | 'milan';
/** `failed`: the Worker could not be reached, so this is not an answer (the next call asks again). */
export interface WebOffer { enabled: boolean; prices: Partial<Record<Sku, string>>; failed?: boolean; }
/** What a report screen needs to sell on the website. null while web checkout is not set up; never built inside the Play app. */
export interface WebShop {
  prices: Partial<Record<Sku, string>>;
  /** Leaves the page for Stripe's checkout. `back` is the screen to return to. Rejects with PurchaseError if it cannot start. */
  buy: (sku: Sku, back: BackScreen) => Promise<void>;
  /** Unlock a Family plan bought on the website in another browser. */
  restore: (code: string) => Promise<Entitlement>;
}

const NONE: WebOffer = { enabled: false, prices: {} };
const FAILED: WebOffer = { enabled: false, prices: {}, failed: true };
let offer: Promise<WebOffer> | null = null;
/** The Worker's current website offer (asked once per page load). A failed lookup is not kept: the next call asks again. */
export function webOffer(fetchFn: typeof fetch = fetch): Promise<WebOffer> {
  if (IS_PLACEHOLDER(WORKER_URL)) return Promise.resolve(NONE);
  offer ??= fetchFn(`${WORKER_URL}/v1/web/config`).then(r => { if (!r.ok) throw new Error(`http_${r.status}`); return r.json(); })
    .then((o: any): WebOffer => o && o.enabled === true && o.prices && typeof o.prices === 'object' ? { enabled: true, prices: o.prices } : NONE)
    .catch(() => { offer = null; return FAILED; });
  return offer;
}

async function post(path: string, body: unknown, fetchFn: typeof fetch = fetch): Promise<any> {
  let res: Response;
  try { res = await fetchFn(`${WORKER_URL}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); }
  catch { throw new PurchaseError('offline'); }
  const j: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new PurchaseError(j.error ?? `http_${res.status}`);
  return j;
}
async function keep(body: any): Promise<Entitlement> {
  const payload = await verifyToken(body.token);
  if (!payload) throw new PurchaseError('bad_token');
  await cacheEntitlement(body.token, payload);
  markBought();
  return payload;
}

/** The Checkout Session id of a new checkout: the Worker's `session` field, or (a Worker deployed before it sent one)
 *  the id in Stripe's page address, "https://checkout.stripe.com/c/pay/cs_live_...#...". null when neither has one. */
export function checkoutSessionId(j: { url?: unknown; session?: unknown }): string | null {
  if (typeof j.session === 'string' && SESSION_RE.test(j.session)) return j.session;
  const m = typeof j.url === 'string' ? /^https:\/\/checkout\.stripe\.com\/[^#?]*?\/(cs_(?:test|live)_[A-Za-z0-9]{8,250})(?:[#?/]|$)/.exec(j.url) : null;
  return m && SESSION_RE.test(m[1]) ? m[1] : null;
}
export interface CheckoutDeps { fetchFn?: typeof fetch; go?: (url: string) => void; stores?: KeyStore[]; now?: number; }
/** Ask the Worker for a Checkout page and go there. Resolves only if the browser somehow stays on the page.
 *  Before leaving, the session id is kept (and "this device has bought" is set): a buyer who pays but never comes back
 *  through Stripe's return link (the tab was closed, the bank app opened a new tab) gets the purchase on the next
 *  start, when the app claims the kept session (main.ts confirmWebPurchase). Review 12 Dec 2026, A2. */
export async function startWebCheckout(sku: Sku, back: BackScreen, d: CheckoutDeps = {}): Promise<void> {
  const j = await post('/v1/web/checkout', { sku, dev: getDeviceId(), back }, d.fetchFn);
  if (typeof j.url !== 'string' || !/^https:\/\/checkout\.stripe\.com\//.test(j.url)) throw new PurchaseError('bad_checkout_url');
  const session = checkoutSessionId(j);
  if (session) keepPaidSession(session, d.stores, d.now ?? Date.now());
  markBought();
  (d.go ?? (u => location.assign(u)))(j.url);
}
/** Confirm a finished Checkout Session and cache its entitlement. `restoreCode` comes with a Family plan. */
export async function claimWebPurchase(session: string): Promise<{ entitlement: Entitlement; restoreCode: string | null }> {
  const j = await post('/v1/web/claim', { session, dev: getDeviceId() });
  return { entitlement: await keep(j), restoreCode: typeof j.restoreCode === 'string' ? j.restoreCode : null };
}
export async function restoreWebPurchase(code: string): Promise<Entitlement> {
  return keep(await post('/v1/web/restore', { code, dev: getDeviceId() }));
}

// ---- the paid Checkout Session, kept until its claim succeeds ----
// Stripe's return link carries the session id once. If the claim then fails (offline, the bank is still processing,
// the Worker is down) the id must survive a reload, so it is kept in sessionStorage AND localStorage and tried again
// on the next start and from "Try again". It is an opaque Stripe id: no card, name or e-mail.
export type KeyStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const PAID_KEY = 'shubhdate.paidSession';
/** When the browser left for Stripe with the kept session (ms). Absent for a session that came back on the return link. */
const LEFT_AT_KEY = 'shubhdate.paidSessionLeftAt';
/** A Checkout page can still be paid for 24 hours (Stripe's default expiry). Until then a "not paid" answer for a
 *  session kept before leaving is not final: the buyer may still be on Stripe's page, or the bank still approving. */
export const CHECKOUT_OPEN_MS = 24 * 3600_000;
const SESSION_RE = /^cs_(test|live)_[A-Za-z0-9]{8,250}$/;
function browserStores(): KeyStore[] {
  const out: KeyStore[] = [];
  for (const get of [() => sessionStorage, () => localStorage]) { try { const s = get(); if (s) out.push(s); } catch { /* storage blocked or not a browser */ } }
  return out;
}
/** Keep a session until its claim succeeds. `leftAt`: kept just before leaving for Stripe (not yet known to be paid);
 *  without it the session came back on Stripe's return link. */
export function keepPaidSession(session: string, stores: KeyStore[] = browserStores(), leftAt?: number): void {
  if (!SESSION_RE.test(session)) return;
  for (const s of stores) {
    try { s.setItem(PAID_KEY, session); if (leftAt !== undefined) s.setItem(LEFT_AT_KEY, String(leftAt)); else s.removeItem(LEFT_AT_KEY); }
    catch { /* full or blocked: the other store may still hold it */ }
  }
}
/** When the kept session was started, if it was kept before leaving for Stripe and has not come back since. */
export function paidSessionLeftAt(stores: KeyStore[] = browserStores()): number | null {
  for (const s of stores) { try { if (!s.getItem(PAID_KEY)) continue; const v = Number(s.getItem(LEFT_AT_KEY)); if (Number.isFinite(v) && v > 0) return v; return null; } catch { /* next store */ } }
  return null;
}
/** The session whose payment has not been confirmed in this browser yet, if any. */
export function pendingPaidSession(stores: KeyStore[] = browserStores()): string | null {
  for (const s of stores) { try { const v = s.getItem(PAID_KEY); if (v && SESSION_RE.test(v)) return v; } catch { /* next store */ } }
  return null;
}
export function forgetPaidSession(stores: KeyStore[] = browserStores()): void {
  for (const s of stores) { try { s.removeItem(PAID_KEY); s.removeItem(LEFT_AT_KEY); } catch { /* ignore */ } }
}
/** Claim answers after which asking again cannot help: the session is dropped. Everything else (offline, pending,
 *  a Worker or Stripe error, the rate limit) keeps it for the next try. */
export const isFinalClaimError = (code: unknown): boolean => ['bad_request', 'not_purchased', 'claimed_by_other_device'].includes(String(code));
/** Should the kept session be dropped after this claim error? As isFinalClaimError, except that "not paid" for a
 *  session kept before leaving for Stripe is kept while its Checkout page can still be paid (CHECKOUT_OPEN_MS). */
export function dropsPaidSession(code: unknown, stores: KeyStore[] = browserStores(), now = Date.now()): boolean {
  if (!isFinalClaimError(code)) return false;
  if (String(code) !== 'not_purchased') return true;
  const left = paidSessionLeftAt(stores);
  return left === null || now - left >= CHECKOUT_OPEN_MS;
}

/** What the buy button must do while a website payment may still be unconfirmed (review 12 Dec 2026, A2): ask the
 *  Worker about the kept session first. 'unlocked': it was paid, nothing new to buy. 'clear': no session, or it was
 *  not paid (dropped), so a new checkout is fine. 'wait': it may be paid and could not be confirmed (pending,
 *  offline, Worker or Stripe error), so no second checkout now. 'other_device': paid, but linked to another browser. */
export type PendingCheck = { state: 'clear' } | { state: 'unlocked'; restoreCode: string | null } | { state: 'wait' | 'other_device'; err: string };
export async function checkPendingBeforeCheckout(claim: (session: string) => Promise<{ restoreCode: string | null }> = claimWebPurchase, stores: KeyStore[] = browserStores()): Promise<PendingCheck> {
  const session = pendingPaidSession(stores);
  if (!session) return { state: 'clear' };
  try { const r = await claim(session); forgetPaidSession(stores); return { state: 'unlocked', restoreCode: r.restoreCode }; }
  catch (e: any) {
    const err = String(e?.code ?? e?.message ?? 'error');
    if (err === 'not_purchased' || err === 'bad_request') { forgetPaidSession(stores); return { state: 'clear' }; }
    if (err === 'claimed_by_other_device') { forgetPaidSession(stores); return { state: 'other_device', err }; }
    return { state: 'wait', err };
  }
}

/** If the page was opened by Stripe's return link ("?paid=cs_..."), take the session id, clean the address bar, and
 *  keep the id (see above) until the claim has succeeded. */
export function takePaidSession(loc: Location = location, hist: History = history, stores: KeyStore[] = browserStores()): string | null {
  const q = new URLSearchParams(loc.search); const s = q.get('paid');
  if (!s) return null;
  q.delete('paid'); const rest = q.toString();
  try { hist.replaceState(null, '', `${loc.pathname}${rest ? `?${rest}` : ''}${loc.hash}`); } catch { /* keep the URL */ }
  if (!SESSION_RE.test(s)) return null;
  keepPaidSession(s, stores);
  return s;
}
