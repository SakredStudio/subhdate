// POST /v1/play/ack : acknowledge a one-time Play purchase for the studio's small apps that have no server of
// their own (Chanda Collector, Cuotitas). Why it exists: in a Play TWA, PaymentResponse.complete('success')
// only closes the payment sheet. Nothing acknowledges the purchase, and Google refunds every purchase that is
// not acknowledged within 3 days. This route checks the token with Google and acknowledges it.
// It stores nothing: no token, no hash, no row. The only input is { pkg, sku, token }.
import type { ProductPurchase } from './play.ts';

/** package -> the products it may acknowledge and the web origin its app is served from. */
export const ACK_APPS: Record<string, { skus: string[]; origin: string }> = {
  'com.sakredstudio.chanda': { skus: ['chanda_pro'], origin: 'https://chanda.sakredstudio.ca' },
  'com.sakredstudio.plata': { skus: ['plata_pro'], origin: 'https://plata.sakredstudio.ca' },
};
const ORIGINS = Object.values(ACK_APPS).map(a => a.origin);

export const ackCors = (origin: string): Record<string, string> => ({
  'access-control-allow-origin': ORIGINS.includes(origin) ? origin : ORIGINS[0],
  'vary': 'Origin', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400',
});

export interface AckDeps {
  getProduct(pkg: string, sku: string, token: string): Promise<{ status: number; purchase: ProductPurchase | null; error?: string }>;
  acknowledgeProduct(pkg: string, sku: string, token: string): Promise<boolean>;
}
export interface AckResult { status: number; body: { ok: boolean; error?: string; already?: boolean; detail?: string } }

/** The whole decision, with Google behind `deps` so it can be tested without a network. */
export async function handleAck(b: any, origin: string, deps: AckDeps | null): Promise<AckResult> {
  const app = b && typeof b.pkg === 'string' ? ACK_APPS[b.pkg] : undefined;
  if (!app || !app.skus.includes(b.sku) || typeof b.token !== 'string' || b.token.length < 20 || b.token.length > 4096) return { status: 400, body: { ok: false, error: 'bad_request' } };
  // A browser (and the Play app, which is that web page) always sends its Origin; it must be the app's own.
  if (origin !== app.origin) return { status: 403, body: { ok: false, error: 'wrong_origin' } };
  if (!deps) return { status: 503, body: { ok: false, error: 'play_api_not_configured' } };
  const r = await deps.getProduct(b.pkg, b.sku, b.token);
  if (r.status === 404 || r.status === 400 || r.status === 410) return { status: 402, body: { ok: false, error: 'not_purchased' } };
  if (!r.purchase) return { status: 502, body: { ok: false, error: 'play_api_error', detail: String(r.error ?? r.status).slice(0, 200) } };
  if (r.purchase.purchaseState === 2) return { status: 202, body: { ok: false, error: 'pending' } };   // cash / slow payment: the app asks again later
  if (r.purchase.purchaseState !== 0) return { status: 402, body: { ok: false, error: 'not_purchased' } };
  if (r.purchase.acknowledgementState === 1) return { status: 200, body: { ok: true, already: true } };
  if (!(await deps.acknowledgeProduct(b.pkg, b.sku, b.token))) return { status: 502, body: { ok: false, error: 'acknowledge_failed' } };
  return { status: 200, body: { ok: true } };
}
