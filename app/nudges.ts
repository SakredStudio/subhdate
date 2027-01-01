// ShubhDate: the one rating card, copied from Chanda / Bonrapi (product polish 2026-11-26).
//   Inside the Play-installed app only, after real use: opened on 3 different days, at least one muhurta search
//   finished, and the first of those days at least 7 days ago. One plain card with a "Rate on Google Play" link.
//   Never a "do you like it?" question first, never a reward for rating (Play policy).
//   "Later" hides it for 30 days; tapping the link hides it for good.
// Everything stays in this device's localStorage; nothing is sent anywhere. Pure functions; dates are injectable.

export const RATE_MIN_DAYS_OPENED = 3;
export const RATE_MIN_DAYS = 7;
export const RATE_SNOOZE_DAYS = 30;
const MAX_DAYS_KEPT = 10;
const DAY_MS = 24 * 3600 * 1000;

export interface NudgeState {
  /** Local calendar dates (YYYY-MM-DD) the app was opened on, oldest first, at most MAX_DAYS_KEPT kept. */
  days?: string[];
  /** The first local date the app was opened on (kept even when `days` is trimmed). */
  firstDay?: string;
  /** True once a muhurta search finished. */
  searched?: boolean;
  rate?: 'done';
  rateSnoozedAt?: string;
}

const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Whole days between two YYYY-MM-DD dates (b - a), or null. */
function dayDiff(a: string, b: string): number | null {
  const ta = Date.parse(a + 'T00:00:00Z'); const tb = Date.parse(b + 'T00:00:00Z');
  if (Number.isNaN(ta) || Number.isNaN(tb)) return null;
  return Math.round((tb - ta) / DAY_MS);
}

/** Notes that the app was opened on `localDay`. Same day twice counts once. */
export function recordOpen(state: NudgeState, localDay: string): NudgeState {
  if (!isDay(localDay)) return state;
  const days = (Array.isArray(state.days) ? state.days.filter(isDay) : []);
  const firstDay = [localDay, ...days, ...(isDay(state.firstDay) ? [state.firstDay] : [])].sort()[0];
  if (days.includes(localDay)) return { ...state, days, firstDay };
  const next = [...days, localDay].sort().slice(-MAX_DAYS_KEPT);
  return { ...state, days: next, firstDay };
}

export function recordSearch(state: NudgeState): NudgeState {
  return state.searched ? state : { ...state, searched: true };
}

export function rateNudgeDue(state: NudgeState, today: string, now: Date = new Date(), { inPlayApp = false } = {}): boolean {
  if (!inPlayApp || !state) return false;
  if (state.rate === 'done') return false;
  if (state.rateSnoozedAt) {
    const t = Date.parse(state.rateSnoozedAt);
    if (!Number.isNaN(t) && (now.getTime() - t) / DAY_MS < RATE_SNOOZE_DAYS) return false;
  }
  if (!state.searched) return false;
  const days = Array.isArray(state.days) ? new Set(state.days.filter(isDay)) : new Set<string>();
  if (days.size < RATE_MIN_DAYS_OPENED) return false;
  const first = isDay(state.firstDay) ? state.firstDay : [...days].sort()[0];
  const used = first ? dayDiff(first, today) : null;
  return used !== null && used >= RATE_MIN_DAYS;
}

/** The install banner on Today. Its words are about an iPhone ("Install ShubhDate on your iPhone ..."), and its
 *  button opens the iPhone steps, so it shows on an iPhone or iPad only, in a browser tab, until it is closed.
 *  Android phones and computers have the shared install note and the button in the top bar. */
export function iosBannerDue(o: { ios: boolean; standalone: boolean; dismissed: boolean }): boolean {
  return o.ios && !o.standalone && !o.dismissed;
}

const KEY = 'shubhdate.nudges';
export function loadNudges(storage: Pick<Storage, 'getItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null): NudgeState {
  try { const s = JSON.parse(storage?.getItem(KEY) || 'null'); return s && typeof s === 'object' ? s : {}; } catch { return {}; }
}
export function saveNudges(state: NudgeState, storage: Pick<Storage, 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null): void {
  try { storage?.setItem(KEY, JSON.stringify(state)); } catch { /* storage blocked */ }
}
