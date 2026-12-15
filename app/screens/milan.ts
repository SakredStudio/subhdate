// Guna Milan screen (#/milan), free: two births -> janma Moon of each -> the 8 kootas out of 36, as Drik Panchang
// shows the raw score, with Nadi/Bhakoot notes and Mangal dosha kept apart from the number.
// Both births stay on this device (localStorage); the engine runs in the Web Worker (op 'milan').
// Paid: the Compatibility Report, a printable deck (report-shell.ts) bought with the one-time report credit
// (report_single, the same product as a Muhurta Report); its key starts with 'milan|' (milanKey).
import { getDeviceId, loadEntitlement } from '../entitlement.ts';
import { openManageSubscriptions } from '../billing.ts';
import type { WebShop } from '../webpay.ts';
import { fillBuySlot, buyLoadingHtml, type PayErr } from './buy-slot.ts';
import { nakReading } from './nak-reading.ts';
import { padaText, milanTotalText, milanRange } from './pada.ts';
import { loadReportFonts, reportDeck, reportToolbar, mountReport, closeReport, slideTitle, label, heading, kv, list, chunk, licenceRef } from './report-shell.ts';

export interface MilanCity { name: string; lat: number; lon: number; tz: string; region?: string }
export interface MilanPerson { date: string; time: string | null; unk: boolean; city: MilanCity }
export interface MilanForm { bride: MilanPerson; groom: MilanPerson }
export interface MilanCtx {
  isCurrent?: () => boolean;
  t: (k: string, p?: Record<string, string | number>) => string;
  lang: string; city: MilanCity;
  esc: (s: any) => string;
  toast: (m: string) => void;
  call: (op: string, args: any) => Promise<any>;
  pickCity: (onPick: (c: MilanCity) => void) => void;
  /** app base path (report logo and cover art) */
  base?: string;
  fmtDate?: (iso: string) => string;
  /** asked with this pair's report key (milanKey): a report that already used a credit stays unlocked */
  isUnlocked?: (key: string) => Promise<boolean>;
  /** called when "Open report" is tapped; main.ts uses a credit the first time and lists it under "My reports".
   *  Resolves false when no credit is left (the report must not open). */
  onFirstFullRender?: (key: string, form: MilanForm) => Promise<boolean> | boolean | void;
  /** the website's Stripe checkout; resolves null while it is not set up, rejects when its prices could not be loaded or this is the Play app */
  webShop?: () => Promise<WebShop | null>;
  /** the error sheet that stays (a failed purchase or confirmation) */
  payError?: (e: PayErr) => void;
}

const FORM_KEY = 'shubhdate.milan';
export const SIDES = ['bride', 'groom'] as const;
type Side = typeof SIDES[number];

const isCity = (c: any): c is MilanCity => !!c && typeof c.name === 'string' && Number.isFinite(c.lat) && Number.isFinite(c.lon) && typeof c.tz === 'string';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/, TIME_RE = /^\d{2}:\d{2}$/;

/** Reads a stored form, keeping only well-formed fields; anything odd falls back to the default city / empty. */
export function parseMilanForm(raw: string | null, fallback: MilanCity): MilanForm {
  let o: any = null;
  try { o = JSON.parse(raw || 'null'); } catch { o = null; }
  const person = (p: any): MilanPerson => ({
    date: typeof p?.date === 'string' && DATE_RE.test(p.date) ? p.date : '',
    time: typeof p?.time === 'string' && TIME_RE.test(p.time) ? p.time : null,
    unk: p?.unk === true,
    city: isCity(p?.city) ? { name: p.city.name, lat: p.city.lat, lon: p.city.lon, tz: p.city.tz, region: typeof p.city.region === 'string' ? p.city.region : undefined } : fallback,
  });
  return { bride: person(o?.bride), groom: person(o?.groom) };
}

/** The engine's Birth for one person: no time when unknown or empty (the engine then reads the whole day). */
export const toBirth = (p: MilanPerson) => ({ date: p.date, time: p.unk ? null : (p.time || null), place: { name: p.city.name, lat: p.city.lat, lon: p.city.lon, tz: p.city.tz } });

/** "My reports": put a stored pair back into the form, so opening #/milan scores it (and shows its paid report) again.
 *  Only a pair that reproduces the paid key is stored, so no new credit is used. */
export function openSavedMilan(raw: unknown): boolean {
  const f = parseMilanForm(JSON.stringify(raw ?? null), { name: '', lat: NaN, lon: NaN, tz: '' });
  if (!f.bride.date || !f.groom.date || !isCity(f.bride.city) || !isCity(f.groom.city)) return false;
  localStorage.setItem(FORM_KEY, JSON.stringify(f));
  return true;
}

/** The paid report's key: both births as the engine reads them (an unknown time counts as 'x'), bride first.
 *  Starts with 'milan|' so it uses the one-time report credit and is listed as a compatibility report. */
export function milanKey(f: MilanForm): string {
  const one = (p: MilanPerson) => { const b = toBirth(p); return `${b.date}|${b.time || 'x'}|${b.place.lat.toFixed(2)},${b.place.lon.toFixed(2)}`; };
  return `milan|${one(f.bride)}|${one(f.groom)}`;
}

/** Plain text for WhatsApp / copy. `range`: the lowest and highest total missing birth times allow (R14). */
export function shareText(total: number, bandLabel: string, t: MilanCtx['t'], range?: [number, number] | null): string {
  const text = t('milan.shareText', { score: String(total), band: bandLabel, url: 'https://shubhdate.sakredstudio.ca/#/milan' });
  return range ? `${text}\n${t('milan.shareRange', { min: String(range[0]), max: String(range[1]) })}` : text;
}

const fmtPts = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function renderMilan(view: HTMLElement, c: MilanCtx) {
  const { t, esc } = c;
  const f = parseMilanForm(localStorage.getItem(FORM_KEY), c.city);
  let seq = 0;

  const personCard = (s: Side) => {
    const p = f[s];
    return `<div class="card" data-side="${s}">
      <div class="label">${s === 'bride' ? '👰' : '🤵'} ${t('milan.' + s)}</div>
      <div class="grid2"><div class="field"><label>${t('naam.dob')}</label><input class="m-date" type="date" min="1900-01-01" max="2100-12-31" value="${esc(p.date)}"></div>
      <div class="field m-time-field"><label>${t('naam.tob')}</label><input class="m-time" type="time" value="${esc(p.time ?? '')}" ${p.unk ? 'disabled' : ''}></div></div>
      <div class="toggle m-unk-row"><span>${t('naam.timeUnknown')}</span><div class="switch m-unk ${p.unk ? 'on' : ''}" role="switch" aria-checked="${p.unk}"></div></div>
      <div class="field"><label>${t('naam.city')}</label><button class="btn btn-outline m-city" type="button">${esc(p.city.name)}${p.city.region ? ` · ${esc(p.city.region)}` : ''}</button></div>
    </div>`;
  };

  view.innerHTML = `<h1>${t('milan.title')}</h1><p class="muted small">${t('milan.intro')}</p>
    ${personCard('bride')}${personCard('groom')}
    <p class="small muted">${t('milan.rolesNote')}</p>
    <p class="small muted">🔒 ${t('milan.privacy')} <a href="${c.lang === 'hi' ? 'hi/kundli-milan/' : c.lang === 'gu' ? 'gu/guna-melap/' : 'kundli-matching/'}">${t('milan.howItWorks')}</a></p>
    <div class="row" style="border:0;gap:8px"><button class="btn btn-gold" id="m-go" type="button">✦ ${t('milan.go')}</button><button class="btn btn-outline btn-small" id="m-clear" type="button">${t('settings.clearBirth')}</button></div>
    <div id="m-out"></div>`;

  const card = (s: Side) => view.querySelector(`[data-side="${s}"]`) as HTMLElement;
  const read = (s: Side): MilanPerson => {
    const el = card(s);
    const unk = el.querySelector('.m-unk')!.classList.contains('on');
    const time = (el.querySelector('.m-time') as HTMLInputElement).value;
    return { date: (el.querySelector('.m-date') as HTMLInputElement).value, time: unk || !TIME_RE.test(time) ? null : time, unk, city: f[s].city };
  };
  const setUnk = (s: Side, on: boolean) => {
    const el = card(s); const sw = el.querySelector('.m-unk')!;
    sw.classList.toggle('on', on); sw.setAttribute('aria-checked', String(on));
    (el.querySelector('.m-time') as HTMLInputElement).disabled = on;
  };
  const goBtn = view.querySelector('#m-go') as HTMLButtonElement;
  const out = view.querySelector('#m-out') as HTMLElement;

  const run = async (scroll: boolean) => {
    const form: MilanForm = { bride: read('bride'), groom: read('groom') };
    if (!DATE_RE.test(form.bride.date) || !DATE_RE.test(form.groom.date)) { if (scroll) c.toast(t('milan.noBirth')); return; }
    localStorage.setItem(FORM_KEY, JSON.stringify(form));
    const my = ++seq;
    out.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>';
    if (scroll) out.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    goBtn.disabled = true;
    try {
      const r = await c.call('milan', { bride: toBirth(form.bride), groom: toBirth(form.groom), lang: c.lang });
      if (my !== seq || c.isCurrent?.() === false) return;
      void renderResult(out, form, r, c);
      if (scroll) out.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e: any) {
      if (my === seq) out.innerHTML = `<div class="card">${esc(t('milan.error'))} <span class="small muted">${esc(e?.message ?? '')}</span></div>`;
    } finally {
      if (my === seq) goBtn.disabled = false;
    }
  };
  const rerunIfShown = () => { if (out.childElementCount) void run(false); };

  for (const s of SIDES) {
    const el = card(s);
    el.querySelector('.m-unk-row')!.addEventListener('click', () => { setUnk(s, !el.querySelector('.m-unk')!.classList.contains('on')); rerunIfShown(); });
    el.querySelector('.m-time-field')!.addEventListener('click', () => {
      if (el.querySelector('.m-unk')!.classList.contains('on')) { setUnk(s, false); const ti = el.querySelector('.m-time') as HTMLInputElement; ti.focus(); (ti as any).showPicker?.(); }
    });
    el.querySelector('.m-city')!.addEventListener('click', () => c.pickCity(ci => {
      f[s].city = ci;
      (el.querySelector('.m-city') as HTMLElement).textContent = `${ci.name}${ci.region ? ` · ${ci.region}` : ''}`;
      rerunIfShown();
    }));
    el.querySelector('.m-date')!.addEventListener('change', rerunIfShown);
    el.querySelector('.m-time')!.addEventListener('change', rerunIfShown);
  }
  goBtn.addEventListener('click', () => { void run(true); });
  view.querySelector('#m-clear')!.addEventListener('click', () => {
    seq++; localStorage.removeItem(FORM_KEY); goBtn.disabled = false;
    for (const s of SIDES) {
      const el = card(s);
      (el.querySelector('.m-date') as HTMLInputElement).value = ''; (el.querySelector('.m-time') as HTMLInputElement).value = '';
      setUnk(s, false); f[s].city = c.city;
      (el.querySelector('.m-city') as HTMLElement).textContent = `${c.city.name}${c.city.region ? ` · ${c.city.region}` : ''}`;
    }
    out.innerHTML = '';
  });

  if (f.bride.date && f.groom.date) void run(false);
}

async function renderResult(out: HTMLElement, form: MilanForm, r: any, c: MilanCtx) {
  const { t, esc } = c;
  const bandLabel = t('milan.band.' + r.band);
  // with no birth time the pada is not known: list the padas the Moon touched, never one as fact (R14)
  const moon = (s: any) => `${esc(s.nakshatraLabel)} · ${esc(padaText(s, t))} · ${esc(s.rashiLabel)}`;
  const range = milanRange(r);
  const mangal = (v: boolean | null) => v === null ? t('milan.mangalUnknown') : v ? t('milan.mangalYes') : t('milan.mangalNo');
  const rows = r.kootas.map((k: any) => `<details class="milan-koota">
      <summary><span class="milan-kname">${esc(k.name)}</span><span class="small muted milan-kvals">${esc(k.bride)} · ${esc(k.groom)}</span><b class="milan-kpts ${k.score === 0 ? 'zero' : k.score === k.max ? 'full' : ''}">${fmtPts(k.score)}/${k.max}</b></summary>
      <p class="small muted">${esc(k.detail)}</p>
    </details>`).join('');
  out.innerHTML = `${r.ambiguous ? `<div class="banner">${t('milan.ambiguous')}</div>` : ''}
    <div class="card gold milan-hero">
      <div class="label">${t('milan.score')}</div>
      <div class="milan-total"><b>${fmtPts(r.total)}</b><span>/ 36</span></div>
      ${range ? `<p class="small milan-range">${esc(milanTotalText(r, t, fmtPts))}</p>` : ''}
      <div class="milan-band band-${esc(r.band)}">${esc(bandLabel)}</div>
      <div class="row"><span class="k">👰 ${t('milan.bride')}</span><span class="v">${moon(r.bride)}</span></div>
      <div class="row"><span class="k">🤵 ${t('milan.groom')}</span><span class="v">${moon(r.groom)}</span></div>
      <div class="row" style="border:0;gap:8px;justify-content:flex-start;margin-top:8px"><button class="btn btn-gold btn-small" id="m-share" type="button">${t('milan.share')}</button></div>
    </div>
    <div class="card"><div class="label">${t('milan.kootas')}</div><p class="small muted">${t('milan.tapKoota')}</p>${rows}
      <div class="milan-koota milan-sum"><span class="milan-kname">${t('milan.total')}</span><b class="milan-kpts">${fmtPts(r.total)}/36</b></div>
      ${range ? `<p class="small muted">${esc(milanTotalText(r, t, fmtPts))}</p>` : ''}</div>
    <div class="card"><div class="label">${t('milan.notes')}</div>
      ${r.notes.length ? `<ul class="small milan-notes">${r.notes.map((n: string) => `<li>${esc(n)}</li>`).join('')}</ul>` : `<p class="small">${t('milan.noNotes')}</p>`}
    </div>
    <div class="card"><div class="label">${t('milan.mangal')}</div>
      <div class="row"><span class="k">👰 ${t('milan.bride')}</span><span class="v">${mangal(r.mangal.bride)}</span></div>
      <div class="row"><span class="k">🤵 ${t('milan.groom')}</span><span class="v">${mangal(r.mangal.groom)}</span></div>
      <p class="small muted">${esc(r.mangal.note)}</p>
    </div>
    <div id="m-report-slot"></div>
    <p class="small dim">${t('milan.method')}</p>
    <p class="small muted">${t('milan.disclaimer')}</p>`;
  out.querySelector('#m-share')!.addEventListener('click', async () => {
    const text = shareText(r.total, bandLabel, t, range);
    const nav: any = navigator;
    try {
      if (nav.share) await nav.share({ text });
      else { await nav.clipboard?.writeText(text); c.toast(t('common.copied')); }
    } catch { /* cancelled */ }
  });
  await reportCard(out, form, r, c);
}

// ---- The paid report card under the free result: "Open report" when this pair is unlocked, else the buy block ----
async function reportCard(out: HTMLElement, form: MilanForm, r: any, c: MilanCtx) {
  const { t } = c;
  if (!c.isUnlocked) return; // no shop wired (tests, or a host without payments): the free screen only
  const key = milanKey(form);
  const unlocked = await c.isUnlocked(key).catch(() => false);
  const ent = unlocked ? await loadEntitlement().catch(() => null) : null;
  if (c.isCurrent?.() === false) return;
  const slot = out.querySelector<HTMLElement>('#m-report-slot');
  if (!slot) return;
  slot.innerHTML = `<div class="card ${unlocked ? '' : 'gold'}"><div class="label">📄 ${t('milan.report')}</div><p class="small">${t('milan.reportIntro')}</p>
    ${unlocked ? `<button class="btn btn-gold" id="m-report" type="button">📄 ${t('naam.openReport')}</button>${ent?.entitlement.sku === 'family_annual' && ent.entitlement.source === 'play' ? `<p class="small muted"><a href="#" id="m-manage">${t('settings.manageSub')}</a></p>` : ''}` : `<div id="m-buy-slot">${buyLoadingHtml(t)}</div>`}</div>`;
  // The credit is spent here, on the tap, and the report opens only if it really was (another tab may have used the
  // last credit since this card was painted): otherwise the card is painted again, locked. Review B10 item 14.
  slot.querySelector('#m-report')?.addEventListener('click', async e => {
    (e.currentTarget as HTMLButtonElement).disabled = true;
    const ok = (await Promise.resolve(c.onFirstFullRender?.(key, form)).catch(() => false)) !== false;
    if (c.isCurrent?.() === false) return;
    if (ok) renderMilanReport(form, r, c); else void reportCard(out, form, r, c);
  });
  slot.querySelector('#m-manage')?.addEventListener('click', e => { e.preventDefault(); openManageSubscriptions(); });
  const buySlot = slot.querySelector<HTMLElement>('#m-buy-slot');
  if (buySlot) void fillBuySlot({ slot: buySlot, single: 'report_single', singleLabelKey: 'milan.buy', scopeKey: 'milan.scopeNote', back: 'milan', t, toast: c.toast, payError: c.payError, webShop: c.webShop, isCurrent: c.isCurrent, onUnlocked: () => { void reportCard(out, form, r, c); } });
}

/** What each koota looks at, in plain words (milan.k.<id>). */
export const KOOTA_IDS = ['varna', 'vashya', 'tara', 'yoni', 'grahaMaitri', 'gana', 'bhakoot', 'nadi'] as const;

// ---- The paid report: the same slide deck as every other paid report (report-shell.ts) ----
function renderMilanReport(form: MilanForm, r: any, c: MilanCtx) {
  const { t, esc } = c;
  const fmtDate = c.fmtDate ?? ((iso: string) => iso);
  loadReportFonts();
  const view = document.getElementById('view')!;
  const bandLabel = t('milan.band.' + r.band);
  const both = form.bride.city.name === form.groom.city.name ? esc(form.bride.city.name) : `${esc(form.bride.city.name)} · ${esc(form.groom.city.name)}`;
  const deck = reportDeck({ base: c.base ?? './', brand: `ShubhDate · ${esc(t('milan.reportTitle'))}`, subject: both, note: esc(t('milan.privacy')), licence: esc(t('report.licence', { ref: licenceRef(getDeviceId()) })) });
  const moonLine = (s: any) => `${esc(s.nakshatraLabel)} · ${esc(padaText(s, t))}`;
  // the total with the range missing birth times allow, e.g. "36, or 21–36 depending on birth times" (R14)
  const totalLine = milanRange(r) ? esc(milanTotalText(r, t, fmtPts)) : `${fmtPts(r.total)} / 36`;
  const mangal = (v: boolean | null) => v === null ? t('milan.mangalUnknown') : v ? t('milan.mangalYes') : t('milan.mangalNo');
  const genAt = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date());

  const cover = deck.cover({
    kicker: esc(t('milan.reportTitle')), title: `${fmtPts(r.total)}<span class="rp-muted"> / 36</span>`,
    sub: milanRange(r) ? `${esc(bandLabel)} · ${totalLine}` : esc(bandLabel),
    forLine: `<span class="rp-nb">👰 ${moonLine(r.bride)}</span> · <span class="rp-nb">🤵 ${moonLine(r.groom)}</span>`,
    facts: [
      [t('milan.bride'), esc(fmtDate(form.bride.date))],
      [t('milan.groom'), esc(fmtDate(form.groom.date))],
      [t('milan.mangal'), `👰 ${esc(mangal(r.mangal.bride))}<br>🤵 ${esc(mangal(r.mangal.groom))}`],
      [t('milan.rp.notesCount'), String(r.notes.length)],
    ],
    fine: `${t('report.cover.generated')} ${esc(genAt)} · ${t('milan.rp.engine')}`,
    note: t('report.cover.onDevice'),
  });

  // The two births, side by side.
  const person = (s: 'bride' | 'groom') => {
    const p = form[s], m = r[s];
    return `<div class="rp-col top">${heading(`${s === 'bride' ? '👰' : '🤵'} ${t('milan.' + s)}`)}<div>
      ${kv(t('naam.dob'), esc(fmtDate(p.date)))}${kv(t('naam.tob'), esc(p.unk || !p.time ? t('naam.timeUnknown') : p.time))}${kv(t('naam.city'), esc(p.city.name))}
      ${kv(t('naam.janma'), `${esc(m.nakshatraLabel)} · ${esc(padaText(m, t))}`)}${kv(t('naam.rashi'), esc(m.rashiLabel))}
      ${m.padaKnown === false ? '' : kv(t('naam.moonAt'), `${Number(m.moonLongitude).toFixed(4)}° (Lahiri)`)}${kv(t('milan.mangal'), esc(mangal(r.mangal[s])))}</div></div>`;
  };
  const births = deck.slide('rp-s-milan-births', `${slideTitle(t('milan.rp.births'), r.ambiguous ? esc(t('milan.ambiguous')) : undefined)}<div class="rp-cols">${person('bride')}${person('groom')}</div>`);

  // Each janma nakshatra in a few traditional lines: symbol and deity, nature, and how it shows in a partnership.
  const naksCol = (s: 'bride' | 'groom') => { const [sym, nature, partner] = nakReading(c.lang, r[s].nakshatra);
    return `<div class="rp-col top">${heading(`${s === 'bride' ? '👰' : '🤵'} ${t('milan.' + s)} · ${esc(r[s].nakshatraLabel)}`)}
      <p class="rp-small rp-muted">${esc(sym)}</p><p>${esc(nature)}</p>
      <div class="rp-block ruled">${label(t('milan.rp.inPartnership'))}<p>${esc(partner)}</p></div></div>`; };
  const naks = deck.slide('rp-s-milan-naks', `${slideTitle(t('milan.rp.naks'), esc(t('milan.rp.naksIntro')))}<div class="rp-cols">${naksCol('bride')}${naksCol('groom')}</div>`);

  // The match at a glance: the kootas that scored well, and the ones to talk over with the pandit.
  const bar = (k: any) => `<span class="rp-kbar" aria-hidden="true"><i style="width:${Math.round(k.score / k.max * 100)}%"></i></span>`;
  const glanceItem = (k: any) => `<b>${esc(k.name)}</b> · ${fmtPts(k.score)} / ${k.max}${bar(k)}<span class="rp-small rp-muted">${esc(t('milan.k.' + k.id))}</span>`;
  const strong = r.kootas.filter((k: any) => k.score / k.max >= 0.75), weak = r.kootas.filter((k: any) => k.score / k.max < 0.5);
  const glance = deck.slide('rp-s-milan-glance', `${slideTitle(t('milan.rp.glance'), `${totalLine} · ${esc(bandLabel)}`)}
    <div class="rp-cols"><div class="rp-col top">${heading(t('milan.rp.strong'))}${strong.length ? list(strong.map(glanceItem), 'keep') : `<p>${t('milan.rp.noneStrong')}</p>`}</div>
    <div class="rp-col top">${heading(t('milan.rp.discuss'))}${weak.length ? list(weak.map(glanceItem), 'avoid') : `<p>${t('milan.rp.noneDiscuss')}</p>`}</div></div>`);

  // The score in one table (what each koota reads is on the "explained" slides), then the scale.
  const rows = r.kootas.map((k: any) => `<tr class="${k.score === 0 ? 'flag' : ''}"><td><b>${esc(k.name)}</b>${bar(k)}</td><td>${esc(k.bride)}</td><td>${esc(k.groom)}</td><td class="num ${k.score === 0 ? 'neg' : ''}">${fmtPts(k.score)} / ${k.max}</td></tr>`).join('');
  const table = deck.slide('rp-s-milan-table', `${slideTitle(t('milan.kootas'), `${totalLine} · ${esc(bandLabel)}`)}
    <table class="rp-table"><thead><tr><th>${t('milan.rp.koota')}</th><th>${t('milan.bride')}</th><th>${t('milan.groom')}</th><th class="num">${t('milan.rp.points')}</th></tr></thead>
    <tbody>${rows}<tr><td><b>${t('milan.total')}</b></td><td></td><td></td><td class="num"><b>${fmtPts(r.total)} / 36</b></td></tr></tbody></table>
    <p class="rp-small rp-muted">${t('milan.rp.scale')}</p>`);

  // Each koota explained: what it reads, both values, and how this score came out. Four to a slide.
  const kootaHtml = (k: any) => `<div class="rp-day"><div class="rp-dc-rank"><span class="rp-dc-time">${esc(k.name)}</span><b class="${k.score === 0 ? 'rp-neg' : ''}">${fmtPts(k.score)} / ${k.max}</b></div>
      <div class="rp-small">${esc(t('milan.k.' + k.id))}</div>
      <div>${kv(`👰 ${t('milan.bride')}`, esc(k.bride))}${kv(`🤵 ${t('milan.groom')}`, esc(k.groom))}</div>
      <div class="rp-small rp-muted">${esc(k.detail)}</div></div>`;
  const groups = chunk(r.kootas as any[], 4);
  const detail = groups.map((g, i) => deck.slide('rp-s-milan-kootas', `${slideTitle(t('milan.rp.explained'))}<div class="rp-daygrid">${g.map(kootaHtml).join('')}</div>`, `${both} · ${i + 1} / ${groups.length}`)).join('');

  // Doshas, cancellations and Mangal, then the method and its limits.
  const notes = deck.slide('rp-s-milan-notes', `${slideTitle(t('milan.notes'))}
    ${r.notes.length ? list(r.notes.map(esc)) : `<p>${t('milan.noNotes')}</p>`}
    <div class="rp-block ruled">${label(t('milan.mangal'))}${kv(`👰 ${t('milan.bride')}`, esc(mangal(r.mangal.bride)))}${kv(`🤵 ${t('milan.groom')}`, esc(mangal(r.mangal.groom)))}<p class="rp-small rp-muted">${esc(r.mangal.note)}</p></div>`);
  const next = deck.slide('rp-s-milan-next', `${slideTitle(t('milan.rp.next'))}${list([t('milan.rp.next1'), t('milan.rp.next2'), t('milan.rp.next3'), t('milan.rp.next4')])}`);
  const method = deck.slide('rp-s-sources', `${slideTitle(t('milan.rp.method'))}${list([t('milan.method'), t('milan.rp.moon'), t('milan.rp.roles'), t('milan.rp.scale'), t('milan.disclaimer')])}`);

  mountReport(view, reportToolbar({ backHref: '#/milan', back: t('milan.rp.back'), title: t('milan.reportTitle'), download: t('report.download') }), c.lang, `${cover}${glance}${births}${naks}${table}${detail}${notes}${next}${method}`);
  // The report replaces the screen in place, so "back" has no route change to ride on: rebuild the screen.
  view.querySelector('#rp-back')?.addEventListener('click', (e) => { e.preventDefault(); closeReport(); renderMilan(view, c); window.scrollTo(0, 0); });
}
