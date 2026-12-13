// Review 12 Dec 2026, A3: in the Play app, "Try again" asked only Google Play what it still held. When the Worker had
// already claimed and consumed the report and only its answer was lost, Play listed nothing and its payment sheet
// opened again: a second charge, under a sheet that says "Trying again will not charge you twice".
import { describe, it, expect } from 'vitest';
import { playBuy, playRestore, holding, type PlayDeps } from '../../app/screens/buy-slot.ts';
import { PurchaseError, type RefreshResult } from '../../app/billing.ts';
import type { Entitlement, Sku } from '../../app/entitlement.ts';

const ent = (over: Partial<Entitlement> = {}): Entitlement => ({ sku: 'report_single', source: 'play', exp: 4102444800, iat: 1, dev: 'd', ...over });
/** A phone whose Play list, Worker answer and cached entitlement are scripted. Records every Play sheet opened. */
function phone(o: { playHolds?: number; worker?: Entitlement | null; refresh?: RefreshResult; cached?: Entitlement | null }) {
  let cached = o.cached ?? null; const sheets: Sku[] = [];
  const d: PlayDeps = {
    restore: async () => o.playHolds ?? 0,
    refresh: async () => { const r = o.refresh ?? 'refreshed'; if (r === 'refreshed') cached = o.worker ?? null; if (r === 'cleared') cached = null; return r; },
    current: async () => cached,
    buy: async sku => { sheets.push(sku); },
  };
  return { d, sheets };
}

describe('"Try again" in the Play app never opens Google Play\'s sheet for a payment the Worker already has', () => {
  it('the Worker claimed and consumed the report, the answer was lost: found, no second sheet', async () => {
    const p = phone({ playHolds: 0, worker: ent({ credits: 1 }), cached: null });
    expect(await playBuy('report_single', true, 0, p.d)).toBe('found');
    expect(p.sheets).toEqual([]);
  });
  it('a second report bought the same way: compared with what the phone showed before the first try', async () => {
    const p = phone({ worker: ent({ credits: 2 }), cached: ent({ credits: 1 }) });
    expect(await playBuy('report_single', true, 1, p.d)).toBe('found');
    expect(p.sheets).toEqual([]);
  });
  it('the Naming Report and the Family plan the same way', async () => {
    expect(await playBuy('naam_report', true, 0, phone({ worker: ent({ naam: 1 }) }).d)).toBe('found');
    expect(await playBuy('family_annual', true, 0, phone({ worker: ent({ sku: 'family_annual', exp: 4102444800 }) }).d)).toBe('found');
  });
  it('Play still holds the purchase (never claimed): restored from Play, no second sheet', async () => {
    const p = phone({ playHolds: 1 });
    expect(await playBuy('report_single', true, 0, p.d)).toBe('found');
    expect(p.sheets).toEqual([]);
  });
  it('the Worker cannot be asked: Play is NOT opened again; the error stays so the buyer can try later', async () => {
    for (const r of ['failed', 'skipped'] as RefreshResult[]) {
      const p = phone({ refresh: r, cached: ent({ credits: 1 }) });
      await expect(playBuy('report_single', true, 1, p.d)).rejects.toMatchObject({ code: 'offline' });
      expect(p.sheets).toEqual([]);
    }
  });
  it('neither Play nor the Worker has it (the payment never happened): Google Play opens again', async () => {
    const p = phone({ worker: ent({ credits: 1 }), cached: ent({ credits: 1 }) });
    expect(await playBuy('report_single', true, 1, p.d)).toBe('bought');
    expect(p.sheets).toEqual(['report_single']);
    const q = phone({ refresh: 'cleared' }); // the Worker holds nothing for this phone
    expect(await playBuy('report_single', true, 0, q.d)).toBe('bought');
    expect(q.sheets).toEqual(['report_single']);
  });
  it('the first tap goes straight to Google Play (nothing to check yet)', async () => {
    const p = phone({ refresh: 'failed' });
    expect(await playBuy('report_single', false, 0, p.d)).toBe('bought');
    expect(p.sheets).toEqual(['report_single']);
  });
  it('a cancelled or failed Play sheet is passed on unchanged', async () => {
    const p = phone({}); p.d.buy = async () => { throw new PurchaseError('cancelled'); };
    await expect(playBuy('report_single', false, 0, p.d)).rejects.toMatchObject({ code: 'cancelled' });
  });
});

describe('the card\'s "Restore purchases" in the Play app also asks the Worker', () => {
  it('Play lists nothing, the Worker holds a report the phone did not show: 1 restored (was "0 restored")', async () => {
    expect(await playRestore(['report_single', 'family_annual'], phone({ worker: ent({ credits: 1 }), cached: null }).d)).toBe(1);
  });
  it('nothing anywhere: 0', async () => {
    expect(await playRestore(['report_single', 'family_annual'], phone({ worker: ent({ credits: 1 }), cached: ent({ credits: 1 }) }).d)).toBe(0);
    expect(await playRestore(['report_single'], phone({ refresh: 'failed' }).d)).toBe(0);
  });
  it('what Play still holds is counted as before', async () => {
    expect(await playRestore(['report_single'], phone({ playHolds: 2 }).d)).toBe(2);
  });
});

describe('holding()', () => {
  it('counts credits ever bought, and an active plan as 1', () => {
    expect(holding(null, 'report_single')).toBe(0);
    expect(holding(ent({ credits: 3, naam: 1 }), 'report_single')).toBe(3);
    expect(holding(ent({ credits: 3, naam: 1 }), 'naam_report')).toBe(1);
    expect(holding(ent({ sku: 'family_annual', exp: 2000 }), 'family_annual', 1_000_000)).toBe(1);
    expect(holding(ent({ sku: 'family_annual', exp: 999 }), 'family_annual', 1_000_000)).toBe(0);
    expect(holding(ent({ shagun: true }), 'shagun_pro')).toBe(1);
  });
});
