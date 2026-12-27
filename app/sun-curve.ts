// The Sunrise & Sunset picture on the desktop rail: the sun's path over 24 hours, centred on midday.
// The curve crosses the horizon line at sunrise and sunset, so a winter day is a low, narrow hump and a
// summer day a tall, wide one. The part of the day (and night) already gone is filled in; the dot is now.

const DAY = 86400000;
const W = 280, TOP = 18, BOTTOM = 90, H = 96;

export interface SunCurve { svg: string; midday: number; dayMs: number; nightMs: number; isDay: boolean }

export function sunCurve(sunrise: number, sunset: number, now: number, middayLabel: string): SunCurve {
  const dayMs = Math.max(0.05 * DAY, Math.min(0.95 * DAY, sunset - sunrise));
  const midday = (sunrise + sunset) / 2;
  const f = dayMs / DAY;                       // share of the 24 hours that is daylight
  const c = Math.cos(Math.PI * f);             // height of the horizon on a -1..1 wave
  const y = (u: number) => TOP + (1 - c - (Math.cos(2 * Math.PI * (u - 0.5)) - c)) / 2 * (BOTTOM - TOP);
  const x = (u: number) => u * W;
  const horizon = TOP + (1 - c) / 2 * (BOTTOM - TOP);
  const uRise = 0.5 - f / 2, uSet = 0.5 + f / 2;
  const uNow = Math.max(0, Math.min(1, (now - (midday - DAY / 2)) / DAY));
  const p = (v: number) => v.toFixed(1);

  const line = (a: number, b: number) => {
    const steps = Math.max(2, Math.ceil((b - a) * 96));
    return Array.from({ length: steps + 1 }, (_, i) => { const u = a + (b - a) * i / steps; return `${i ? 'L' : 'M'}${p(x(u))} ${p(y(u))}`; }).join('');
  };
  const area = (a: number, b: number) => b - a < 0.002 ? '' : `${line(a, b)}L${p(x(b))} ${p(horizon)}L${p(x(a))} ${p(horizon)}Z`;
  const gone = (a: number, b: number) => area(a, Math.min(b, uNow));

  const isDay = uNow >= uRise && uNow <= uSet;
  const tick = (u: number, y1: number, y2: number) => `<line x1="${p(x(u))}" y1="${p(y1)}" x2="${p(x(u))}" y2="${p(y2)}"/>`;
  const svg = `<svg class="sun-arc" viewBox="0 0 ${W} ${H}" aria-hidden="true">
    <defs><linearGradient id="sun-day" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E4BC63" stop-opacity=".95"/><stop offset="1" stop-color="#D97706" stop-opacity=".55"/></linearGradient></defs>
    <path class="sun-night" d="${area(0, uRise)}${area(uSet, 1)}"/>
    <path class="sun-day" d="${area(uRise, uSet)}"/>
    <path class="sun-night-gone" d="${gone(0, uRise)}${gone(uSet, 1)}"/>
    <path d="${gone(uRise, uSet)}" fill="url(#sun-day)"/>
    <g class="sun-ticks">${tick(uRise, TOP - 4, BOTTOM)}${tick(uSet, TOP - 4, BOTTOM)}${tick(0.5, TOP - 4, TOP + 3)}</g>
    <line class="sun-horizon" x1="0" y1="${p(horizon)}" x2="${W}" y2="${p(horizon)}"/>
    <path class="sun-path" d="${line(0, 1)}"/>
    <text class="sun-noon" x="${W / 2}" y="9" text-anchor="middle">${middayLabel}</text>
    <circle class="${isDay ? 'sun-halo' : 'sun-halo night'}" cx="${p(x(uNow))}" cy="${p(y(uNow))}" r="9"/>
    <circle class="${isDay ? 'sun-dot' : 'sun-dot night'}" cx="${p(x(uNow))}" cy="${p(y(uNow))}" r="5.5"/>
  </svg>`;
  return { svg, midday, dayMs, nightMs: DAY - dayMs, isDay };
}

/** 8 h 56 m */
export const hoursMinutes = (ms: number) => { const m = Math.round(ms / 60000); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} m`; };
