// A small fixed-window counter kept in the Worker's memory (review 2026-12-12 B12 / finding 34).
//
// What it is and is not: each Cloudflare isolate keeps its own counts, and an isolate can be recycled at any time,
// so this is a brake on one address hammering the routes that spend the shared Play service account
// (/v1/play/ack for the 15 sibling apps, and ShubhDate's claim), not an exact quota. Cloudflare's own
// rate-limiting binding would be exact but needs dashboard/wrangler setup on the live account.
// Why it cannot lock out a real buyer: the limits are far above what an app sends (one call per purchase per
// start), the window is short (10 minutes), a refused call costs nothing (no D1 write, no Google call), and the
// apps already retry on their next start. Requests without a CF-Connecting-IP header (local dev, tests) are not
// counted.
export class WindowLimiter {
  private hits = new Map<string, { start: number; n: number }>();
  constructor(readonly max: number, readonly windowS: number, readonly maxKeys = 10_000) {}
  /** Count one request for `key`. true = over the limit (refuse it). */
  hit(key: string, now: number): boolean {
    let e = this.hits.get(key);
    if (!e || now - e.start >= this.windowS) {
      if (!e && this.hits.size >= this.maxKeys) this.prune(now);
      e = { start: now, n: 0 }; this.hits.set(key, e);
    }
    e.n++;
    return e.n > this.max;
  }
  /** Seconds until `key`'s window ends (for Retry-After). */
  retryAfter(key: string, now: number): number {
    const e = this.hits.get(key); return e ? Math.max(1, this.windowS - (now - e.start)) : 1;
  }
  private prune(now: number) {
    for (const [k, e] of this.hits) if (now - e.start >= this.windowS) this.hits.delete(k);
    if (this.hits.size >= this.maxKeys) this.hits.clear(); // a flood of addresses: start over rather than grow
  }
}

/** Per address, per isolate: 60 calls in 10 minutes on each route. */
export const ACK_LIMIT = new WindowLimiter(60, 600);
export const CLAIM_LIMIT = new WindowLimiter(60, 600);
/** Test notifications: 5 in 10 minutes for each subscription, 20 for each address. */
export const TEST_LIMIT = new WindowLimiter(5, 600);
export const TEST_IP_LIMIT = new WindowLimiter(20, 600);
