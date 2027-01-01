// ShubhDate app shell: hash router, settings, screens. Vanilla ES modules; engine runs in a Web Worker.
import UI from '../i18n/ui.json' with { type: 'json' };
import { nearest, moreBlock, wireMore } from './festival-list.ts';
import { calendarHtml, wireCalendar, viewSwitch, firstPick, type CalMonth, type CalText } from './festival-calendar.ts';
import { parseMonth } from '../engine/month.ts';
import { CITIES, searchCities, cityAtPosition, snapToListedCity, normTz, type City } from './cities.ts';
import { call, dayCached, abandonPending } from './engine-client.ts';
import { db, type SavedItem } from './db.ts';
import { skyWheel } from './sky-wheel.ts';
import { sunCurve, hoursMinutes } from './sun-curve.ts';
import { aboutHtml, privacyHtml } from './screens/about.ts';
import { WAITLIST_URL, IS_PLACEHOLDER } from './config.ts';
import { renderReport } from './screens/report.ts';
import { closeReport } from './screens/report-shell.ts';
import { webOffer, startWebCheckout, claimWebPurchase, restoreWebPurchase, takePaidSession, pendingPaidSession, forgetPaidSession, isFinalClaimError, dropsPaidSession, paidSessionLeftAt, checkPendingBeforeCheckout, type WebShop } from './webpay.ts';
import { renderNaam, openSavedNaam } from './screens/naam.ts';
import { renderMilan, openSavedMilan } from './screens/milan.ts';
import { renderShagun } from './screens/shagun.ts';
import { humanSource, fmtIsoDate, fmtIsoMonth } from './format.ts';
import { isEntitled, isReportUnlocked as reportUnlockedFor, reportAccess, creditsRemaining, useStore, consumeReport, listMyReports, type MyReport, type ReportAccess } from './entitlement.ts';
import { refreshIfStale, restorePurchases, restoreSilently, playBillingState, isAndroidWebView, markBought, forgetDevice, openManageSubscriptions, PurchaseError } from './billing.ts';
import { playAppDetector, chromeTabWithApp, TWA_FLAG, type PlayAppState } from './play-detect.ts';
import { searchMatchesSettings, searchedPlace, deepMonthSearch, returnsToResults, muhurtaFormStart, type MuhurtaDraft } from './muhurta-search.ts';
import { loadEntitlement } from './entitlement.ts';
import { rollToday } from './today-clock.ts';
import { firstRunTarget, firstRunGo } from './first-run.ts';
import { pushAvailable, enableReminders, disableReminders, remindersOn, syncReminders, sendTestReminder, chosenTopics, TOPICS, type Topic } from './push.ts';
import { loadNudges, saveNudges, recordOpen, recordSearch, rateNudgeDue, iosBannerDue } from './nudges.ts';
import './report.css';
const ENGINE_VERSION = '0.1.0';
const BASE = import.meta.env.BASE_URL;

type Lang = 'en' | 'hi' | 'hinglish' | 'gu' | 'mr' | 'ta' | 'te' | 'bn' | 'kn';
interface Birth { date: string; time: string | null; unk?: boolean; city: City; }
interface Settings { lang: Lang; region: 'north' | 'west' | 'south' | 'east' | 'diaspora'; monthSystem: 'amanta' | 'purnimanta'; sunrise: 'limb' | 'center'; abhijitWed: boolean; city: City; birth: Birth | null; sankalpaScript: 'deva' | 'iast'; onboarded: boolean; theme: 'paper' | 'night'; }

const DEFAULT_CITY = CITIES[0];
function loadSettings(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem('shubhdate.settings') || 'null');
    if (s && s.city) {
      // 'Asia/Calcutta' (the zone's old name, still reported by some phones) must read as India everywhere below.
      // A home city saved from a GPS fix before 13 Dec 2026 gets its listed city's coordinates (review R6), saved at once
      // so the position is not kept on the device either.
      const gps = s.city;
      s.city = snapToListedCity({ ...s.city, tz: normTz(s.city.tz) });
      if (s.birth?.city) s.birth = { ...s.birth, city: { ...s.birth.city, tz: normTz(s.birth.city.tz) } };
      const out = { ...defaults(), ...s };
      if (s.city.lat !== gps.lat || s.city.lon !== gps.lon) localStorage.setItem('shubhdate.settings', JSON.stringify(out));
      return out;
    }
  } catch { /* ignore */ }
  return defaults();
}
function defaults(): Settings {
  const tz = normTz(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const guess = CITIES.find(c => c.tz === tz) ?? DEFAULT_CITY;
  // A first visit from a language page (e.g. /hi/kundli-milan/ links to ?lang=hi#/milan) starts in that language.
  const asked = new URLSearchParams(location.search).get('lang');
  const lang = asked === 'hi' || asked === 'gu' ? asked : (navigator.language || 'en').startsWith('hi') ? 'hi' : (navigator.language || '').startsWith('gu') ? 'gu' : 'en';
  return { lang: lang as Lang, region: tz === 'Asia/Kolkata' ? 'north' : 'diaspora', monthSystem: tz === 'Asia/Kolkata' ? 'purnimanta' : 'purnimanta', sunrise: 'limb', abhijitWed: false, city: guess, birth: null, sankalpaScript: 'deva', onboarded: false, theme: 'paper' };
}
let S = loadSettings();
function saveSettings() { localStorage.setItem('shubhdate.settings', JSON.stringify(S)); void keepReminders(); }
/** The reminder server works from its own copy of the city, language and tradition: keep it the same as the app's. */
const keepReminders = (topics?: Topic[]) => syncReminders({ lat: S.city.lat, lon: S.city.lon, tz: S.city.tz }, S.lang, S.region, topics).catch(() => false);
function applyTheme() {
  const night = S.theme === 'night';
  if (night) document.documentElement.dataset.theme = 'dark'; else delete document.documentElement.dataset.theme;
  const meta = document.getElementById('theme-color') as HTMLMetaElement | null; if (meta) meta.content = night ? '#0B1020' : '#F7F0E3';
}
applyTheme();

const U = UI as any;
export function t(key: string, params?: Record<string, string | number>): string {
  let s = U[S.lang]?.[key] ?? U.en[key] ?? key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.replace(`{${k}}`, String(v));
  return s;
}
const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const tz = () => S.city.tz;
const fmtTime = (iso: string | null | undefined, zone = tz()) => iso ? new Intl.DateTimeFormat(S.lang === 'en' ? 'en-GB' : 'en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: zone }).format(new Date(iso)) : '—';
const fmtTimeD = (iso: string | null | undefined, ref: string, zone = tz()) => { if (!iso) return '—'; const d = new Date(iso); const day = new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(d); const diff = Math.round((Date.parse(day) - Date.parse(ref)) / 86400000); return fmtTime(iso, zone) + (diff > 0 ? ' (+' + diff + ')' : diff < 0 ? ' (' + diff + ')' : ''); };
const fmtMoment = (iso: string) => `${fmtDate(new Intl.DateTimeFormat('en-CA', { timeZone: tz() }).format(new Date(iso)))}, ${fmtTime(iso)}`;
const fmtDate = (iso: string) => fmtIsoDate(iso, S.lang); // a calendar day: printed in UTC, never the phone's zone (format.ts)
const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: tz() }).format(new Date());
const addIso = (iso: string, days: number) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10); };
const place = () => ({ name: S.city.name, lat: S.city.lat, lon: S.city.lon, tz: S.city.tz });
const engineOpts = () => ({ sunrise: S.sunrise, region: S.region, monthSystem: S.monthSystem });
const birthReq = () => S.birth ? { date: S.birth.date, time: S.birth.time || null, place: { name: S.birth.city.name, lat: S.birth.city.lat, lon: S.birth.city.lon, tz: S.birth.city.tz } } : null;

const view = document.getElementById('view')!;
function toast(msg: string) { const el = document.createElement('div'); el.className = 'toast'; el.textContent = msg; document.body.appendChild(el); setTimeout(() => el.remove(), 1800); }
function sheet(html: string, onMount?: (root: HTMLElement) => void) {
  const root = document.getElementById('sheet-root')!;
  root.innerHTML = `<div class="sheet-scrim" data-close></div><div class="sheet" role="dialog"><div class="handle"></div>${html}</div>`;
  root.querySelector('[data-close]')!.addEventListener('click', closeSheet);
  onMount?.(root.querySelector('.sheet') as HTMLElement);
}
function closeSheet() { document.getElementById('sheet-root')!.innerHTML = ''; }
const isIos = () => typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/i.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const isStandalone = () => typeof window !== 'undefined' && (!!(navigator as any).standalone || !!window.matchMedia?.('(display-mode: standalone)').matches);
const IOS_DISMISS_KEY = 'shubhdate.iosDismissed';
const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.sakredstudio.shubhdate';
// Sakred Graha (graha.sakredstudio.ca) sells personalised PDF reports through Stripe. Google Play does not let an
// app installed from Play send people to a payment outside Play Billing, so this card shows on the website and the
// home-screen web app only, never inside the Play app. (Soul, 2026-11-12: the two products advertise each other.)
const GRAHA_URL = 'https://graha.sakredstudio.ca/';
// Inside the Play app or not (play-detect.ts, review B2): only the app's own referrer or its "?src=twa" start URL,
// kept in localStorage; an Android WebView; otherwise Play Billing, where a bridge that did not answer in time is
// "unknown" (never cached). Selling and the Graha card treat "unknown" as the Play app.
const local = (() => { try { return localStorage; } catch { return null; } })();
const playAppState: () => Promise<PlayAppState> = playAppDetector(() => ({ referrer: document.referrer, search: location.search, ua: navigator.userAgent, local, isWebView: isAndroidWebView, billing: playBillingState }));
async function isPlayApp(): Promise<boolean> { return (await playAppState().catch(() => 'unknown' as const)) !== 'no'; }
void playAppState().catch(() => null); // keeps the start marker at once, before any screen asks
const grahaCard = (medium: string, cls: string) => `<a class="${cls} graha-promo" href="${GRAHA_URL}?utm_source=shubhdate&amp;utm_medium=${medium}" target="_blank" rel="noopener">
  <img src="${BASE}report-lotus.webp" width="72" height="72" alt="">
  <span class="graha-txt"><span class="label">${esc(t('graha.label'))}</span><b>${esc(t('graha.title'))}</b><span class="small muted">${esc(t('graha.body'))}</span><span class="graha-cta">${esc(t('graha.cta'))} ›</span></span></a>`;
// The demand test "Ask your chart" (28 Dec 2026): one line under the Graha card on Today. The page is in English only, so
// the line shows in English only. It sits in the Graha slot, so it is never inside the Play app (that site sells by Stripe).
const ASK_CHART_URL = `${GRAHA_URL}ask-your-chart`;
const askChartLine = () => S.lang === 'en' ? `<p class="ask-chart small muted">An idea we are testing: would you ask your chart one question? <a href="${ASK_CHART_URL}" target="_blank" rel="noopener">Tell us which one</a></p>` : '';
// One plain rating card on Today, Play-installed app only, after real use (see nudges.ts). Local counters only.
const localDay = () => new Intl.DateTimeFormat('en-CA').format(new Date());
saveNudges(recordOpen(loadNudges(), localDay()));
async function mountRateCard(host: Element | null) {
  if (!host || (await playAppState().catch(() => 'unknown')) !== 'yes' || !host.isConnected) return;
  if (!rateNudgeDue(loadNudges(), localDay(), new Date(), { inPlayApp: true })) return;
  host.innerHTML = `<div class="card rate-card" role="note"><b>${esc(t('rate.title'))}</b><p class="small muted">${esc(t('rate.body'))}</p>
    <div class="row" style="border:0;gap:8px;justify-content:flex-start"><a class="btn btn-gold btn-small" id="rate-now" href="${PLAY_URL}" target="_blank" rel="noopener">${esc(t('rate.cta'))}</a><button class="btn btn-outline btn-small" id="rate-later" type="button">${esc(t('rate.later'))}</button></div></div>`;
  host.querySelector('#rate-now')!.addEventListener('click', () => { saveNudges({ ...loadNudges(), rate: 'done' }); setTimeout(() => { host.innerHTML = ''; }, 0); });
  host.querySelector('#rate-later')!.addEventListener('click', () => { saveNudges({ ...loadNudges(), rateSnoozedAt: new Date().toISOString() }); host.innerHTML = ''; });
}
/** Fills a placeholder with the Graha card unless this is the Play app. The slot stays empty until that is known. */
async function mountGrahaPromo(host: Element | null, medium: string, cls = 'card') {
  if (!host || await isPlayApp()) return;
  if (host.isConnected) host.innerHTML = grahaCard(medium, cls) + (medium === 'today' ? askChartLine() : '');
}
const QR_ROWS = [533480831,273556289,391678301,391983709,390935389,274718017,534074751,166144,502993348,309836584,470277195,145716874,443796593,309775922,467674585,170037044,451090044,376913812,424697685,194409486,33246185,488327936,458826623,52103745,301175389,494943837,331111261,153055297,458999935];
function qrSvg() {
  let d = '';
  for (let r = 0; r < 29; r++) for (let c = 0; c < 29; c++) if ((QR_ROWS[r] >> c) & 1) d += `M${c},${r}h1v1h-1z`;
  return `<svg class="qr-svg" viewBox="-1 -1 31 31" aria-label="QR code for shubhdate.sakredstudio.ca"><path fill="#251C30" d="${d}"/></svg>`;
}
let deferredInstall: any = null;
window.addEventListener('beforeinstallprompt', (e: any) => { e.preventDefault(); deferredInstall = e; syncInstallBtn(); });
window.addEventListener('appinstalled', () => { deferredInstall = null; syncInstallBtn(); });
function syncInstallBtn() {
  const btn = document.getElementById('top-install') as HTMLButtonElement | null;
  if (btn) btn.hidden = isStandalone();
}
function showIosInstallSheet() {
  const shareSvg = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m8 7 4-4 4 4"/><path d="M5 11v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8"/></svg>`;
  const addSvg = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8"/><path d="M8 12h8"/></svg>`;
  sheet(`<h3>${esc(t('ios.title'))}</h3><p class="small muted">${esc(t('ios.sub'))}</p>
    <div class="ios-step"><span class="ios-ico">${shareSvg}</span><div><b>1.</b> ${esc(t('ios.step1'))}</div></div>
    <div class="ios-step"><span class="ios-ico">${addSvg}</span><div><b>2.</b> ${esc(t('ios.step2'))}</div></div>
    <p class="small muted mt">${esc(t('ios.hint'))}</p>
    <button class="btn btn-gold mt" id="ios-ok" type="button">${esc(t('common.ok'))}</button>`, root => {
    root.querySelector('#ios-ok')!.addEventListener('click', closeSheet);
  });
}
function showUniversalInstallSheet() {
  const dlSvg = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>`;
  sheet(`<h3>📲 ${esc(t('common.install'))}</h3><p class="small muted">${esc(t('ios.sub'))}</p>
    <div class="ios-step"><span class="ios-ico">${dlSvg}</span><div><b>Desktop Chrome / Edge:</b> Click the <b>⬇ Install</b> button on the right side of your browser's address bar (next to ★).</div></div>
    <div class="qr-wrap">${qrSvg()}<div><div class="label">iPhone &amp; Android</div><p class="small" style="margin:4px 0 0">Scan with your phone's camera to open <b>shubhdate.sakredstudio.ca</b> &amp; install directly to your Home Screen.</p></div></div>
    <div class="store-row">
      <a class="btn btn-gold btn-small" href="${PLAY_URL}" target="_blank" rel="noopener">▶ Google Play (Android)</a>
      <button class="btn btn-outline btn-small" id="u-ios" type="button">🍎 iPhone / iPad Guide</button>
    </div>
    <button class="btn btn-outline mt" id="u-ok" type="button">${esc(t('common.close'))}</button>`, root => {
    root.querySelector('#u-ios')!.addEventListener('click', showIosInstallSheet);
    root.querySelector('#u-ok')!.addEventListener('click', closeSheet);
  });
}
async function triggerInstall() {
  if (deferredInstall) {
    try { deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; syncInstallBtn(); return; } catch { /* fallback */ }
  }
  if (isIos()) return showIosInstallSheet();
  showUniversalInstallSheet();
}
function scoreRing(score: number) { const r = 24, c = 2 * Math.PI * r; return `<svg class="score" viewBox="0 0 56 56"><circle class="track" cx="28" cy="28" r="${r}" fill="none" stroke-width="3"/><circle class="fill" cx="28" cy="28" r="${r}" fill="none" stroke-width="3" stroke-dasharray="${(score / 100 * c).toFixed(1)} ${c.toFixed(1)}"/><text x="28" y="33" text-anchor="middle">${score}</text></svg>`; }
// Hero art: in a browser tab (the website) it is the astrolabe line art, which turns; in the installed app it is the main sun-and-moon logo.
const heroArt = `<picture><source media="(display-mode: browser)" srcset="${BASE}hero-web.webp" type="image/webp"><source media="(display-mode: browser)" srcset="${BASE}hero-web.png"><source srcset="${BASE}hero.webp" type="image/webp"><img class="hero-art" src="${BASE}hero.png" width="180" height="180" alt="" aria-hidden="true"></picture>`;
const mandala = `<svg class="mandala" viewBox="0 0 120 120" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1"><circle cx="60" cy="60" r="56" opacity=".5"/><circle cx="60" cy="60" r="46" opacity=".6"/><circle cx="60" cy="60" r="34" opacity=".5"/><circle cx="60" cy="60" r="22" opacity=".6"/><circle cx="60" cy="60" r="10" opacity=".5"/>${Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6; return `<line x1="${60 + 22 * Math.cos(a)}" y1="${60 + 22 * Math.sin(a)}" x2="${60 + 56 * Math.cos(a)}" y2="${60 + 56 * Math.sin(a)}" opacity=".5"/><circle cx="${60 + 56 * Math.cos(a)}" cy="${60 + 56 * Math.sin(a)}" r="2" fill="currentColor" stroke="none"/>`; }).join('')}${Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4 + Math.PI / 8; const x = 60 + 28 * Math.cos(a), y = 60 + 28 * Math.sin(a); return `<path d="M${x} ${y - 7} L${x + 5} ${y} L${x} ${y + 7} L${x - 5} ${y} Z" opacity=".7"/>`; }).join('')}</g><circle cx="60" cy="60" r="3.5" fill="currentColor" opacity=".8"/></svg>`;

// ---------- City picker ----------
function cityPicker(onPick: (c: City) => void) {
  sheet(`<h3>${t('city.search')}</h3><p class="small muted">${t('city.hint')}</p><div class="field"><input id="city-q" type="search" autocomplete="off" placeholder="${t('city.search')}"></div><button class="btn btn-outline btn-small" id="city-locate">📍 ${t('settings.locate')}</button><div id="city-list" class="mt"></div>`, root => {
    const q = root.querySelector('#city-q') as HTMLInputElement; const list = root.querySelector('#city-list')!;
    const pick = (c: City | undefined) => { if (!c) return; q.blur(); onPick(c); closeSheet(); };
    const render = () => {
      const matches = searchCities(q.value);
      list.innerHTML = matches.map((c, i) => `<div class="list-item" data-i="${i}"><div class="body"><div class="title">${esc(c.name)}</div><div class="sub">${esc(c.region)} · ${esc(c.tz)}</div></div><span class="chev">›</span></div>`).join('');
      list.querySelectorAll('.list-item').forEach(el => {
        el.addEventListener('mousedown', e => e.preventDefault());
        el.addEventListener('click', () => pick(matches[Number((el as HTMLElement).dataset.i)]));
      });
    };
    q.addEventListener('input', render);
    q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); pick(searchCities(q.value)[0]); } });
    render(); q.focus();
    root.querySelector('#city-locate')!.addEventListener('click', () => {
      if (!navigator.geolocation) return toast('No geolocation');
      // the nearest listed city with its own coordinates: the phone's position is not kept or sent (privacy.html)
      navigator.geolocation.getCurrentPosition(pos => { pick(cityAtPosition(pos.coords.latitude, pos.coords.longitude, Intl.DateTimeFormat().resolvedOptions().timeZone)); }, () => toast('Location unavailable'));
    });
  });
}
function setCity(c: City) { S.city = { ...c, tz: normTz(c.tz) }; if (S.city.tz !== 'Asia/Kolkata' && S.region !== 'diaspora') { /* keep tradition, place changes */ } saveSettings(); dropStaleResults(); syncToday(); updateChrome(); route(); }

// ---------- Today ----------
let todayDate = todayIso();
// What "today" was when we last looked. A phone left open overnight must not keep showing yesterday (today-clock.ts).
let todayWas = todayDate;
/** Move the Today screen to the new calendar day, unless the user paged to another date. true = draw it again. */
function syncToday(): boolean {
  const r = rollToday({ shown: todayDate, today: todayWas }, todayIso());
  todayDate = r.shown; todayWas = r.today;
  return r.changed;
}
/** Re-mark which choghadiya and hora are running right now, without redrawing the screen. */
function refreshNowMarkers() {
  const now = Date.now();
  view.querySelectorAll<HTMLElement>('.chog[data-s]').forEach(el => {
    const on = now >= Number(el.dataset.s) && now < Number(el.dataset.e);
    el.classList.toggle('now', on);
    const tag = el.querySelector('.now-tag'); if (tag) tag.textContent = on ? ` · ${t('today.now')}` : '';
  });
}
/** Runs each minute and whenever the app comes back to the foreground. */
function onClockTick() {
  if (document.visibilityState !== 'visible' || !S.onboarded) return;
  const onToday = (document.body.dataset.route || 'today') === 'today';
  if (syncToday()) { if (onToday) renderToday(); updateDesktopRails(true); return; }
  if (onToday) refreshNowMarkers();
  updateDesktopRails(true, true);
}
let festCache: { key: string; list: any[] } | null = null;
// Saved festival lists are keyed on this: raise it whenever engine/festivals.ts or data/festivals.json changes results
// (f2 = 2026-12-06, a tithi after a same-day new moon belongs to the next month; f3 = 2026-12-24, the festival and Ekadashi day rules;
// f4 = 2026-12-25, Purnima added; f5 = 2026-12-30, Raksha Bandhan, Janmashtami, Ganesh Chaturthi, Navratri and Dussehra added).
const FEST_CACHE_V = 'f6';
async function festivalsFor(from: string, to: string) {
  const key = `${from}|${to}|${S.city.lat}|${S.city.lon}|${S.region}|${S.lang}`;
  if (festCache?.key === key) return festCache.list;
  // Kept between visits too (IndexedDB, like the day payloads), so a slow phone does not redo it on every open.
  const stored = await db.cacheGet<any[]>(`fest|${key}|${S.sunrise}|${FEST_CACHE_V}`);
  if (stored) { festCache = { key, list: stored }; return stored; }
  const list = await call('festivals', { from, to, place: place(), opts: { region: S.region }, lang: S.lang });
  festCache = { key, list }; void db.cacheSet(`fest|${key}|${S.sunrise}|${FEST_CACHE_V}`, list); return list;
}
async function renderToday() {
  const seq = navSeq;
  const date = todayDate;
  view.innerHTML = `<div class="hero">${heroArt}<h1>${esc(fmtDate(date))}</h1><p class="muted small">${esc(S.city.name)}</p></div><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>`;
  let d: any;
  try { d = await dayCached(date, place(), engineOpts(), S.lang, birthReq()); } catch (e: any) { if (isStale(seq)) return; view.innerHTML = `<div class="card">Error: ${esc(e.message)}</div>`; return; }
  if (isStale(seq)) return;
  const now = Date.now();
  const inWin = (w: any) => w && now >= new Date(w.start).getTime() && now < new Date(w.end).getTime();
  const span = (list: any[], labelKey: string) => list.map((x, i) => `${i ? `<span class="dim">${t('today.then')}</span> ` : ''}<b>${esc(x.label)}</b> <span class="muted">${t('today.till')} ${fmtTimeD(x.end, date)}${x.kshaya ? ' ·' + ' kshaya' : ''}</span>`).join('<br>');
  const masa = S.monthSystem === 'amanta' ? d.masa.amanta : d.masa.purnimanta;
  const other = S.monthSystem === 'amanta' ? d.masa.purnimanta : d.masa.amanta;
  const span0 = (w: any) => `data-s="${Date.parse(w.start)}" data-e="${Date.parse(w.end)}"`; // read by refreshNowMarkers each minute
  const chog = (list: any[]) => `<div class="strip">${list.map(c => `<div class="chog ${c.quality} ${inWin(c) ? 'now' : ''}" ${span0(c)}><div class="n">${esc(c.label)}<span class="now-tag">${inWin(c) ? ` · ${t('today.now')}` : ''}</span></div><div class="t">${fmtTime(c.start)}–${fmtTime(c.end)}</div></div>`).join('')}</div>`;
  const win = (w: any) => w ? `${fmtTime(w.start)}–${fmtTime(w.end)}` : '—';
  const flagsHtml = d.flags.filter((f: any) => f.id !== 'rahu_kaal' && f.id !== 'yamaganda' && f.id !== 'gulika' && f.id !== 'durmuhurta' && f.id !== 'varjyam' && f.id !== 'amrit_kaal' && f.id !== 'abhijit' && f.id !== 'brahma_muhurta' && f.id !== 'pradosha').map((f: any) => `<div class="row"><span class="k"><span class="pill ${f.kind === 'auspicious' ? 'good' : f.kind === 'inauspicious' ? 'avoid' : 'info'}">${esc(f.id.replace(/_/g, ' '))}</span></span><span class="v small">${esc(f.text)}${f.window ? `<br><span class="muted">${fmtTimeD(f.window.start, date)}–${fmtTimeD(f.window.end, date)}</span>` : ''}</span></div>`).join('') || `<p class="muted small">—</p>`;
  const isDiaspora = S.city.tz !== 'Asia/Kolkata';
  const sank = d.sankalpa;
  const bala = d.personal ? `<div class="card"><div class="label">${t('today.yourBala')}</div>${d.personal.atSunrise.map((a: any, i: number) => `<div class="row"><span class="k">${esc(d.personal.candidates[i].nakshatra)} · ${esc(d.personal.candidates[i].rashi)}</span><span class="v"><span class="pill ${a.tara.good ? 'good' : 'avoid'}">${t('today.tara')} ${a.tara.tara} ${esc(a.tara.name)}</span><span class="pill ${a.chandra.quality === 'good' ? 'good' : a.chandra.quality === 'avoid' ? 'avoid' : 'info'}">${t('today.chandra')} ${a.chandra.house} · ${t('today.' + (a.chandra.quality === 'weak' ? 'weak' : a.chandra.quality === 'good' ? 'good' : 'bad'))}${a.chandra.chandrashtama ? ' · Chandrashtama' : ''}</span></span></div>`).join('')}${d.personal.ambiguous ? `<p class="small muted">${esc(U.en['settings.timeUnknown'])}: ${d.personal.candidates.length} candidates.</p>` : ''}</div>` : '';
  const showInstallBanner = iosBannerDue({ ios: isIos(), standalone: isStandalone(), dismissed: localStorage.getItem(IOS_DISMISS_KEY) === '1' });
  view.innerHTML = `
  <div class="hero">${heroArt}<h1>${esc(fmtDate(date))}</h1><p class="muted small">${esc(d.vara.label)} · ${esc(S.city.name)}</p>
    <div class="row" style="justify-content:center;gap:8px;border:0"><button class="btn btn-outline btn-small" id="prev">‹ ${t('today.prev')}</button><button class="btn btn-outline btn-small" id="tod">${t('today.todayBtn')}</button><button class="btn btn-outline btn-small" id="next">${t('today.next')} ›</button></div></div>
  ${showInstallBanner ? `<div class="banner ios-banner" id="ios-bar"><span class="small">📲 ${esc(t('ios.banner'))}</span><div style="display:flex;gap:6px;align-items:center;flex-shrink:0"><button class="btn btn-gold btn-small" id="ios-install" type="button">${esc(t('common.install'))}</button><button class="btn btn-outline btn-small" id="ios-dismiss" type="button" aria-label="${esc(t('common.close'))}">✕</button></div></div>` : ''}
  <div id="rate-slot"></div>
  ${isDiaspora ? `<div class="banner">🌏 ${t('today.diaspora')}</div>` : ''}
  <div id="fest-slot"></div>
  <div class="card">
    <div class="row"><span class="k">${t('today.sunrise')}</span><span class="v"><b>${fmtTime(d.sunrise)}</b></span></div>
    <div class="row"><span class="k">${t('today.sunset')}</span><span class="v"><b>${fmtTime(d.sunset)}</b></span></div>
    <div class="row"><span class="k">${t('today.moonrise')}</span><span class="v">${d.moonrise ? fmtTimeD(d.moonrise, date) : t('today.none')}</span></div>
    <div class="row"><span class="k">${t('today.moonset')}</span><span class="v">${d.moonset ? fmtTimeD(d.moonset, date) : t('today.none')}</span></div>
  </div>
  <div class="card">
    <div class="row"><span class="k">${t('today.tithi')}</span><span class="v">${span(d.tithi, 'tithi')}</span></div>
    <div class="row"><span class="k">${t('today.nakshatra')}</span><span class="v">${span(d.nakshatra, 'nakshatra')}</span></div>
    <div class="row"><span class="k">${t('today.yoga')}</span><span class="v">${span(d.yoga, 'yoga')}</span></div>
    <div class="row"><span class="k">${t('today.karana')}</span><span class="v">${span(d.karana, 'karana')}</span></div>
    <div class="row"><span class="k">${t('today.masa')}</span><span class="v"><b>${esc(masa.label)}</b> <span class="muted small">(${t('today.' + S.monthSystem)})</span><br><span class="muted small">${esc(other.label)} (${t('today.' + (S.monthSystem === 'amanta' ? 'purnimanta' : 'amanta'))})</span></span></div>
    <div class="row"><span class="k">${t('today.paksha')}</span><span class="v">${esc(d.pakshaLabel)}</span></div>
    <div class="row"><span class="k">${t('today.samvat')}</span><span class="v small">${t('today.vikram')} ${d.samvatsara.vikram} ${esc(d.samvatsara.nameNorth)}<br>${t('today.shaka')} ${d.samvatsara.shaka} ${esc(d.samvatsara.nameSouth)}<br>${t('today.gujarati')} ${d.samvatsara.vikramGujarati} ${esc(d.samvatsara.nameGujarati)}</span></div>
    <div class="row"><span class="k">${t('today.ritu')} · ${t('today.ayana')}</span><span class="v">${esc(d.rituLabel)} · ${esc(d.ayanaLabel)}</span></div>
    <div class="row"><span class="k">${t('today.moonSign')} · ${t('today.sunSign')}</span><span class="v">${esc(d.moonRashi.label)} · ${esc(d.sunRashi.label)}</span></div>
    <div class="row"><span class="k">${t('today.ayanamsa')}</span><span class="v small">${d.ayanamsa.toFixed(4)}°</span></div>
  </div>
  <div class="card"><div class="label">${t('today.kala')}</div>
    <div class="row"><span class="k">${t('today.rahu')}</span><span class="v"><span class="pill avoid">${win(d.kala.rahuKaal)}</span></span></div>
    <div class="row"><span class="k">${t('today.yama')}</span><span class="v">${win(d.kala.yamaganda)}</span></div>
    <div class="row"><span class="k">${t('today.gulika')}</span><span class="v">${win(d.kala.gulika)}</span></div>
    <div class="row"><span class="k">${t('today.abhijit')}</span><span class="v">${d.kala.abhijit ? `<span class="pill good">${win(d.kala.abhijit)}</span>` : `<span class="muted small">${t('today.abhijitWed')}</span>`}</span></div>
    <div class="row"><span class="k">${t('today.brahma')}</span><span class="v">${fmtTimeD(d.kala.brahmaMuhurta.start, date)}–${fmtTimeD(d.kala.brahmaMuhurta.end, date)}</span></div>
    <div class="row"><span class="k">${t('today.durmuhurta')}</span><span class="v">${d.kala.durmuhurta.map(win).join('<br>')}</span></div>
    <div class="row"><span class="k">${t('today.varjyam')}</span><span class="v">${d.kala.varjyam.length ? d.kala.varjyam.map((w: any) => `${fmtTimeD(w.start, date)}–${fmtTimeD(w.end, date)}`).join('<br>') : '—'}</span></div>
    <div class="row"><span class="k">${t('today.amrit')}</span><span class="v">${d.kala.amritKaal.length ? d.kala.amritKaal.map((w: any) => `${fmtTimeD(w.start, date)}–${fmtTimeD(w.end, date)}`).join('<br>') : '—'}</span></div>
    <div class="row"><span class="k">${t('today.pradosha')}</span><span class="v">${win(d.kala.pradosha)}</span></div>
  </div>
  <div class="card"><div class="label">${t('today.choghadiya')} · ${t('today.day')}</div>${chog(d.kala.choghadiya.day)}<div class="label">${t('today.choghadiya')} · ${t('today.night')}</div>${chog(d.kala.choghadiya.night)}</div>
  <div class="card"><div class="label">${t('today.hora')}</div><div class="strip">${[...d.kala.hora.day, ...d.kala.hora.night].map((h: any) => `<div class="chog ${h.quality} ${inWin(h) ? 'now' : ''}" ${span0(h)}><div class="n">${esc(h.label)}</div><div class="t">${fmtTime(h.start)}</div></div>`).join('')}</div></div>
  ${bala}
  <div class="card"><div class="label">${t('today.flags')}</div>${flagsHtml}</div>
  <div class="card"><div class="label">${t('today.sankalpa')}</div>
    <div class="row" style="border:0"><button class="btn btn-outline btn-small" id="sk-deva">${t('today.deva')}</button><button class="btn btn-outline btn-small" id="sk-iast">${t('today.iast')}</button><button class="btn btn-outline btn-small" id="sk-copy">${t('common.copy')}</button></div>
    <div class="sankalpa ${S.sankalpaScript === 'deva' ? 'deva' : ''}" id="sk-text">${esc(S.sankalpaScript === 'deva' ? sank.devanagari : sank.iast)}</div>
    <p class="small muted">${t('today.sankalpaHint')}</p>
  </div>
  <div id="graha-slot"></div>
  <p class="small dim center">Lahiri ayanamsa · ${S.sunrise === 'limb' ? 'upper-limb sunrise' : 'disc-centre sunrise'} · astronomy-engine · <a href="#/about">${t('settings.about')}</a></p>`;
  void mountGrahaPromo(view.querySelector('#graha-slot'), 'today');
  void mountRateCard(view.querySelector('#rate-slot'));
  // Festivals come after the day is on screen: the page never waits for them (slow phones, busy PCs).
  void festivalsFor(addIso(date, -1), addIso(date, 1)).catch(() => []).then((fests: any[]) => {
    const slot = view.querySelector('#fest-slot');
    const todayFests = fests.filter((f: any) => f.date === date);
    if (isStale(seq) || !slot || !todayFests.length) return;
    slot.innerHTML = `<div class="card gold"><div class="label">${t('today.festival')}</div>${todayFests.map((f: any) => `<h2>${esc(f.name)}</h2><p class="small muted">${esc(f.tithiLabel ?? '')}${f.window ? ` · ${t('fest.window')} ${fmtTime(f.window.start)}–${fmtTime(f.window.end)}` : ''}${f.moonrise ? ` · ${t('fest.moonrise')} ${fmtTime(f.moonrise)}` : ''}${f.span ? `<br>${purnimaTimes(f)}` : ''}${vaishnavaDay(f) ? `<br>${vaishnavaDay(f)}` : ''}${f.diaspora?.differs ? `<br>${t('fest.differs', { date: fmtDate(f.diaspora.delhiDate) })}` : ''}${f.noteText ? `<br>${esc(f.noteText)}` : ''}</p>`).join('')}</div>`;
  });
  view.querySelector('#prev')!.addEventListener('click', () => { todayDate = addIso(todayDate, -1); renderToday(); });
  view.querySelector('#next')!.addEventListener('click', () => { todayDate = addIso(todayDate, 1); renderToday(); });
  view.querySelector('#tod')!.addEventListener('click', () => { todayDate = todayWas = todayIso(); renderToday(); });
  view.querySelector('#ios-install')?.addEventListener('click', triggerInstall);
  view.querySelector('#ios-dismiss')?.addEventListener('click', () => { localStorage.setItem(IOS_DISMISS_KEY, '1'); view.querySelector('#ios-bar')?.remove(); });
  view.querySelector('#sk-deva')!.addEventListener('click', () => { S.sankalpaScript = 'deva'; saveSettings(); renderToday(); });
  view.querySelector('#sk-iast')!.addEventListener('click', () => { S.sankalpaScript = 'iast'; saveSettings(); renderToday(); });
  view.querySelector('#sk-copy')!.addEventListener('click', () => { navigator.clipboard?.writeText((view.querySelector('#sk-text') as HTMLElement).textContent || '').then(() => toast(t('common.copied'))); });
}

// ---------- Muhurta ----------
let lastResult: any = null; let lastReq: any = null;
// The event, dates, strictness and birth switch as the person last set them on the form: choosing a city draws the
// screen again, and the form must come back as they left it (muhurta-search.ts muhurtaFormStart).
let muhurtaDraft: MuhurtaDraft | null = null;
/** Results belong to the search that made them: a city, tradition or sunrise change drops them (the form keeps the
 *  event and dates, the user searches again). Review B5 item 3. */
function dropStaleResults() { if (lastResult && !searchMatchesSettings(lastReq, { city: S.city, region: S.region, sunrise: S.sunrise })) lastResult = null; }
const resultZone = () => lastReq?.place?.tz ?? tz();
const EVENT_ICONS: Record<string, string> = { vivaha: '💍', griha_pravesh: '🏠', sagai: '💐', vahana: '🚗', vyapara: '🏪', namakarana: '👶', annaprashana: '🍚', mundan: '✂️', yatra: '✈️', new_job: '💼', exam_interview: '🎓', bhoomi_puja: '🪔' };
/** #/muhurta/<event>/<YYYY-MM> (from the Vivah / Griha Pravesh Muhurat pages) preselects the event and searches that
 *  month only, night windows included, for the visitor's own city; a month already past searches from today
 *  (deepMonthSearch, review finding 63). */
async function renderMuhurta(evArg?: string, monthArg?: string, showResults = false) {
  const seq = navSeq;
  dropStaleResults();
  const packs = await call('packs', { lang: S.lang });
  if (isStale(seq)) return;
  const deepEv = evArg && packs.some((p: any) => p.id === evArg) ? evArg : null;
  const deep = deepEv ? deepMonthSearch(monthArg, todayIso()) : null;
  const deepFrom = deep?.from ?? null;
  const start = muhurtaFormStart({ hash: location.hash, events: packs.map((p: any) => p.id), deepEvent: deepEv, deep, draft: muhurtaDraft, last: lastReq, today: todayIso(), addDays: addIso });
  const selEv = start.event, from = start.from, to = start.to;
  view.innerHTML = `<h1>${t('muhurta.title')}</h1><p class="muted small">${t('muhurta.sub')}</p>
  <a class="card naam-cta" href="#/milan">💞 ${t('milan.cta')} ›</a>
  <a class="card naam-cta" href="#/naam">👶 ${t('naam.cta')} ›</a>
  <a class="card naam-cta" href="#/shagun">🎁 ${t('shagun.cta')} ›</a>
  <div class="card">
    <div class="field"><label>${t('muhurta.event')}</label><select id="ev">${packs.map((p: any) => `<option value="${p.id}" ${selEv === p.id ? 'selected' : ''}>${EVENT_ICONS[p.id] ?? ''} ${esc(p.name)}</option>`).join('')}</select></div>
    <div class="grid2"><div class="field"><label>${t('muhurta.from')}</label><input id="from" type="date" value="${from}"></div><div class="field"><label>${t('muhurta.to')}</label><input id="to" type="date" value="${to}"></div></div>
    <div class="field"><label>${t('muhurta.city')}</label><button class="btn btn-outline" id="pick-city" type="button">${esc(S.city.name)} · ${esc(S.city.region)}</button></div>
    <div class="field"><label>${t('muhurta.strictness')}</label><select id="strict"><option value="family" ${start.strictness === 'family' ? 'selected' : ''}>${t('muhurta.family')}</option><option value="standard" ${start.strictness === 'standard' ? 'selected' : ''}>${t('muhurta.standard')}</option><option value="relaxed" ${start.strictness === 'relaxed' ? 'selected' : ''}>${t('muhurta.relaxed')}</option></select></div>
    ${S.birth ? `<div class="toggle"><span>${t('muhurta.useBirth')}</span><div class="switch ${start.useBirth ? 'on' : ''}" id="use-birth"></div></div>` : `<p class="small muted">${t('settings.birth')}: <a href="#/settings">${t('nav.settings')}</a></p>`}
    <button class="btn btn-gold" id="find">✨ ${t('muhurta.find')}</button>
  </div>
  <div id="results">${lastResult ? '' : ''}</div>`;
  view.querySelector('#pick-city')!.addEventListener('click', () => cityPicker(c => { setCity(c); }));
  const useBirth = view.querySelector('#use-birth');
  const val = (id: string) => (view.querySelector(id) as HTMLInputElement | HTMLSelectElement).value;
  const keepChoices = () => { muhurtaDraft = { hash: location.hash, event: val('#ev'), from: val('#from'), to: val('#to'), strictness: val('#strict'), useBirth: useBirth ? useBirth.classList.contains('on') : true }; };
  for (const id of ['#ev', '#from', '#to', '#strict']) view.querySelector(id)!.addEventListener('change', keepChoices);
  useBirth?.addEventListener('click', () => { useBirth.classList.toggle('on'); keepChoices(); });
  const results = view.querySelector('#results')!;
  const run = async (show = true) => {
    const req: any = { event: (view.querySelector('#ev') as HTMLSelectElement).value, from: (view.querySelector('#from') as HTMLInputElement).value, to: (view.querySelector('#to') as HTMLInputElement).value, place: place(), region: S.region, monthSystem: S.monthSystem, strictness: (view.querySelector('#strict') as HTMLSelectElement).value, sunrise: S.sunrise, birth: S.birth && useBirth?.classList.contains('on') ? birthReq() : null, maxDays: 12, windowsPerDay: 3 };
    // the month a page linked to, unchanged: search it the way the page lists it (night windows, every day)
    if (deep?.monthOnly && req.event === deepEv && req.from === deep.from && req.to === deep.to) { req.includeNight = true; req.maxDays = deep.maxDays; }
    if (!req.from || !req.to || req.to < req.from) return toast('Check dates');
    if ((new Date(req.to).getTime() - new Date(req.from).getTime()) / 86400000 > 400) return toast('Max 400 days');
    results.innerHTML = `<div class="card"><p class="muted">${t('muhurta.finding')}</p><div class="skeleton"></div><div class="skeleton"></div></div>`;
    // The button is at the end of a long form and the list is drawn under it, behind the tab bar: bring it into view,
    // while it loads and again when it is there (as the Naam and Guna Milan screens do).
    if (show) results.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    try { lastResult = await call('muhurta', { req, lang: S.lang }); lastReq = req; saveNudges(recordSearch(loadNudges())); try { (window as any).sakredPulse?.track('muhurat_search'); } catch { /* counts must never break the app */ } } catch (e: any) { results.innerHTML = `<div class="card">Error: ${esc(e.message)}</div>`; return; }
    renderResults(results);
    if (show) results.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  view.querySelector('#find')!.addEventListener('click', () => { void run(); });
  if (deepFrom) void run();
  // back from a day or the report ("Back to results"): land on the list, not on the top of the form
  else if (lastResult) { renderResults(results); if (showResults) results.scrollIntoView({ block: 'start' }); }
}
function renderResults(root: Element) {
  const r = lastResult;
  root.innerHTML = `<div class="row" style="border:0;align-items:center"><h2 class="mt">${t('muhurta.results')}</h2>${r.days.length ? `<a class="btn btn-outline btn-small" href="#/report">📄 ${t('report.open')}</a>` : ''}</div><p class="small muted">${r.evaluatedDays} ${t('muhurta.evaluated')} · ${t('muhurta.confidence')}: ${r.confidence}${r.fallback ? ' · EN' : ''}</p>
  ${r.invocation ? `<div class="card"><div class="label">${t('muhurta.invocation')} · ${esc(r.invocation.deity)}</div><p class="sankalpa">${esc(r.invocation.line)}</p></div>` : ''}
  ${r.days.length ? r.days.map((d: any, i: number) => `<div class="card list-item" data-i="${i}" style="align-items:center">${scoreRing(d.score)}<div class="body"><div class="title">${esc(fmtDate(d.date))}</div><div class="sub">${esc(d.headline)}</div><div class="sub">${t('muhurta.topWindow')}: ${d.windows.map((w: any) => fmtTime(w.start, resultZone()) + '–' + fmtTime(w.end, resultZone())).join(', ')}</div></div><span class="chev">›</span></div>`).join('') : `<div class="card"><p>${t('muhurta.none')}</p></div>`}
  ${r.rejected.length ? `<details class="card"><summary class="label">${t('muhurta.rejectedHdr')}</summary>${r.rejected.map((x: any) => `<div class="row"><span class="k">${esc(fmtDate(x.date))}</span><span class="v small">${x.sentences.map(esc).join('<br>')}</span></div>`).join('')}</details>` : ''}
  <div class="card"><div class="label">${t('result.caveats')}</div><ul class="reasons">${r.caveats.map((c: string) => `<li>${esc(c)}</li>`).join('')}</ul></div>`;
  root.querySelectorAll('[data-i]').forEach(el => el.addEventListener('click', () => { location.hash = `#/result/${(el as HTMLElement).dataset.i}`; }));
}
async function renderResult(idx: number) {
  const seq = navSeq;
  if (!lastResult) { location.hash = '#/muhurta'; return; }
  dropStaleResults();
  if (!lastResult) { location.hash = '#/muhurta'; return; }
  const r = lastResult; const d = r.days[idx]; if (!d) { location.hash = '#/muhurta'; return; }
  const zone = resultZone(), at = searchedPlace(lastReq); // times and labels of the city that was searched
  const saved = await db.listSaved();
  if (isStale(seq)) return;
  const idOf = (w: any) => `${lastReq.event}|${d.date}|${w.start}`;
  view.innerHTML = `<div class="row" style="border:0"><a href="#/muhurta" class="small">‹ ${t('result.back')}</a><a class="btn btn-outline btn-small" href="#/report">📄 ${t('report.open')}</a></div>
  <div class="hero"><div class="label">${EVENT_ICONS[lastReq.event] ?? ''} ${esc(r.packName)}</div><h1>${esc(fmtDate(d.date))}</h1><p class="muted small">${esc(d.headline)}</p>${scoreRing(d.score)}</div>
  ${d.summary ? `<div class="card"><p class="small">${esc(d.summary)}</p></div>` : ''}
  <h2>${t('result.windows')}</h2>
  ${d.windows.map((w: any, j: number) => `<div class="card"><div class="window"><div class="time">${fmtTime(w.start, zone)} – ${fmtTime(w.end, zone)} <span class="small muted">· ${t('muhurta.score')} ${w.score}</span></div><div class="small muted">${esc(w.nakshatra)} · ${esc(w.tithi)}${w.choghadiya ? ` · ${esc(w.choghadiya)}` : ''}${w.hora ? ` · ${esc(w.hora)} hora` : ''}</div></div>
    ${w.keep.length ? `<div class="label">${t('result.keep')}</div><ul class="reasons">${w.keep.map((s: string) => `<li class="keep">${esc(s)}</li>`).join('')}</ul>` : ''}
    ${w.avoid.length ? `<div class="label">${t('result.avoid')}</div><ul class="reasons">${w.avoid.map((s: string) => `<li class="avoid">${esc(s)}</li>`).join('')}</ul>` : ''}
    <div class="row" style="border:0;justify-content:flex-start;gap:8px"><button class="btn btn-gold btn-small" data-save="${j}">${saved.some(s => s.id === idOf(w)) ? t('result.saved') : '❀ ' + t('result.save')}</button><button class="btn btn-outline btn-small" data-share="${j}">${t('result.share')}</button><button class="btn btn-outline btn-small" data-ics="${j}">${t('result.ics')}</button></div></div>`).join('')}
  <div class="card"><div class="label">${t('result.caveats')}</div><ul class="reasons">${r.caveats.map((c: string) => `<li>${esc(c)}</li>`).join('')}</ul></div>
  <div class="card"><div class="label">${t('result.sources')}</div><ul class="reasons">${r.sources.map((s: string) => `<li>${esc(humanSource(s))}</li>`).join('')}</ul><p class="small dim">ShubhDate engine ${r.engineVersion} · MIT</p></div>`;
  const shareText = (w: any) => t('result.shareText', { event: r.packName, date: fmtDate(d.date), start: fmtTime(w.start, zone), end: fmtTime(w.end, zone), city: at.name, score: w.score, headline: d.headline }) + '\n' + location.origin + BASE;
  view.querySelectorAll('[data-save]').forEach(b => b.addEventListener('click', async () => { const w = d.windows[Number((b as HTMLElement).dataset.save)]; const item: SavedItem = { id: idOf(w), event: lastReq.event, eventName: r.packName, date: d.date, start: w.start, end: w.end, score: w.score, place: at, reasons: w.keep, createdAt: new Date().toISOString(), lang: S.lang }; await db.save(item); (b as HTMLElement).textContent = t('result.saved'); toast(t('result.saved')); }));
  view.querySelectorAll('[data-share]').forEach(b => b.addEventListener('click', async () => { const w = d.windows[Number((b as HTMLElement).dataset.share)]; const text = shareText(w); if (navigator.share) { try { await navigator.share({ title: 'ShubhDate', text }); } catch { /* cancelled */ } } else { window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank'); } }));
  view.querySelectorAll('[data-ics]').forEach(b => b.addEventListener('click', () => { const w = d.windows[Number((b as HTMLElement).dataset.ics)]; downloadIcs(r.packName, w, d, at.name); }));
}
function downloadIcs(name: string, w: any, d: any, city: string) {
  const f = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ShubhDate//EN', 'BEGIN:VEVENT', `UID:${f(w.start)}-shubhdate`, `DTSTAMP:${f(new Date().toISOString())}`, `DTSTART:${f(w.start)}`, `DTEND:${f(w.end)}`, `SUMMARY:${name} muhurta (ShubhDate)`, `LOCATION:${city.replace(/[,;\\]/g, ' ')}`, `DESCRIPTION:${(d.headline + '. ' + (w.keep || []).join(' ')).replace(/[,;]/g, ' ').slice(0, 900)}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = `shubhdate-${d.date}.ics`; a.click();
}

// ---------- Festivals ----------
/** The monthly fasts: listed on their own under the festivals. */
const VRATS = ['ekadashi', 'purnima'];
/** Purnima's begin and end, and its sunrise day when that is the day after the fast. */
const purnimaTimes = (f: any) => `${t('fest.span', { start: fmtMoment(f.span.start), end: fmtMoment(f.span.end) })}${f.sunriseDate ? `<br>${t('fest.alsoSunrise', { date: fmtDate(f.sunriseDate) })}` : ''}`;
/** Janmashtami: the day after, when many Vaishnava calendars keep that one. */
const vaishnavaDay = (f: any) => f.id === 'janmashtami' && f.sunriseDate ? t('fest.alsoVaishnava', { date: fmtDate(f.sunriseDate) }) : '';
const calText = (): CalText => ({ esc, t, monthTitle: (y, mo) => fmtIsoMonth(y, mo, S.lang), fmtDate });
const calMem = new Map<string, CalMonth>();
/** One month for the calendar view; kept in memory and between visits like the festival list. */
async function monthFor(year: number, month: number): Promise<CalMonth> {
  const key = `month|${year}-${month}|${S.city.lat}|${S.city.lon}|${S.city.tz}|${S.region}|${S.monthSystem}|${S.sunrise}|${S.lang}|${FEST_CACHE_V}`;
  const hit = calMem.get(key) ?? await db.cacheGet<CalMonth>(key);
  if (hit) { calMem.set(key, hit); return hit; }
  const r = await call<CalMonth>('month', { year, month, place: place(), opts: engineOpts(), lang: S.lang });
  calMem.set(key, r); void db.cacheSet(key, r); return r;
}
async function renderFestCalendar(monthArg?: string) {
  const seq = navSeq;
  const today = todayIso();
  const [year, month] = parseMonth(monthArg) ?? parseMonth(today.slice(0, 7))!;
  const head = `<h1>${t('fest.title')}</h1><p class="muted small">${t('fest.sub')} · ${esc(S.city.name)}</p>${viewSwitch('calendar', calText())}`;
  view.innerHTML = `${head}<div class="skeleton"></div><div class="skeleton"></div>`;
  let data: CalMonth; try { data = await monthFor(year, month); if (isStale(seq)) return; } catch (e: any) { if (isStale(seq)) return; view.innerHTML = `${head}<div class="card">Error ${esc(e.message)}</div>`; return; }
  view.innerHTML = head + calendarHtml(data, today, firstPick(data, today), calText());
  wireCalendar(view, data, calText());
}
async function renderFestivals(sub?: string, monthArg?: string) {
  if (sub === 'calendar') return renderFestCalendar(monthArg);
  const seq = navSeq;
  view.innerHTML = `<h1>${t('fest.title')}</h1><p class="muted small">${t('fest.sub')} · ${esc(S.city.name)}</p>${viewSwitch('list', calText())}<div class="skeleton"></div><div class="skeleton"></div>`;
  const from = addIso(todayIso(), -3); const to = addIso(from, 200);
  let list: any[]; try { list = await festivalsFor(from, to); if (isStale(seq)) return; } catch (e: any) { if (isStale(seq)) return; view.innerHTML += `<div class="card">Error ${esc(e.message)}</div>`; return; }
  const today = todayIso();
  const main = nearest(list.filter(f => !VRATS.includes(f.id)), today); const ek = nearest(list.filter(f => f.id === 'ekadashi'), today); const pu = nearest(list.filter(f => f.id === 'purnima'), today);
  const festCard = (f: any) => `<div class="card"><div class="row" style="border:0"><span class="k"><b style="color:var(--gold-light)">${esc(fmtDate(f.date))}</b></span><span class="v small muted">${esc(f.deity ?? '')}</span></div><h2>${esc(f.name)}</h2><p class="small muted">${esc(f.tithiLabel ?? '')}${f.instant ? ' · ' + fmtTimeD(f.instant, f.date) : ''}</p>
    ${f.window ? `<div class="row"><span class="k">${t('fest.window')} (${esc(t(`fest.win.${f.window.label}`))})</span><span class="v">${fmtTimeD(f.window.start, f.date)}–${fmtTimeD(f.window.end, f.date)}</span></div>` : ''}
    ${f.moonrise ? `<div class="row"><span class="k">${t('fest.moonrise')}</span><span class="v"><b>${fmtTime(f.moonrise)}</b></span></div>` : ''}
    ${f.bhadraNote ? `<p class="small">${t(f.id === 'raksha_bandhan' ? 'fest.bhadraRakhi' : 'fest.bhadra', { time: fmtTimeD(f.bhadraNote.until, f.date) })}</p>` : ''}
    ${vaishnavaDay(f) ? `<p class="small">${vaishnavaDay(f)}</p>` : ''}
    ${f.diaspora ? `<p class="small ${f.diaspora.differs ? '' : 'muted'}">${f.diaspora.differs ? '🌏 ' + t('fest.differs', { date: fmtDate(f.diaspora.delhiDate) }) : t('fest.same')}</p>` : ''}
    ${f.noteText ? `<p class="small muted">${esc(f.noteText)}</p>` : ''}
    <p class="small dim">${esc(t(`fest.how.${f.id}`))}</p></div>`;
  const ekRow = (f: any) => `<div class="row"><span class="k">${esc(fmtDate(f.date))}</span><span class="v small">${esc(f.tithiLabel)}</span></div>`;
  const puRow = (f: any) => `<div class="row"><span class="k">${esc(fmtDate(f.date))}</span><span class="v small">${esc(f.tithiLabel)}${f.moonrise ? ` · ${t('fest.moonrise')} ${fmtTime(f.moonrise)}` : ''}</span></div><p class="small muted">${purnimaTimes(f)}</p>`;
  const more = (id: string, rest: any[], row: (f: any) => string) => moreBlock(id, rest.map(row).join(''), rest.length, esc(t('fest.more', { n: rest.length })), esc(t('fest.less')));
  const puName = [...pu.shown, ...pu.rest][0]?.name ?? 'Purnima';
  view.innerHTML = `<h1>${t('fest.title')}</h1><p class="muted small">${t('fest.sub')} · ${esc(S.city.name)}</p>${viewSwitch('list', calText())}
  ${main.shown.map(festCard).join('')}
  ${more('fest-more-main', main.rest, festCard)}
  <div class="card" id="ekadashi"><div class="label">Ekadashi (Smarta)</div>${ek.shown.map(ekRow).join('')}${more('fest-more-ek', ek.rest, ekRow)}</div>
  <div class="card" id="purnima"><div class="label">${esc(puName)}</div><p class="small muted">${t('fest.purnimaNote')}</p>${pu.shown.map(puRow).join('')}${more('fest-more-pu', pu.rest, puRow)}</div>`;
  wireMore(view);
}

// ---------- Saved ----------
/** Paid reports this device may still open in full (each used a credit that the current entitlement still carries). */
async function myOpenReports(): Promise<MyReport[]> {
  const all = await listMyReports().catch(() => [] as MyReport[]);
  const dev = devReport();
  const out: MyReport[] = [];
  for (const r of all) if (dev || await reportUnlockedFor(r.key).catch(() => false)) out.push(r);
  return out;
}
const validReq = (req: any) => !!req && typeof req.event === 'string' && typeof req.from === 'string' && typeof req.to === 'string' && !!req.place && typeof req.place.lat === 'number' && typeof req.place.lon === 'number';
/** Open a paid report again from its stored request: the request reproduces the paid key, so no new credit is used. */
function openMyReport(r: MyReport) {
  if (r.kind === 'naam') { if (openSavedNaam(r.req)) location.hash = '#/naam'; return; }
  if (r.kind === 'milan') { if (openSavedMilan(r.req)) location.hash = '#/milan'; return; }
  if (!validReq(r.req)) return;
  lastReq = r.req; lastResult = null; // the results list belonged to another search
  muhurtaDraft = null; // and so did the choices kept from the form
  location.hash = '#/report';
}
async function renderSaved() {
  const seq = navSeq;
  const [list, mine] = await Promise.all([db.listSaved(), myOpenReports()]);
  if (isStale(seq)) return;
  const mineHtml = mine.length ? `<h2>${t('myReports.title')}</h2><p class="small muted">${t('myReports.note')}</p>${mine.map((r, i) => r.kind === 'milan'
    ? `<div class="card list-item" data-rep="${i}" style="align-items:center"><span class="ico">💞</span><div class="body"><div class="title">${esc(t('milan.reportTitle'))} · ${esc(r.city)}</div><div class="sub">👰 ${r.req?.bride?.date ? esc(fmtDate(r.req.bride.date)) : ''} · 🤵 ${r.req?.groom?.date ? esc(fmtDate(r.req.groom.date)) : ''}</div></div><span class="chev">›</span></div>`
    : r.kind === 'naam'
    ? `<div class="card list-item" data-rep="${i}" style="align-items:center"><span class="ico">👶</span><div class="body"><div class="title">${esc(t('naam.reportTitle'))} · ${esc(r.city)}</div><div class="sub">${esc(t('naam.dob'))}: ${esc(fmtDate(r.req.date))}</div></div><span class="chev">›</span></div>`
    : `<div class="card list-item" data-rep="${i}" style="align-items:center"><span class="ico">${EVENT_ICONS[r.req.event] ?? '📄'}</span><div class="body"><div class="title">${esc(r.label || t('report.title'))} · ${esc(r.city)}</div><div class="sub">${esc(fmtDate(r.req.from))} – ${esc(fmtDate(r.req.to))}</div></div><span class="chev">›</span></div>`).join('')}<h2 class="mt">${t('saved.title')}</h2>` : '';
  view.innerHTML = `<h1>${t(mine.length ? 'nav.saved' : 'saved.title')}</h1>${mineHtml}${list.length ? list.map(s => `<div class="card list-item" style="align-items:center">${scoreRing(s.score)}<div class="body"><div class="title">${EVENT_ICONS[s.event] ?? ''} ${esc(s.eventName)} · ${esc(fmtDate(s.date))}</div><div class="sub">${fmtTime(s.start, s.place.tz)}–${fmtTime(s.end, s.place.tz)} · ${esc(s.place.name)}</div><div class="sub">${s.reasons.slice(0, 2).map(esc).join(' ')}</div></div><button class="btn btn-outline btn-small" data-rm="${esc(s.id)}">${t('saved.remove')}</button></div>`).join('') : `<div class="card center"><img src="${BASE}report-lotus.webp" width="84" height="84" alt="" aria-hidden="true" style="display:block;margin:4px auto 8px"><p class="muted">${t('saved.empty')}</p><a class="btn btn-gold" href="#/muhurta">${t('muhurta.title')}</a></div>`}`;
  view.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', async () => { await db.remove((b as HTMLElement).dataset.rm!); renderSaved(); }));
  view.querySelectorAll<HTMLElement>('[data-rep]').forEach(el => el.addEventListener('click', () => openMyReport(mine[Number(el.dataset.rep)])));
}

// ---------- Settings ----------
async function renderSettings() {
  const seq = navSeq;
  const langs = U.languages as { code: Lang; native: string; en: string; beta?: boolean }[];
  const janma = S.birth ? await call('janma', { birth: birthReq(), lang: S.lang }).catch(() => null) : null;
  const ent = await loadEntitlement().catch(() => null); const inPlay = await isPlayApp().catch(() => false);
  const left = await creditsRemaining().catch(() => null);
  if (isStale(seq)) return;
  // "Manage subscription" opens Google Play: only for the Play app, or a visitor whose plan was bought there.
  const showManage = inPlay || ent?.entitlement.source === 'play';
  // A session kept only because the browser left for Stripe is not known to be paid: no "waiting" line for it
  // (the start-up claim and Restore still ask about it).
  const pendingWeb = !inPlay && !!pendingPaidSession() && paidSessionLeftAt() === null;
  const entLine = ent ? (ent.entitlement.sku === 'family_annual' ? t('settings.famActive', { date: new Date(ent.entitlement.exp * 1000).toLocaleDateString() }) : t('settings.creditsLeft', { n: (left?.report ?? 0) + (left?.naam ?? 0) })) : t('settings.noPurchases');
  const shagunLine = ent?.entitlement.shagun || ent?.entitlement.sku === 'shagun_pro' ? ` ${t('settings.shagunPro')}` : '';
  view.innerHTML = `<h1>${t('settings.title')}</h1>
  ${!isStandalone() ? `<div class="card gold"><div class="label">${esc(t('common.install'))}</div><p class="small">${esc(t('ios.sub'))}</p><button class="btn btn-gold btn-small" id="ios-install-set" type="button">📲 ${esc(t('common.install'))}</button></div>` : ''}
  <div class="card"><div class="label">${t('settings.language')}</div><div class="lang-grid">${langs.map(l => `<div class="lang-cell ${S.lang === l.code ? 'selected' : ''}" data-lang="${l.code}"><div class="native">${esc(l.native)}</div><div class="en">${esc(l.en)} ${l.beta ? `<span class="beta">${t('settings.beta')}</span>` : ''}</div></div>`).join('')}</div></div>
  <div class="card"><div class="label">${t('settings.city')}</div><button class="btn btn-outline" id="city">${esc(S.city.name)} · ${esc(S.city.region)} · ${esc(S.city.tz)}</button></div>
  <div class="card"><div class="field"><label>${t('settings.region')}</label><select id="region">${(['north', 'west', 'south', 'east', 'diaspora'] as const).map(r => `<option value="${r}" ${S.region === r ? 'selected' : ''}>${t('settings.' + r)}</option>`).join('')}</select></div>
    <div class="field"><label>${t('settings.month')}</label><select id="month"><option value="purnimanta" ${S.monthSystem === 'purnimanta' ? 'selected' : ''}>${t('today.purnimanta')}</option><option value="amanta" ${S.monthSystem === 'amanta' ? 'selected' : ''}>${t('today.amanta')}</option></select></div>
    <div class="field"><label>${t('settings.sunrise')}</label><select id="sunrise"><option value="limb" ${S.sunrise === 'limb' ? 'selected' : ''}>${t('settings.limb')}</option><option value="center" ${S.sunrise === 'center' ? 'selected' : ''}>${t('settings.center')}</option></select></div>
    <div class="toggle"><span>${t('settings.abhijitWed')}</span><div class="switch ${S.abhijitWed ? 'on' : ''}" id="abhijit"></div></div></div>
  ${pushAvailable() ? `<div class="card"><div class="toggle"><span>${t('settings.reminders')}</span><div class="switch ${remindersOn() ? 'on' : ''}" id="reminders" role="switch" aria-checked="${remindersOn()}" aria-label="${esc(t('settings.reminders'))}"></div></div>
    ${remindersOn() ? `${TOPICS.map(x => `<div class="toggle"><span>${t('settings.topic.' + x)}</span><div class="switch ${chosenTopics().includes(x) ? 'on' : ''}" data-topic="${x}" role="switch" aria-checked="${chosenTopics().includes(x)}" aria-label="${esc(t('settings.topic.' + x))}"></div></div>`).join('')}<button class="btn btn-outline btn-small" id="push-test" type="button">🔔 ${t('settings.testReminder')}</button>` : ''}
    <p class="small muted">${t('settings.remindersNote')}</p></div>` : ''}
  <div class="card"><div class="field"><label>${t('settings.theme')}</label><select id="theme"><option value="paper" ${S.theme !== 'night' ? 'selected' : ''}>${t('theme.paper')}</option><option value="night" ${S.theme === 'night' ? 'selected' : ''}>${t('theme.night')}</option></select></div></div>
  <div class="card"><div class="label">${t('settings.birth')}</div><p class="small muted">🔒 ${t('settings.birthNote')}</p>
    <div class="field"><label>${t('settings.birthDate')}</label><input id="bdate" type="date" min="1900-01-01" max="${todayIso()}" value="${S.birth?.date ?? ''}"></div>
    <div class="field" id="btime-field"><label>${t('settings.birthTime')}</label><input id="btime" type="time" value="${S.birth?.time ?? ''}" ${S.birth?.unk ? 'disabled' : ''}></div>
    <div class="toggle" id="tunk-row"><span>${t('settings.timeUnknown')}</span><div class="switch ${S.birth?.unk ? 'on' : ''}" id="tunk" role="switch" aria-checked="${!!S.birth?.unk}"></div></div>
    <div class="field"><label>${t('settings.birthCity')}</label><button class="btn btn-outline" id="bcity" type="button">${esc((S.birth?.city ?? S.city).name)}</button></div>
    ${janma ? `<p class="small">${t('settings.janma')}: ${janma.candidates.map((c: any) => `<b>${esc(c.nakshatraLabel)}</b> (${esc(c.rashiLabel)}${c.padaKnown === false ? '' : `, ${esc(t('naam.pada'))} ${c.pada}`})`).join(' / ')}${janma.ambiguous || janma.birthTimeKnown === false ? ` · ${t('settings.timeUnknown')}` : ''}</p>` : ''}
    <div class="row" style="border:0;gap:8px"><button class="btn btn-gold" id="bsave">${t('settings.saveBirth')}</button><button class="btn btn-outline btn-small" id="bclear">${t('settings.clearBirth')}</button></div></div>
  ${IS_PLACEHOLDER(WAITLIST_URL) ? '' : `<div class="card"><a class="btn btn-outline" href="${WAITLIST_URL}" target="_blank" rel="noopener">💌 ${t('settings.waitlist')}</a></div>`}
  <div class="card"><div class="label">${t('settings.purchases')}</div><p class="small">${esc(entLine + shagunLine)}</p>
    ${pendingWeb ? `<p class="small">${t('pay.pendingWeb')}</p>` : ''}
    <div class="row" style="border:0;gap:8px;flex-wrap:wrap;justify-content:flex-start">${pendingWeb ? `<button class="btn btn-gold btn-small" id="pay-retry" type="button">${t('buy.retry')}</button>` : ''}<a class="btn btn-outline btn-small" href="#/saved">${t('myReports.title')}</a><button class="btn btn-outline btn-small" id="restore" type="button">${t('report.restore')}</button>${showManage ? `<button class="btn btn-outline btn-small" id="manage-sub" type="button">${t('settings.manageSub')}</button>` : ''}</div>
    <p class="small muted">${t('settings.purchasesNote')}</p></div>
  <div class="card"><div class="label">${t('settings.yourData')}</div><p class="small">${t('settings.yourDataNote')}</p><button class="btn btn-outline btn-small" id="wipe">${t('settings.deleteData')}</button></div>
  <div class="card"><div class="list-item" id="about"><span class="ico">📖</span><div class="body"><div class="title">${t('settings.about')}</div></div><span class="chev">›</span></div><div class="list-item" id="privacy"><span class="ico">🔒</span><div class="body"><div class="title">${t('settings.privacy')}</div></div><span class="chev">›</span></div></div>
  <p class="small dim center">${t('settings.version')} ${ENGINE_VERSION} · <a href="https://github.com/SakredStudio/subhdate" target="_blank" rel="noopener">github.com/SakredStudio/subhdate</a></p>`;
  view.querySelector('#ios-install-set')?.addEventListener('click', triggerInstall);
  view.querySelectorAll('[data-lang]').forEach(el => el.addEventListener('click', () => { S.lang = (el as HTMLElement).dataset.lang as Lang; saveSettings(); festCache = null; updateChrome(); renderSettings(); }));
  view.querySelector('#city')!.addEventListener('click', () => cityPicker(c => { setCity(c); }));
  view.querySelector('#region')!.addEventListener('change', e => { S.region = (e.target as HTMLSelectElement).value as any; S.monthSystem = S.region === 'north' ? 'purnimanta' : S.region === 'diaspora' ? S.monthSystem : 'amanta'; saveSettings(); festCache = null; renderSettings(); });
  view.querySelector('#month')!.addEventListener('change', e => { S.monthSystem = (e.target as HTMLSelectElement).value as any; saveSettings(); });
  view.querySelector('#sunrise')!.addEventListener('change', e => { S.sunrise = (e.target as HTMLSelectElement).value as any; saveSettings(); festCache = null; });
  view.querySelector('#abhijit')!.addEventListener('click', e => { S.abhijitWed = !S.abhijitWed; (e.target as HTMLElement).classList.toggle('on', S.abhijitWed); saveSettings(); });
  view.querySelector('#reminders')?.addEventListener('click', async e => {
    const el = e.target as HTMLElement;
    if (el.classList.contains('on')) { await disableReminders(); toast(t('settings.remindersOff')); if (!isStale(seq)) renderSettings(); return; }
    const ok = await enableReminders({ lat: S.city.lat, lon: S.city.lon, tz: S.city.tz }, S.lang, S.region, [...TOPICS]).catch(() => false);
    if (ok) { toast(t('settings.remindersOn')); if (!isStale(seq)) renderSettings(); } else toast(Notification.permission === 'denied' ? t('settings.remindersDenied') : t('settings.remindersOff'));
  });
  view.querySelectorAll<HTMLElement>('[data-topic]').forEach(el => el.addEventListener('click', async () => {
    const x = el.dataset.topic as Topic, had = chosenTopics();
    const next = TOPICS.filter(y => (y === x ? !had.includes(y) : had.includes(y)));
    // nothing left to remind of: that is reminders off, and the server forgets this device
    if (!next.length) { await disableReminders(); toast(t('settings.remindersOff')); }
    else if (!await keepReminders(next)) toast(t('settings.reminderFailed'));
    if (!isStale(seq)) renderSettings();
  }));
  view.querySelector('#push-test')?.addEventListener('click', async e => {
    const b = e.currentTarget as HTMLButtonElement; b.disabled = true;
    toast(t(await sendTestReminder() ? 'settings.testSent' : 'settings.reminderFailed')); b.disabled = false;
  });
  view.querySelector('#theme')!.addEventListener('change', e => { S.theme = (e.target as HTMLSelectElement).value as any; saveSettings(); applyTheme(); });
  let bcity: City = S.birth?.city ?? S.city;
  const bdateEl = view.querySelector('#bdate') as HTMLInputElement;
  const btimeEl = view.querySelector('#btime') as HTMLInputElement;
  const tunk = view.querySelector('#tunk')!;
  const setTunk = (on: boolean) => { tunk.classList.toggle('on', on); tunk.setAttribute('aria-checked', String(on)); btimeEl.disabled = on; };
  const syncBirth = () => {
    const date = bdateEl.value; if (!date) return false;
    const unk = tunk.classList.contains('on');
    S.birth = { date, time: unk ? null : (btimeEl.value || ''), unk, city: bcity };
    saveSettings();
    return true;
  };
  view.querySelector('#bcity')!.addEventListener('click', () => cityPicker(c => { bcity = c; (view.querySelector('#bcity') as HTMLElement).textContent = c.name; if (syncBirth()) renderSettings(); }));
  view.querySelector('#tunk-row')!.addEventListener('click', () => { setTunk(!tunk.classList.contains('on')); if (syncBirth()) renderSettings(); });
  view.querySelector('#btime-field')!.addEventListener('click', () => {
    if (tunk.classList.contains('on')) { setTunk(false); btimeEl.focus(); (btimeEl as any).showPicker?.(); }
  });
  bdateEl.addEventListener('change', () => { syncBirth(); });
  btimeEl.addEventListener('change', () => { syncBirth(); });
  view.querySelector('#bsave')!.addEventListener('click', () => { if (!syncBirth()) return toast(t('naam.noBirth')); toast('✓'); renderSettings(); });
  view.querySelector('#bclear')!.addEventListener('click', () => { S.birth = null; saveSettings(); renderSettings(); });
  view.querySelector('#manage-sub')?.addEventListener('click', openManageSubscriptions);
  view.querySelector('#restore')?.addEventListener('click', async e => { const b = e.currentTarget as HTMLButtonElement; b.disabled = true; const ok = await restoreAll(); toast(t(ok ? 'pay.restoredOk' : 'pay.restoredNone')); if (!isStale(seq)) renderSettings(); });
  view.querySelector('#pay-retry')?.addEventListener('click', () => { void confirmWebPurchase(true); });
  view.querySelector('#wipe')!.addEventListener('click', () => {
    sheet(`<h3>${t('settings.deleteData')}</h3><p class="small">${t('settings.deleteConfirm')}</p><div class="row" style="border:0;gap:8px"><button class="btn btn-gold" id="wipe-yes">${t('settings.deleteYes')}</button><button class="btn btn-outline" id="wipe-no">${t('common.cancel')}</button></div>`, root => {
      root.querySelector('#wipe-no')!.addEventListener('click', closeSheet);
      root.querySelector('#wipe-yes')!.addEventListener('click', async () => {
        const inPlayApp = (await playAppState().catch(() => 'unknown')) === 'yes';
        try { if (remindersOn()) await disableReminders(); } catch { /* offline */ }
        await forgetDevice();
        try { localStorage.clear(); sessionStorage.clear(); } catch { /* ignore */ }
        // The Play-app marker is not personal data: it stays, so the reloaded page never offers Stripe (review B2).
        try { if (inPlayApp) localStorage.setItem(TWA_FLAG, '1'); } catch { /* ignore */ }
        try { indexedDB.deleteDatabase('shubhdate'); } catch { /* ignore */ }
        try { for (const k of await caches.keys()) await caches.delete(k); } catch { /* ignore */ }
        try { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); } catch { /* ignore */ }
        location.replace(location.pathname);
      });
    });
  });
  view.querySelector('#about')!.addEventListener('click', () => { location.hash = '#/about'; });
  view.querySelector('#privacy')!.addEventListener('click', () => { location.hash = '#/privacy'; });
}

// ---------- Onboarding (first run: language + city) ----------
function renderWelcome() {
  // A visitor who arrived on a feature's link (e.g. /kundli-matching/ → #/milan) goes there after this screen, not to
  // Today, and the button says so (first-run.ts).
  const deep = firstRunTarget(location.hash);
  const go = firstRunGo(deep);
  const langs = U.languages as { code: Lang; native: string; en: string; beta?: boolean }[];
  // The city (already guessed from the phone's time zone) and the button that starts the app come first: on a phone
  // the nine languages fill more than a screen, and under them the button was out of sight. Language, already set
  // from the phone's own, and tradition follow for those who want to change them.
  view.innerHTML = `<div class="hero first-run">${heroArt}<h1 style="font-weight:300;font-size:32px">ShubhDate</h1></div>
  <div class="card"><div class="label">${t('settings.city')}</div><button class="btn btn-outline" id="w-city">${esc(S.city.name)} · ${esc(S.city.region)}</button></div>
  <button class="btn btn-gold" id="w-go">${go.icon} ${t(go.key)}</button>
  <div class="label mt" style="margin-bottom:8px">${t('settings.language')}</div>
  <div class="lang-grid">${langs.map(l => `<div class="lang-cell ${S.lang === l.code ? 'selected' : ''}" data-lang="${l.code}"><div class="native">${esc(l.native)}</div><div class="en">${esc(l.en)}${l.beta ? ` <span class="beta">beta</span>` : ''}</div></div>`).join('')}</div>
  <div class="card mt"><div class="field"><label>${t('settings.region')}</label><select id="w-region">${(['north', 'west', 'south', 'east', 'diaspora'] as const).map(r => `<option value="${r}" ${S.region === r ? 'selected' : ''}>${t('settings.' + r)}</option>`).join('')}</select></div></div>
  <p class="small dim center mt">No ads · no account · birth data stays on this phone</p>`;
  view.querySelectorAll('[data-lang]').forEach(el => el.addEventListener('click', () => { S.lang = (el as HTMLElement).dataset.lang as Lang; saveSettings(); updateChrome(); renderWelcome(); }));
  view.querySelector('#w-city')!.addEventListener('click', () => cityPicker(c => { S.city = c; saveSettings(); updateChrome(); renderWelcome(); }));
  view.querySelector('#w-region')!.addEventListener('change', e => { S.region = (e.target as HTMLSelectElement).value as any; S.monthSystem = S.region === 'north' || S.region === 'diaspora' ? 'purnimanta' : 'amanta'; saveSettings(); });
  view.querySelector('#w-go')!.addEventListener('click', () => { S.onboarded = true; saveSettings(); if (deep || location.hash === '#/today') route(); else location.hash = '#/today'; }); // already on #/today: setting the same hash fires no hashchange
}

// ---------- Report gate ----------
// Full report: Play entitlement (app/entitlement.ts, step 6) or the dev/QA flag. The flag works only in a dev build
// (npm run dev): import.meta.env.DEV is false in production, so the check and its name are left out of the bundle
// (review B8). Never shown in the UI.
const devReport = (): boolean => import.meta.env.DEV && localStorage.getItem('shubhdate.devReport') === '1';
useStore({ get: k => db.cacheGet(k), set: (k, v) => db.cacheSet(k, v) });
// The gate is asked about ONE report, by its key: the family plan unlocks it, or it already used a credit (it then
// stays unlocked on every later render), or an unused credit is left for it. Asking only "is a credit left?" locked
// a paid report again right after its first render.
async function isReportUnlocked(key: string): Promise<boolean> {
  if (devReport()) return true;
  return reportUnlockedFor(key);
}
/** The Muhurta Report's state: 'credit' = an unused credit could pay for it; the screen asks before spending it. */
async function muhurtaAccess(key: string): Promise<ReportAccess> {
  if (devReport()) return 'open';
  return reportAccess(key);
}
/** Spend (or confirm) the credit for a report the user opened; false = no credit: the screen must not show it. */
function useReportCredit(key: string, meta: { req: any; label: string; city: string }): Promise<boolean> {
  if (devReport()) return Promise.resolve(true);
  return consumeReport(key, undefined, undefined, meta).catch(() => false);
}
const isNaamUnlocked = isReportUnlocked; // Namakarana keys start with 'naam|' (naamKey in screens/naam.ts)
// Website purchases (Stripe Checkout, app/webpay.ts). Never inside the Play app: Play Billing is the only rail there.
// Paying leaves the page, so the muhurta search is parked in sessionStorage and picked up again on the way back.
const PENDING_REQ_KEY = 'shubhdate.pendingReq';
async function webShop(): Promise<WebShop | null> {
  // A screen asks for the website's shop only when Play Billing gave it nothing. Inside the Play app that is a
  // failure to load prices, never a reason to show Stripe (buy-slot.ts shows "could not load, try again").
  if (await isPlayApp()) {
    // The website in Chrome on a phone that has the Play app: point to the app, not "check your connection".
    const inBrowserTab = (() => { try { return matchMedia('(display-mode: browser)').matches; } catch { return false; } })();
    if (chromeTabWithApp({ referrer: document.referrer, search: location.search, local, inBrowserTab })) throw new PurchaseError('use_app');
    throw new PurchaseError('PlayBillingUnavailable');
  }
  const o = await webOffer();
  if (o.failed) throw new PurchaseError('offline');
  if (!o.enabled) return null;
  return {
    prices: o.prices,
    buy: async (sku, back) => {
      // A payment made earlier may still be unconfirmed (the buyer did not come back through Stripe's return link).
      // Ask about it before opening a second checkout, so the buy button never invites a second charge.
      const p = await checkPendingBeforeCheckout();
      if (p.state === 'unlocked') { showWebUnlocked(p.restoreCode); return; }
      if (p.state === 'wait') { showPayError({ err: p.err, retry: () => { void confirmWebPurchase(true); } }); return; }
      if (p.state === 'other_device') { showPayError({ err: p.err }); return; }
      try { if (back === 'report' && lastReq) sessionStorage.setItem(PENDING_REQ_KEY, JSON.stringify(lastReq)); } catch { /* storage blocked: the buyer searches again after paying */ }
      await startWebCheckout(sku, back);
    },
    restore: restoreWebPurchase,
  };
}
function resumePendingReport() {
  try {
    const raw = sessionStorage.getItem(PENDING_REQ_KEY); if (!raw) return;
    // While a payment is still waiting to be confirmed the parked search is kept, so a reload lands on the same report.
    if (!/[?&]paid=/.test(location.search) && !pendingPaidSession()) sessionStorage.removeItem(PENDING_REQ_KEY);
    const req = JSON.parse(raw);
    if (validReq(req)) lastReq = req;
  } catch { /* nothing to resume */ }
}
/** Confirm a website payment with the Worker, then show the unlocked screen. The session id comes from Stripe's
 *  return link ("?paid=<session>") or, when an earlier try did not get through, from storage (webpay.ts keeps it until
 *  the claim succeeds). Runs on every start and from "Try again". A failure right after paying, or after "Try again",
 *  opens the sheet that stays; a quiet retry on a later start does not nag (Settings → Purchases offers it again). */
let confirmingWeb = false;
async function confirmWebPurchase(manual = false): Promise<void> {
  const fromLink = takePaidSession();
  const session = fromLink ?? pendingPaidSession();
  if (!session || confirmingWeb) return;
  if (fromLink) markBought(); // Stripe sent the buyer back: from now on every start asks the Worker what this device owns
  confirmingWeb = true;
  try {
    const r = await claimWebPurchase(session);
    forgetPaidSession();
    showWebUnlocked(r.restoreCode);
  } catch (e: any) {
    const err = String(e?.code ?? e?.message ?? 'error');
    const final = isFinalClaimError(err);
    // A session kept when the browser left for Stripe stays while its page can still be paid ("not paid" yet).
    if (dropsPaidSession(err)) forgetPaidSession();
    if (fromLink || manual) showPayError({ err, retry: final ? undefined : () => { void confirmWebPurchase(true); } });
  } finally { confirmingWeb = false; }
}
/** A website payment was confirmed: unlock the screen, and show a Family plan's restore code. */
function showWebUnlocked(restoreCode: string | null) {
  try { sessionStorage.removeItem(PENDING_REQ_KEY); } catch { /* storage blocked */ }
  toast(t('report.unlocked')); route();
  if (restoreCode) sheet(`<h3>${esc(t('report.webCodeTitle'))}</h3><p class="small muted">${esc(t('report.webCodeBody'))}</p><p style="font:600 26px/1.3 ui-monospace,Consolas,monospace;letter-spacing:0.06em;text-align:center;margin:14px 0;user-select:all">${esc(restoreCode)}</p><button class="btn btn-gold" data-close type="button">OK</button>`, root => root.querySelector('button[data-close]')?.addEventListener('click', closeSheet));
}
/** "Restore purchases": claim what Google Play still holds for this phone, confirm a website payment that is still
 *  waiting, then ask the Worker what this device owns. true when the device ends up with a purchase. */
async function restoreAll(): Promise<boolean> {
  try { await restorePurchases(); } catch { /* not the Play app, or offline */ }
  const session = pendingPaidSession();
  if (session && !(await isPlayApp().catch(() => false))) {
    try { await claimWebPurchase(session); forgetPaidSession(); } catch (e: any) { if (dropsPaidSession(e?.code)) forgetPaidSession(); }
  }
  await refreshIfStale({ force: true }).catch(() => null);
  return !!(await loadEntitlement().catch(() => null));
}
/** A purchase or its confirmation failed. Not a toast: a sheet that stays until it is closed, says plainly what
 *  happened, that trying again cannot charge twice, and offers "Try again" and "Restore purchases". */
function showPayError(o: { err: string; retry?: () => void; stage?: 'start' }) {
  const why = o.stage === 'start' ? t('pay.errStart', { err: o.err }) : o.err === 'offline' ? t('pay.errOffline') : o.err === 'pending' ? t('pay.errPending') : o.err === 'claimed_by_other_device' ? t('pay.errOtherDevice') : t('pay.errOther', { err: o.err });
  sheet(`<h3>${esc(t(o.stage === 'start' ? 'pay.startTitle' : 'pay.errTitle'))}</h3><p class="small">${esc(why)}</p><p class="small muted">${esc(t('pay.errSafe'))}</p>
    <div class="row" style="border:0;gap:8px;flex-wrap:wrap;justify-content:flex-start">${o.retry ? `<button class="btn btn-gold btn-small" id="pe-retry" type="button">${esc(t('buy.retry'))}</button>` : ''}<button class="btn btn-outline btn-small" id="pe-restore" type="button">${esc(t('report.restore'))}</button><button class="btn btn-outline btn-small" id="pe-close" type="button">${esc(t('common.close'))}</button></div>`, root => {
    root.querySelector('#pe-retry')?.addEventListener('click', () => { closeSheet(); o.retry!(); });
    root.querySelector('#pe-restore')!.addEventListener('click', async e => {
      (e.currentTarget as HTMLButtonElement).disabled = true;
      const ok = await restoreAll();
      closeSheet(); toast(t(ok ? 'pay.restoredOk' : 'pay.restoredNone')); if (ok) route();
    });
    root.querySelector('#pe-close')!.addEventListener('click', closeSheet);
  });
}
async function isShagunUnlocked(): Promise<boolean> {
  if (devReport()) return true;
  return isEntitled(['shagun_pro', 'family_annual']);
}
const reportKey = () => lastReq ? `${lastReq.event}|${lastReq.from}|${lastReq.to}|${lastReq.place.lat.toFixed(2)},${lastReq.place.lon.toFixed(2)}` : '';

// ---------- Desktop-Only Backdrop & Live Side Rails (>= 1100px) ----------
function initDesktopBackdrop() {
  const bg = document.getElementById('desk-bg');
  if (!bg) return;
  const ring = skyWheel;
  bg.innerHTML = ring('left') + ring('right');
}
let railKey = '';
async function updateDesktopRails(force = false, nowOnly = false) {
  if (typeof window === 'undefined' || window.innerWidth < 1100 || !S.onboarded) return;
  const left = document.getElementById('rail-left');
  const right = document.getElementById('rail-right');
  if (!left || !right) return;
  const date = todayIso();
  const key = `${date}|${S.city.lat}|${S.city.lon}|${S.lang}|${S.region}|${S.monthSystem}`;
  if (!force && railKey === key && left.innerHTML) return;
  railKey = key;
  try {
    const [d, fests] = await Promise.all([
      dayCached(date, place(), engineOpts(), S.lang, birthReq()),
      festivalsFor(date, addIso(date, 90)).catch(() => [])
    ]);
    if (railKey !== key) return;
    const now = Date.now();
    const inWin = (w: any) => w && now >= new Date(w.start).getTime() && now < new Date(w.end).getTime();
    const allChog = [...(d.kala?.choghadiya?.day ?? []), ...(d.kala?.choghadiya?.night ?? [])];
    const curChog = allChog.find(inWin) ?? allChog[0];
    const chogPct = curChog ? Math.max(6, Math.min(100, Math.round(((now - new Date(curChog.start).getTime()) / Math.max(1, new Date(curChog.end).getTime() - new Date(curChog.start).getTime())) * 100))) : 50;
    const allHora = [...(d.kala?.hora?.day ?? []), ...(d.kala?.hora?.night ?? [])];
    const curHora = allHora.find(inWin) ?? allHora[0];
    const rahuNow = inWin(d.kala?.rahuKaal);
    const abhiNow = inWin(d.kala?.abhijit);

    // Sun position along daylight arc
    const sr = d.sunrise ? new Date(d.sunrise).getTime() : now - 3600000;
    const ss = d.sunset ? new Date(d.sunset).getTime() : now + 3600000;
    const sun = sunCurve(sr, ss, now, fmtTime(new Date((sr + ss) / 2).toISOString()));
    const masa = S.monthSystem === 'amanta' ? d.masa.amanta : d.masa.purnimanta;

    left.innerHTML = `
      <div class="rail-card pulse">
        <div class="rail-hdr"><span class="live-badge"><span class="live-dot"></span> ${esc(t('today.now'))} · ${esc(S.city.name)}</span><span class="small muted">${esc(d.vara.label)}</span></div>
        ${curChog ? `<div class="rail-slot">
          <div class="row" style="border:0;padding:0"><span class="small muted">${esc(t('today.choghadiya'))}</span><span class="pill ${curChog.quality === 'good' ? 'good' : curChog.quality === 'avoid' ? 'avoid' : 'info'}" style="margin:0">${esc(curChog.label)}</span></div>
          <div class="rail-slot-title">${fmtTime(curChog.start)} – ${fmtTime(curChog.end)}</div>
          <div class="slot-bar"><span style="width:${chogPct}%"></span></div>
        </div>` : ''}
        <div class="row"><span class="k">${esc(t('today.hora'))}</span><span class="v"><b>${esc(curHora?.label ?? '—')}</b></span></div>
        <div class="row"><span class="k">${esc(t('today.rahu'))}</span><span class="v"><span class="pill ${rahuNow ? 'avoid' : 'info'}" style="margin:0">${d.kala.rahuKaal ? `${fmtTime(d.kala.rahuKaal.start)}–${fmtTime(d.kala.rahuKaal.end)}` : '—'}</span></span></div>
        ${d.kala.abhijit ? `<div class="row"><span class="k">${esc(t('today.abhijit'))}</span><span class="v"><span class="pill ${abhiNow ? 'good' : 'info'}" style="margin:0">${fmtTime(d.kala.abhijit.start)}–${fmtTime(d.kala.abhijit.end)}</span></span></div>` : ''}
      </div>
      <div class="rail-card sky">
        <div class="label">${esc(t('today.sunrise'))} &amp; ${esc(t('today.sunset'))}</div>
        <div class="sun-ends"><div><span class="small muted">☀ ${esc(t('today.sunrise'))}</span><b>${fmtTime(d.sunrise)}</b></div><div><span class="small muted">${esc(t('today.sunset'))} 🌇</span><b>${fmtTime(d.sunset)}</b></div></div>
        ${sun.svg}
        <div class="sun-ends foot"><div><span class="small muted">${esc(t('today.day'))}</span><b>${hoursMinutes(sun.dayMs)}</b></div><div><span class="small muted">${esc(t('today.night'))}</span><b>${hoursMinutes(sun.nightMs)}</b></div></div>
        <div class="row"><span class="k">${esc(t('today.tithi'))}</span><span class="v small"><b>${esc(d.tithi[0]?.label ?? '')}</b></span></div>
        <div class="row"><span class="k">${esc(t('today.nakshatra'))}</span><span class="v small"><b>${esc(d.nakshatra[0]?.label ?? '')}</b></span></div>
        <div class="row"><span class="k">${esc(t('today.masa'))}</span><span class="v small">${esc(masa.label)} · ${esc(d.pakshaLabel)}</span></div>
        <div class="row"><span class="k">${esc(t('today.moonSign'))}</span><span class="v small">${esc(d.moonRashi.label)}</span></div>
      </div>`;

    if (nowOnly) return; // the minute tick: the right rail (install, festivals, promo) has nothing that moves
    const upcoming = (fests || []).filter((f: any) => !VRATS.includes(f.id) && f.date >= date).slice(0, 4);
    const diffDays = (iso: string) => Math.round((Date.parse(iso) - Date.parse(date)) / 86400000);
    const cntLabel = (iso: string) => { const n = diffDays(iso); return n <= 0 ? t('today.todayBtn') : n === 1 ? '+1d' : `+${n}d`; };

    right.innerHTML = `
      <div class="rail-card app-promo">
        <div class="label">📲 ${esc(t('common.install'))}</div>
        <h3 style="margin:4px 0 6px">ShubhDate on Desktop &amp; Phone</h3>
        <p class="small muted" style="margin:0 0 10px">${esc(t('ios.sub'))}</p>
        ${!isStandalone() ? `<button class="btn btn-gold btn-small" id="rail-install" type="button" style="width:100%">📲 ${esc(t('common.install'))}</button>` : ''}
        <div class="qr-wrap">${qrSvg()}<div><div class="label">Scan for Phone</div><p class="small muted" style="margin:4px 0 0">Point your iPhone or Android camera here to install on your phone.</p></div></div>
        <div class="store-row">
          <a class="btn btn-outline btn-small" href="${PLAY_URL}" target="_blank" rel="noopener" style="flex:1;text-align:center">▶ Google Play</a>
          <button class="btn btn-outline btn-small" id="rail-ios" type="button" style="flex:1">🍎 iPhone</button>
        </div>
      </div>
      <div class="rail-card fest">
        <div class="rail-hdr"><div class="label">🪔 ${esc(t('fest.title'))}</div><a href="#/festivals" class="small">All ›</a></div>
        ${upcoming.length ? upcoming.map((f: any) => `<a href="#/festivals" class="fest-mini"><div><div style="font-weight:500;font-size:14px">${esc(f.name)}</div><div class="small muted">${esc(fmtDate(f.date))}</div></div><span class="fest-cnt">${esc(cntLabel(f.date))}</span></a>`).join('') : `<p class="small muted">—</p>`}
      </div>
      <div class="rail-card">
        <div class="label">✦ ${esc(t('muhurta.title'))}</div>
        <div class="quick-chips">
          <a class="quick-chip" href="#/muhurta">💍 Vivaha</a>
          <a class="quick-chip" href="#/muhurta">🏠 Griha Pravesh</a>
          <a class="quick-chip" href="#/muhurta">🚗 Vahana</a>
          <a class="quick-chip" href="#/naam">👶 Naam Karan</a>
          <a class="quick-chip" href="#/milan">💞 Guna Milan</a>
        </div>
      </div>
      <div id="graha-rail"></div>`;
    void mountGrahaPromo(right.querySelector('#graha-rail'), 'rail', 'rail-card');
    right.querySelector('#rail-install')?.addEventListener('click', triggerInstall);
    right.querySelector('#rail-ios')?.addEventListener('click', showIosInstallSheet);
  } catch { /* ignore background rail errors */ }
}

// ---------- Router ----------
function updateChrome() {
  document.documentElement.lang = S.lang === 'hinglish' ? 'en' : S.lang;
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t((el as HTMLElement).dataset.i18n!); });
  const chip = document.getElementById('city-chip')!; chip.textContent = `📍 ${S.city.name}`;
  syncInstallBtn();
  updateDesktopRails(true);
}
// Each navigation gets a number; an async screen that finishes after the user moved on must not paint.
let navSeq = 0;
const isStale = (seq: number) => seq !== navSeq;
function route() {
  navSeq++;
  closeReport();
  abandonPending();
  const hash = location.hash || '#/today';
  const [, path, arg, ...rest] = hash.split('/');
  const cameFrom = document.body.dataset.route;
  document.querySelectorAll('.tabbar a').forEach(a => a.classList.toggle('active', (a as HTMLElement).dataset.tab === path));
  document.getElementById('tabbar')!.style.display = S.onboarded ? '' : 'none';
  document.body.dataset.onboard = S.onboarded ? '1' : '0';
  document.body.dataset.route = path || 'today';
  closeSheet();
  if (!S.onboarded && path !== 'about' && path !== 'privacy') return renderWelcome();
  updateDesktopRails();
  window.scrollTo(0, 0);
  switch (path) {
    case 'muhurta': return renderMuhurta(arg, rest[0], returnsToResults(cameFrom));
    case 'result': return renderResult(Number(arg));
    case 'naam': return renderNaam(view, { isCurrent: ((q) => () => !isStale(q))(navSeq), t, lang: S.lang, region: S.region, base: BASE, city: S.city, esc, fmtTime, fmtDate, scoreRing, toast, call, pickCity: cityPicker, webShop, payError: showPayError, isUnlocked: isNaamUnlocked, onFirstFullRender: (key, form) => useReportCredit(key, { req: form, label: '', city: form.city.name }) });
    case 'milan': return renderMilan(view, { isCurrent: ((q) => () => !isStale(q))(navSeq), t, lang: S.lang, city: S.city, esc, toast, call, pickCity: cityPicker, base: BASE, fmtDate, webShop, payError: showPayError, isUnlocked: isReportUnlocked, onFirstFullRender: (key, form) => useReportCredit(key, { req: form, label: '', city: form.bride.city.name === form.groom.city.name ? form.bride.city.name : `${form.bride.city.name} · ${form.groom.city.name}` }) });
    case 'shagun': return renderShagun(view, { isCurrent: ((q) => () => !isStale(q))(navSeq), t, lang: S.lang, base: BASE, esc, fmtDate, toast, sheet, closeSheet, isUnlocked: isShagunUnlocked, sub: arg ? [arg, ...rest].join('/') : undefined });
    case 'report': {
      // The key and the request are fixed here, for this render: every check and the credit use the same report.
      // A search made before the month system was sent with it (or reopened from My reports) gets today's setting.
      const key = reportKey(), req = lastReq && !lastReq.monthSystem ? { ...lastReq, monthSystem: S.monthSystem } : lastReq;
      return renderReport(view, { isCurrent: ((q) => () => !isStale(q))(navSeq), t, lang: S.lang, tz: tz(), cityName: S.city.name, region: S.region, base: BASE, esc, fmtTime, fmtTimeD, fmtDate, scoreRing, toast, call, lastReq: req, reportKey: key, webShop, payError: showPayError, access: () => muhurtaAccess(key), useCredit: (info) => useReportCredit(key, { req, label: info.label, city: info.city }) });
    }
    case 'festivals': return renderFestivals(arg, rest[0]);
    case 'saved': return renderSaved();
    case 'settings': return renderSettings();
    case 'about': view.innerHTML = aboutHtml(t); return;
    case 'privacy': view.innerHTML = privacyHtml(t); return;
    default: return renderToday();
  }
}
window.addEventListener('hashchange', route);
window.addEventListener('resize', () => updateDesktopRails());
document.getElementById('city-chip')!.addEventListener('click', () => cityPicker(setCity));
document.getElementById('top-install')?.addEventListener('click', triggerInstall);
initDesktopBackdrop();
updateChrome();
resumePendingReport();
route();
// Paid but not unlocked: recovery on every start, one step after the other so none overwrites another's result.
// 1. a website payment still waiting to be confirmed (Stripe's return link, or a session kept from an earlier try);
// 2. inside the Play app, purchases Google Play holds that this device has not unlocked yet;
// 3. the Worker's current answer for this device when the cached token is stale or expired, or this device has
//    bought before (also how a refund locks the report again).
// A screen that shows purchase state is drawn again only if the entitlement actually changed.
(async () => {
  // staleness is part of it: a refreshed token may spend an unused credit that the stale one could not (review B8)
  const mark = async () => { const r = await loadEntitlement().catch(() => null), e = r?.entitlement; return e ? `${e.sku}|${e.credits ?? 0}|${e.naam ?? 0}|${e.shagun ? 1 : 0}|${e.exp}|${r!.stale ? 1 : 0}` : ''; };
  await confirmWebPurchase().catch(() => null);
  const before = await mark();
  await restoreSilently().catch(() => 0);
  await refreshIfStale().catch(() => null);
  if ((await mark()) !== before && ['report', 'naam', 'milan', 'shagun', 'saved', 'settings'].includes(location.hash.split('/')[1] ?? '')) route();
})();
void keepReminders(); // a change made offline, or a city changed before the app told the server (syncReminders)
// "Today" follows the calendar: on return to the foreground and each minute while visible (see onClockTick).
document.addEventListener('visibilitychange', onClockTick);
setInterval(onClockTick, 60_000);
if ('serviceWorker' in navigator) {
  // When a new service worker takes over (new deploy), reload once so the page and its assets match the new build.
  const hadController = !!navigator.serviceWorker.controller; let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${BASE}sw.js`, { updateViaCache: 'none' }).then(reg => {
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => null); });
    }).catch(() => null);
  });
}
if ('storage' in navigator && 'persist' in navigator.storage) navigator.storage.persist().catch(() => null);
