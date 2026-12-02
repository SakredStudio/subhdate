// Dev-only. Compares Drik Panchang Kundali Match results (collected by hand/browser into a JSON file) with our
// gunaMilan(), and rebuilds Drik's Yoni, Gana and Vashya tables from what Drik printed.
// Run: node tools/oracle/compare-drik.mjs <results.json>
// results.json: { "<id>": { lon: [boyLon, girlLon], kootas: { Varna: {obt, boy, girl}, ... Nadi }, total } }
import { readFileSync } from 'node:fs';
import { gunaMilan, YONI_ANIMALS } from '../../engine/compatibility.ts';

const res = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const NAME = { Hare: 'Deer', Manava: 'Nara', Keet: 'Keeta' };
const nm = s => NAME[s] ?? s;
const DRIK = ['Varna', 'Vashya', 'Tara', 'Yoni', 'Maitri', 'Gana', 'Bhakuta', 'Nadi'];
const OURS = ['varna', 'vashya', 'tara', 'yoni', 'grahaMaitri', 'gana', 'bhakoot', 'nadi'];

const cells = { Yoni: {}, Gana: {}, Vashya: {} };
const diffs = {}; let rows = 0, exact = 0;
for (const [id, r] of Object.entries(res)) {
  if (r.error) continue; rows++;
  const [boyLon, girlLon] = r.lon;
  const m = gunaMilan(girlLon, boyLon); // (bride, groom)
  let same = true;
  DRIK.forEach((k, i) => {
    const d = r.kootas[k].obt, o = m.kootas.find(x => x.id === OURS[i]).score;
    if (k in cells) {
      const key = `${nm(r.kootas[k].boy)}>${nm(r.kootas[k].girl)}`; // boy > girl
      (cells[k][key] ??= new Set()).add(d);
    }
    if (d !== o) { same = false; (diffs[k] ??= []).push(`${id} ${nm(r.kootas[k].boy)}>${nm(r.kootas[k].girl)} drik ${d} ours ${o}`); }
  });
  if (same) exact++;
}
console.log(`${rows} pairs, ${exact} match all 8 kootas.`);
for (const [k, v] of Object.entries(diffs)) console.log(`\n${k}: ${v.length} differ\n  ` + v.join('\n  '));
for (const [k, c] of Object.entries(cells)) {
  const incons = Object.entries(c).filter(([, s]) => s.size > 1);
  console.log(`\n${k}: ${Object.keys(c).length} ordered cells seen${incons.length ? ', INCONSISTENT: ' + incons.map(([x, s]) => x + '=' + [...s]).join(', ') : ''}`);
}
// Yoni: symmetric check + full matrix
const Y = cells.Yoni, get = (a, b) => Y[`${a}>${b}`] ? [...Y[`${a}>${b}`]][0] : undefined;
const asym = [];
for (const a of YONI_ANIMALS) for (const b of YONI_ANIMALS) { const x = get(a, b), y = get(b, a); if (x !== undefined && y !== undefined && x !== y) asym.push(`${a}>${b}=${x} vs ${b}>${a}=${y}`); }
console.log('\nYoni asymmetric cells: ' + (asym.length ? asym.join('; ') : 'none'));
const sym = (a, b) => get(a, b) ?? get(b, a);
console.log('\nDrik Yoni matrix (symmetric fill; . = not seen):');
for (const a of YONI_ANIMALS) console.log(a.padEnd(9) + '[' + YONI_ANIMALS.map(b => sym(a, b) ?? '.').join(',') + ']');
for (const k of ['Gana', 'Vashya']) console.log(`\nDrik ${k} (boy>girl): ` + Object.entries(cells[k]).sort().map(([x, s]) => `${x}=${[...s]}`).join(', '));
