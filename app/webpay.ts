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

async function post(path: string, body: unknown): Promise<any> {
  let res: Response;
  try { res = await fetch(`${WORKER_URL}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); }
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

/** Ask the Worker for a Checkout page and go there. Resolves only if the browser somehow stays on the page. */
export async function startWebCheckout(sku: Sku, back: BackScreen): Promise<void> {
  const j = await post('/v1/web/checkout', { sku, dev: getDeviceId(), back });
  if (typeof j.url !== 'string' || !/^https:\/\/checkout\.stripe\.com\//.test(j.url)) throw new PurchaseError('bad_checkout_url');
  location.assign(j.url);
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
const SESSION_RE = /^cs_(test|live)_[A-Za-z0-9]{8,250}$/;
function browserStores(): KeyStore[] {
  const out: KeyStore[] = [];
  for (const get of [() => sessionStorage, () => localStorage]) { try { const s = get(); if (s) out.push(s); } catch { /* storage blocked or not a browser */ } }
  return out;
}
export function keepPaidSession(session: string, stores: KeyStore[] = browserStores()): void {
  if (!SESSION_RE.test(session)) return;
  for (const s of stores) { try { s.setItem(PAID_KEY, session); } catch { /* full or blocked: the other store may still hold it */ } }
}
/** The session whose payment has not been confirmed in this browser yet, if any. */
export function pendingPaidSession(stores: KeyStore[] = browserStores()): string | null {
  for (const s of stores) { try { const v = s.getItem(PAID_KEY); if (v && SESSION_RE.test(v)) return v; } catch { /* next store */ } }
  return null;
}
export function forgetPaidSession(stores: KeyStore[] = browserStores()): void {
  for (const s of stores) { try { s.removeItem(PAID_KEY); } catch { /* ignore */ } }
}
/** Claim answers after which asking again cannot help: the session is dropped. Everything else (offline, pending,
 *  a Worker or Stripe error, the rate limit) keeps it for the next try. */
export const isFinalClaimError = (code: unknown): boolean => ['bad_request', 'not_purchased', 'claimed_by_other_device'].includes(String(code));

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
