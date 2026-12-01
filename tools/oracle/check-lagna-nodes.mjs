// Dev-only. Checks engine Lagna, Rahu (mean + true) and the 7 planets against Swiss Ephemeris (@swisseph/node,
// AGPL, never bundled). Sidereal Lahiri throughout. Run: node tools/oracle/check-lagna-nodes.mjs
// Prints the worst error per quantity in arcminutes and exits 1 if any is over its tolerance.
import * as S from '@swisseph/node';
import { lagnaSidereal, rahuSidereal, ketuSidereal, sunSidereal, moonSidereal, planetSidereal } from '../../engine/astro.ts';

const F = S.CalculationFlag.SwissEphemeris;
const FSID = F | S.CalculationFlag.Sidereal;
S.setSiderealMode(1); // SE_SIDM_LAHIRI

// Northern, southern and equatorial diaspora cities plus India.
const CITIES = [
  ['Toronto', 43.6532, -79.3832], ['Vancouver', 49.2827, -123.1207], ['Edison NJ', 40.5187, -74.4121],
  ['London', 51.5074, -0.1278], ['Leicester', 52.6369, -1.1398], ['Frankfurt', 50.1109, 8.6821],
  ['Sydney', -33.8688, 151.2093], ['Melbourne', -37.8136, 144.9631], ['Perth', -31.9505, 115.8605],
  ['Auckland', -36.8485, 174.7633], ['Wellington', -41.2865, 174.7762], ['Kuala Lumpur', 3.139, 101.6869],
  ['New Delhi', 28.6139, 77.209], ['Chennai', 13.0827, 80.2707], ['Ahmedabad', 23.0225, 72.5714],
];
const TOL = { lagna: 1.0, rahuMean: 1.0, rahuTrue: 1.0, ketu: 1.0, planet: 0.5 }; // arcminutes
const diff = (a, b) => { let d = Math.abs(a - b) % 360; if (d > 180) d = 360 - d; return d * 60; };
const dateToJd = d => d.getTime() / 86400000 + 2440587.5;

// Deterministic pseudo-random instants 1940-2030 (birth years that matter), every city.
let seed = 20261130;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const worst = { lagna: 0, rahuMean: 0, rahuTrue: 0, ketu: 0, planet: 0 };
const where = {};
let n = 0;
const PL = [['Mercury', S.Planet.Mercury], ['Venus', S.Planet.Venus], ['Mars', S.Planet.Mars], ['Jupiter', S.Planet.Jupiter], ['Saturn', S.Planet.Saturn]];
for (const [name, lat, lon] of CITIES) {
  for (let i = 0; i < 120; i++) {
    const t = Date.UTC(1940, 0, 1) + rnd() * (Date.UTC(2030, 0, 1) - Date.UTC(1940, 0, 1));
    const d = new Date(t);
    const jd = dateToJd(d);
    const ayan = S.getAyanamsaExUt(jd, F);
    const seAsc = ((S.calculateHouses(jd, lat, lon, S.HouseSystem?.WholeSign ?? 'W').ascendant - ayan) % 360 + 360) % 360;
    const checks = {
      lagna: diff(lagnaSidereal(d, { lat, lon }), seAsc),
      rahuMean: diff(rahuSidereal(d, 'mean'), S.calculatePosition(jd, 10, FSID).longitude),
      rahuTrue: diff(rahuSidereal(d, 'true'), S.calculatePosition(jd, 11, FSID).longitude),
      ketu: diff(ketuSidereal(d, 'mean'), (S.calculatePosition(jd, 10, FSID).longitude + 180) % 360),
      planet: Math.max(
        diff(sunSidereal(d), S.calculatePosition(jd, S.Planet.Sun, FSID).longitude),
        diff(moonSidereal(d), S.calculatePosition(jd, S.Planet.Moon, FSID).longitude),
        ...PL.map(([p, b]) => diff(planetSidereal(p, d), S.calculatePosition(jd, b, FSID).longitude))),
    };
    for (const k of Object.keys(checks)) if (checks[k] > worst[k]) { worst[k] = checks[k]; where[k] = `${name} ${d.toISOString()}`; }
    n++;
  }
}
let fail = false;
console.log(`${n} instants x ${CITIES.length} cities (1940-2030), sidereal Lahiri, worst |engine - Swiss Ephemeris|:`);
for (const k of Object.keys(worst)) {
  const ok = worst[k] <= TOL[k]; if (!ok) fail = true;
  console.log(`  ${k.padEnd(9)} ${worst[k].toFixed(3).padStart(7)}'  (tol ${TOL[k]}')  ${ok ? 'PASS' : 'FAIL'}  at ${where[k]}`);
}
S.close();
process.exit(fail ? 1 : 0);
