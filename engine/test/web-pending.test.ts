// Review 12 Dec 2026, A2: a website buyer who pays but never comes back through Stripe's return link (tab closed,
// the bank app opened a new tab) used to get nothing: the app kept nothing before leaving for Stripe. Now the
// Checkout Session id is kept before leaving, the next start claims it, and the buy button asks about it before
// opening a second checkout.
import { describe, it, expect, beforeAll } from 'vitest';
import { startWebCheckout, checkoutSessionId, pendingPaidSession, paidSessionLeftAt, dropsPaidSession, keepPaidSession, takePaidSession, checkPendingBeforeCheckout, CHECKOUT_OPEN_MS, type KeyStore } from '../../app/webpay.ts';
import { PurchaseError } from '../../app/billing.ts';

const memStore = (): KeyStore & { m: Map<string, string> } => { const m = new Map<string, string>(); return { m, getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); } }; };
const SESSION = 'cs_live_a1B2c3D4e5F6g7H8';
const URL_ = `https://checkout.stripe.com/c/pay/${SESSION}#fidkdWxOYHwnPyd1blpxYHZxWjA0`;
const worker = (body: unknown, status = 200) => { const seen: any[] = []; const fn = (async (url: string, init: any) => { seen.push({ url, body: JSON.parse(init.body) }); return new Response(JSON.stringify(body), { status }); }) as unknown as typeof fetch; return { fn, seen }; };

beforeAll(() => { Object.defineProperty(globalThis, 'localStorage', { value: memStore(), configurable: true, writable: true }); });

describe('leaving for Stripe keeps the session first', () => {
  it('the session id the Worker sends is kept in both stores before the browser leaves', async () => {
    const ses = memStore(), loc = memStore(); const w = worker({ url: URL_, session: SESSION });
    let left = ''; let keptWhenLeaving: string | null = null;
    await startWebCheckout('report_single', 'report', { fetchFn: w.fn, stores: [ses, loc], now: 1000, go: u => { left = u; keptWhenLeaving = pendingPaidSession([ses, loc]); } });
    expect(left).toBe(URL_);
    expect(keptWhenLeaving).toBe(SESSION);
    expect(pendingPaidSession([memStore(), loc])).toBe(SESSION); // a new tab still finds it
    expect(paidSessionLeftAt([ses, loc])).toBe(1000);
    expect(w.seen[0].url).toMatch(/\/v1\/web\/checkout$/);
  });
  it('a Worker that sends only the url (deployed before this change): the id is read from Stripe\'s address', async () => {
    const loc = memStore();
    await startWebCheckout('family_annual', 'naam', { fetchFn: worker({ url: URL_ }).fn, stores: [loc], now: 5, go: () => {} });
    expect(pendingPaidSession([loc])).toBe(SESSION);
  });
  it('reading the id: only a real session id from checkout.stripe.com', () => {
    expect(checkoutSessionId({ url: URL_ })).toBe(SESSION);
    expect(checkoutSessionId({ url: 'https://checkout.stripe.com/c/pay/cs_test_a1kzXyZ12345678' })).toBe('cs_test_a1kzXyZ12345678');
    expect(checkoutSessionId({ url: 'https://checkout.stripe.com/pay/cs_test_a1kzXyZ12345678?x=1' })).toBe('cs_test_a1kzXyZ12345678');
    expect(checkoutSessionId({ url: 'https://checkout.stripe.com/c/pay/ppage_123' })).toBeNull();
    expect(checkoutSessionId({ url: `https://evil.example/c/pay/${SESSION}` })).toBeNull();
    expect(checkoutSessionId({ url: URL_, session: '<b>' })).toBe(SESSION);
    expect(checkoutSessionId({ session: 'cs_test_zzzzzzzzzz' })).toBe('cs_test_zzzzzzzzzz');
  });
  it('a bad checkout address leaves nothing behind and does not leave the page', async () => {
    const loc = memStore(); let left = false;
    await expect(startWebCheckout('report_single', 'report', { fetchFn: worker({ url: 'https://evil.example/' }).fn, stores: [loc], go: () => { left = true; } })).rejects.toBeInstanceOf(PurchaseError);
    expect(left).toBe(false); expect(pendingPaidSession([loc])).toBeNull();
  });
});

describe('a kept session is not dropped while its Checkout page can still be paid', () => {
  it('"not paid" within 24 hours of leaving: kept (the buyer may still be paying); after that: dropped', () => {
    const loc = memStore(); keepPaidSession(SESSION, [loc], 1_000_000);
    expect(dropsPaidSession('not_purchased', [loc], 1_000_000 + 60_000)).toBe(false);
    expect(dropsPaidSession('not_purchased', [loc], 1_000_000 + CHECKOUT_OPEN_MS)).toBe(true);
    expect(dropsPaidSession('claimed_by_other_device', [loc], 1_000_001)).toBe(true);
    expect(dropsPaidSession('offline', [loc], 1_000_000 + 10 * CHECKOUT_OPEN_MS)).toBe(false);
  });
  it('a session that came back on the return link was paid or is paying: "not paid" there is final, as before', () => {
    const loc = memStore(); keepPaidSession(SESSION, [loc], 1_000_000);
    takePaidSession({ search: `?paid=${SESSION}`, hash: '#/report', pathname: '/' } as Location, { replaceState() {} } as unknown as History, [loc]);
    expect(paidSessionLeftAt([loc])).toBeNull();
    expect(dropsPaidSession('not_purchased', [loc], 1_000_001)).toBe(true);
  });
});

describe('the buy button asks about a kept session before a second checkout', () => {
  const fail = (code: string) => async () => { throw new PurchaseError(code); };
  it('no kept session: go ahead', async () => {
    expect(await checkPendingBeforeCheckout(fail('offline'), [memStore()])).toEqual({ state: 'clear' });
  });
  it('it was paid: unlocked, no new checkout, session forgotten', async () => {
    const loc = memStore(); keepPaidSession(SESSION, [loc], 1);
    const asked: string[] = [];
    expect(await checkPendingBeforeCheckout(async s => { asked.push(s); return { restoreCode: null }; }, [loc])).toEqual({ state: 'unlocked', restoreCode: null });
    expect(asked).toEqual([SESSION]); expect(pendingPaidSession([loc])).toBeNull();
  });
  it('it may be paid but could not be confirmed (pending, offline, server error): wait, keep it', async () => {
    for (const code of ['pending', 'offline', 'stripe_error', 'too_many_claims']) {
      const loc = memStore(); keepPaidSession(SESSION, [loc], 1);
      expect(await checkPendingBeforeCheckout(fail(code), [loc])).toEqual({ state: 'wait', err: code });
      expect(pendingPaidSession([loc])).toBe(SESSION);
    }
  });
  it('it was not paid (the buyer went back from Stripe): forget it, a new checkout is fine', async () => {
    const loc = memStore(); keepPaidSession(SESSION, [loc], 1);
    expect(await checkPendingBeforeCheckout(fail('not_purchased'), [loc])).toEqual({ state: 'clear' });
    expect(pendingPaidSession([loc])).toBeNull();
  });
  it('paid but linked to another browser: say so once, then the next tap may buy', async () => {
    const loc = memStore(); keepPaidSession(SESSION, [loc], 1);
    expect(await checkPendingBeforeCheckout(fail('claimed_by_other_device'), [loc])).toEqual({ state: 'other_device', err: 'claimed_by_other_device' });
    expect(pendingPaidSession([loc])).toBeNull();
  });
});
