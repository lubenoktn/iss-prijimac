// Skúšobný signál Robot36 a skúšobný obrázok.
import { W, H } from './decoder.js';

export function testImage() {
  const p = new Uint8ClampedArray(W * H * 4);
  const bars = [[235, 235, 235], [230, 220, 30], [30, 210, 220], [40, 200, 60], [210, 50, 200], [220, 50, 40], [40, 60, 210]];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let c;
    if (y < 90) c = bars[Math.min(6, Math.floor(x / (W / 7)))];
    else if (y < 190) {
      const t = (y - 90) / 100; c = [20 + 30 * t, 30 + 40 * t, 70 + 90 * t];
      if ((x * 7919 + y * 104729) % 997 < 3) c = [240, 240, 240];
      const ex = x - 160, ey = y - 330; if (ex * ex + ey * ey < 185 * 185) c = [30, 120 + (x % 60 < 25 ? 50 : 0), x % 60 < 25 ? 60 : 190];
      const sx = Math.abs(x - 160), sy = Math.abs(y - 118);      // stanica: nosník, moduly, panely
      if (sy < 2 && sx < 78) c = [190, 190, 190];
      if (sx < 14 && sy < 9) c = [225, 225, 215];
      if (sx > 34 && sx < 76 && sy < 20 && sy > 3) c = sx % 10 < 1 ? [90, 60, 20] : [215, 140, 40];
    } else if (y < 215) c = [x * 255 / W, x * 255 / W, x * 255 / W];
    else c = (x >> 3) & 1 ? [255, 255, 255] : [0, 0, 0];
    p.set([c[0], c[1], c[2], 255], (y * W + x) * 4);
  }
  return p;
}

export function encode(rgba, fs, { lead = 1, tail = 1, vis = true, ppm = 0, amp = 0.5 } = {}) {
  const seg = [], k = 1 + ppm * 1e-6;
  const tone = (f, s) => seg.push([f, s * k]);
  const img = [];
  if (vis) {
    tone(1900, 0.3); tone(1200, 0.01); tone(1900, 0.3); tone(1200, 0.03);
    for (const b of [0, 0, 0, 1, 0, 0, 0, 1]) tone(b ? 1100 : 1300, 0.03);
    tone(1200, 0.03);
  }
  const ycc = new Float32Array(W * H * 3);
  for (let i = 0; i < W * H; i++) {
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
    ycc[i * 3] = 16 + 0.257 * r + 0.504 * g + 0.098 * b;
    ycc[i * 3 + 1] = 128 + 0.439 * r - 0.368 * g - 0.071 * b;
    ycc[i * 3 + 2] = 128 - 0.148 * r - 0.291 * g + 0.439 * b;
  }
  const F = v => 1500 + v / 0.31875;
  for (let y = 0; y < H; y++) {
    tone(1200, 0.009); tone(1500, 0.003);
    for (let x = 0; x < W; x++) tone(F(ycc[(y * W + x) * 3]), 0.088 / W);
    tone(y & 1 ? 2300 : 1500, 0.0045); tone(1900, 0.0015);
    const p = y & ~1, c = y & 1 ? 2 : 1;
    for (let x = 0; x < W; x++) tone(F((ycc[(p * W + x) * 3 + c] + ycc[((p + 1) * W + x) * 3 + c]) / 2), 0.044 / W);
  }
  const dur = seg.reduce((s, v) => s + v[1], 0);
  const out = new Float32Array(Math.ceil((lead + dur + tail) * fs));
  let t = lead, ph = 0, i = Math.ceil(lead * fs);
  for (const [f, d] of seg) { t += d; for (; i < t * fs && i < out.length; i++) { ph += 2 * Math.PI * f / fs; out[i] = amp * Math.sin(ph); } }
  return out;
}

export function addNoise(x, snrDb, fs, amp = 0.5) {   // SNR v pásme 0–3 kHz
  const s = Math.sqrt(amp * amp / 2 / Math.pow(10, snrDb / 10) * (fs / 2) / 3000);
  const o = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) o[i] = x[i] + s * Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
  return o;
}
