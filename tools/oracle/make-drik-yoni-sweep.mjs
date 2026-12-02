// Dev-only. Made-up birth pairs (Delhi, IST) covering all 91 Yoni animal pairings, plus a few reversed pairs to test
// symmetry, while also filling every ordered Vashya and Gana cell. Output JSON is fed to Drik Panchang's Kundali
// Match page one pair at a time. Run: node tools/oracle/make-drik-yoni-sweep.mjs > out.json
import { vashyaGroup, NAK_GANA, NAK_YONI, YONI_ANIMALS } from '../../engine/compatibility.ts';
import { moonSidereal } from '../../engine/astro.ts';

const PADA = 360 / 108, NAK = 360 / 27;
const nakOf = l => Math.floor(l / NAK) + 1;
// middle of every pada, minus the two that straddle the Dhanu (255°) and Makara (285°) Vashya split
const LONS = Array.from({ length: 108 }, (_, i) => (i + 0.5) * PADA).filter(l => Math.abs(l - 255) > 1 && Math.abs(l - 285) > 1);
const info = l => ({ yoni: NAK_YONI[nakOf(l) - 1], gana: NAK_GANA[nakOf(l) - 1], vashya: vashyaGroup(l) });

const seenV = new Set(), seenG = new Set();
const targets = [];
for (let a = 0; a < 14; a++) for (let b = a + 1; b < 14; b++) targets.push([a, b]);
for (let a = 0; a < 14; a += 2) targets.push([(a + 5) % 14, a]); // reversed checks (boy/girl swapped vs. an earlier pair)
for (let a = 0; a < 14; a++) targets.push([a, a]);                // same animal → 4

const picks = [];
targets.forEach(([ya, yb], i) => {
  // alternate who carries the lower-index animal, so neither role is always the same animal
  const [boyY, girlY] = i % 2 ? [YONI_ANIMALS[yb], YONI_ANIMALS[ya]] : [YONI_ANIMALS[ya], YONI_ANIMALS[yb]];
  let best = null;
  for (const b of LONS) { const ib = info(b); if (ib.yoni !== boyY) continue;
    for (const g of LONS) { const ig = info(g); if (ig.yoni !== girlY) continue;
      let s = 0;
      if (!seenV.has(ib.vashya + '>' + ig.vashya)) s += 10;
      if (!seenG.has(ib.gana + '>' + ig.gana)) s += 10;
      s += ((b * 7 + g * 13) % 1); // deterministic tie-break
      if (!best || s > best.s) best = { b, g, s };
    } }
  const ib = info(best.b), ig = info(best.g);
  seenV.add(ib.vashya + '>' + ig.vashya); seenG.add(ib.gana + '>' + ig.gana);
  picks.push({ boyLon: best.b, girlLon: best.g });
});

const IST = 5.5 * 3600e3;
function momentFor(lon, offsetDays) {
  const start = Date.UTC(2000, 0, 1) + offsetDays * 864e5;
  let best = null;
  for (let t = start; t < start + 40 * 864e5; t += 600e3) {
    const m = moonSidereal(new Date(t));
    let d = Math.abs(m - lon); if (d > 180) d = 360 - d;
    if (d < 0.25 && (!best || d < best.d)) best = { t, d, m };
    if (best && d > 1) break;
  }
  if (!best) throw new Error('no moment for ' + lon);
  const l = new Date(best.t + IST);
  let h = l.getUTCHours(); const ap = h < 12 ? 'AM' : 'PM'; h = h % 12 || 12;
  return { date: l.toISOString().slice(0, 10), time: `${h}:${String(l.getUTCMinutes()).padStart(2, '0')} ${ap}`, moon: +best.m.toFixed(2) };
}
const rows = picks.map((p, i) => {
  const boy = momentFor(p.boyLon, (i * 11) % 1500), girl = momentFor(p.girlLon, (i * 11) % 1500 + 300);
  return { id: 'y' + (i + 1), boy: [boy.date, boy.time], girl: [girl.date, girl.time], moon: [boy.moon, girl.moon],
    expect: { boyYoni: info(p.boyLon).yoni, girlYoni: info(p.girlLon).yoni } };
});
console.log(JSON.stringify(rows));
const allV = ['Chatushpada', 'Nara', 'Jalachara', 'Vanachara', 'Keeta'];
console.error(`Pairs ${rows.length}. Vashya ordered cells ${seenV.size}/25, Gana ordered cells ${seenG.size}/9. Missing V: ${allV.flatMap(a => allV.map(b => a + '>' + b)).filter(k => !seenV.has(k)).join(', ') || 'none'}`);
