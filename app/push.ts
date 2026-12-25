// Web Push reminders (festivals, Ekadashi, Purnima: the user picks which). Server-sent because the Notification Triggers API never
// shipped. Active only when VAPID_PUBLIC_KEY and WORKER_URL are real (both placeholders hide the Settings toggle).
// What leaves the device when the user turns it on: the push endpoint + keys, home-city coordinates (rounded to 0.1°)
// and tz, language, region and topics. Never birth data. Turning it off deletes the subscription on the server.
import { VAPID_PUBLIC_KEY, WORKER_URL, IS_PLACEHOLDER } from './config.ts';
import { coarseCoord } from './cities.ts';

export type Topic = 'festivals' | 'ekadashi' | 'purnima';
export const TOPICS: readonly Topic[] = ['festivals', 'ekadashi', 'purnima'];
const TOPICS_KEY = 'shubhdate.reminderTopics', SENT_KEY = 'shubhdate.reminderSent';
/** What this device asked to be reminded of. Reminders turned on before Purnima existed keep the two kinds they had. */
export function chosenTopics(): Topic[] {
  const raw = localStorage.getItem(TOPICS_KEY);
  return raw == null ? ['festivals', 'ekadashi'] : TOPICS.filter(x => raw.split(',').includes(x));
}
export interface PushPlace { lat: number; lon: number; tz: string; }
export const pushAvailable = () => !IS_PLACEHOLDER(VAPID_PUBLIC_KEY) && !IS_PLACEHOLDER(WORKER_URL) && typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function b64uToBytes(s: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (s.length % 4)) % 4); const bin = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out;
}
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushAvailable()) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}
/** Must be called from a user gesture (Android 13+ and iOS require it). Returns false when permission is denied. */
export async function enableReminders(place: PushPlace, lang: string, region: string, topics: Topic[]): Promise<boolean> {
  if (!pushAvailable()) return false;
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return false;
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(VAPID_PUBLIC_KEY!) }));
  if (!await tellServer(sub, place, lang, region, topics)) { await sub.unsubscribe().catch(() => null); return false; }
  localStorage.setItem('shubhdate.reminders', '1');
  return true;
}
/** Store the subscription with its place, language and topics on the server. The device's own copy changes only after the server's. */
async function tellServer(sub: PushSubscription, place: PushPlace, lang: string, region: string, topics: Topic[]): Promise<boolean> {
  // city-level only: coordinates leave the device rounded to 0.1° (review 2026-12-12 R6; the Worker rounds again)
  const about = { tz: place.tz, lat: coarseCoord(place.lat), lon: coarseCoord(place.lon), lang, region, topics };
  const res = await fetch(`${WORKER_URL}/v1/push/subscribe`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ subscription: sub.toJSON(), ...about }) }).catch(() => null);
  if (!res?.ok) return false;
  localStorage.setItem(TOPICS_KEY, topics.join(','));
  localStorage.setItem(SENT_KEY, JSON.stringify(about));
  return true;
}
/**
 * Keep the server's copy the same as the app's: a new home city, language, tradition or choice of topics. Before
 * 25 Dec 2026 only turning reminders on told the server, so a changed city kept getting the old city's dates.
 * Does nothing when reminders are off or nothing changed; when it fails (offline) the subscription stays as it was
 * and the next change or start tries again.
 */
export async function syncReminders(place: PushPlace, lang: string, region: string, topics: Topic[] = chosenTopics()): Promise<boolean> {
  if (!remindersOn() || !pushAvailable()) return false;
  const about = { tz: place.tz, lat: coarseCoord(place.lat), lon: coarseCoord(place.lon), lang, region, topics };
  if (localStorage.getItem(SENT_KEY) === JSON.stringify(about)) return true;
  const sub = await currentSubscription().catch(() => null);
  return sub ? tellServer(sub, place, lang, region, topics) : false;
}
/** Ask the server to send this device a notification now, by the same road a real reminder takes. */
export async function sendTestReminder(): Promise<boolean> {
  const sub = await currentSubscription().catch(() => null);
  if (!sub) return false;
  const res = await fetch(`${WORKER_URL}/v1/push/test`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => null);
  return !!res?.ok;
}
export async function disableReminders(): Promise<void> {
  localStorage.removeItem('shubhdate.reminders'); localStorage.removeItem(SENT_KEY);
  const sub = await currentSubscription().catch(() => null);
  if (!sub) return;
  await fetch(`${WORKER_URL}/v1/push/subscribe`, { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => null);
  await sub.unsubscribe().catch(() => null);
}
export const remindersOn = () => localStorage.getItem('shubhdate.reminders') === '1';
