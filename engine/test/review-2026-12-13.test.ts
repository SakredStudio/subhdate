// Review 2026-12-12, section E, items R3, R4 and R13 (fixed 13 Dec 2026). Each test failed on the code at fc8d708.
import { describe, it, expect } from 'vitest';
import { panchang } from '../panchanga.ts';
import { findMuhurta, type EventId } from '../muhurta.ts';
import { janma, chandraBala, personal, type Birth } from '../personal.ts';
import { moonSidereal } from '../astro.ts';
import { buildReport } from '../report.ts';
import { NAKSHATRA_NAMES } from '../names.ts';

const DELHI = { lat: 28.6139, lon: 77.209, tz: 'Asia/Kolkata', name: 'New Delhi' };
const AHMEDABAD = { lat: 23.0225, lon: 72.5714, tz: 'Asia/Kolkata', name: 'Ahmedabad' };
const TORONTO = { lat: 43.6532, lon: -79.3832, tz: 'America/Toronto', name: 'Toronto' };

describe('R3: the Samvat year changes at Chaitra Shukla 1, not on 1 January', () => {
  it('1-7 Jan 2027 (still amanta Margashirsha) are VS 2083 Siddharthi, Shaka 1948 Parabhava, like 8 Jan (Pausha)', () => {
    for (let d = 1; d <= 8; d++) {
      const p = panchang(`2027-01-0${d}`, DELHI);
      expect(p.samvatsara.vikram, `2027-01-0${d}`).toBe(2083);
      expect(p.samvatsara.shaka).toBe(1948);
      expect(p.samvatsara.nameNorth).toBe('Siddharthi');
      expect(p.samvatsara.nameSouth).toBe('Parabhava');
      // between Kartika and Chaitra the Gujarati (Kartikadi) and north (Chaitradi) year numbers are the same
      expect(p.samvatsara.vikramGujarati).toBe(2083);
      expect(p.samvatsara.nameGujarati).toBe('Kalayukti');
    }
    expect(panchang('2027-01-01', DELHI).masa.amanta.name).toBe('Margashirsha');
  });
  it('the new year starts on Chaitra Shukla Pratipada (7 Apr 2027), not before', () => {
    const before = panchang('2027-04-06', DELHI), after = panchang('2027-04-07', DELHI);
    expect(before.samvatsara.vikram).toBe(2083);
    expect(after.masa.amanta.name).toBe('Chaitra'); expect(after.tithi[0].num).toBe(1);
    expect(after.samvatsara.vikram).toBe(2084); expect(after.samvatsara.shaka).toBe(1949); expect(after.samvatsara.nameNorth).toBe('Raudra');
    expect(after.samvatsara.vikramGujarati).toBe(2083); // the Gujarati year turns at Kartika Shukla 1
  });
  it('the Kartikadi (Gujarati) year still turns the day after Diwali', () => {
    expect(panchang('2027-10-29', DELHI).samvatsara.vikramGujarati).toBe(2083);
    expect(panchang('2027-10-30', DELHI).samvatsara.vikramGujarati).toBe(2084);
    expect(panchang('2027-10-30', DELHI).samvatsara.vikram).toBe(2084);
  });
  it('Jan 2030, 2032, 2033, 2035 and Toronto: the year does not move inside a December-January Margashirsha', () => {
    const cases: [string, number][] = [['2030-01-01', 2086], ['2032-01-05', 2088], ['2033-01-01', 2089], ['2035-01-05', 2091]];
    for (const [d, vs] of cases) {
      const p = panchang(d, DELHI);
      expect(p.samvatsara.vikram, d).toBe(vs);
      expect(p.samvatsara.shaka, d).toBe(vs - 135);
      expect(p.samvatsara.vikramGujarati, d).toBe(vs);
    }
    // the whole stretch 15 Dec - 20 Jan keeps one year number, for every winter 2026-27 .. 2035-36, in Ahmedabad and Toronto
    for (const place of [AHMEDABAD, TORONTO]) for (let y = 2026; y <= 2035; y++) {
      const years = new Set<number>();
      for (let i = 0; i < 37; i += 4) {
        const d = new Date(Date.UTC(y, 11, 15 + i)).toISOString().slice(0, 10);
        const s = panchang(d, place).samvatsara;
        years.add(s.vikram); expect(s.vikram, `${place.name} ${d}`).toBe(s.vikramGujarati);
      }
      expect(years.size, `${place.name} winter ${y}`).toBe(1);
      expect([...years][0]).toBe(y + 57);
    }
  });
});

/** One noon birth in Delhi for each of the 12 Moon signs (January 2000). */
function birthsPerSign(): { birth: Birth; rashi: number }[] {
  const out: { birth: Birth; rashi: number }[] = []; const seen = new Set<number>();
  for (let i = 0; seen.size < 12; i++) {
    const birth: Birth = { date: new Date(Date.UTC(2000, 0, 1 + i)).toISOString().slice(0, 10), time: '12:00', place: DELHI };
    const r = janma(birth).primary.rashi;
    if (!seen.has(r)) { seen.add(r); out.push({ birth, rashi: r }); }
  }
  return out;
}
const rashiAt = (t: number) => Math.floor(moonSidereal(new Date(t)) / 30) + 1;

describe('R4: Chandrashtama and Chandra bala are judged for every slot, not once at sunrise', () => {
  it('no offered vivaha or griha pravesh window touches the person\'s Chandrashtama, and "chandra good/avoid" holds for the whole window (Delhi, 15 Jan - 15 Mar 2027, 12 Moon signs)', () => {
    let total = 0;
    for (const event of ['vivaha', 'griha_pravesh'] as EventId[]) for (const { birth, rashi } of birthsPerSign()) {
      const res = findMuhurta({ event, from: '2027-01-15', to: '2027-03-15', place: DELHI, birth, maxDays: 400, windowsPerDay: 1000 });
      for (const d of res.days) for (const w of d.windows) {
        total++;
        const codes = w.reasons.map(x => x.code);
        const label = codes.includes('chandra_good') ? 'good' : codes.includes('chandra_avoid') ? 'avoid' : 'weak';
        const s = w.start.getTime(), e = w.end.getTime();
        // 1 s inside each end: ingress instants are found to 0.5 s
        for (const t of [s + 1000, ...Array.from({ length: Math.floor((e - s) / 300000) }, (_, k) => s + (k + 1) * 300000).filter(x => x < e), e - 1000]) {
          const cb = chandraBala(rashi, rashiAt(t));
          expect(cb.chandrashtama, `${event} ${d.date} ${w.start.toISOString()} janma ${rashi}`).toBe(false);
          expect(cb.quality, `${event} ${d.date} ${w.start.toISOString()} label`).toBe(label);
        }
      }
    }
    expect(total).toBeGreaterThan(1000);
  }, 120000);
  it('on a day the Moon enters the 8th sign after sunrise, the windows stop at the ingress; before it they are not marked chandrashtama', () => {
    // 2027-05-07 Delhi: the Moon leaves Mesha for Vrishabha in the day; janma Tula (7) -> Vrishabha is the 8th
    const p = panchang('2027-05-07', DELHI);
    const r0 = Math.floor(p.moonLongitude / 30) + 1;
    const ingress = [...Array(24 * 60).keys()].map(m => p.sunrise.getTime() + m * 60000).find(t => rashiAt(t) !== r0)!;
    expect(ingress).toBeLessThan(p.sunset.getTime());
    const janmaRashi = ((rashiAt(ingress) - 8 + 12) % 12) + 1;
    const birth = birthsPerSign().find(b => b.rashi === janmaRashi)!.birth;
    const res = findMuhurta({ event: 'vyapara', from: '2027-05-07', to: '2027-05-07', place: DELHI, birth, windowsPerDay: 1000 });
    const wins = res.days.flatMap(d => d.windows);
    expect(wins.length).toBeGreaterThan(0);
    for (const w of wins) expect(w.end.getTime()).toBeLessThanOrEqual(ingress + 1000);
    // personal() lists the sign spans of the day with their chandra bala
    const pers = personal(p, birth);
    expect(pers.rashis.length).toBe(2);
    expect(pers.rashis[1].chandra[0].chandrashtama).toBe(true);
    expect(Math.abs(pers.rashis[0].end.getTime() - ingress)).toBeLessThan(61000);
  });
});

describe('R13: the pandit page prints the pada at the moment it shows', () => {
  it('every moment\'s nakshatra and pada match the Moon at that moment (4 events, 3 cities)', () => {
    let n = 0;
    const runs: [EventId, string, string, typeof DELHI][] = [
      ['vivaha', '2027-01-20', '2027-03-10', DELHI], ['griha_pravesh', '2027-02-01', '2027-03-31', DELHI],
      ['vahana', '2027-05-01', '2027-06-15', AHMEDABAD], ['namakarana', '2027-07-01', '2027-08-15', TORONTO],
    ];
    for (const [event, from, to, place] of runs) {
      const m = buildReport({ event, from, to, place, region: place === AHMEDABAD ? 'west' : 'north' }, { lang: 'en' });
      for (const mo of m.pandit.moments) {
        const mid = new Date((Date.parse(mo.start) + Date.parse(mo.end)) / 2);
        const ml = moonSidereal(mid);
        const nak = NAKSHATRA_NAMES[Math.floor(ml / (360 / 27))];
        const pada = Math.floor((ml % (360 / 27)) / (360 / 108)) + 1;
        const limb = mo.limbs.find(l => l.kind === 'nakshatra')!;
        expect(limb.en, `${event} ${mo.date}`).toBe(`${nak} (pada ${pada})`);
        expect(limb.deva.endsWith(`(${pada})`)).toBe(true);
        expect(limb.iast.endsWith(`(pāda ${pada})`)).toBe(true);
        n++;
      }
    }
    expect(n).toBe(20);
  }, 60000);
});
