// /v1/play/ack : the decision in ack.ts with Google stubbed, plus the route's CORS through the Worker.
import { describe, it, expect } from 'vitest';
import worker, { type Env } from '../src/index.ts';
import { handleAck, ackCors, ACK_APPS, type AckDeps } from '../src/ack.ts';

const TOKEN = 'a'.repeat(40);
const CHANDA = { pkg: 'com.sakredstudio.chanda', sku: 'chanda_pro', token: TOKEN };
const ORIGIN = 'https://chanda.sakredstudio.ca';
function deps(purchase: any, o: { status?: number; ackOk?: boolean } = {}): AckDeps & { acked: string[] } {
  const acked: string[] = [];
  return {
    acked,
    getProduct: async () => (o.status && o.status !== 200 ? { status: o.status, purchase: null, error: 'x' } : { status: 200, purchase }),
    acknowledgeProduct: async (pkg, sku) => { acked.push(`${pkg}/${sku}`); return o.ackOk ?? true; },
  };
}

describe('acknowledging a sibling app purchase', () => {
  it('acknowledges a paid, unacknowledged purchase', async () => {
    const d = deps({ purchaseState: 0, consumptionState: 0, acknowledgementState: 0 });
    expect(await handleAck(CHANDA, ORIGIN, d)).toEqual({ status: 200, body: { ok: true } });
    expect(d.acked).toEqual(['com.sakredstudio.chanda/chanda_pro']);
  });
  it('is a no-op yes when Google already has the acknowledgement', async () => {
    const d = deps({ purchaseState: 0, consumptionState: 0, acknowledgementState: 1 });
    expect(await handleAck(CHANDA, ORIGIN, d)).toEqual({ status: 200, body: { ok: true, already: true } });
    expect(d.acked).toEqual([]);
  });
  it('does not acknowledge a pending or cancelled purchase', async () => {
    const pending = deps({ purchaseState: 2, consumptionState: 0, acknowledgementState: 0 });
    expect((await handleAck(CHANDA, ORIGIN, pending)).body).toEqual({ ok: false, error: 'pending' });
    const cancelled = deps({ purchaseState: 1, consumptionState: 0, acknowledgementState: 0 });
    expect((await handleAck(CHANDA, ORIGIN, cancelled)).status).toBe(402);
    expect([...pending.acked, ...cancelled.acked]).toEqual([]);
  });
  it('says not_purchased for a token Google does not know, and play_api_error when Google refuses us', async () => {
    expect((await handleAck(CHANDA, ORIGIN, deps(null, { status: 404 }))).body.error).toBe('not_purchased');
    expect((await handleAck(CHANDA, ORIGIN, deps(null, { status: 403 }))).body.error).toBe('play_api_error');
  });
  it('reports a failed acknowledge call so the app tries again', async () => {
    expect(await handleAck(CHANDA, ORIGIN, deps({ purchaseState: 0, consumptionState: 0, acknowledgementState: 0 }, { ackOk: false }))).toEqual({ status: 502, body: { ok: false, error: 'acknowledge_failed' } });
  });
  it('only serves the listed apps, their own products, from their own origin', async () => {
    const d = deps({ purchaseState: 0, consumptionState: 0, acknowledgementState: 0 });
    expect((await handleAck({ ...CHANDA, pkg: 'com.evil.app' }, ORIGIN, d)).status).toBe(400);
    expect((await handleAck({ ...CHANDA, sku: 'plata_pro' }, ORIGIN, d)).status).toBe(400);
    expect((await handleAck({ ...CHANDA, token: 'short' }, ORIGIN, d)).status).toBe(400);
    expect((await handleAck(CHANDA, 'https://plata.sakredstudio.ca', d)).status).toBe(403);
    expect((await handleAck(CHANDA, '', d)).status).toBe(403);
    expect((await handleAck(null, ORIGIN, d)).status).toBe(400);
    expect(d.acked).toEqual([]);
    expect(Object.keys(ACK_APPS)).toContain('com.sakredstudio.kilat');
    expect(Object.keys(ACK_APPS)).not.toContain('com.sakredstudio.shubhdate');   // ShubhDate acknowledges in its own claim route
  });
  it('every listed app has its own https origin on our domains', () => {
    const origins = Object.values(ACK_APPS).map(a => a.origin);
    expect(new Set(origins).size).toBe(origins.length);
    for (const o of origins) expect(o).toMatch(/^https:\/\/[a-z]+\.sakred(studio|fire)\.ca$/);
  });
  it('lists the six apps of 24 Dec 2026 under the names they went live with (review of 30 Dec)', async () => {
    const six = ['tandabox', 'hulogbox', 'obrasaldo', 'makaanhisab', 'mototurnos', 'narik'];
    for (const id of six) {
      expect(ACK_APPS[`com.sakredstudio.${id}`]).toEqual({ skus: [`${id}_pro`], origin: `https://${id}.sakredstudio.ca`, kind: 'product' });
      const d = deps({ purchaseState: 0, consumptionState: 0, acknowledgementState: 0 });
      const r = await handleAck({ pkg: `com.sakredstudio.${id}`, sku: `${id}_pro`, token: 'x'.repeat(40) }, `https://${id}.sakredstudio.ca`, d);
      expect(r).toEqual({ status: 200, body: { ok: true } });
      expect(d.acked).toEqual([`com.sakredstudio.${id}/${id}_pro`]);
    }
    // The names these apps had before they were published were never live: nothing may still answer for them.
    for (const old of ['obraclara', 'karigarbook', 'paluwagan']) expect(Object.keys(ACK_APPS)).not.toContain(`com.sakredstudio.${old}`);
  });
  it('503 when the Play key is not set', async () => expect((await handleAck(CHANDA, ORIGIN, null)).status).toBe(503));
});

describe('acknowledging a subscription (Kal Pakka, Artha)', () => {
  const FUB = { pkg: 'com.sakredstudio.followupbuddy', sku: 'fub_pro_monthly', token: TOKEN };
  const FUB_ORIGIN = 'https://followup.sakredstudio.ca';
  function subDeps(sub: any, o: { status?: number; ackOk?: boolean } = {}) {
    const acked: string[] = [];
    const d: AckDeps & { acked: string[] } = {
      acked,
      getProduct: async () => { throw new Error('a subscription must not be looked up as a product'); },
      acknowledgeProduct: async () => { throw new Error('nope'); },
      getSubscription: async () => (o.status && o.status !== 200 ? { status: o.status, sub: null, error: 'x' } : { status: 200, sub }),
      acknowledgeSubscription: async (pkg, sku) => { acked.push(`${pkg}/${sku}`); return o.ackOk ?? true; },
    };
    return d;
  }
  const active = (extra: any = {}) => ({ subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE', acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING', lineItems: [{ productId: 'fub_pro_monthly' }], ...extra });
  it('acknowledges a new active subscription with the plan the app named', async () => {
    const d = subDeps(active());
    expect(await handleAck(FUB, FUB_ORIGIN, d)).toEqual({ status: 200, body: { ok: true } });
    expect(d.acked).toEqual(['com.sakredstudio.followupbuddy/fub_pro_monthly']);
  });
  it('is a no-op yes when already acknowledged', async () => {
    const d = subDeps(active({ acknowledgementState: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED' }));
    expect((await handleAck(FUB, FUB_ORIGIN, d)).body).toEqual({ ok: true, already: true });
    expect(d.acked).toEqual([]);
  });
  it('waits on pending, refuses expired, and refuses a token for another plan', async () => {
    expect((await handleAck(FUB, FUB_ORIGIN, subDeps(active({ subscriptionState: 'SUBSCRIPTION_STATE_PENDING' })))).status).toBe(202);
    expect((await handleAck(FUB, FUB_ORIGIN, subDeps(active({ subscriptionState: 'SUBSCRIPTION_STATE_EXPIRED' })))).body.error).toBe('not_purchased');
    expect((await handleAck(FUB, FUB_ORIGIN, subDeps(active({ lineItems: [{ productId: 'artha_pro_yearly' }] })))).status).toBe(400);
    expect((await handleAck(FUB, FUB_ORIGIN, subDeps(null, { status: 404 }))).body.error).toBe('not_purchased');
  });
  it('checks the origin for subscriptions too', async () => {
    expect((await handleAck(FUB, ORIGIN, subDeps(active()))).status).toBe(403);
    expect((await handleAck({ pkg: 'com.sakredfire.sidestack', sku: 'artha_pro_yearly', token: TOKEN }, 'https://app.sakredfire.ca', subDeps(active({ lineItems: [{ productId: 'artha_pro_yearly' }] })))).status).toBe(200);
  });
});

describe('the route through the Worker', () => {
  const env = { ALLOWED_ORIGIN: 'https://shubhdate.sakredstudio.ca', PACKAGE_NAME: 'com.sakredstudio.shubhdate' } as unknown as Env;
  it('answers the browser preflight for the sibling origins, not ShubhDate\'s', async () => {
    const res = await worker.fetch(new Request('https://api.example/v1/play/ack', { method: 'OPTIONS', headers: { origin: 'https://plata.sakredstudio.ca' } }), env);
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://plata.sakredstudio.ca');
    expect(ackCors('https://nope.example')['access-control-allow-origin']).toBe(ORIGIN);
  });
  it('carries CORS headers on the answer and 503s without the Play key', async () => {
    const res = await worker.fetch(new Request('https://api.example/v1/play/ack', { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(CHANDA) }), env);
    expect(res.status).toBe(503);
    expect(res.headers.get('access-control-allow-origin')).toBe(ORIGIN);
    expect(await res.json()).toEqual({ ok: false, error: 'play_api_not_configured' });
  });
  it('leaves ShubhDate\'s own preflight untouched', async () => {
    const res = await worker.fetch(new Request('https://api.example/v1/entitlement/claim', { method: 'OPTIONS', headers: { origin: 'https://shubhdate.sakredstudio.ca' } }), env);
    expect(res.headers.get('access-control-allow-origin')).toBe('https://shubhdate.sakredstudio.ca');
  });
});
