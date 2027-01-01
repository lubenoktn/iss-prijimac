// Dráha ISS, prelety a Doppler nad satellite.js (SGP4).
import { twoline2satrec, propagate, gstime, eciToEcf, eciToGeodetic, geodeticToEcf, ecfToLookAngles } from './satellite.js';
const R = Math.PI / 180, C = 299792.458;
export const FREQ = 437.55, CHANNELS = [437.56, 437.555, 437.55, 437.545, 437.54];

// Záložné údaje pre prvé spustenie bez internetu (CelesTrak, 1. 1. 2027)
export const SEED = ['1 25544U 98067A   27001.40763817  .00006481  00000+0  12103-3 0  9994', '2 25544  51.6329  38.9552 0006358 190.6818 169.4037 15.50093012602481'];

const sum = l => { let s = 0; for (const c of l.slice(0, 68)) s += c === '-' ? 1 : +c || 0; return s % 10; };
export function parseTLE(text) {
  const l = String(text).split(/\r?\n/).map(s => s.trimEnd());
  const a = l.find(s => /^1 25544/.test(s)), b = l.find(s => /^2 25544/.test(s));
  if (!a || !b || a.length < 69 || b.length < 69 || sum(a) !== +a[68] || sum(b) !== +b[68]) return null;
  return [a.slice(0, 69), b.slice(0, 69)];
}

export class Orbit {
  constructor(tle, obs) {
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
    return { az: r.l.azimuth / R, el: r.l.elevation / R, range: r.l.rangeSat, rr, freq: FREQ * (1 - rr / C),
      lat: geo.latitude / R, lon: ((geo.longitude / R + 540) % 360) - 180, alt: geo.height };
  }
  channel(ms) {
    const f = this.at(ms)?.freq ?? FREQ;
    return Math.max(0, Math.min(4, Math.round((437.56 - f) / 0.005)));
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
    p.eye = p.track.some(q => q.el >= 10 && this.visible(q.ms));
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
