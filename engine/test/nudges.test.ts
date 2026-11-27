// The Play-only rating card (app/nudges.ts): when it shows, and that "Later" and "Rate" work.
import { describe, it, expect } from 'vitest';
import { recordOpen, recordSearch, rateNudgeDue, loadNudges, saveNudges, RATE_SNOOZE_DAYS, type NudgeState } from '../../app/nudges.ts';

const now = new Date('2026-11-26T12:00:00Z');
const today = '2026-11-26';
const used: NudgeState = { days: ['2026-11-10', '2026-11-15', '2026-11-26'], firstDay: '2026-11-10', searched: true };
const play = { inPlayApp: true };

describe('rating card', () => {
  it('never shows outside the Play app', () => {
    expect(rateNudgeDue(used, today, now)).toBe(false);
    expect(rateNudgeDue(used, today, now, { inPlayApp: false })).toBe(false);
  });
  it('shows after 3 open days, a finished search, and 7+ days since the first open', () => {
    expect(rateNudgeDue(used, today, now, play)).toBe(true);
  });
  it('needs a finished search', () => {
    expect(rateNudgeDue({ ...used, searched: false }, today, now, play)).toBe(false);
  });
  it('needs 3 different days and 7 days of use', () => {
    expect(rateNudgeDue({ ...used, days: ['2026-11-10', '2026-11-26'] }, today, now, play)).toBe(false);
    const fresh = { days: ['2026-11-22', '2026-11-24', '2026-11-26'], firstDay: '2026-11-22', searched: true };
    expect(rateNudgeDue(fresh, today, now, play)).toBe(false);
  });
  it('"Later" waits 30 days, "Rate" ends it', () => {
    const recent = new Date(now.getTime() - (RATE_SNOOZE_DAYS - 1) * 86400000).toISOString();
    const old = new Date(now.getTime() - (RATE_SNOOZE_DAYS + 1) * 86400000).toISOString();
    expect(rateNudgeDue({ ...used, rateSnoozedAt: recent }, today, now, play)).toBe(false);
    expect(rateNudgeDue({ ...used, rateSnoozedAt: old }, today, now, play)).toBe(true);
    expect(rateNudgeDue({ ...used, rate: 'done' }, today, now, play)).toBe(false);
  });
});

describe('open days', () => {
  it('counts the same day once and keeps the first day', () => {
    let s: NudgeState = {};
    s = recordOpen(s, '2026-11-10');
    s = recordOpen(s, '2026-11-10');
    s = recordOpen(s, '2026-11-12');
    expect(s.days).toEqual(['2026-11-10', '2026-11-12']);
    expect(s.firstDay).toBe('2026-11-10');
  });
  it('keeps at most 10 days but remembers the first', () => {
    let s: NudgeState = {};
    for (let d = 1; d <= 15; d++) s = recordOpen(s, `2026-11-${String(d).padStart(2, '0')}`);
    expect(s.days!.length).toBe(10);
    expect(s.firstDay).toBe('2026-11-01');
  });
  it('ignores bad dates; a search is recorded once', () => {
    expect(recordOpen({}, 'nope')).toEqual({});
    const s = recordSearch({});
    expect(s.searched).toBe(true);
    expect(recordSearch(s)).toBe(s);
  });
  it('loads and saves through storage, and survives junk', () => {
    const mem: Record<string, string> = {};
    const store = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; } };
    saveNudges(used, store);
    expect(loadNudges(store)).toEqual(used);
    mem['shubhdate.nudges'] = '{bad';
    expect(loadNudges(store)).toEqual({});
  });
});
