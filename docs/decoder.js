// Dekodér SSTV Robot36. Čistý modul bez DOM, beží vo workeri aj v Node.
// Postup: zvuk -> decimácia na ~12 kHz -> komplexné zmiešanie s 1900 Hz ->
// kumulatívne súčty fázorov (frekvencia ľubovoľného okna v O(1)) -> globálny
// odhad polohy a periódy riadkov -> obraz.

export const W = 320, H = 240;
export const LINE = 0.15, SYNC = 0.009;
const Y0 = 0.012, YLEN = 0.088, SEP0 = 0.1, SEPLEN = 0.0045, C0 = 0.106, CLEN = 0.044;
const FC = 1900, KEEP = 100;          // stredná frekvencia, sekundy histórie
const TONES = [1200, 1300, 1100, 1900];
// Čo musí znieť pred obrazom: 300 ms 1900 Hz a kód VIS 8 (štart, 7 bitov, parita, stop)
const VIS = [1200, 1300, 1300, 1300, 1100, 1300, 1300, 1300, 1100, 1200].map(f => TONES.indexOf(f));

function lowpass(n, fc, fs) {
  const h = new Float32Array(n), m = (n - 1) / 2;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const x = i - m, a = 2 * Math.PI * i / (n - 1);
    h[i] = (x ? Math.sin(2 * Math.PI * fc / fs * x) / (Math.PI * x) : 2 * fc / fs) *
      (0.42 - 0.5 * Math.cos(a) + 0.08 * Math.cos(2 * a));
    s += h[i];
  }
  return h.map(v => v / s);
}

// Zníži vzorkovanie na približne 12 kHz (48000 -> 12000, 44100 -> 11025).
export class Decimator {
  constructor(fsIn) {
    this.k = Math.max(1, Math.round(fsIn / 12000));
    this.fs = fsIn / this.k;
    this.h = lowpass(16 * this.k + 1, Math.min(3600, this.fs * 0.32), fsIn);
    this.tail = new Float32Array(this.h.length - 1);
    this.phase = 0;
  }
  push(x) {
    if (this.k === 1) return x;
    const { h, k } = this, L = h.length - 1;
    const b = new Float32Array(L + x.length);
    b.set(this.tail); b.set(x, L);
    const out = new Float32Array(Math.max(0, Math.ceil((x.length - this.phase) / k)));
    let i = this.phase, j = 0;
    for (; i < x.length; i += k) {
      let s = 0;
      for (let q = 0; q <= L; q++) s += h[q] * b[i + q];
      out[j++] = s;
    }
    this.phase = i - x.length;
    this.tail = b.slice(b.length - L);
    return out;
  }
}

export class Analyzer {
  constructor(fs, keep = KEEP) {
    this.fs = fs;
    this.step = 4;                                   // mriežka tónových súčtov
    this.cap = Math.ceil(keep * fs / 4) * 4;
    this.pr = new Float64Array(this.cap + 1);
    this.pi = new Float64Array(this.cap + 1);
    const m = this.cap / this.step + 1;
    this.en = new Float64Array(m);
    this.tr = TONES.map(() => new Float64Array(m));
    this.ti = TONES.map(() => new Float64Array(m));
    this.base = 0; this.n = 0;                       // prvá uložená a ďalšia vzorka (absolútne)
    this.h = lowpass(33, 1000, fs);
    this.dr = new Float32Array(33); this.di = new Float32Array(33); this.dp = 0;
    this.zr = 0; this.zi = 0;
    this.sr = 0; this.si = 0; this.se = 0;
    this.ar = [0, 0, 0, 0]; this.ai = [0, 0, 0, 0];
    this.osc = this.rot(FC); this.or = 1; this.oi = 0;
    this.trot = TONES.map(f => this.rot(f - FC));
    this.tor = [1, 1, 1, 1]; this.toi = [0, 0, 0, 0];
  }
  rot(f) { const w = -2 * Math.PI * f / this.fs; return [Math.cos(w), Math.sin(w)]; }
  get start() { return this.base / this.fs; }
  get end() { return this.n / this.fs; }
  get delay() { return 16 / this.fs; }

  shift() {                                          // zahodí najstaršiu štvrtinu
    const d = Math.floor(this.cap / 4 / this.step) * this.step, ds = d / this.step;
    this.pr.copyWithin(0, d); this.pi.copyWithin(0, d); this.en.copyWithin(0, ds);
    for (let t = 0; t < 4; t++) { this.tr[t].copyWithin(0, ds); this.ti[t].copyWithin(0, ds); }
    this.base += d;
  }

  push(x) {
    const { h, dr, di, step } = this;
    for (let i = 0; i < x.length; i++) {
      if (this.n - this.base >= this.cap) this.shift();
      const p = this.dp;
      dr[p] = x[i] * this.or; di[p] = x[i] * this.oi;
      let c = this.or * this.osc[0] - this.oi * this.osc[1];
      this.oi = this.or * this.osc[1] + this.oi * this.osc[0]; this.or = c;
      let r = 0, q = 0, k = p;
      for (let j = 0; j < 33; j++) { r += h[j] * dr[k]; q += h[j] * di[k]; k = k ? k - 1 : 32; }
      this.dp = p === 32 ? 0 : p + 1;
      // kumulatívny súčet z[n]·conj(z[n-1]): uhol rozdielu je priemerná frekvencia okna
      this.sr += r * this.zr + q * this.zi;
      this.si += q * this.zr - r * this.zi;
      this.zr = r; this.zi = q;
      this.se += r * r + q * q;
      for (let t = 0; t < 4; t++) {
        const a = this.tor[t], b = this.toi[t], R = this.trot[t];
        this.ar[t] += r * a - q * b; this.ai[t] += r * b + q * a;
        this.tor[t] = a * R[0] - b * R[1]; this.toi[t] = a * R[1] + b * R[0];
      }
      this.n++;
      const o = this.n - this.base;
      this.pr[o] = this.sr; this.pi[o] = this.si;
      if (o % step === 0) {
        const m = o / step;
        this.en[m] = this.se;
        for (let t = 0; t < 4; t++) { this.tr[t][m] = this.ar[t]; this.ti[t][m] = this.ai[t]; }
      }
      if ((this.n & 1023) === 0) {                   // oscilátory držať na jednotkovej kružnici
        c = Math.hypot(this.or, this.oi); this.or /= c; this.oi /= c;
        for (let t = 0; t < 4; t++) { c = Math.hypot(this.tor[t], this.toi[t]); this.tor[t] /= c; this.toi[t] /= c; }
      }
    }
  }

  // Podiel energie okna, ktorý patrí danému tónu: 0 až 1. Čas v sekundách zvuku.
  tone(t, t0, len) {
    const g = this.fs / this.step, b = this.base / this.step;
    const a = Math.round((t0 + this.delay) * g - b), e = a + Math.round(len * g);
    if (a < 0 || e > Math.floor((this.n - this.base) / this.step)) return 0;
    const E = this.en[e] - this.en[a];
    if (!(E > 1e-9)) return 0;
    const r = this.tr[t][e] - this.tr[t][a], i = this.ti[t][e] - this.ti[t][a];
    return (r * r + i * i) / (E * (e - a) * this.step);
  }
  sync(t0) { return this.tone(0, t0, SYNC); }

  // Priemerná frekvencia okna so stredom c a šírkou w
  freq(c, w) {
    const o = (c + this.delay) * this.fs - this.base, hw = w * this.fs / 2;
    const a = o - hw, e = o + hw;
    if (a < 0 || e > this.n - this.base - 1) return NaN;
    const ai = a | 0, af = a - ai, ei = e | 0, ef = e - ei, { pr, pi } = this;
    const r = pr[ei] + (pr[ei + 1] - pr[ei]) * ef - pr[ai] - (pr[ai + 1] - pr[ai]) * af;
    const i = pi[ei] + (pi[ei + 1] - pi[ei]) * ef - pi[ai] - (pi[ai + 1] - pi[ai]) * af;
    return r || i ? FC + Math.atan2(i, r) * this.fs / (2 * Math.PI) : NaN;
  }

  // Zhoda s úvodným kódom VIS 8, ktorý končí v čase t
  vis(t) {
    let s = 0, l = 0;
    for (let i = 0; i < 10; i++) s += this.tone(VIS[i], t - 0.3 + i * 0.03, 0.03);
    if (s < 2.2) return 0;
    for (let i = 0; i < 9; i++) l += this.tone(3, t - 0.6 + i * 0.03, 0.03);
    return l / 9 < 0.2 ? 0 : s / 10;
  }

  // Hľadá pravidelný rozostup synchronizácií 150 ms v posledných n riadkoch
  grid(tEnd, n) {
    const d = 0.0005, m = Math.round(LINE / d), t0 = tEnd - n * LINE;
    const f = new Float32Array(m);
    let sum = 0, best = 0, bi = 0;
    for (let i = 0; i < m; i++) {
      let s = 0;
      for (let k = 0; k < n; k++) s += this.sync(t0 + k * LINE + i * d);
      f[i] = s / n; sum += f[i];
      if (f[i] > best) { best = f[i]; bi = i; }
    }
    return { score: best, mean: sum / m, t: t0 + bi * d };
  }

  // Najlepší začiatok a perióda pre riadky from..to. Hľadá naraz cez všetky riadky,
  // takže zvládne aj signál, kde jednotlivú synchronizáciu v šume nevidno.
  fit(t0, T0, lines, range = 0.012, from = 0) {
    const n = lines - from;
    if (n < 6) return { t0, T: T0, score: this.meanSync(t0, T0, from, lines) };
    const mid = (from + lines - 1) / 2, tm = t0 + mid * T0;
    const S = (o, T) => {
      let s = 0;
      for (let k = from; k < lines; k++) s += this.sync(tm + o + (k - mid) * T);
      const e = (T / LINE - 1) / 3e-3;                 // mierne uprednostní bežnú odchýlku
      return s / n - 0.02 * e * e;
    };
    let b = { s: -1, o: 0, T: T0 };
    const eMax = Math.min(3e-3, n < 40 ? 0.012 / (n * LINE) : 1), dE = Math.max(0.002 / (n * LINE), 2e-5);
    for (let e = -eMax; e <= eMax + 1e-9; e += dE)
      for (let o = -range; o <= range; o += 0.001) {
        const s = S(o, LINE * (1 + e));
        if (s > b.s) b = { s, o, T: LINE * (1 + e) };
      }
    for (let so = 0.0005, sT = LINE * dE / 2; so > 0.00005; so /= 2, sT /= 2)
      for (let pass = 0; pass < 2; pass++)
        for (const [x, y] of [[so, 0], [-so, 0], [0, sT], [0, -sT], [so, sT], [-so, -sT], [so, -sT], [-so, sT]]) {
          const s = S(b.o + x, b.T + y);
          if (s > b.s) b = { s, o: b.o + x, T: b.T + y };
        }
    return { t0: tm + b.o - mid * b.T, T: b.T, score: b.s };
  }
  // Posuny jednotlivých riadkov voči mriežke (Viterbi). Telefón občas vynechá alebo
  // vloží kúsok zvuku; obraz by sa od toho miesta posunul. Skok musí potvrdiť viac riadkov.
  track(t0, T, lines) {
    const d = 0.0005, R = 300, M = 2 * R + 1, out = new Float32Array(lines);
    if (lines < 12) return out;
    const JUMP = 1.1, STEP = 0.16, FAR = 0.0015, back = new Int16Array(lines * M);
    let p = new Float32Array(M), c = new Float32Array(M), q = new Float32Array(M);
    let f = new Int16Array(M), g = new Int16Array(M);
    for (let j = 0; j < M; j++) p[j] = -Math.abs(j - R) * STEP;
    for (let k = 0; k < lines; k++) {
      // posun o kúsok stojí STEP za krok, ľubovoľný skok JUMP a trochu za vzdialenosť
      for (let j = 0; j < M; j++) { c[j] = p[j]; q[j] = p[j] - JUMP; f[j] = g[j] = j; }
      for (let j = 1; j < M; j++) {
        if (c[j - 1] - STEP > c[j]) { c[j] = c[j - 1] - STEP; f[j] = f[j - 1]; }
        if (q[j - 1] - FAR > q[j]) { q[j] = q[j - 1] - FAR; g[j] = g[j - 1]; }
      }
      for (let j = M - 2; j >= 0; j--) {
        if (c[j + 1] - STEP > c[j]) { c[j] = c[j + 1] - STEP; f[j] = f[j + 1]; }
        if (q[j + 1] - FAR > q[j]) { q[j] = q[j + 1] - FAR; g[j] = g[j + 1]; }
      }
      for (let j = 0; j < M; j++) {
        const far = q[j] > c[j], t = t0 + k * T + (j - R) * d;
        back[k * M + j] = far ? g[j] : f[j];
        // tón 1200 Hz má byť v okne, ale nie tesne pred ním a za ním: ostrejšie maximum
        p[j] = (far ? q[j] : c[j]) + this.sync(t) - 0.35 * (this.tone(0, t - 0.004, 0.004) + this.tone(0, t + SYNC, 0.003));
      }
    }
    let j = 0; for (let i = 1; i < M; i++) if (p[i] > p[j]) j = i;
    for (let k = lines - 1; k >= 0; k--) { out[k] = (j - R) * d; j = back[k * M + j]; }
    return out;
  }
  tracked(t0, T, off, a, b) {
    let s = 0; for (let k = a; k < b; k++) s += this.sync(t0 + k * T + (off ? off[k] : 0));
    return b > a ? s / (b - a) : 0;
  }
  meanSync(t0, T, a, b) {
    let s = 0; for (let k = a; k < b; k++) s += this.sync(t0 + k * T);
    return b > a ? s / (b - a) : 0;
  }

  // Ktorá zložka farby je v riadku, podľa oddeľovača: 0 = ako má byť, 1 = prehodená.
  // Ak vypadne celý riadok, poradie sa od toho miesta otočí; treba na to jasný dôkaz.
  colors(t0, T, lines, off, known) {
    const sw = new Uint8Array(lines), from = [new Uint8Array(lines), new Uint8Array(lines)], COST = 6;
    let a = 0, b = known ? -COST : 0;
    for (let k = 0; k < lines; k++) {
      const o = t0 + k * T + (off ? off[k] : 0), f = this.freq(o + SEP0 + SEPLEN / 2, 0.003);
      const e = f === f ? (k & 1 ? 1 : -1) * Math.max(-1, Math.min(1, (f - 1900) / 400)) * (0.05 + this.sync(o)) : 0;
      const A = Math.max(a, b - COST), B = Math.max(b, a - COST);
      from[0][k] = b - COST > a ? 1 : 0; from[1][k] = a - COST > b ? 0 : 1; a = A + e; b = B - e;
    }
    let c = b > a ? 1 : 0;
    for (let k = lines - 1; k >= 0; k--) { sw[k] = c; c = from[c][k]; }
    return sw;
  }

  // smooth: 0 ostré, 1 stredné, 2 silné. Vráti RGBA 320x240.
  render(t0, T, lines, { smooth = 1, parity = 1, off = null, sw = null } = {}) {
    const out = new Uint8ClampedArray(W * H * 4);
    for (let i = 3; i < out.length; i += 4) out[i] = 255;
    const wy = [1.5, 3, 5][smooth] * YLEN / W, wc = [3, 6, 12][smooth] * CLEN / W;
    const q = T / LINE, edge = (v, w, len) => Math.max(w / 2, Math.min(len - w / 2, v)), lv = f => f === f ? Math.max(0, Math.min(255, (f - 1500) * 0.31875)) : 0;
    const Y = new Float32Array(W * H);
    const C = [new Float32Array(W * (H / 2 + 1)).fill(128), new Float32Array(W * (H / 2 + 1)).fill(128)];
    for (let y = 0; y < lines; y++) {
      const l = t0 + y * T + (off ? off[y] : 0), c = C[(y & 1) ^ (parity < 0 ? 1 : 0) ^ (sw ? sw[y] : 0)], r = (y >> 1) * W;
      for (let x = 0; x < W; x++) {
        Y[y * W + x] = lv(this.freq(l + (Y0 + edge((x + 0.5) * YLEN / W, wy, YLEN)) * q, wy));
        const f = this.freq(l + (C0 + edge((x + 0.5) * CLEN / W, wc, CLEN)) * q, wc);
        c[r + x] = f === f ? lv(f) : 128;
      }
    }
    const Yf = smooth === 2 ? median(Y, lines) : Y;
    for (let y = 0; y < lines; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, r = (y >> 1) * W + x, o = i * 4;
      const a = 1.164 * (Yf[i] - 16), v = C[0][r] - 128, u = C[1][r] - 128;
      out[o] = a + 1.596 * v; out[o + 1] = a - 0.813 * v - 0.391 * u; out[o + 2] = a + 2.018 * u;
    }
    return out;
  }
}

function median(Y, lines) {                          // 3x3, odstráni praskance
  const o = Y.slice(), a = new Float32Array(9);
  for (let y = 1; y < lines - 1; y++) for (let x = 1; x < W - 1; x++) {
    let n = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const v = Y[(y + j) * W + x + i]; let k = n++;
      while (k && a[k - 1] > v) { a[k] = a[k - 1]; k--; }
      a[k] = v;
    }
    o[y * W + x] = a[4];
  }
  return o;
}

// Živé dekódovanie: dostáva zvuk, volá emit({type, ...}).
//  line  – priebežný obraz, done – hotový obraz, state – kvalita a stav
export class Receiver {
  constructor(fs, emit, opt = {}) {
    this.a = new Analyzer(fs); this.fs = fs; this.emit = emit;
    this.opt = { smooth: 1, sens: 1, auto: true, ...opt };
    this.img = null; this.tv = 0.7; this.tg = 4; this.cand = null; this.seq = 0; this.noBefore = 0;
  }
  push(x) {
    // po častiach, aby história nepretiekla pri dekódovaní celej nahrávky
    for (let i = 0; i < x.length; i += 1200) {
      this.a.push(x.subarray(i, i + 1200)); this.tick();
    }
  }
  tick() {
    const a = this.a, now = a.end - 0.01;
    if (this.opt.auto) {
      const lim = this.opt.sens ? 0.3 : 0.4;
      for (; this.tv < now - 0.002; this.tv += 0.002) {
        const s = a.vis(this.tv);
        if (s > lim && (!this.cand || s > this.cand.s)) this.cand = { s, t: this.tv };
        if (this.cand && this.tv - this.cand.t > 0.2) {
          const t = this.cand.t; this.cand = null;
          if (this.img) this.finish();
          this.begin(t, 'vis', 0.02);
          this.tv = Math.max(this.tv, t + 0.6);      // ďalší kód môže prísť najskôr po úvodnom tóne
        }
      }
      if (!this.img && now > this.tg) {
        this.tg = now + 0.45;
        const n = 24, g = a.grid(now - 0.02, n);
        if (g.t > this.noBefore && g.score > (this.opt.sens ? 0.2 : 0.3) && g.mean < g.score * 0.6) {
          let t = g.t;                               // pozri, či obraz nezačal už skôr
          for (let k = 0; k < 200; k++) {
            if (t - 4 * LINE < Math.max(a.start + 0.1, this.noBefore) || a.meanSync(t - 4 * LINE, LINE, 0, 4) < g.score * 0.5) break;
            t -= LINE;
          }
          this.begin(t, 'grid', 0.012);
        }
      }
    }
    if (this.img) this.grow(now);
  }
  manual() { if (this.img) this.finish(); this.begin(this.a.end - 0.02, 'manual', 0.075); }
  begin(t0, how, range) {
    this.img = { id: ++this.seq, t0, T: LINE, how, range, lines: 0, next: how === 'grid' ? 1 : 8, parity: 1, q: 0 };
    this.emit({ type: 'start', id: this.img.id, how, at: t0 });
  }
  grow(now) {
    const m = this.img, n = Math.min(H, Math.floor((now - m.t0) / m.T));
    if (n < H && (n < m.next || this.opt.behind)) return;  // telefón nestíha: kresli redšie, nič sa nestratí
    m.lines = Math.max(m.lines, n); m.next = n + (n > 100 ? 12 : 7);
    this.solve(m); this.trimStart(m);
    const q = this.a.tracked(m.t0, m.T, m.off, Math.max(0, n - 20), n);
    m.sum = (m.sum || 0) + q; m.cnt = (m.cnt || 0) + 1;
    if (m.lines >= H) return this.finish();
    // Výpadok obraz nekončí: riadky bežia ďalej a po návrate signálu sa kreslí na správnom
    // mieste. Predčasne skončí len falošný štart, v ktorom poriadny signál nikdy nebol.
    m.best = Math.max(m.best || 0, q); m.lost = q < 0.15 ? (m.lost || 0) + 1 : 0;
    if (m.how === 'grid' && m.lost >= 6 && m.best < 0.25) { m.lines = 1; return this.finish(); }
    this.emit({ type: 'line', id: m.id, lines: m.lines, q, rgba: this.draw(m) });
  }
  solve(m) {
    if (m.lines < 8) return;
    const f = this.a.fit(m.t0, m.T, m.lines, m.range);
    if (f.score > 0.1) {
      if (m.lines >= 24) m.range = 0.006;
      m.t0 = f.t0; m.T = f.T;
    }
    m.off = this.a.track(m.t0, m.T, m.lines);
    m.q = this.a.tracked(m.t0, m.T, m.off, 0, m.lines);
    m.sw = this.a.colors(m.t0, m.T, m.lines, m.off, m.how === 'vis');
  }
  strong(m) {                                         // riadky so signálom: priemer 4 oproti dobrým riadkom obrazu
    const v = []; for (let k = 0; k < m.lines; k++) v.push(this.a.sync(m.t0 + k * m.T + (m.off ? m.off[k] : 0)));
    const ref = [...v].sort((a, b) => b - a)[Math.min(12, v.length >> 2)] || 0;
    return { ref, ok: k => k + 4 <= v.length && (v[k] + v[k + 1] + v[k + 2] + v[k + 3]) / 4 > Math.max(0.18, ref * 0.5) };
  }
  // Štart bez úvodného kódu môže zabrať aj pár riadkov šumu pred obrazom
  trimStart(m) {
    if (m.how !== 'grid' || m.fixed || m.lines < 30) return;
    const s = this.strong(m); if (s.ref < 0.25) return;
    m.fixed = true; let k = 0; while (k < m.lines - 8 && !s.ok(k)) k++;
    if (k) { m.t0 += k * m.T; m.lines -= k; m.next = m.lines + 7; this.solve(m); }
  }
  draw(m) { return this.a.render(m.t0, m.T, m.lines, { smooth: this.opt.smooth, parity: m.parity, off: m.off, sw: m.sw }); }
  finish() {
    const m = this.img; if (!m) return;
    this.img = null; this.cand = null; this.noBefore = m.t0 + m.lines * m.T;
    this.tg = this.a.end + 3;
    if (m.lines < 8) return this.emit({ type: 'drop', id: m.id });
    this.solve(m); this.trimStart(m);
    if (m.how === 'grid') {                           // koniec v šume odrež, ak obraz skončil skôr
      const s = this.strong(m); let k = m.lines - 4; while (k > 0 && !s.ok(k)) k--;
      if (m.lines - k - 4 > 10) { m.lines = k + 4; if (m.lines < 8) return this.emit({ type: 'drop', id: m.id }); this.solve(m); }
      this.noBefore = m.t0 + m.lines * m.T;
    }
    this.emit({ type: 'done', id: m.id, lines: m.lines, q: m.q, t0: m.t0, T: m.T, parity: m.parity, how: m.how, off: m.off, sw: m.sw, lq: this.quality12(m), ago: this.a.end - m.t0 - m.lines * m.T, rgba: this.draw(m) });
  }
  quality12(m) {                                      // signál po častiach obrazu, pre mapu oblohy
    const o = []; for (let k = 0; k < 12 && (k + 1) * 20 <= m.lines; k++) o.push(this.a.tracked(m.t0, m.T, m.off, k * 20, (k + 1) * 20));
    return o;
  }
  quality() { const a = this.a; return this.img ? this.img.q : a.end > 4 ? a.grid(a.end - 0.03, 12).score : 0; }
}
