// POST /v1/play/ack : acknowledge a Play purchase for the studio's small apps that have no server of their own
// (Chanda Collector, Cuotitas, Bonrapi, Kal Pakka, Giliran, Paali, Hearth & Camp, Neon Keys, Artha). Why it
// exists: in a Play TWA, PaymentResponse.complete('success') only closes the payment sheet. Nothing acknowledges
// the purchase, and Google refunds every purchase that is not acknowledged within 3 days. This route checks the
// token with Google and acknowledges it. One-time products and subscriptions both need it.
// It stores nothing: no token, no hash, no row. The only input is { pkg, sku, token }.
import type { ProductPurchase, SubscriptionV2 } from './play.ts';

/** package -> the products it may acknowledge, the web origin its app is served from, and the product kind. */
export const ACK_APPS: Record<string, { skus: string[]; origin: string; kind: 'product' | 'sub' }> = {
  'com.sakredstudio.chanda': { skus: ['chanda_pro'], origin: 'https://chanda.sakredstudio.ca', kind: 'product' },
  'com.sakredstudio.plata': { skus: ['plata_pro'], origin: 'https://plata.sakredstudio.ca', kind: 'product' },
  'com.sakredstudio.kilat': { skus: ['kilat_pro'], origin: 'https://kilat.sakredstudio.ca', kind: 'product' },
  'com.sakredstudio.giliran': { skus: ['giliran_pro'], origin: 'https://giliran.sakredstudio.ca', kind: 'product' },
  'com.sakredstudio.paali': { skus: ['paali_pro'], origin: 'https://paali.sakredstudio.ca', kind: 'product' },
  'com.sakredstudio.hearthcamp': { skus: ['hearthcamp_pro'], origin: 'https://hearthcamp.sakredstudio.ca', kind: 'product' },
  'com.sakredstudio.neonkeys': { skus: ['neonkeys_pro'], origin: 'https://neonkeys.sakredstudio.ca', kind: 'product' },
  // Not on Play yet (2026-12-01): listed so purchases are confirmed from the first upload; each still needs Play access.
  // 2026-12-31: ObraClara, KarigarBook and Paluwagan were renamed ObraSaldo, MakaanHisab and HulogBox before they
  // went live (24 Dec); the old names were never published. Each line must match skins/<skin>.json in its project.
  'com.sakredstudio.mototurnos': { skus: ['mototurnos_pro'], origin: 'https://mototurnos.sakredstudio.ca', kind: 'product' },
  'com.sakredstudio.narik': { skus: ['narik_pro'], origin: 'https://narik.sakredstudio.ca', kind: 'product' },
  'com.sakredstudio.obrasaldo': { skus: ['obrasaldo_pro'], origin: 'https://obrasaldo.sakredstudio.ca', kind: 'product' },
  'com.sakredstudio.makaanhisab': { skus: ['makaanhisab_pro'], origin: 'https://makaanhisab.sakredstudio.ca', kind: 'product' },
  'com.sakredstudio.tandabox': { skus: ['tandabox_pro'], origin: 'https://tandabox.sakredstudio.ca', kind: 'product' },
  'com.sakredstudio.hulogbox': { skus: ['hulogbox_pro'], origin: 'https://hulogbox.sakredstudio.ca', kind: 'product' },
  'com.sakredstudio.followupbuddy': { skus: ['fub_pro_monthly', 'fub_pro_yearly'], origin: 'https://followup.sakredstudio.ca', kind: 'sub' },
  'com.sakredfire.sidestack': { skus: ['artha_pro_monthly', 'artha_pro_yearly'], origin: 'https://app.sakredfire.ca', kind: 'sub' },
};
const ORIGINS = Object.values(ACK_APPS).map(a => a.origin);

export const ackCors = (origin: string): Record<string, string> => ({
  'access-control-allow-origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
  'vary': 'Origin', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400',
});

export interface AckDeps {
  getProduct(pkg: string, sku: string, token: string): Promise<{ status: number; purchase: ProductPurchase | null; error?: string }>;
  acknowledgeProduct(pkg: string, sku: string, token: string): Promise<boolean>;
  getSubscription?(pkg: string, token: string): Promise<{ status: number; sub: SubscriptionV2 | null; error?: string }>;
  acknowledgeSubscription?(pkg: string, sku: string, token: string): Promise<boolean>;
}
export interface AckResult { status: number; body: { ok: boolean; error?: string; already?: boolean; detail?: string } }

/** Subscription states in which the buyer has paid for (or is still inside) a period: these must be acknowledged. */
const SUB_PAID = new Set(['SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', 'SUBSCRIPTION_STATE_CANCELED', 'SUBSCRIPTION_STATE_ON_HOLD', 'SUBSCRIPTION_STATE_PAUSED']);

/** The whole decision, with Google behind `deps` so it can be tested without a network. */
export async function handleAck(b: any, origin: string, deps: AckDeps | null): Promise<AckResult> {
  const app = b && typeof b.pkg === 'string' ? ACK_APPS[b.pkg] : undefined;
  if (!app || !app.skus.includes(b.sku) || typeof b.token !== 'string' || b.token.length < 20 || b.token.length > 4096) return { status: 400, body: { ok: false, error: 'bad_request' } };
  // A browser (and the Play app, which is that web page) always sends its Origin; it must be the app's own.
  if (origin !== app.origin) return { status: 403, body: { ok: false, error: 'wrong_origin' } };
  if (!deps) return { status: 503, body: { ok: false, error: 'play_api_not_configured' } };
  if (app.kind === 'sub') return handleSub(b, deps);
  const r = await deps.getProduct(b.pkg, b.sku, b.token);
  if (r.status === 404 || r.status === 400 || r.status === 410) return { status: 402, body: { ok: false, error: 'not_purchased' } };
  if (!r.purchase) return { status: 502, body: { ok: false, error: 'play_api_error', detail: String(r.error ?? r.status).slice(0, 200) } };
  if (r.purchase.purchaseState === 2) return { status: 202, body: { ok: false, error: 'pending' } };   // cash / slow payment: the app asks again later
  if (r.purchase.purchaseState !== 0) return { status: 402, body: { ok: false, error: 'not_purchased' } };
  if (r.purchase.acknowledgementState === 1) return { status: 200, body: { ok: true, already: true } };
  if (!(await deps.acknowledgeProduct(b.pkg, b.sku, b.token))) return { status: 502, body: { ok: false, error: 'acknowledge_failed' } };
  return { status: 200, body: { ok: true } };
}

async function handleSub(b: any, deps: AckDeps): Promise<AckResult> {
  if (!deps.getSubscription || !deps.acknowledgeSubscription) return { status: 503, body: { ok: false, error: 'play_api_not_configured' } };
  const r = await deps.getSubscription(b.pkg, b.token);
  if (r.status === 404 || r.status === 400 || r.status === 410) return { status: 402, body: { ok: false, error: 'not_purchased' } };
  if (!r.sub) return { status: 502, body: { ok: false, error: 'play_api_error', detail: String(r.error ?? r.status).slice(0, 200) } };
  // The token must really be for the plan the app named (a token of another app's product is refused).
  if (r.sub.lineItems && r.sub.lineItems.length && !r.sub.lineItems.some(l => l.productId === b.sku)) return { status: 400, body: { ok: false, error: 'bad_request' } };
  if (r.sub.subscriptionState === 'SUBSCRIPTION_STATE_PENDING') return { status: 202, body: { ok: false, error: 'pending' } };
  if (!SUB_PAID.has(r.sub.subscriptionState)) return { status: 402, body: { ok: false, error: 'not_purchased' } };
  if (r.sub.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED') return { status: 200, body: { ok: true, already: true } };
  if (!(await deps.acknowledgeSubscription(b.pkg, b.sku, b.token))) return { status: 502, body: { ok: false, error: 'acknowledge_failed' } };
  return { status: 200, body: { ok: true } };
}
