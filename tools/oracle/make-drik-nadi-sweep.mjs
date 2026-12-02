// Dev-only. Made-up birth pairs (Delhi, IST) for Drik's same-nakshatra / same-rashi Nadi and Bhakoot handling:
// every nakshatra with padas (1,2), (1,4) and (3,3), plus every same-nadi nakshatra pair that can share a rashi.
// Run: node tools/oracle/make-drik-nadi-sweep.mjs > out.json
import { nadiOf } from '../../engine/compatibility.ts';
import { moonSidereal } from '../../engine/astro.ts';
const NAK = 360 / 27, PADA = 360 / 108;
const at = (n, p) => (n - 1) * NAK + (p - 0.5) * PADA;
const rashi = l => Math.floor(l / 30) + 1;
const pairs = [];
for (let n = 1; n <= 27; n++) for (const [a, b] of [[1, 2], [1, 4], [3, 3]]) pairs.push({ tag: `same-nak ${n} p${a}/p${b}`, b: at(n, a), g: at(n, b) });
// different nakshatra, same nadi, same rashi (pick the padas that share the rashi)
for (let n = 1; n <= 27; n++) for (let m = n + 1; m <= 27; m++) {
  if (nadiOf(n) !== nadiOf(m)) continue;
  let hit = null;
  for (let p = 1; p <= 4 && !hit; p++) for (let q = 1; q <= 4 && !hit; q++) if (rashi(at(n, p)) === rashi(at(m, q))) hit = [p, q];
  if (hit) pairs.push({ tag: `same-rashi nak ${n}p${hit[0]}/${m}p${hit[1]}`, b: at(n, hit[0]), g: at(m, hit[1]) });
}
const IST = 5.5 * 3600e3;
function momentFor(lon, offsetDays) {
  const start = Date.UTC(2004, 0, 1) + offsetDays * 864e5;
  let best = null;
  for (let t = start; t < start + 40 * 864e5; t += 600e3) {
    const m = moonSidereal(new Date(t)); let d = Math.abs(m - lon); if (d > 180) d = 360 - d;
    if (d < 0.25 && (!best || d < best.d)) best = { t, d, m };
    if (best && d > 1) break;
  }
  const l = new Date(best.t + IST); let h = l.getUTCHours(); const ap = h < 12 ? 'AM' : 'PM'; h = h % 12 || 12;
  return [l.toISOString().slice(0, 10), `${h}:${String(l.getUTCMinutes()).padStart(2, '0')} ${ap}`];
}
const rows = pairs.map((p, i) => ['n' + (i + 1), ...momentFor(p.b, (i * 13) % 1500), ...momentFor(p.g, (i * 13) % 1500 + 300), p.tag]);
console.log(JSON.stringify(rows));
console.error(rows.length + ' pairs');
