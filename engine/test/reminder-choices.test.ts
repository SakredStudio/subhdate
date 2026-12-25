// Settings: which reminders to get, and the server's copy of the city kept the same as the app's (25 Dec 2026).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import UI from '../../i18n/ui.json' with { type: 'json' };
const TORONTO = { lat: 43.6532, lon: -79.3832, tz: 'America/Toronto' }, DELHI = { lat: 28.6139, lon: 77.209, tz: 'Asia/Kolkata' };
let store: Map<string, string>, calls: { url: string; body: any }[], ok: boolean, unsubscribed: number;
let P: typeof import('../../app/push.ts');
beforeEach(async () => {
  store = new Map(); calls = []; ok = true; unsubscribed = 0;
  const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'p', auth: 'a' } }), unsubscribe: async () => { unsubscribed++; return true; } };
  const N = { requestPermission: async () => 'granted' };
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } });
  vi.stubGlobal('Notification', N); vi.stubGlobal('window', { PushManager: 1, Notification: N });
  vi.stubGlobal('navigator', { serviceWorker: { ready: Promise.resolve({ pushManager: { getSubscription: async () => sub } }) } });
  vi.stubGlobal('fetch', async (url: string, o: any) => { calls.push({ url, body: JSON.parse(o.body) }); return { ok }; });
  P = await import('../../app/push.ts');
});
afterEach(() => vi.unstubAllGlobals());

describe('reminder choices', () => {
  it('reminders turned on before Purnima existed keep festivals and Ekadashi', () => {
    expect(P.chosenTopics()).toEqual(['festivals', 'ekadashi']);
  });
  it('the choice goes to the server and is kept on the device', async () => {
    expect(await P.enableReminders(TORONTO, 'en', 'west', ['purnima'])).toBe(true);
    expect(calls[0].body.topics).toEqual(['purnima']);
    expect(P.chosenTopics()).toEqual(['purnima']);
  });
  it('a new city reaches the server once; nothing is sent when nothing changed or reminders are off', async () => {
    expect(await P.syncReminders(TORONTO, 'en', 'west')).toBe(false);
    await P.enableReminders(TORONTO, 'en', 'west', ['purnima']); calls = [];
    await P.syncReminders(TORONTO, 'en', 'west'); expect(calls).toHaveLength(0);
    await P.syncReminders(DELHI, 'en', 'west'); await P.syncReminders(DELHI, 'en', 'west');
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toMatchObject({ tz: 'Asia/Kolkata', lat: 28.6, lon: 77.2, topics: ['purnima'] });
  });
  it('a failed change keeps the old choice and the subscription, and the next try sends it', async () => {
    await P.enableReminders(TORONTO, 'en', 'west', ['festivals', 'purnima']); ok = false;
    expect(await P.syncReminders(DELHI, 'en', 'west', ['purnima'])).toBe(false);
    expect(P.chosenTopics()).toEqual(['festivals', 'purnima']); expect(unsubscribed).toBe(0); expect(P.remindersOn()).toBe(true);
    ok = true; expect(await P.syncReminders(DELHI, 'en', 'west')).toBe(true);
  });
  it('the test button asks for this device only, and says when it failed', async () => {
    expect(await P.sendTestReminder()).toBe(true);
    expect(calls[0].url).toMatch(/\/v1\/push\/test$/); expect(calls[0].body).toEqual({ endpoint: 'https://fcm.googleapis.com/fcm/send/x' });
    ok = false; expect(await P.sendTestReminder()).toBe(false);
  });
  it('the new words are in en, hi, gu and hinglish with the same placeholders', () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const k of ['fest.span', 'fest.alsoSunrise', 'fest.purnimaNote', 'settings.topic.festivals', 'settings.topic.ekadashi', 'settings.topic.purnima', 'settings.testReminder', 'settings.testSent', 'settings.reminderFailed'])
      for (const l of ['hi', 'gu', 'hinglish']) { const U = UI as any; expect(U[l][k], `${l} ${k}`).toBeTruthy(); expect(ph(U[l][k])).toEqual(ph(U.en[k])); }
  });
});
