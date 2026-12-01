// Dev-only. Builds the Guna Milan hand-check list: made-up birth moments (New Delhi, IST) whose Moons land on
// every disputed Gana and Vashya cell, plus a spread of Yoni cells. Soul types each pair into Drik Panchang's
// Kundali Match page and reads back the eight koota scores. Run: node tools/oracle/make-drik-check.mjs
import { gunaMilan, vashyaGroup, NAK_GANA, NAK_YONI } from '../../engine/compatibility.ts';
import { moonSidereal } from '../../engine/astro.ts';

const PADA = 360 / 108;
const nakOf = l => Math.floor(l / (360 / 27)) + 1;
const G = ['Deva', 'Manushya', 'Rakshasa'], V = ['Chatushpada', 'Nara', 'Jalachara', 'Vanachara', 'Keeta'];
// candidate longitudes: middle of each pada, plus 5° and 20° into Dhanu and Makara to hit the split
const LONS = [...Array.from({ length: 108 }, (_, i) => (i + 0.5) * PADA), 245, 260, 275, 290].sort((a, b) => a - b);
const info = l => ({ gana: NAK_GANA[nakOf(l) - 1], vashya: vashyaGroup(l), yoni: NAK_YONI[nakOf(l) - 1] });

const targets = [];
for (const gb of G) for (const gg of G) if (gb !== gg) targets.push({ gana: [gb, gg] });
for (const vb of V) for (const vg of V) if (vb !== vg) targets.push({ vashya: [vb, vg] });
targets.push({ split: true });

const picked = [], seenYoni = new Set(), covered = new Set();
const key = (k, a, b) => `${k}:${a}>${b}`;
for (const t of targets) {
  if (t.gana && covered.has(key('gana', ...t.gana))) continue;
  if (t.vashya && covered.has(key('vashya', ...t.vashya))) continue;
  let best = null;
  for (const b of LONS) for (const g of LONS) {
    const ib = info(b), ig = info(g);
    if (t.gana && (ib.gana !== t.gana[0] || ig.gana !== t.gana[1])) continue;
    if (t.vashya && (ib.vashya !== t.vashya[0] || ig.vashya !== t.vashya[1])) continue;
    if (t.split && !([245, 260, 275, 290].includes(b) && [245, 260, 275, 290].includes(g) && ib.vashya !== ig.vashya)) continue;
    // score: new coverage it adds (gana cross cell, vashya cross cell, unseen yoni pair)
    let s = 0;
    if (ib.gana !== ig.gana && !covered.has(key('gana', ib.gana, ig.gana))) s += 10;
    if (ib.vashya !== ig.vashya && !covered.has(key('vashya', ib.vashya, ig.vashya))) s += 10;
    if (ib.yoni !== ig.yoni && !seenYoni.has([ib.yoni, ig.yoni].sort().join('-'))) s += 3;
    if (!best || s > best.s) best = { b, g, s };
  }
  if (!best) continue;
  const ib = info(best.b), ig = info(best.g);
  if (ib.gana !== ig.gana) covered.add(key('gana', ib.gana, ig.gana));
  if (ib.vashya !== ig.vashya) covered.add(key('vashya', ib.vashya, ig.vashya));
  seenYoni.add([ib.yoni, ig.yoni].sort().join('-'));
  picked.push(best);
}

// find a real moment (New Delhi, IST) when the Moon sits at each longitude: scan 2000-2003 hourly, take the first hit within 0.3°
const IST = 5.5 * 3600e3;
function momentFor(lon, offsetDays) {
  const start = Date.UTC(2000, 0, 1) + offsetDays * 864e5;
  for (let t = start; t < start + 60 * 864e5; t += 3600e3) {
    const m = moonSidereal(new Date(t));
    let d = Math.abs(m - lon); if (d > 180) d = 360 - d;
    if (d < 0.3) { const l = new Date(t + IST); return { date: l.toISOString().slice(0, 10), time: l.toISOString().slice(11, 16), moon: m }; }
  }
  throw new Error('no moment for ' + lon);
}
const rows = picked.map((p, i) => {
  const bride = momentFor(p.b, i * 37), groom = momentFor(p.g, i * 37 + 400);
  const m = gunaMilan(bride.moon, groom.moon);
  return { n: i + 1, bride, groom, m };
});
const sc = (m, id) => m.kootas.find(k => k.id === id);
console.log('| # | Girl (bride) birth, New Delhi | Boy (groom) birth, New Delhi | Girl Moon | Boy Moon | Varna | Vashya | Tara | Yoni | Maitri | Gana | Bhakoot | Nadi | Total |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of rows) {
  const k = id => sc(r.m, id).score;
  console.log(`| ${r.n} | ${r.bride.date} ${r.bride.time} | ${r.groom.date} ${r.groom.time} | ${r.m.bride.nakshatraName} ${r.m.bride.pada}, ${r.m.bride.rashiName} (${sc(r.m, 'vashya').bride}, ${sc(r.m, 'gana').bride}, ${sc(r.m, 'yoni').bride}) | ${r.m.groom.nakshatraName} ${r.m.groom.pada}, ${r.m.groom.rashiName} (${sc(r.m, 'vashya').groom}, ${sc(r.m, 'gana').groom}, ${sc(r.m, 'yoni').groom}) | ${k('varna')} | ${k('vashya')} | ${k('tara')} | ${k('yoni')} | ${k('grahaMaitri')} | ${k('gana')} | ${k('bhakoot')} | ${k('nadi')} | ${r.m.total} |`);
}
const allG = G.flatMap(a => G.filter(b => b !== a).map(b => key('gana', a, b)));
const allV = V.flatMap(a => V.filter(b => b !== a).map(b => key('vashya', a, b)));
console.log(`\nCoverage: Gana cross cells ${allG.filter(k => covered.has(k)).length}/6, Vashya cross cells ${allV.filter(k => covered.has(k)).length}/20 (missing: ${allV.filter(k => !covered.has(k)).join(', ') || 'none'}), Yoni pairs ${seenYoni.size}.`);
