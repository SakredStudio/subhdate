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
    expect(Object.keys(ACK_APPS)).toEqual(['com.sakredstudio.chanda', 'com.sakredstudio.plata']);
  });
  it('503 when the Play key is not set', async () => expect((await handleAck(CHANDA, ORIGIN, null)).status).toBe(503));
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
