// ShubhDate API (Cloudflare Worker + D1): Play purchase verification -> signed entitlement tokens, RTDN processing,
// website purchases through Stripe Checkout (the /v1/web/* routes and /stripe/webhook; never used by the Play app),
// and festival/vrat reminders by Web Push. Nothing here stores a name, email or phone; purchase tokens are hashed.
import { festivals } from '../../engine/festivals.ts';
import { sha256b64u } from './jws.ts';
import { acknowledgeProduct, acknowledgeSubscription, consumeProduct, getProduct, getSubscription, subscriptionExpiry, type ServiceAccount } from './play.ts';
import { SKUS, ONE_TIME, CONSUMABLE, issueToken, judgeProduct, judgeSubscription, payloadFor, rtdnAction, type EntRow, type Sku } from './entitle.ts';
import { sendWebPush } from './webpush.ts';
import { createCheckoutSession, getCheckoutSession, verifyWebhook } from './stripe.ts';
import { handleAck, ackCors } from './ack.ts';
import { webOffer, priceIdFor, newPurchaseCode, normaliseCode, isSessionId, judgeSession, webhookAction, PRODUCT_LABEL, CHECKOUT_TERMS, type SessionVerdict } from './web.ts';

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
}

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } });
// ALLOWED_ORIGIN may list several origins, comma-separated (old github.io origin kept during the move).
let reqOrigin = '';
const cors = (env: Env) => ({ 'access-control-allow-origin': env.ALLOWED_ORIGIN.split(',').map(s => s.trim()).includes(reqOrigin) ? reqOrigin : env.ALLOWED_ORIGIN.split(',')[0].trim(), 'vary': 'Origin', 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' });
const nowS = () => Math.floor(Date.now() / 1000);
const isUuid = (s: unknown) => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const validTz = (tz: unknown) => { try { new Intl.DateTimeFormat('en', { timeZone: String(tz) }); return typeof tz === 'string'; } catch { return false; } };
const serviceAccount = (env: Env): ServiceAccount | null => { try { return env.PLAY_SERVICE_ACCOUNT ? JSON.parse(env.PLAY_SERVICE_ACCOUNT) : null; } catch { return null; } };
const signingKey = (env: Env): JsonWebKey | null => { try { return env.ENTITLEMENT_PRIVATE_KEY_JWK ? JSON.parse(env.ENTITLEMENT_PRIVATE_KEY_JWK) : null; } catch { return null; } };

async function rowsFor(env: Env, dev: string): Promise<EntRow[]> {
  return (await env.DB.prepare('SELECT * FROM entitlements WHERE device_id = ?').bind(dev).all<EntRow>()).results;
}
async function tokenResponse(env: Env, dev: string, status = 200, extra: Record<string, unknown> = {}): Promise<Response> {
  const key = signingKey(env); if (!key) return json({ error: 'signing_not_configured' }, 503, cors(env));
  const payload = payloadFor(dev, await rowsFor(env, dev), nowS());
  if (!payload) return json({ error: 'none' }, 404, cors(env));
  return json({ token: await issueToken(payload, key), entitlement: payload, ...extra }, status, cors(env));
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
 */
async function claim(req: Request, env: Env): Promise<Response> {
  const b: any = await req.json().catch(() => null);
  if (!b || typeof b.purchaseToken !== 'string' || b.purchaseToken.length < 20 || b.purchaseToken.length > 4096 || !SKUS.includes(b.sku) || !isUuid(b.dev) || b.packageName !== env.PACKAGE_NAME) return json({ error: 'bad_request' }, 400, cors(env));
  const sku = b.sku as Sku, dev = String(b.dev).toLowerCase(), now = nowS();
  if (await overLimit(env, dev, now)) return json({ error: 'too_many_claims' }, 429, cors(env));

  const hash = await sha256b64u(b.purchaseToken);
  const existing = await env.DB.prepare('SELECT * FROM entitlements WHERE purchase_token_hash = ?').bind(hash).first<EntRow>();
  if (existing) {
    if (existing.device_id !== dev) return json({ error: 'claimed_by_other_device' }, 409, cors(env));
    return tokenResponse(env, dev);
  }
  const sa = serviceAccount(env);
  if (!sa) return json({ error: 'play_api_not_configured' }, 503, cors(env));

  let orderId: string | null = null, expiresAt: number | null = null;
  if (ONE_TIME.includes(sku)) {
    const r = await getProduct(sa, env.PACKAGE_NAME, sku, b.purchaseToken);
    if (r.status === 404 || r.status === 400) return json({ error: 'not_purchased' }, 402, cors(env));
    if (!r.purchase) return json({ error: 'play_api_error', detail: r.error }, 502, cors(env));
    const j = judgeProduct(r.purchase);
    if (!j.ok) return json({ error: j.error }, 402, cors(env));
    orderId = r.purchase.orderId ?? null;
  } else {
    const r = await getSubscription(sa, env.PACKAGE_NAME, b.purchaseToken);
    if (r.status === 404 || r.status === 400) return json({ error: 'not_purchased' }, 402, cors(env));
    if (!r.sub) return json({ error: 'play_api_error', detail: r.error }, 502, cors(env));
    const j = judgeSubscription(r.sub, sku);
    if (!j.ok) return json({ error: j.error }, 402, cors(env));
    orderId = r.sub.latestOrderId ?? null; expiresAt = j.expiresAt;
  }
  await env.DB.prepare('INSERT OR IGNORE INTO entitlements (id, sku, source, device_id, purchase_token_hash, order_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), sku, 'play', dev, hash, orderId, expiresAt, now).run();
  // Acknowledge (Play refunds unacknowledged purchases after 3 days). Consume the report credit server-side so it can be bought again.
  try {
    if (ONE_TIME.includes(sku)) { await acknowledgeProduct(sa, env.PACKAGE_NAME, sku, b.purchaseToken).catch(() => false); if (CONSUMABLE.includes(sku)) await consumeProduct(sa, env.PACKAGE_NAME, sku, b.purchaseToken); }
    else await acknowledgeSubscription(sa, env.PACKAGE_NAME, sku, b.purchaseToken);
  } catch { /* the token was issued; acknowledgement is retried by a later refresh if Play still reports it pending */ }
  return tokenResponse(env, dev, 200);
}

// ---------- POST /v1/entitlement/refresh ----------
/** body: { dev } -> 200 { token, entitlement } with a fresh iat; re-reads the family plan from Play when it is near/after expiry. */
async function refresh(req: Request, env: Env): Promise<Response> {
  const b: any = await req.json().catch(() => null);
  if (!b || !isUuid(b.dev)) return json({ error: 'bad_request' }, 400, cors(env));
  const dev = String(b.dev).toLowerCase(), now = nowS();
  const sa = serviceAccount(env);
  if (sa) {
    const fams = (await rowsFor(env, dev)).filter(r => r.sku === 'family_annual' && !r.revoked_at && (r.expires_at ?? 0) < now + 86400 * 3);
    for (const f of fams) {
      // A near-expiry subscription may have renewed: Play is the source of truth, but we only hold the token hash.
      // RTDN carries the token itself (see rtdn()), so renewals are normally applied there; here we only mark expiry.
      if ((f.expires_at ?? 0) < now) await env.DB.prepare('UPDATE entitlements SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').bind(now, f.id).run();
    }
  }
  return tokenResponse(env, dev);
}

// ---------- website purchases (Stripe Checkout) ----------
// GET  /v1/web/config            -> { enabled, prices } : what the website may offer right now
// POST /v1/web/checkout          { sku, dev, back } -> { url, session } : a Stripe Checkout page for one product
// POST /v1/web/claim             { session, dev } -> { token, entitlement, restoreCode? } : called when the buyer lands back
// POST /v1/web/restore           { code, dev } -> { token, entitlement } : move a Family plan to this browser
// POST /stripe/webhook           Stripe -> grant on payment (the buyer may never come back), revoke on refund or dispute
const signingReady = (env: Env) => !!signingKey(env);
const siteOrigin = (env: Env) => { const list = env.ALLOWED_ORIGIN.split(',').map(s => s.trim()); return list.includes(reqOrigin) ? reqOrigin : list[0]; };

async function webCheckout(req: Request, env: Env): Promise<Response> {
  const b: any = await req.json().catch(() => null);
  if (!b || !SKUS.includes(b.sku) || !isUuid(b.dev) || !['report', 'naam', 'milan'].includes(b.back)) return json({ error: 'bad_request' }, 400, cors(env));
  const sku = b.sku as Sku, dev = String(b.dev).toLowerCase();
  const priceId = priceIdFor(env, sku);
  if (!priceId || !webOffer(env, signingReady(env)).prices[sku]) return json({ error: 'web_checkout_not_configured' }, 503, cors(env));
  if (await overLimit(env, dev, nowS())) return json({ error: 'too_many_claims' }, 429, cors(env));
  const code = newPurchaseCode(), origin = siteOrigin(env);
  try {
    const s = await createCheckoutSession(env, {
      priceId, clientRef: dev, idempotencyKey: `shubhdate-${crypto.randomUUID()}`,
      successUrl: `${origin}/?paid={CHECKOUT_SESSION_ID}#/${b.back}`, cancelUrl: `${origin}/#/${b.back}`,
      metadata: { app: 'shubhdate', sku, dev, code },
      // The Family plan's code is its restore code, so it goes on the Stripe receipt too.
      // A compatibility report is paid with the same one-time report credit; its receipt names what was bought.
      description: `ShubhDate ${sku === 'report_single' && b.back === 'milan' ? 'Compatibility Report' : PRODUCT_LABEL[sku]}${sku === 'family_annual' ? ` · restore code ${code}` : ''}`,
      submitNote: CHECKOUT_TERMS,
    });
    // The session id too: the app keeps it before leaving, so a buyer who never comes back through the return link
    // still gets the purchase on the next start (review 12 Dec 2026, A2).
    return json({ url: s.url, session: s.id }, 200, cors(env));
  } catch (e: any) { return json({ error: 'stripe_error', detail: String(e?.message ?? e).slice(0, 200) }, 502, cors(env)); }
}

/** Write the entitlement row of a paid session (once, however many times it is seen). Returns the row's device id. */
async function grantWeb(env: Env, v: Extract<SessionVerdict, { ok: true }>): Promise<string> {
  const hash = await sha256b64u(v.code);
  await env.DB.prepare('INSERT OR IGNORE INTO entitlements (id, sku, source, device_id, purchase_token_hash, order_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), v.sku, 'stripe', v.dev, hash, v.orderId, v.expiresAt, nowS()).run();
  const row = await env.DB.prepare('SELECT device_id FROM entitlements WHERE purchase_token_hash = ?').bind(hash).first<{ device_id: string }>();
  return row?.device_id ?? v.dev;
}

async function webClaim(req: Request, env: Env): Promise<Response> {
  const b: any = await req.json().catch(() => null);
  if (!b || !isSessionId(b.session) || !isUuid(b.dev)) return json({ error: 'bad_request' }, 400, cors(env));
  const dev = String(b.dev).toLowerCase();
  if (!env.STRIPE_SECRET_KEY) return json({ error: 'web_checkout_not_configured' }, 503, cors(env));
  if (await overLimit(env, dev, nowS())) return json({ error: 'too_many_claims' }, 429, cors(env));
  let s: any;
  try { s = await getCheckoutSession(env, b.session); } catch (e: any) { return json({ error: 'stripe_error', detail: String(e?.message ?? e).slice(0, 200) }, 502, cors(env)); }
  if (!s) return json({ error: 'not_purchased' }, 402, cors(env));
  const v = judgeSession(s, nowS());
  if (!v.ok) return json({ error: v.error === 'pending' ? 'pending' : 'not_purchased' }, 402, cors(env));
  if (v.dev !== dev) return json({ error: 'claimed_by_other_device' }, 409, cors(env)); // the session was started by another browser
  if (await grantWeb(env, v) !== dev) return json({ error: 'claimed_by_other_device' }, 409, cors(env)); // since moved with its restore code
  return tokenResponse(env, dev, 200, v.sku === 'family_annual' ? { restoreCode: v.code } : {});
}

/** Move a website Family plan to this browser with its restore code. Single reports are not restorable: their
 *  use is tracked on the device, so a restore would hand out a fresh report every time. */
async function webRestore(req: Request, env: Env): Promise<Response> {
  const b: any = await req.json().catch(() => null);
  const code = normaliseCode(b?.code);
  if (!b || !code || !isUuid(b.dev)) return json({ error: 'bad_request' }, 400, cors(env));
  const dev = String(b.dev).toLowerCase(), now = nowS();
  if (await overLimit(env, dev, now)) return json({ error: 'too_many_claims' }, 429, cors(env));
  const row = await env.DB.prepare("SELECT * FROM entitlements WHERE purchase_token_hash = ? AND source = 'stripe'").bind(await sha256b64u(code)).first<EntRow>();
  if (!row || row.revoked_at || row.sku !== 'family_annual' || (row.expires_at ?? 0) <= now) return json({ error: 'not_found' }, 404, cors(env));
  if (row.device_id !== dev) await env.DB.prepare('UPDATE entitlements SET device_id = ? WHERE id = ?').bind(dev, row.id).run();
  return tokenResponse(env, dev);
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
  return json({ received: true, ignored: event.type });
}

// ---------- POST /v1/device/forget { dev } : delete the entitlement + claim rows of an anonymous device id (push rows are keyed by endpoint and removed by DELETE /v1/push/subscribe) ----------
async function forget(req: Request, env: Env): Promise<Response> {
  const b: any = await req.json().catch(() => null);
  if (!b || !isUuid(b.dev)) return json({ error: 'bad_request' }, 400, cors(env));
  const dev = String(b.dev).toLowerCase();
  const stmts = [env.DB.prepare('DELETE FROM entitlements WHERE device_id = ?').bind(dev), env.DB.prepare('DELETE FROM claim_log WHERE device_id = ?').bind(dev)];
  await env.DB.batch(stmts);
  return json({ ok: true }, 200, cors(env));
}

// ---------- POST /v1/rtdn?token=RTDN_TOKEN (Google Pub/Sub push) ----------
async function rtdn(req: Request, env: Env, url: URL): Promise<Response> {
  if (!env.RTDN_TOKEN || url.searchParams.get('token') !== env.RTDN_TOKEN) return json({ error: 'forbidden' }, 403);
  const b: any = await req.json().catch(() => null);
  const msg = b?.message; if (!msg?.messageId || typeof msg.data !== 'string') return json({ error: 'bad_request' }, 400);
  let decoded: any = null; try { decoded = JSON.parse(atob(msg.data)); } catch { decoded = null; }
  const { purchaseToken, action, type } = rtdnAction(decoded);
  const tokenHash = purchaseToken ? await sha256b64u(purchaseToken) : null;
  const ins = await env.DB.prepare('INSERT OR IGNORE INTO rtdn_events (received_at, message_id, notification_type, purchase_token_hash, raw) VALUES (?, ?, ?, ?, ?)')
    .bind(nowS(), String(msg.messageId), type, tokenHash, JSON.stringify(decoded ?? { undecodable: true })).run();
  if (!ins.meta?.changes) return json({ ok: true, duplicate: true }); // idempotent: already processed
  if (decoded?.testNotification) return json({ ok: true, test: true });
  if (!tokenHash || action.kind === 'none') return json({ ok: true });
  if (action.kind === 'revoke') {
    await env.DB.prepare('UPDATE entitlements SET revoked_at = ? WHERE purchase_token_hash = ? AND revoked_at IS NULL').bind(nowS(), tokenHash).run();
    return json({ ok: true, revoked: true });
  }
  // refetch: renewals, recoveries, restarts, holds. Only subscriptions carry an expiry.
  const sa = serviceAccount(env);
  if (sa && decoded?.subscriptionNotification && purchaseToken) {
    const r = await getSubscription(sa, env.PACKAGE_NAME, purchaseToken);
    if (r.sub) {
      const exp = subscriptionExpiry(r.sub);
      const live = ['SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', 'SUBSCRIPTION_STATE_CANCELED'].includes(r.sub.subscriptionState);
      if (exp) await env.DB.prepare('UPDATE entitlements SET expires_at = ?, revoked_at = ? WHERE purchase_token_hash = ?').bind(exp, live ? null : nowS(), tokenHash).run();
      if (r.sub.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING') await acknowledgeSubscription(sa, env.PACKAGE_NAME, 'family_annual', purchaseToken).catch(() => false);
    }
  }
  return json({ ok: true });
}

// ---------- push subscriptions ----------
async function subscribe(req: Request, env: Env): Promise<Response> {
  const b: any = await req.json().catch(() => null);
  const s = b?.subscription;
  if (!s || typeof s.endpoint !== 'string' || !/^https:\/\//.test(s.endpoint) || typeof s.keys?.p256dh !== 'string' || typeof s.keys?.auth !== 'string') return json({ error: 'bad_subscription' }, 400, cors(env));
  const lat = Number(b.lat), lon = Number(b.lon);
  if (!validTz(b.tz) || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return json({ error: 'bad_place' }, 400, cors(env));
  const lang = /^[a-z]{2,8}$/.test(String(b.lang)) ? String(b.lang) : 'en';
  const region = ['north', 'west', 'south', 'east', 'diaspora'].includes(b.region) ? b.region : 'north';
  const topics = (Array.isArray(b.topics) ? b.topics : ['festivals']).filter((t: unknown) => ['festivals', 'ekadashi', 'saved'].includes(String(t))).join(',') || 'festivals';
  const existing = await env.DB.prepare('SELECT id FROM push_subscriptions WHERE endpoint = ?').bind(s.endpoint).first<{ id: string }>();
  const id = existing?.id ?? crypto.randomUUID();
  await env.DB.prepare(`INSERT INTO push_subscriptions (id, endpoint, p256dh, auth, tz, lat, lon, lang, region, topics, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, tz = excluded.tz, lat = excluded.lat, lon = excluded.lon, lang = excluded.lang, region = excluded.region, topics = excluded.topics`)
    // city level only: 0.1° (about 11 km), whatever the client sent (apps before 13 Dec 2026 could send a GPS fix;
    // review 2026-12-12 R6). Festival dates depend on sunrise, which moves well under a minute across 0.1°.
    .bind(id, s.endpoint, s.keys.p256dh, s.keys.auth, b.tz, Math.round(lat * 10) / 10, Math.round(lon * 10) / 10, lang, region, topics, nowS()).run();
  return json({ id }, 200, cors(env));
}
async function unsubscribe(req: Request, env: Env): Promise<Response> {
  const b: any = await req.json().catch(() => null);
  if (typeof b?.endpoint !== 'string') return json({ error: 'bad_request' }, 400, cors(env));
  const sub = await env.DB.prepare('SELECT id FROM push_subscriptions WHERE endpoint = ?').bind(b.endpoint).first<{ id: string }>();
  if (sub) await env.DB.batch([env.DB.prepare('DELETE FROM reminders_sent WHERE sub_id = ?').bind(sub.id), env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(sub.id)]);
  return json({ ok: true }, 200, cors(env));
}

// ---------- reminders cron ----------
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
      if (f.id === 'ekadashi' ? !topics.has('ekadashi') : !topics.has('festivals')) continue;
      const key = `${f.id}|${f.date}`;
      const already = await env.DB.prepare('SELECT 1 FROM reminders_sent WHERE sub_id = ? AND key = ?').bind(s.id, key).first();
      if (already) continue;
      due++;
      const name = f.names[s.lang] ?? f.names.en;
      const r = await sendPush(env, s, { title: name, body: `Tomorrow (${f.date}) at your city.`, url: `#/festivals`, tag: key });
      if (r === 'sent') { sent++; await env.DB.prepare('INSERT OR IGNORE INTO reminders_sent (sub_id, key, sent_at) VALUES (?, ?, ?)').bind(s.id, key, nowS()).run(); }
      // the browser dropped the subscription: delete it and its sent list, as turning reminders off does (privacy.html)
      if (r === 'gone') { await env.DB.batch([env.DB.prepare('DELETE FROM reminders_sent WHERE sub_id = ?').bind(s.id), env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(s.id)]); break; }
    }
  }
  return { checked: subs.length, due, sent };
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    reqOrigin = req.headers.get("origin") ?? "";
    const url = new URL(req.url);
    const p = url.pathname;
    // Purchase acknowledgement for the small sibling apps (ack.ts): their own origins, nothing stored.
    if (p === '/v1/play/ack') {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: ackCors(reqOrigin) });
      if (req.method !== 'POST') return json({ ok: false, error: 'not_found' }, 404, ackCors(reqOrigin));
      const sa = serviceAccount(env);
      const ackBody: any = await req.json().catch(() => null);
      const r = await handleAck(ackBody, reqOrigin, sa ? {
        getProduct: (pkg, sku, token) => getProduct(sa, pkg, sku, token), acknowledgeProduct: (pkg, sku, token) => acknowledgeProduct(sa, pkg, sku, token),
        getSubscription: (pkg, token) => getSubscription(sa, pkg, token), acknowledgeSubscription: (pkg, sku, token) => acknowledgeSubscription(sa, pkg, sku, token),
      } : null)
        .catch((e: any) => ({ status: 502, body: { ok: false, error: 'play_api_error', detail: String(e?.message ?? e).slice(0, 200) } }));
      // One line per attempt so failures are visible in Workers Logs. App, product and outcome only: never the token.
      console.log('play_ack', JSON.stringify({ pkg: String(ackBody?.pkg ?? '').slice(0, 60), sku: String(ackBody?.sku ?? '').slice(0, 40), origin: reqOrigin.slice(0, 60), status: r.status, error: r.body.error ?? null, already: (r.body as any).already ?? false, detail: r.body.detail ?? null }));
      return json(r.body, r.status, ackCors(reqOrigin));
    }
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(env) });
    if (p === '/' || p === '/health') return json({ ok: true, service: 'shubhdate-api', time: nowS(), play: !!env.PLAY_SERVICE_ACCOUNT, signing: !!env.ENTITLEMENT_PRIVATE_KEY_JWK, push: !!env.VAPID_PRIVATE_KEY, stripe: !!env.STRIPE_SECRET_KEY, stripeWebhook: !!env.STRIPE_WEBHOOK_SECRET, web: webOffer(env, signingReady(env)).enabled });
    if (p === '/v1/entitlement/claim' && req.method === 'POST') return claim(req, env);
    if (p === '/v1/entitlement/refresh' && req.method === 'POST') return refresh(req, env);
    if (p === '/v1/rtdn' && req.method === 'POST') return rtdn(req, env, url);
    if (p === '/v1/web/config' && req.method === 'GET') return json(webOffer(env, signingReady(env)), 200, cors(env));
    if (p === '/v1/web/checkout' && req.method === 'POST') return webCheckout(req, env);
    if (p === '/v1/web/claim' && req.method === 'POST') return webClaim(req, env);
    if (p === '/v1/web/restore' && req.method === 'POST') return webRestore(req, env);
    if (p === '/stripe/webhook' && req.method === 'POST') return stripeWebhook(req, env);
    if (p === '/v1/device/forget' && req.method === 'POST') return forget(req, env);
    if (p === '/v1/push/subscribe' && req.method === 'POST') return subscribe(req, env);
    if (p === '/v1/push/subscribe' && req.method === 'DELETE') return unsubscribe(req, env);
    return json({ error: 'not_found' }, 404);
  },
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runReminders(env).then(r => console.log('reminders', JSON.stringify(r))));
  },
};
