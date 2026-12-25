// ShubhDate API (Cloudflare Worker + D1): Play purchase verification -> signed entitlement tokens, RTDN processing,
// website purchases through Stripe Checkout (the /v1/web/* routes and /stripe/webhook; never used by the Play app),
// and festival/vrat reminders by Web Push. Nothing here stores a name, email or phone; purchase tokens are hashed
// (and removed from the stored Play notifications, which are kept 90 days).
import { festivals } from '../../engine/festivals.ts';
import { sha256b64u } from './jws.ts';
import { acknowledgeProduct, acknowledgeSubscription, consumeProduct, getProduct, getSubscription, subscriptionExpiry, type ServiceAccount } from './play.ts';
import { SKUS, ONE_TIME, CONSUMABLE, issueToken, judgeProduct, judgeSubscription, payloadFor, rtdnAction, withoutTokens, type EntRow, type RtdnAction, type Sku } from './entitle.ts';
import { sendWebPush } from './webpush.ts';
import { createCheckoutSession, getCheckoutSession, verifyWebhook } from './stripe.ts';
import { handleAck, ackCors } from './ack.ts';
import { webOffer, priceIdFor, newPurchaseCode, normaliseCode, isSessionId, judgeSession, webhookAction, PRODUCT_LABEL, CHECKOUT_TERMS, type SessionVerdict } from './web.ts';
import { ACK_LIMIT, CLAIM_LIMIT, TEST_LIMIT, TEST_IP_LIMIT } from './ratelimit.ts';

export interface Env {
  DB: D1Database;
  PACKAGE_NAME: string;
  ALLOWED_ORIGIN: string;
  ENTITLEMENT_PRIVATE_KEY_JWK?: string; // secret: ES256 private JWK (JSON)
  VAPID_PRIVATE_KEY?: string;           // secret: base64url d
  VAPID_PUBLIC_KEY?: string;            // secret: base64url raw 65-byte point
  PLAY_SERVICE_ACCOUNT?: string;        // secret: service-account JSON
  RTDN_TOKEN?: string;                  // secret: ?token= on the Pub/Sub push URL
  // Website purchases (Stripe). Nothing is sold on the website until the key, a price id and its display price are set.
  STRIPE_SECRET_KEY?: string;           // secret: restricted key, Checkout Sessions write
  STRIPE_WEBHOOK_SECRET?: string;       // secret: whsec_... of the /stripe/webhook endpoint
  STRIPE_PRICE_REPORT_SINGLE?: string; STRIPE_PRICE_FAMILY_ANNUAL?: string; STRIPE_PRICE_NAAM_REPORT?: string; // price_... ids
  PRICE_REPORT_SINGLE?: string; PRICE_FAMILY_ANNUAL?: string; PRICE_NAAM_REPORT?: string;                      // display only, e.g. "CA$9"
  COMMIT?: string;                      // git commit of this deploy, set by `npm run deploy` (--var COMMIT:<sha>); shown by /health
}

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } });
// ALLOWED_ORIGIN may list several origins, comma-separated (old github.io origin kept during the move).
// The request's Origin is read once per request in fetch() and passed down. It used to live in a module variable,
// which requests running at the same time in one isolate overwrote (review 2026-12-12 B1(b)).
const allowedOrigins = (env: Env) => env.ALLOWED_ORIGIN.split(',').map(s => s.trim());
const siteOrigin = (env: Env, origin: string) => { const list = allowedOrigins(env); return list.includes(origin) ? origin : list[0]; };
const cors = (env: Env, origin: string) => ({ 'access-control-allow-origin': siteOrigin(env, origin), 'vary': 'Origin', 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' });
const nowS = () => Math.floor(Date.now() / 1000);
const isUuid = (s: unknown) => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const validTz = (tz: unknown) => { try { new Intl.DateTimeFormat('en', { timeZone: String(tz) }); return typeof tz === 'string'; } catch { return false; } };
/** The Play service account, only when it parses and has what the token exchange needs (else null: routes answer 503). */
const serviceAccount = (env: Env): ServiceAccount | null => {
  try {
    const j = env.PLAY_SERVICE_ACCOUNT ? JSON.parse(env.PLAY_SERVICE_ACCOUNT) : null;
    return j && typeof j.client_email === 'string' && j.client_email.includes('@') && typeof j.private_key === 'string' && j.private_key.includes('-----BEGIN PRIVATE KEY-----') ? j : null;
  } catch { return null; }
};
/** The ES256 signing key, only when it parses as a private EC P-256 JWK. */
const signingKey = (env: Env): JsonWebKey | null => {
  try {
    const j = env.ENTITLEMENT_PRIVATE_KEY_JWK ? JSON.parse(env.ENTITLEMENT_PRIVATE_KEY_JWK) : null;
    return j && j.kty === 'EC' && j.crv === 'P-256' && typeof j.d === 'string' && typeof j.x === 'string' && typeof j.y === 'string' ? j : null;
  } catch { return null; }
};
/** Per-address brake (ratelimit.ts). No CF-Connecting-IP (local dev, tests): not counted. true = refuse. */
const ipLimited = (lim: typeof ACK_LIMIT, req: Request, now: number) => { const ip = req.headers.get('cf-connecting-ip'); return !!ip && lim.hit(ip, now); };
const retryAfter = (lim: typeof ACK_LIMIT, req: Request, now: number) => String(lim.retryAfter(req.headers.get('cf-connecting-ip') ?? '', now));

async function rowsFor(env: Env, dev: string): Promise<EntRow[]> {
  return (await env.DB.prepare('SELECT * FROM entitlements WHERE device_id = ?').bind(dev).all<EntRow>()).results;
}
async function tokenResponse(env: Env, origin: string, dev: string, status = 200, extra: Record<string, unknown> = {}): Promise<Response> {
  const key = signingKey(env); if (!key) return json({ error: 'signing_not_configured' }, 503, cors(env, origin));
  const payload = payloadFor(dev, await rowsFor(env, dev), nowS());
  if (!payload) return json({ error: 'none' }, 404, cors(env, origin));
  return json({ token: await issueToken(payload, key), entitlement: payload, ...extra }, status, cors(env, origin));
}
/** 20 purchase-related calls per device per hour (claims, checkouts, restores). true = over the limit. */
async function overLimit(env: Env, dev: string, now: number): Promise<boolean> {
  const n = await env.DB.prepare('SELECT COUNT(*) AS c FROM claim_log WHERE device_id = ? AND at > ?').bind(dev, now - 3600).first<{ c: number }>();
  if ((n?.c ?? 0) >= 20) return true;
  await env.DB.prepare('INSERT INTO claim_log (device_id, at) VALUES (?, ?)').bind(dev, now).run();
  return false;
}

// ---------- POST /v1/entitlement/claim ----------
/**
 * body: { purchaseToken, sku, dev (uuid), packageName }
 * 200 { token, entitlement } | 402 { error: 'not_purchased' | 'pending' } | 409 { error: 'claimed_by_other_device' }
 * 429 too many claims | 502 Play API unreachable | 503 not configured yet
 *
 * A token that is already on file:
 * - report credits (consumable): same device -> re-signed from D1; another device -> 409 (a consumed credit is not shared).
 * - Shagun Pro and the Family plan: Play is asked again with the token the app sent (review 2026-12-12). If Play says
 *   it is owned, the row moves to this device id (new phone, cleared site data: B4; Play lists a purchase only to the
 *   Google account that owns it, so holding the token is the proof), the Family plan's expiry and revocation are
 *   taken from Play (so Restore repairs a renewal the RTDN path missed: B3), and a purchase Play still shows
 *   unacknowledged is acknowledged now (B9). If Play cannot be asked, the same device keeps what D1 holds, as before;
 *   another device is refused until Play answers.
 */
async function claim(req: Request, env: Env, origin: string): Promise<Response> {
  const c = cors(env, origin);
  const b: any = await req.json().catch(() => null);
  if (!b || typeof b.purchaseToken !== 'string' || b.purchaseToken.length < 20 || b.purchaseToken.length > 4096 || !SKUS.includes(b.sku) || !isUuid(b.dev) || b.packageName !== env.PACKAGE_NAME) return json({ error: 'bad_request' }, 400, c);
  const sku = b.sku as Sku, dev = String(b.dev).toLowerCase(), now = nowS(), token: string = b.purchaseToken;
  // per address first (in memory, free), then per device (D1): invented device ids from one address stop here (B12)
  if (ipLimited(CLAIM_LIMIT, req, now)) return json({ error: 'too_many_claims' }, 429, { ...c, 'retry-after': retryAfter(CLAIM_LIMIT, req, now) });
  if (await overLimit(env, dev, now)) return json({ error: 'too_many_claims' }, 429, c);

  const hash = await sha256b64u(token);
  const existing = await env.DB.prepare('SELECT * FROM entitlements WHERE purchase_token_hash = ?').bind(hash).first<EntRow>();
  const sameDevice = !!existing && existing.device_id === dev;
  if (existing && (CONSUMABLE.includes(existing.sku) || existing.source === 'stripe' || existing.sku !== sku)) {
    return sameDevice && existing.sku === sku ? tokenResponse(env, origin, dev) : json({ error: 'claimed_by_other_device' }, 409, c);
  }
  /** Play could not confirm the purchase: the device that holds the row keeps what D1 says; anyone else gets `fail`. */
  const fallback = (fail: Response) => sameDevice ? tokenResponse(env, origin, dev) : fail;
  const sa = serviceAccount(env);
  if (!sa) return fallback(json({ error: 'play_api_not_configured' }, 503, c));

  let orderId: string | null = null, expiresAt: number | null = null, ackPending = false;
  if (ONE_TIME.includes(sku)) {
    const r = await getProduct(sa, env.PACKAGE_NAME, sku, token);
    if (!r.purchase) return fallback(r.status === 404 || r.status === 400 || r.status === 410 ? json({ error: 'not_purchased' }, 402, c) : json({ error: 'play_api_error', detail: r.error }, 502, c));
    const j = judgeProduct(r.purchase);
    if (!j.ok) return fallback(json({ error: j.error }, 402, c));
    orderId = r.purchase.orderId ?? null; ackPending = r.purchase.acknowledgementState === 0;
  } else {
    const r = await getSubscription(sa, env.PACKAGE_NAME, token);
    if (!r.sub) return fallback(r.status === 404 || r.status === 400 || r.status === 410 ? json({ error: 'not_purchased' }, 402, c) : json({ error: 'play_api_error', detail: r.error }, 502, c));
    const j = judgeSubscription(r.sub, sku);
    if (!j.ok) return fallback(json({ error: j.error }, 402, c));
    orderId = r.sub.latestOrderId ?? null; expiresAt = j.expiresAt; ackPending = r.sub.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING';
  }
  if (!existing) {
    await env.DB.prepare('INSERT OR IGNORE INTO entitlements (id, sku, source, device_id, purchase_token_hash, order_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(crypto.randomUUID(), sku, 'play', dev, hash, orderId, expiresAt, now).run();
  } else if (expiresAt !== null) {
    // Family plan: Play's answer wins (a renewal the RTDN path missed; a row refresh() expired too early)
    await env.DB.prepare('UPDATE entitlements SET device_id = ?, expires_at = ?, revoked_at = NULL, order_id = COALESCE(?, order_id) WHERE id = ?').bind(dev, expiresAt, orderId, existing.id).run();
  } else if (!sameDevice) {
    // Shagun Pro: only the device changes; a refund's revocation (voided-purchase notification) is kept
    await env.DB.prepare('UPDATE entitlements SET device_id = ? WHERE id = ?').bind(dev, existing.id).run();
  }
  if (existing && !sameDevice) console.log('claim_moved', JSON.stringify({ sku })); // never the token or the device ids

  // Acknowledge (Play refunds unacknowledged purchases after 3 days); consume a new report credit so it can be bought
  // again. A failed acknowledgement does not hold up the buyer: the app claims again at its next start (Restore),
  // which comes back here while Play still shows the purchase unacknowledged, and Play's PURCHASED and subscription
  // notifications acknowledge too (rtdn()).
  try {
    if (ONE_TIME.includes(sku)) {
      if (ackPending && !(await acknowledgeProduct(sa, env.PACKAGE_NAME, sku, token).catch(() => false))) console.log('claim_ack_failed', JSON.stringify({ sku }));
      if (!existing && CONSUMABLE.includes(sku)) await consumeProduct(sa, env.PACKAGE_NAME, sku, token);
    } else if (ackPending && !(await acknowledgeSubscription(sa, env.PACKAGE_NAME, sku, token).catch(() => false))) console.log('claim_ack_failed', JSON.stringify({ sku }));
  } catch { console.log('claim_ack_failed', JSON.stringify({ sku })); }
  return tokenResponse(env, origin, dev, 200);
}

// ---------- POST /v1/entitlement/refresh ----------
/** body: { dev } -> 200 { token, entitlement } with a fresh iat; marks a Family plan past its expiry as ended. */
async function refresh(req: Request, env: Env, origin: string): Promise<Response> {
  const b: any = await req.json().catch(() => null);
  if (!b || !isUuid(b.dev)) return json({ error: 'bad_request' }, 400, cors(env, origin));
  const dev = String(b.dev).toLowerCase(), now = nowS();
  const sa = serviceAccount(env);
  if (sa) {
    const fams = (await rowsFor(env, dev)).filter(r => r.sku === 'family_annual' && !r.revoked_at && (r.expires_at ?? 0) < now + 86400 * 3);
    for (const f of fams) {
      // A near-expiry subscription may have renewed: Play is the source of truth, but we only hold the token hash.
      // Renewals are applied by rtdn(), which gets the token; if that was missed, the app's next claim (Restore, or
      // the silent restore at start) asks Play again with the token and un-ends the row. Here we only mark expiry.
      if ((f.expires_at ?? 0) < now) await env.DB.prepare('UPDATE entitlements SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').bind(now, f.id).run();
    }
  }
  return tokenResponse(env, origin, dev);
}

// ---------- website purchases (Stripe Checkout) ----------
// GET  /v1/web/config            -> { enabled, prices } : what the website may offer right now
// POST /v1/web/checkout          { sku, dev, back } -> { url, session } : a Stripe Checkout page for one product
// POST /v1/web/claim             { session, dev } -> { token, entitlement, restoreCode? } : called when the buyer lands back
// POST /v1/web/restore           { code, dev } -> { token, entitlement } : move a Family plan to this browser
// POST /stripe/webhook           Stripe -> grant on payment (the buyer may never come back), revoke on refund or dispute
const signingReady = (env: Env) => !!signingKey(env);

async function webCheckout(req: Request, env: Env, origin: string): Promise<Response> {
  const b: any = await req.json().catch(() => null);
  if (!b || !SKUS.includes(b.sku) || !isUuid(b.dev) || !['report', 'naam', 'milan'].includes(b.back)) return json({ error: 'bad_request' }, 400, cors(env, origin));
  const sku = b.sku as Sku, dev = String(b.dev).toLowerCase();
  const priceId = priceIdFor(env, sku);
  if (!priceId || !webOffer(env, signingReady(env)).prices[sku]) return json({ error: 'web_checkout_not_configured' }, 503, cors(env, origin));
  if (await overLimit(env, dev, nowS())) return json({ error: 'too_many_claims' }, 429, cors(env, origin));
  const code = newPurchaseCode(), site = siteOrigin(env, origin);
  try {
    const s = await createCheckoutSession(env, {
      priceId, clientRef: dev, idempotencyKey: `shubhdate-${crypto.randomUUID()}`,
      successUrl: `${site}/?paid={CHECKOUT_SESSION_ID}#/${b.back}`, cancelUrl: `${site}/#/${b.back}`,
      metadata: { app: 'shubhdate', sku, dev, code },
      // The Family plan's code is its restore code, so it goes on the Stripe receipt too.
      // A compatibility report is paid with the same one-time report credit; its receipt names what was bought.
      description: `ShubhDate ${sku === 'report_single' && b.back === 'milan' ? 'Compatibility Report' : PRODUCT_LABEL[sku]}${sku === 'family_annual' ? ` · restore code ${code}` : ''}`,
      submitNote: CHECKOUT_TERMS,
    });
    // The session id too: the app keeps it before leaving, so a buyer who never comes back through the return link
    // still gets the purchase on the next start (review 12 Dec 2026, A2).
    return json({ url: s.url, session: s.id }, 200, cors(env, origin));
  } catch (e: any) { return json({ error: 'stripe_error', detail: String(e?.message ?? e).slice(0, 200) }, 502, cors(env, origin)); }
}

/** Write the entitlement row of a paid session (once, however many times it is seen). Returns the row's device id. */
async function grantWeb(env: Env, v: Extract<SessionVerdict, { ok: true }>): Promise<string> {
  const hash = await sha256b64u(v.code);
  await env.DB.prepare('INSERT OR IGNORE INTO entitlements (id, sku, source, device_id, purchase_token_hash, order_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), v.sku, 'stripe', v.dev, hash, v.orderId, v.expiresAt, nowS()).run();
  const row = await env.DB.prepare('SELECT device_id FROM entitlements WHERE purchase_token_hash = ?').bind(hash).first<{ device_id: string }>();
  return row?.device_id ?? v.dev;
}

async function webClaim(req: Request, env: Env, origin: string): Promise<Response> {
  const b: any = await req.json().catch(() => null);
  if (!b || !isSessionId(b.session) || !isUuid(b.dev)) return json({ error: 'bad_request' }, 400, cors(env, origin));
  const dev = String(b.dev).toLowerCase();
  if (!env.STRIPE_SECRET_KEY) return json({ error: 'web_checkout_not_configured' }, 503, cors(env, origin));
  if (await overLimit(env, dev, nowS())) return json({ error: 'too_many_claims' }, 429, cors(env, origin));
  let s: any;
  try { s = await getCheckoutSession(env, b.session); } catch (e: any) { return json({ error: 'stripe_error', detail: String(e?.message ?? e).slice(0, 200) }, 502, cors(env, origin)); }
  if (!s) return json({ error: 'not_purchased' }, 402, cors(env, origin));
  const v = judgeSession(s, nowS());
  if (!v.ok) return json({ error: v.error === 'pending' ? 'pending' : 'not_purchased' }, 402, cors(env, origin));
  if (v.dev !== dev) return json({ error: 'claimed_by_other_device' }, 409, cors(env, origin)); // the session was started by another browser
  if (await grantWeb(env, v) !== dev) return json({ error: 'claimed_by_other_device' }, 409, cors(env, origin)); // since moved with its restore code
  return tokenResponse(env, origin, dev, 200, v.sku === 'family_annual' ? { restoreCode: v.code } : {});
}

/** Move a website Family plan to this browser with its restore code. Single reports are not restorable: their
 *  use is tracked on the device, so a restore would hand out a fresh report every time. */
async function webRestore(req: Request, env: Env, origin: string): Promise<Response> {
  const b: any = await req.json().catch(() => null);
  const code = normaliseCode(b?.code);
  if (!b || !code || !isUuid(b.dev)) return json({ error: 'bad_request' }, 400, cors(env, origin));
  const dev = String(b.dev).toLowerCase(), now = nowS();
  if (await overLimit(env, dev, now)) return json({ error: 'too_many_claims' }, 429, cors(env, origin));
  const row = await env.DB.prepare("SELECT * FROM entitlements WHERE purchase_token_hash = ? AND source = 'stripe'").bind(await sha256b64u(code)).first<EntRow>();
  if (!row || row.revoked_at || row.sku !== 'family_annual' || (row.expires_at ?? 0) <= now) return json({ error: 'not_found' }, 404, cors(env, origin));
  if (row.device_id !== dev) await env.DB.prepare('UPDATE entitlements SET device_id = ? WHERE id = ?').bind(dev, row.id).run();
  return tokenResponse(env, origin, dev);
}

async function stripeWebhook(req: Request, env: Env): Promise<Response> {
  if (!env.STRIPE_WEBHOOK_SECRET) return json({ error: 'webhook_not_configured' }, 503);
  const event = await verifyWebhook(env.STRIPE_WEBHOOK_SECRET, await req.text(), req.headers.get('stripe-signature'));
  if (!event) return json({ error: 'bad_signature' }, 400);
  const a = webhookAction(event);
  if (a.kind === 'grant') {
    const v = judgeSession(a.session, nowS());
    if (!v.ok) return json({ received: true, ignored: v.error }); // another product's payment on the same Stripe account, or not paid yet
    await grantWeb(env, v);
    return json({ received: true, granted: true });
  }
  if (a.kind === 'revoke') {
    await env.DB.prepare("UPDATE entitlements SET revoked_at = ? WHERE order_id = ? AND source = 'stripe' AND revoked_at IS NULL").bind(nowS(), a.orderId).run();
    return json({ received: true, revoked: true });
  }
  if (a.kind === 'regrant') {
    // a dispute closed as won: the money stayed with us, so the buyer gets the purchase back (review 2026-12-12 B12)
    await env.DB.prepare("UPDATE entitlements SET revoked_at = NULL WHERE order_id = ? AND source = 'stripe' AND revoked_at IS NOT NULL").bind(a.orderId).run();
    return json({ received: true, regranted: true });
  }
  return json({ received: true, ignored: event.type });
}

// ---------- POST /v1/device/forget { dev } : delete the entitlement + claim rows of an anonymous device id (push rows are keyed by endpoint and removed by DELETE /v1/push/subscribe) ----------
async function forget(req: Request, env: Env, origin: string): Promise<Response> {
  const b: any = await req.json().catch(() => null);
  if (!b || !isUuid(b.dev)) return json({ error: 'bad_request' }, 400, cors(env, origin));
  const dev = String(b.dev).toLowerCase();
  const stmts = [env.DB.prepare('DELETE FROM entitlements WHERE device_id = ?').bind(dev), env.DB.prepare('DELETE FROM claim_log WHERE device_id = ?').bind(dev)];
  await env.DB.batch(stmts);
  return json({ ok: true }, 200, cors(env, origin));
}

// ---------- POST /v1/rtdn?token=RTDN_TOKEN (Google Pub/Sub push) ----------
// A notification is recorded in rtdn_events only AFTER it was processed (review 2026-12-12 B3). Until then a failure
// (Google unreachable, an acknowledgement refused, D1 error) answers 503, and Pub/Sub delivers it again; before,
// the message id was stored first, so the redelivery was dropped as a duplicate and a Family renewal could be lost.
// Two deliveries processed at the same time are harmless: every step is idempotent.
// What is stored: the envelope WITHOUT its purchase token (the token's hash has its own column; R7), and only for
// 90 days (purgeOld, from the cron).
type RtdnOutcome = { done: true; body: Record<string, unknown> } | { done: false; error: string };
async function processRtdn(env: Env, decoded: any, purchaseToken: string | null, tokenHash: string | null, action: RtdnAction, sku: string | null): Promise<RtdnOutcome> {
  if (decoded?.testNotification) return { done: true, body: { test: true } };
  if (!purchaseToken || !tokenHash || action.kind === 'none') return { done: true, body: {} };
  if (action.kind === 'revoke') {
    await env.DB.prepare('UPDATE entitlements SET revoked_at = ? WHERE purchase_token_hash = ? AND revoked_at IS NULL').bind(nowS(), tokenHash).run();
    return { done: true, body: { revoked: true } };
  }
  const sa = serviceAccount(env);
  if (!sa) return { done: false, error: 'play_api_not_configured' };
  if (action.kind === 'acknowledge') {
    // ONE_TIME_PRODUCT_PURCHASED: acknowledge only. No row and no consume: the app claims (and consumes) it later.
    const r = await getProduct(sa, env.PACKAGE_NAME, action.sku, purchaseToken);
    if (r.status === 404 || r.status === 400 || r.status === 410) return { done: true, body: { ignored: 'not_purchased' } };
    if (!r.purchase) return { done: false, error: `play_api_error ${r.status}` };
    if (r.purchase.purchaseState !== 0 || r.purchase.acknowledgementState !== 0) return { done: true, body: {} };
    if (!(await acknowledgeProduct(sa, env.PACKAGE_NAME, action.sku, purchaseToken))) return { done: false, error: 'acknowledge_failed' };
    return { done: true, body: { acknowledged: true } };
  }
  // refetch: renewals, recoveries, restarts, holds. Only subscriptions carry an expiry.
  if (!decoded?.subscriptionNotification) return { done: true, body: {} };
  const r = await getSubscription(sa, env.PACKAGE_NAME, purchaseToken);
  if (r.status === 404 || r.status === 400 || r.status === 410) return { done: true, body: { ignored: 'not_purchased' } };
  if (!r.sub) return { done: false, error: `play_api_error ${r.status}` };
  const exp = subscriptionExpiry(r.sub);
  const live = ['SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', 'SUBSCRIPTION_STATE_CANCELED'].includes(r.sub.subscriptionState);
  if (exp) await env.DB.prepare('UPDATE entitlements SET expires_at = ?, revoked_at = ? WHERE purchase_token_hash = ?').bind(exp, live ? null : nowS(), tokenHash).run();
  if (r.sub.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING') {
    const subId = sku && SKUS.includes(sku as Sku) ? sku : 'family_annual';
    if (!(await acknowledgeSubscription(sa, env.PACKAGE_NAME, subId, purchaseToken))) return { done: false, error: 'acknowledge_failed' };
  }
  return { done: true, body: {} };
}

async function rtdn(req: Request, env: Env, url: URL): Promise<Response> {
  if (!env.RTDN_TOKEN || url.searchParams.get('token') !== env.RTDN_TOKEN) return json({ error: 'forbidden' }, 403);
  const b: any = await req.json().catch(() => null);
  const msg = b?.message; if (!msg?.messageId || typeof msg.data !== 'string') return json({ error: 'bad_request' }, 400);
  const messageId = String(msg.messageId);
  if (await env.DB.prepare('SELECT 1 FROM rtdn_events WHERE message_id = ?').bind(messageId).first()) return json({ ok: true, duplicate: true }); // already processed
  let decoded: any = null; try { decoded = JSON.parse(atob(msg.data)); } catch { decoded = null; }
  const { purchaseToken, action, type, sku } = rtdnAction(decoded);
  const tokenHash = purchaseToken ? await sha256b64u(purchaseToken) : null;
  const out: RtdnOutcome = await processRtdn(env, decoded, purchaseToken, tokenHash, action, sku)
    .catch((e: any) => ({ done: false as const, error: String(e?.message ?? e).slice(0, 200) }));
  if (!out.done) {
    console.log('rtdn_retry', JSON.stringify({ type, action: action.kind, error: out.error })); // never the token
    return json({ ok: false, error: out.error }, 503); // not recorded: Pub/Sub delivers it again
  }
  await env.DB.prepare('INSERT OR IGNORE INTO rtdn_events (received_at, message_id, notification_type, purchase_token_hash, raw) VALUES (?, ?, ?, ?, ?)')
    .bind(nowS(), messageId, type, tokenHash, JSON.stringify(withoutTokens(decoded ?? { undecodable: true }))).run();
  return json({ ok: true, ...out.body });
}

/** How long notification and claim logs are kept (review 2026-12-12 R7). */
export const RETENTION_DAYS = 90;
/** Delete rtdn_events and claim_log rows older than RETENTION_DAYS. claim_log only needs the last hour (overLimit). */
export async function purgeOld(env: Pick<Env, 'DB'>, now: number = nowS()): Promise<{ rtdn: number; claims: number }> {
  const cutoff = now - RETENTION_DAYS * 86400;
  const a = await env.DB.prepare('DELETE FROM rtdn_events WHERE received_at < ?').bind(cutoff).run();
  const c = await env.DB.prepare('DELETE FROM claim_log WHERE at < ?').bind(cutoff).run();
  return { rtdn: Number(a.meta?.changes ?? 0), claims: Number(c.meta?.changes ?? 0) };
}
/** The hourly cron purges once a day, at this UTC hour. */
export const PURGE_UTC_HOUR = 7;

// ---------- push subscriptions ----------
async function subscribe(req: Request, env: Env, origin: string): Promise<Response> {
  const b: any = await req.json().catch(() => null);
  const s = b?.subscription;
  if (!s || typeof s.endpoint !== 'string' || !/^https:\/\//.test(s.endpoint) || typeof s.keys?.p256dh !== 'string' || typeof s.keys?.auth !== 'string') return json({ error: 'bad_subscription' }, 400, cors(env, origin));
  const lat = Number(b.lat), lon = Number(b.lon);
  if (!validTz(b.tz) || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return json({ error: 'bad_place' }, 400, cors(env, origin));
  const lang = /^[a-z]{2,8}$/.test(String(b.lang)) ? String(b.lang) : 'en';
  const region = ['north', 'west', 'south', 'east', 'diaspora'].includes(b.region) ? b.region : 'north';
  const topics = (Array.isArray(b.topics) ? b.topics : ['festivals']).filter((t: unknown) => ['festivals', 'ekadashi', 'purnima', 'saved'].includes(String(t))).join(',') || 'festivals';
  const existing = await env.DB.prepare('SELECT id FROM push_subscriptions WHERE endpoint = ?').bind(s.endpoint).first<{ id: string }>();
  const id = existing?.id ?? crypto.randomUUID();
  await env.DB.prepare(`INSERT INTO push_subscriptions (id, endpoint, p256dh, auth, tz, lat, lon, lang, region, topics, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, tz = excluded.tz, lat = excluded.lat, lon = excluded.lon, lang = excluded.lang, region = excluded.region, topics = excluded.topics`)
    // city level only: 0.1° (about 11 km), whatever the client sent (apps before 13 Dec 2026 could send a GPS fix;
    // review 2026-12-12 R6). Festival dates depend on sunrise, which moves well under a minute across 0.1°.
    .bind(id, s.endpoint, s.keys.p256dh, s.keys.auth, b.tz, Math.round(lat * 10) / 10, Math.round(lon * 10) / 10, lang, region, topics, nowS()).run();
  return json({ id }, 200, cors(env, origin));
}
async function unsubscribe(req: Request, env: Env, origin: string): Promise<Response> {
  const b: any = await req.json().catch(() => null);
  if (typeof b?.endpoint !== 'string') return json({ error: 'bad_request' }, 400, cors(env, origin));
  const sub = await env.DB.prepare('SELECT id FROM push_subscriptions WHERE endpoint = ?').bind(b.endpoint).first<{ id: string }>();
  if (sub) await dropSubscription(env, sub.id);
  return json({ ok: true }, 200, cors(env, origin));
}

// ---------- POST /v1/push/test { endpoint } : one notification now, to the subscription that asks ----------
// Same sender and same road as a real reminder, so it proves the whole chain. The endpoint is a secret address only that
// device (and this server) knows, so nobody can send to someone else's phone. Only the browsers' own push services are
// called, and only a few times: a made-up subscription cannot turn this route into a way to call other sites.
const PUSH_HOST = /^https:\/\/(fcm\.googleapis\.com|[\w.-]+\.push\.services\.mozilla\.com|[\w.-]+\.push\.apple\.com|[\w.-]+\.notify\.windows\.com)\//;
const TEST_BODY: Record<string, string> = { en: 'Reminders work on this device.', hi: 'इस डिवाइस पर याद दिलाना काम कर रहा है।', gu: 'આ ડિવાઇસ પર યાદ અપાવવું કામ કરે છે.', hinglish: 'Is device par reminders kaam kar rahe hain.' };
async function testPush(req: Request, env: Env, origin: string): Promise<Response> {
  const c = cors(env, origin), b: any = await req.json().catch(() => null);
  if (typeof b?.endpoint !== 'string' || !PUSH_HOST.test(b.endpoint)) return json({ error: 'bad_request' }, 400, c);
  if (ipLimited(TEST_IP_LIMIT, req, nowS())) return json({ error: 'too_many_requests' }, 429, { ...c, 'retry-after': retryAfter(TEST_IP_LIMIT, req, nowS()) });
  const sub = await env.DB.prepare('SELECT * FROM push_subscriptions WHERE endpoint = ?').bind(b.endpoint).first<SubRow>();
  if (!sub) return json({ error: 'not_subscribed' }, 404, c);
  if (TEST_LIMIT.hit(sub.id, nowS())) return json({ error: 'too_many_requests' }, 429, { ...c, 'retry-after': String(TEST_LIMIT.retryAfter(sub.id, nowS())) });
  const r = await sendPush(env, sub, { title: 'ShubhDate', body: TEST_BODY[sub.lang] ?? TEST_BODY.en, url: '#/festivals', tag: 'test' });
  if (r === 'gone') await dropSubscription(env, sub.id);
  return r === 'sent' ? json({ ok: true }, 200, c) : json({ error: r === 'gone' ? 'not_subscribed' : 'push_failed' }, r === 'gone' ? 404 : 502, c);
}

// ---------- reminders cron ----------
const dropSubscription = (env: Env, id: string) => env.DB.batch([env.DB.prepare('DELETE FROM reminders_sent WHERE sub_id = ?').bind(id), env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(id)]);
/** Which switch in Settings a festival belongs to. */
export const topicOf = (id: string) => (id === 'ekadashi' || id === 'purnima' ? id : 'festivals');
/** The reminder's text. Purnima carries its begin and end, and the later day some families keep, so the fast can be planned. */
export function reminderBody(f: ReturnType<typeof festivals>[number], tz: string): string {
  if (!f.span) return `Tomorrow (${f.date}) at your city.`;
  const at = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
  return `Fast day tomorrow (${f.date}). Purnima: ${at(f.span.start)} to ${at(f.span.end)}.${f.sunriseDate ? ` Some families fast on ${f.sunriseDate}.` : ''}`;
}
interface SubRow { id: string; endpoint: string; p256dh: string; auth: string; tz: string; lat: number; lon: number; lang: string; region: string; topics: string; }
interface PushPayload { title: string; body: string; url: string; tag: string; }
async function sendPush(env: Env, sub: SubRow, payload: PushPayload): Promise<'sent' | 'gone' | 'skipped'> {
  if (!env.VAPID_PRIVATE_KEY || !env.VAPID_PUBLIC_KEY) return 'skipped';
  try {
    const r = await sendWebPush({ endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth }, payload, { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: 'https://sakredstudio.github.io/subhdate/' });
    return r === 'failed' ? 'skipped' : r;
  } catch { return 'skipped'; }
}
const localDate = (d: Date, tz: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d);
const addDays = (iso: string, n: number) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
/** Reminders go out in the evening of the day before, from this local hour on (the cron runs every hour). */
export const REMINDER_LOCAL_HOUR = 18;
const localHour = (d: Date, tz: string) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(d));
export async function runReminders(env: Env, now: Date = new Date()): Promise<{ checked: number; due: number; sent: number }> {
  const subs = (await env.DB.prepare('SELECT * FROM push_subscriptions').all<SubRow>()).results;
  let due = 0, sent = 0;
  for (const s of subs) {
    // before 18:00 local nothing is sent; the first hourly run from 18:00 on sends, later runs that evening retry
    // what failed (reminders_sent keeps each reminder to one). Before 15 Dec 2026 the cron ran every 6 hours from
    // UTC midnight, so reminders arrived in the night (review 2026-12-12 B7).
    let hour: number; try { hour = localHour(now, s.tz); } catch { continue; }
    if (hour < REMINDER_LOCAL_HOUR) continue;
    const today = localDate(now, s.tz); const tomorrow = addDays(today, 1);
    const topics = new Set(s.topics.split(','));
    let list: ReturnType<typeof festivals> = [];
    try { list = festivals(today, tomorrow, { lat: s.lat, lon: s.lon, tz: s.tz }, { region: s.region as any }); } catch { continue; }
    for (const f of list) {
      if (f.date !== tomorrow) continue;
      if (!topics.has(topicOf(f.id))) continue;
      const key = `${f.id}|${f.date}`;
      const already = await env.DB.prepare('SELECT 1 FROM reminders_sent WHERE sub_id = ? AND key = ?').bind(s.id, key).first();
      if (already) continue;
      due++;
      const name = f.names[s.lang] ?? f.names.en;
      const r = await sendPush(env, s, { title: name, body: reminderBody(f, s.tz), url: `#/festivals`, tag: key });
      if (r === 'sent') { sent++; await env.DB.prepare('INSERT OR IGNORE INTO reminders_sent (sub_id, key, sent_at) VALUES (?, ?, ?)').bind(s.id, key, nowS()).run(); }
      // the browser dropped the subscription: delete it and its sent list, as turning reminders off does (privacy.html)
      if (r === 'gone') { await dropSubscription(env, s.id); break; }
    }
  }
  return { checked: subs.length, due, sent };
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origin = req.headers.get('origin') ?? ''; // once per request, passed down (B1(b))
    const url = new URL(req.url);
    const p = url.pathname;
    // Purchase acknowledgement for the small sibling apps (ack.ts): their own origins, nothing stored.
    if (p === '/v1/play/ack') {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: ackCors(origin) });
      if (req.method !== 'POST') return json({ ok: false, error: 'not_found' }, 404, ackCors(origin));
      const sa = serviceAccount(env);
      const ackBody: any = await req.json().catch(() => null);
      const now = nowS();
      // per-address brake before any Google call (ratelimit.ts; review B12): far above what a real app sends
      const r = ipLimited(ACK_LIMIT, req, now) ? { status: 429, body: { ok: false, error: 'too_many_requests' } } : await handleAck(ackBody, origin, sa ? {
        getProduct: (pkg, sku, token) => getProduct(sa, pkg, sku, token), acknowledgeProduct: (pkg, sku, token) => acknowledgeProduct(sa, pkg, sku, token),
        getSubscription: (pkg, token) => getSubscription(sa, pkg, token), acknowledgeSubscription: (pkg, sku, token) => acknowledgeSubscription(sa, pkg, sku, token),
      } : null)
        .catch((e: any) => ({ status: 502, body: { ok: false, error: 'play_api_error', detail: String(e?.message ?? e).slice(0, 200) } }));
      // One line per attempt so failures are visible in Workers Logs. App, product and outcome only: never the token.
      console.log('play_ack', JSON.stringify({ pkg: String(ackBody?.pkg ?? '').slice(0, 60), sku: String(ackBody?.sku ?? '').slice(0, 40), origin: origin.slice(0, 60), status: r.status, error: r.body.error ?? null, already: (r.body as any).already ?? false, detail: (r.body as any).detail ?? null }));
      return json(r.body, r.status, r.status === 429 ? { ...ackCors(origin), 'retry-after': retryAfter(ACK_LIMIT, req, now) } : ackCors(origin));
    }
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(env, origin) });
    // play / signing: the secret parses and has what it needs (a truncated or non-JSON upload shows false; B11)
    if (p === '/' || p === '/health') return json({ ok: true, service: 'shubhdate-api', time: nowS(), commit: env.COMMIT || 'unknown', play: !!serviceAccount(env), signing: signingReady(env), push: !!env.VAPID_PRIVATE_KEY, stripe: !!env.STRIPE_SECRET_KEY, stripeWebhook: !!env.STRIPE_WEBHOOK_SECRET, web: webOffer(env, signingReady(env)).enabled });
    if (p === '/v1/entitlement/claim' && req.method === 'POST') return claim(req, env, origin);
    if (p === '/v1/entitlement/refresh' && req.method === 'POST') return refresh(req, env, origin);
    if (p === '/v1/rtdn' && req.method === 'POST') return rtdn(req, env, url);
    if (p === '/v1/web/config' && req.method === 'GET') return json(webOffer(env, signingReady(env)), 200, cors(env, origin));
    if (p === '/v1/web/checkout' && req.method === 'POST') return webCheckout(req, env, origin);
    if (p === '/v1/web/claim' && req.method === 'POST') return webClaim(req, env, origin);
    if (p === '/v1/web/restore' && req.method === 'POST') return webRestore(req, env, origin);
    if (p === '/stripe/webhook' && req.method === 'POST') return stripeWebhook(req, env);
    if (p === '/v1/device/forget' && req.method === 'POST') return forget(req, env, origin);
    if (p === '/v1/push/subscribe' && req.method === 'POST') return subscribe(req, env, origin);
    if (p === '/v1/push/subscribe' && req.method === 'DELETE') return unsubscribe(req, env, origin);
    if (p === '/v1/push/test' && req.method === 'POST') return testPush(req, env, origin);
    return json({ error: 'not_found' }, 404);
  },
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runReminders(env).then(r => console.log('reminders', JSON.stringify(r))));
    // once a day: drop notification and claim logs older than RETENTION_DAYS (R7)
    if (new Date(event.scheduledTime).getUTCHours() === PURGE_UTC_HOUR) ctx.waitUntil(purgeOld(env).then(r => console.log('purge', JSON.stringify(r))));
  },
};
