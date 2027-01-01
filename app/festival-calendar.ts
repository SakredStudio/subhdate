// The Festivals page as a month calendar: a Sunday-to-Saturday grid, each day with its tithi and nakshatra at
// sunrise, festival days tinted, and a line below for the day that is tapped. The data comes from the worker's
// `month` operation; everything here is plain text building, so it can be tested without a browser.

export interface CalDay {
  date: string; day: number; dow: number;
  /** Tithi alone ("Trayodashi") for the small line in the cell. */
  tithi: string;
  /** Paksha and tithi ("Shukla Trayodashi") for the line under the grid. */
  tithiFull: string;
  nakshatra: string;
  moon: 'full' | 'new' | null;
  /** Festivals on this day. `vrat` marks the monthly fasts (Ekadashi, Purnima). */
  fests: { id: string; name: string; vrat: boolean }[];
}
export interface CalMonth {
  year: number; month: number;
  days: CalDay[];
  /** Seven weekday names from Sunday: English, and the chosen language when it differs. */
  weekdays: { en: string; local: string }[];
  /** Lunar month names seen in this month, in order. */
  masa: string[];
  samvat: { system: 'vikram' | 'shaka'; years: number[] };
}
export interface CalText {
  esc: (s: any) => string;
  t: (key: string, vars?: Record<string, any>) => string;
  /** "January 2027" in the chosen language. */
  monthTitle: (year: number, month: number) => string;
  /** "Thu, 14 Jan 2027" in the chosen language. */
  fmtDate: (iso: string) => string;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const monthKey = (year: number, month: number) => `${year}-${pad(month)}`;
/** The month before or after, as "YYYY-MM". */
export function neighbour(year: number, month: number, by: number): string {
  const d = new Date(Date.UTC(year, month - 1 + by, 1));
  return monthKey(d.getUTCFullYear(), d.getUTCMonth() + 1);
}

/** The List / Calendar switch at the top of the Festivals page. */
export function viewSwitch(active: 'list' | 'calendar', x: CalText): string {
  const tab = (id: 'list' | 'calendar', href: string, key: string) =>
    `<a href="${href}" class="seg${active === id ? ' on' : ''}"${active === id ? ' aria-current="page"' : ''}>${x.esc(x.t(key))}</a>`;
  return `<nav class="seg-row" aria-label="${x.esc(x.t('fest.title'))}">${tab('list', '#/festivals', 'fest.viewList')}${tab('calendar', '#/festivals/calendar', 'fest.viewCalendar')}</nav>`;
}

/** The day to show under the grid when the month opens: today if it is in this month, else the first festival day, else the 1st. */
export function firstPick(m: CalMonth, today: string): string {
  if (m.days.some(d => d.date === today)) return today;
  return (m.days.find(d => d.fests.some(f => !f.vrat)) ?? m.days[0]).date;
}

/** The line under the grid for one day. */
export function dayDetail(d: CalDay, x: CalText): string {
  const moon = d.moon === 'full' ? '🌕 ' : d.moon === 'new' ? '🌑 ' : '';
  return `<div class="cal-detail-date">${moon}${x.esc(x.fmtDate(d.date))}</div>
    <div class="row"><span class="k">${x.esc(x.t('today.tithi'))}</span><span class="v">${x.esc(d.tithiFull)}</span></div>
    <div class="row"><span class="k">${x.esc(x.t('today.nakshatra'))}</span><span class="v">${x.esc(d.nakshatra)}</span></div>
    ${d.fests.length ? d.fests.map(f => `<div class="cal-detail-fest${f.vrat ? ' vrat' : ''}">${x.esc(f.name)}</div>`).join('') : `<p class="small muted">${x.esc(x.t('cal.none'))}</p>`}`;
}

/** The whole calendar card for one month. `picked` is the day shown under the grid. */
export function calendarHtml(m: CalMonth, today: string, picked: string, x: CalText): string {
  const first = m.days[0]?.dow ?? 0;
  const cells: (CalDay | null)[] = [...Array(first).fill(null), ...m.days];
  while (cells.length % 7) cells.push(null);
  const years = m.samvat.years.join('–');
  const sub = `${m.masa.map(x.esc).join(' – ')} · ${x.esc(x.t(m.samvat.system === 'shaka' ? 'cal.shaka' : 'cal.vikram', { n: years }))}`;
  const cell = (d: CalDay | null) => {
    if (!d) return '<div class="cal-cell empty" role="gridcell"></div>';
    const main = d.fests.filter(f => !f.vrat);
    const vrat = d.fests.some(f => f.vrat);
    const cls = ['cal-cell', main.length ? 'fest' : '', vrat ? 'vrat' : '', d.dow === 0 ? 'sun' : '', d.date === today ? 'today' : '', d.date === picked ? 'sel' : ''].filter(Boolean).join(' ');
    const say = [x.fmtDate(d.date), d.tithiFull, d.nakshatra, ...d.fests.map(f => f.name)].join(' · ');
    return `<button type="button" role="gridcell" class="${cls}" data-date="${d.date}" aria-label="${x.esc(say)}" aria-pressed="${d.date === picked}">
      <span class="cal-t">${x.esc(d.tithi)}</span>
      <span class="cal-d">${d.day}</span>
      ${d.moon ? `<span class="cal-moon" aria-hidden="true">${d.moon === 'full' ? '🌕' : '🌑'}</span>` : ''}
      ${main.length ? `<span class="cal-f">${x.esc(main[0].name)}</span>` : ''}
      <span class="cal-n">${x.esc(d.nakshatra)}</span>
      ${main.length || vrat ? `<span class="cal-dot${main.length ? '' : ' vrat'}" aria-hidden="true"></span>` : ''}
    </button>`;
  };
  const pick = m.days.find(d => d.date === picked) ?? m.days[0];
  return `<section class="card cal" data-month="${monthKey(m.year, m.month)}">
    <div class="cal-head">
      <a class="cal-nav" href="#/festivals/calendar/${neighbour(m.year, m.month, -1)}" aria-label="${x.esc(x.t('cal.prev'))}">‹</a>
      <div class="cal-headings"><h2 class="cal-title">${x.esc(x.monthTitle(m.year, m.month))}</h2><div class="cal-sub small muted">${sub}</div></div>
      <a class="cal-nav" href="#/festivals/calendar/${neighbour(m.year, m.month, 1)}" aria-label="${x.esc(x.t('cal.next'))}">›</a>
    </div>
    <div class="cal-grid" role="grid">
      ${m.weekdays.map((w, i) => `<div class="cal-wd${i === 0 ? ' sun' : ''}" role="columnheader"><span>${x.esc(w.en)}</span>${w.local && !w.local.toLowerCase().startsWith(w.en.toLowerCase()) ? `<span class="cal-wd-local">${x.esc(w.local)}</span>` : ''}</div>`).join('')}
      ${cells.map(cell).join('')}
    </div>
    <div class="cal-detail" id="cal-detail" aria-live="polite">${pick ? dayDetail(pick, x) : ''}</div>
    <p class="small dim cal-note">${x.esc(x.t('cal.hint'))} ${x.esc(x.t('cal.atSunrise'))}</p>
    ${m.days.some(d => d.date === today) ? '' : `<p class="cal-back"><a href="#/festivals/calendar" class="btn btn-outline btn-small">${x.esc(x.t('cal.thisMonth'))}</a></p>`}
  </section>`;
}

/** Tapping a day shows it under the grid and marks it. */
export function wireCalendar(root: ParentNode, m: CalMonth, x: CalText): void {
  const detail = root.querySelector<HTMLElement>('#cal-detail');
  root.querySelectorAll<HTMLButtonElement>('button.cal-cell').forEach(btn => {
    btn.addEventListener('click', () => {
      const d = m.days.find(k => k.date === btn.dataset.date);
      if (!d || !detail) return;
      root.querySelectorAll('button.cal-cell.sel').forEach(b => { b.classList.remove('sel'); b.setAttribute('aria-pressed', 'false'); });
      btn.classList.add('sel'); btn.setAttribute('aria-pressed', 'true');
      detail.innerHTML = dayDetail(d, x);
    });
  });
}
