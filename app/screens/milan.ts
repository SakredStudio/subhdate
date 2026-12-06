// Guna Milan screen (#/milan), free: two births -> janma Moon of each -> the 8 kootas out of 36, as Drik Panchang
// shows the raw score, with Nadi/Bhakoot notes and Mangal dosha kept apart from the number.
// Both births stay on this device (localStorage); the engine runs in the Web Worker (op 'milan').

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

/** Plain text for WhatsApp / copy. */
export function shareText(total: number, bandLabel: string, t: MilanCtx['t']): string {
  return t('milan.shareText', { score: String(total), band: bandLabel, url: 'https://shubhdate.sakredstudio.ca/#/milan' });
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
    <p class="small muted">🔒 ${t('milan.privacy')}</p>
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
      renderResult(out, r, c);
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

function renderResult(out: HTMLElement, r: any, c: MilanCtx) {
  const { t, esc } = c;
  const bandLabel = t('milan.band.' + r.band);
  const moon = (s: any) => `${esc(s.nakshatraLabel)} · ${t('naam.pada')} ${s.pada} · ${esc(s.rashiLabel)}`;
  const mangal = (v: boolean | null) => v === null ? t('milan.mangalUnknown') : v ? t('milan.mangalYes') : t('milan.mangalNo');
  const rows = r.kootas.map((k: any) => `<details class="milan-koota">
      <summary><span class="milan-kname">${esc(k.name)}</span><span class="small muted milan-kvals">${esc(k.bride)} · ${esc(k.groom)}</span><b class="milan-kpts ${k.score === 0 ? 'zero' : k.score === k.max ? 'full' : ''}">${fmtPts(k.score)}/${k.max}</b></summary>
      <p class="small muted">${esc(k.detail)}</p>
    </details>`).join('');
  out.innerHTML = `${r.ambiguous ? `<div class="banner">${t('milan.ambiguous')}</div>` : ''}
    <div class="card gold milan-hero">
      <div class="label">${t('milan.score')}</div>
      <div class="milan-total"><b>${fmtPts(r.total)}</b><span>/ 36</span></div>
      <div class="milan-band band-${esc(r.band)}">${esc(bandLabel)}</div>
      <div class="row"><span class="k">👰 ${t('milan.bride')}</span><span class="v">${moon(r.bride)}</span></div>
      <div class="row"><span class="k">🤵 ${t('milan.groom')}</span><span class="v">${moon(r.groom)}</span></div>
      <div class="row" style="border:0;gap:8px;justify-content:flex-start;margin-top:8px"><button class="btn btn-gold btn-small" id="m-share" type="button">${t('milan.share')}</button></div>
    </div>
    <div class="card"><div class="label">${t('milan.kootas')}</div><p class="small muted">${t('milan.tapKoota')}</p>${rows}
      <div class="milan-koota milan-sum"><span class="milan-kname">${t('milan.total')}</span><b class="milan-kpts">${fmtPts(r.total)}/36</b></div></div>
    <div class="card"><div class="label">${t('milan.notes')}</div>
      ${r.notes.length ? `<ul class="small milan-notes">${r.notes.map((n: string) => `<li>${esc(n)}</li>`).join('')}</ul>` : `<p class="small">${t('milan.noNotes')}</p>`}
    </div>
    <div class="card"><div class="label">${t('milan.mangal')}</div>
      <div class="row"><span class="k">👰 ${t('milan.bride')}</span><span class="v">${mangal(r.mangal.bride)}</span></div>
      <div class="row"><span class="k">🤵 ${t('milan.groom')}</span><span class="v">${mangal(r.mangal.groom)}</span></div>
      <p class="small muted">${esc(r.mangal.note)}</p>
    </div>
    <p class="small dim">${t('milan.method')}</p>
    <p class="small muted">${t('milan.disclaimer')}</p>`;
  out.querySelector('#m-share')!.addEventListener('click', async () => {
    const text = shareText(r.total, bandLabel, t);
    const nav: any = navigator;
    try {
      if (nav.share) await nav.share({ text });
      else { await nav.clipboard?.writeText(text); c.toast(t('common.copied')); }
    } catch { /* cancelled */ }
  });
}
