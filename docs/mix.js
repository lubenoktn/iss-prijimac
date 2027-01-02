// Porovnanie, zarovnanie a skladanie viacerých kópií toho istého obrázka. Čistý modul bez DOM.
import { W, H } from './decoder.js';
const N = W * H;

export function luma(rgba) { const y = new Float32Array(N); for (let i = 0; i < N; i++) y[i] = 0.3 * rgba[i * 4] + 0.59 * rgba[i * 4 + 1] + 0.11 * rgba[i * 4 + 2]; return y; }

// Dôvera v každý bod 0..1: nízka tam, kde je v okolí šum, nulová v čiernych výpadkoch a za koncom
function trust(y, lines) {
  const n = new Float32Array(N), t = new Float32Array(N);
  for (let r = 1; r < H - 1; r++) for (let x = 1; x < W - 1; x++) { const i = r * W + x; n[i] = Math.abs(y[i] - (y[i - 1] + y[i + 1]) / 2) + Math.abs(y[i] - (y[i - W] + y[i + W]) / 2); }
  const row = new Float32Array(H), dead = new Uint8Array(H);
  for (let r = 0; r < H; r++) {
    let s = 0, m = 0; for (let x = 4; x < W - 4; x++) { s += n[r * W + x]; m += y[r * W + x]; }
    row[r] = s / (W - 8); dead[r] = r >= lines || (m / (W - 8) < 5 && row[r] < 3) ? 1 : 0;
  }
  const B = 4;                                        // šum v pásme 9 riadkov a 17 bodov
  for (let r = 0; r < H; r++) {
    if (dead[r]) continue;
    let band = 0, c = 0; for (let k = Math.max(0, r - B); k <= Math.min(H - 1, r + B); k++) if (!dead[k]) { band += row[k]; c++; }
    band /= c;
    let s = 0, w = 0;
    for (let x = -8; x < W; x++) {
      if (x + 8 < W) { s += n[r * W + x + 8]; w++; }
      if (x - 9 >= 0) { s -= n[r * W + x - 9]; w--; }
      if (x >= 0) { const e = 0.6 * band + 0.4 * s / w; t[r * W + x] = 1 / (1 + (e / 14) ** 2); }
    }
  }
  return t;
}
export function prepare(rgba, lines = H) { const y = luma(rgba); return { rgba, y, t: trust(y, lines) }; }

// Zhoda b posunutého o (dx, dy) voči a v oblasti [x0, y0, x1, y1], -1..1
function ncc(a, b, dx, dy, st, [x0, y0, x1, y1] = [6, 2, W - 6, H - 2]) {
  let s = 0, ma = 0, mb = 0, aa = 0, bb = 0, ab = 0;
  for (let r = Math.max(y0, y0 - dy); r < Math.min(y1, H - dy) && r + dy >= 0; r += st) for (let x = Math.max(x0, -dx); x < Math.min(x1, W - dx); x += st) {
    const i = r * W + x, j = (r + dy) * W + x + dx, w = a.t[i] * b.t[j]; if (!w) continue;
    const u = a.s[i], v = b.s[j]; s += w; ma += w * u; mb += w * v; aa += w * u * u; bb += w * v * v; ab += w * u * v;
  }
  if (s < 30 / st) return -1;
  const va = aa / s - (ma / s) ** 2, vb = bb / s - (mb / s) ** 2; return va > 20 && vb > 20 ? (ab / s - ma * mb / s / s) / Math.sqrt(va * vb) : -1;
}
function smooth(p) {                                  // rozmazanie 5x5 proti šumu, len na porovnávanie
  if (p.s) return p; let a = p.y;
  for (const d of [1, W]) { const o = new Float32Array(N); for (let i = 0; i < N; i++) { let s = 0, c = 0; for (let k = -2; k <= 2; k++) { const j = i + k * d; if (j >= 0 && j < N) { s += a[j]; c++; } } o[i] = s / c; } a = o; }
  p.s = a; return p;
}
// Nájde posun b voči a. Zvisle hľadá ďaleko, lebo obraz bez začiatku môže byť posunutý o veľa riadkov.
export function align(a, b, area) {
  smooth(a); smooth(b); let best = { c: -1, dx: 0, dy: 0 };
  for (let dy = -160; dy <= 160; dy += 4) for (let dx = -8; dx <= 8; dx += 4) { const c = ncc(a, b, dx, dy, 6) - Math.abs(dy) * 2e-4; if (c > best.c) best = { c, dx, dy }; }
  for (const [d, st] of [[2, 3], [1, 2], [1, 1]]) { const o = best; best = { ...o, c: -1 }; for (let dy = o.dy - 2 * d; dy <= o.dy + 2 * d; dy += d) for (let dx = o.dx - 2 * d; dx <= o.dx + 2 * d; dx += d) { const c = ncc(a, b, dx, dy, st); if (c > best.c) best = { c, dx, dy }; } }
  if (area) best.area = ncc(a, b, best.dx, best.dy, 1, area);
  return best;
}
// Zloží kópie. Prvá je vzor; vráti {rgba, used} alebo null, ak sa nezhodujú aspoň dve.
export function mix(list) {
  const ref = list[0], set = [{ p: ref, dx: 0, dy: 0 }];
  for (const p of list.slice(1)) { const m = align(ref, p); if (m.c > 0.5) set.push({ p, dx: m.dx, dy: m.dy }); }
  if (set.length < 2) return null;
  const out = new Uint8ClampedArray(N * 4), v = new Float32Array(set.length), w = new Float32Array(set.length);
  for (let r = 0; r < H; r++) for (let x = 0; x < W; x++) {
    const o = (r * W + x) * 4; out[o + 3] = 255;
    let n = 0; const js = [];
    for (const q of set) { const X = x + q.dx, R = r + q.dy, ok = X >= 0 && X < W && R >= 0 && R < H, j = R * W + X; js.push(ok ? j : -1); w[n++] = ok ? q.p.t[j] ** 2 + (q.p.t[j] ? 1e-5 : 0) : 0; }
    if (n > 2) {                                      // pri troch a viac kópiách potlač tú, ktorá je v bode mimo
      const ys = js.map((j, k) => j < 0 || !w[k] ? null : set[k].p.y[j]), g = ys.filter(z => z != null).sort((a, b) => a - b), med = g.length ? (g[(g.length - 1) >> 1] + g[g.length >> 1]) / 2 : 0;
      if (g.length > 2) ys.forEach((z, k) => { if (z != null) w[k] /= 1 + ((z - med) / 25) ** 2; });
    }
    let s = 0; for (let k = 0; k < n; k++) s += w[k];
    if (!s) continue;
    for (let c = 0; c < 3; c++) { let u = 0; for (let k = 0; k < n; k++) if (w[k]) u += w[k] * set[k].p.rgba[js[k] * 4 + c]; out[o + c] = u / s; }
  }
  return { rgba: out, used: set.map(q => list.indexOf(q.p)) };
}
// Ktorému z očíslovaných obrázkov sa podobá. known: [{no, p}], area: časť, ktorou sa obrázky série líšia
export function recognize(p, known, area) {
  const s = known.map(k => ({ no: k.no, c: (m => m.c > 0.3 ? m.area : -1)(align(k.p, p, area)) })).sort((a, b) => b.c - a.c);
  return s[0] && s[0].c > 0.55 && (!s[1] || s[0].c - s.find(x => x.no !== s[0].no)?.c > 0.15 || !s.some(x => x.no !== s[0].no)) ? s[0].no : 0;
}
