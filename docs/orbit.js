// Dráhy družíc, prelety a Doppler nad satellite.js (SGP4).
import { twoline2satrec, propagate, gstime, eciToEcf, eciToGeodetic, geodeticToEcf, ecfToLookAngles } from './satellite.js';
const R = Math.PI / 180, C = 299792.458;
const day = d => [Date.UTC(2027, 0, d), Date.UTC(2027, 0, d + 1)];

// Novú družicu stačí pridať sem. seed: záložná dráha bez internetu (CelesTrak, 1. 1. 2027),
// on: kedy má podľa rozvrhu vysielať obrázky [od, do], cycle: od začiatku jedného obrázka po ďalší
// v sekundách, tol: o koľko môže prísť neskôr, series: číslo a počet obrázkov
// série a oblasť, ktorou sa obrázky líšia (bez spoločného rámu).
export const SATS = {
  iss: { name: 'ISS', norad: 25544, freq: 437.55, eye: true, cycle: 157, tol: 15,
    seed: ['1 25544U 98067A   27001.79445487  .00006634  00000+0  12367-3 0  9998', '2 25544  51.6329  37.0383 0006323 192.1264 167.9574 15.50098974602545'],
    on: [[Date.UTC(2026, 11, 31, 9, 45), Date.UTC(2027, 0, 8, 16, 30)]], series: { no: 36, count: 12, area: [18, 10, 258, 180] },
    info: 'https://www.ariss.org/upcoming-sstv-events.html', note: '' },
  umka: { name: 'UmKA-1', norad: 57172, freq: 437.625, eye: false, cycle: 170, tol: 45,
    seed: ['1 57172U 23091G   27001.93594118  .00005303  00000+0  23016-3 0  9992', '2 57172  97.4802  64.8246 0013115 139.4613 220.7603 15.22691624194239'],
    on: [1, 2, 3, 6, 7, 9, 10].map(day),
    info: 'https://site.amsat-f.org/', note: 'Je menšia, signál čakaj slabší než z ISS.' },
};
// Päť kanálov po 5 kHz: prvý na začiatok preletu, posledný na koniec
export const channels = s => [2, 1, 0, -1, -2].map(k => s.freq + k * 0.005);

const sum = l => { let s = 0; for (const c of l.slice(0, 68)) s += c === '-' ? 1 : +c || 0; return s % 10; };
export function parseTLE(text, norad = 25544) {
  const l = String(text).split(/\r?\n/).map(s => s.trimEnd());
  const a = l.find(s => s.startsWith('1 ' + norad)), b = l.find(s => s.startsWith('2 ' + norad));
  if (!a || !b || a.length < 69 || b.length < 69 || sum(a) !== +a[68] || sum(b) !== +b[68]) return null;
  return [a.slice(0, 69), b.slice(0, 69)];
}

export class Orbit {
  constructor(tle, obs, sat = SATS.iss) {
    this.sat = sat;
    this.rec = twoline2satrec(tle[0], tle[1]);
    this.epoch = (this.rec.jdsatepoch - 2440587.5) * 864e5;
    this.g = { latitude: obs.lat * R, longitude: obs.lon * R, height: (obs.alt || 0) / 1000 };
    this.o = geodeticToEcf(this.g);
  }
  raw(ms) {
    const d = new Date(ms), p = propagate(this.rec, d);
    if (!p || !p.position) return null;
    const gm = gstime(d), e = eciToEcf(p.position, gm);
    return { p: p.position, gm, e, l: ecfToLookAngles(this.g, e) };
  }
  el(ms) { const r = this.raw(ms); return r ? r.l.elevation / R : -90; }
  at(ms) {
    const r = this.raw(ms), b = this.raw(ms + 500), a = this.raw(ms - 500);
    if (!r || !a || !b) return null;
    const rr = b.l.rangeSat - a.l.rangeSat;           // km/s, kladné = vzďaľuje sa
    const geo = eciToGeodetic(r.p, r.gm);
    return { az: r.l.azimuth / R, el: r.l.elevation / R, range: r.l.rangeSat, rr, freq: this.sat.freq * (1 - rr / C),
      lat: geo.latitude / R, lon: ((geo.longitude / R + 540) % 360) - 180, alt: geo.height };
  }
  channel(ms) {
    const f = this.at(ms)?.freq ?? this.sat.freq;
    return Math.max(0, Math.min(4, Math.round((this.sat.freq + 0.01 - f) / 0.005)));
  }
  // Je stanica osvetlená Slnkom a u nás tma?
  visible(ms) {
    const r = this.raw(ms); if (!r) return false;
    const n = ms / 864e5 + 2440587.5 - 2451545, L = (280.46 + 0.9856474 * n) * R, g = (357.528 + 0.9856003 * n) * R;
    const la = L + (1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R, ob = 23.439 * R;
    const s = [Math.cos(la), Math.cos(ob) * Math.sin(la), Math.sin(ob) * Math.sin(la)];
    const th = r.gm + this.g.longitude, cl = Math.cos(this.g.latitude);
    const sunEl = Math.asin(s[0] * cl * Math.cos(th) + s[1] * cl * Math.sin(th) + s[2] * Math.sin(this.g.latitude)) / R;
    if (sunEl > -6) return false;
    const { x, y, z } = r.p, d = x * s[0] + y * s[1] + z * s[2];
    return d > 0 || Math.sqrt(x * x + y * y + z * z - d * d) > 6378;
  }
  cross(a, b, el) {                                   // bisekcia výšky el medzi a, b
    const up = this.el(b) > this.el(a);
    while (b - a > 200) { const m = (a + b) / 2; (this.el(m) > el) === up ? b = m : a = m; }
    return (a + b) / 2;
  }
  // Prelety nad minEl; zahrnie aj ten, ktorý práve prebieha
  passes(from, days, minEl = 5, minMax = 10) {
    const out = [], st = 30000, end = from + days * 864e5;
    let t = from - 15 * 6e4, e = this.el(t), p = null;
    for (; t < end || p; t += st) {
      const n = this.el(t + st);
      if (e <= minEl && n > minEl) p = { start: this.cross(t, t + st, minEl) };
      if (p && e > minEl && n <= minEl) {
        p.end = this.cross(t, t + st, minEl);
        let a = p.start, b = p.end;
        while (b - a > 300) { const u = a + (b - a) / 3, v = b - (b - a) / 3; this.el(u) < this.el(v) ? a = u : b = v; }
        p.peak = (a + b) / 2; p.max = this.el(p.peak);
        if (p.end > from && p.max >= minMax) out.push(this.detail(p));
        p = null;
      }
      e = n;
    }
    return out;
  }
  detail(p) {
    p.track = []; p.switches = [];
    for (let i = 0; i <= 60; i++) { const ms = p.start + (p.end - p.start) * i / 60, r = this.raw(ms).l; p.track.push({ ms, az: r.azimuth / R, el: r.elevation / R }); }
    let c = this.channel(p.start); p.first = c;
    for (let t = p.start; t < p.end; t += 1000) { const n = this.channel(t); if (n !== c) { p.switches.push({ ms: t, ch: n }); c = n; } }
    p.on = this.sat.on.some(([a, b]) => p.end > a && p.start < b);
    p.eye = this.sat.eye && p.track.some(q => q.el >= 10 && this.visible(q.ms));
    return p;
  }
}

// Vodorovný smer, ktorým je telefón otočený, od magnetického severu. Naležato ho určuje
// horná hrana, kolmo zadná strana; súčet oboch je stabilný v každej polohe medzi tým.
// Vráti vektor [východ, sever]; krátky znamená, že smer sa práve nedá určiť.
export function facing(alpha, beta, gamma) {
  const a = alpha * R, b = beta * R, g = gamma * R, S = Math.sin, K = Math.cos;
  const back = [-(K(a) * S(g) + K(g) * S(a) * S(b)), -(S(a) * S(g) - K(a) * K(g) * S(b))];
  const top = K(b) * K(g) > 0 ? [-K(b) * S(a), K(a) * K(b)] : [0, 0];
  const w = Math.abs(S(b));                           // naležato zadná strana smer neurčuje
  return [back[0] * w + top[0], back[1] * w + top[1]];
}
export const turn = d => ((d % 360) + 540) % 360 - 180;
const ROSE = ['S', 'SSV', 'SV', 'VSV', 'V', 'VJV', 'JV', 'JJV', 'J', 'JJZ', 'JZ', 'ZJZ', 'Z', 'ZSZ', 'SZ', 'SSZ'];
export const rose = az => ROSE[Math.round(az / 22.5) % 16];

// Obyčajná reč namiesto stupňov
const SIDE = ['sever', 'severovýchod', 'východ', 'juhovýchod', 'juh', 'juhozápad', 'západ', 'severozápad'];
export const side = az => SIDE[Math.round(az / 45) % 8];                 // mier na juh
export const from = az => (/^[sz]/.test(side(az)) ? 'zo ' : 'z ') + side(az) + 'u';   // z juhu, zo západu
export const at = az => side(az) + (side(az) === 'juh' ? 'u' : 'e');     // vyjde na juhu, na západe
export const high = el => el < 15 ? 'tesne nad obzor' : el < 35 ? 'nízko nad obzor' : el < 60 ? 'do polovice oblohy' : el < 78 ? 'skoro nad hlavu' : 'rovno nad hlavu';
export const fists = el => { const n = Math.max(1, Math.round(el / 10)); return el > 75 ? 'takmer kolmo hore' : `${n} ${n === 1 ? 'päsť' : n < 5 ? 'päste' : 'pästí'} nad obzorom`; };
export const grade = m => m >= 40 ? 'výborný' : m >= 20 ? 'dobrý' : 'slabý';
