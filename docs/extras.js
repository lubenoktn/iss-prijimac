// Záloha, podklady pre diplom, mapa signálu a samočinné usporiadanie albumu
import { $, toast, cfg, save, two, stamp } from './app.js';
import { SATS } from './orbit.js';
import { skyAt, place } from './pass.js';
import { Zip, unzip } from './zip.js';
import * as db from './db.js';
const SER = SATS.iss.series;
export const inSeries = i => !i.mix && (i.sat || 'iss') === 'iss' && SATS.iss.on.some(([a, b]) => i.time > a && i.time < b + 864e5);
export const ANT = { moxon: 'Moxon', dipol: 'Dipól', qfh: 'QFH', ina: 'Iná' };
export const antenna = () => cfg.get('ant', 'moxon');

// ---------- album: rozpozná číslo a zloží kópie ----------
let w = null, n = 0; const wait = {};
function ask(m, move = []) {
  if (!w) { w = new Worker('mixworker.js', { type: 'module' }); w.onmessage = ({ data }) => { wait[data.n]?.(data.r); delete wait[data.n]; }; w.onerror = () => { for (const k in wait) { wait[k](null); delete wait[k]; } w = null; }; }
  return new Promise(ok => { wait[++n] = ok; w.postMessage({ ...m, n }, move); });
}
async function pixels(i) { const b = await createImageBitmap(i.png), c = document.createElement('canvas'); c.width = 320; c.height = 240; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0); return { rgba: x.getImageData(0, 0, 320, 240).data, lines: i.lines, no: i.no }; }
const score = i => i.q * i.lines;
let busy = false;
export async function organize() {                    // true, ak sa v albume niečo zmenilo
  if (busy) return false; busy = true; let changed = false;
  try {
    const im = (await db.all('images')).filter(inSeries), best = {};
    for (const i of im) if (i.no && i.ser === SER.no && i.auto !== true && (!best[i.no] || score(i) > score(best[i.no]))) best[i.no] = i;
    for (const i of im) if (i.no && i.ser === SER.no && !best[i.no]) best[i.no] = i;
    const mark = Object.values(best).map(i => i.id).join(), todo = im.filter(i => !i.no && i.auto !== 'off' && i.lines >= 60 && i.q > 0.25 && i.tried !== mark);
    if (todo.length && mark) {
      const r = await ask({ cmd: 'which', area: SER.area, known: await Promise.all(Object.values(best).map(pixels)), list: await Promise.all(todo.map(pixels)) }) || [];
      for (const [k, i] of todo.entries()) { if (r[k]) { Object.assign(i, { ser: SER.no, no: r[k], auto: true }); changed = true; } i.tried = mark; await db.put('images', i); }
    }
    for (let no = 1; no <= SER.count; no++) {
      const id = `mix-${SER.no}-${no}`, old = await db.get('images', id), set = im.filter(i => i.no === no && i.ser === SER.no && i.q > 0.2).sort((a, b) => score(b) - score(a)).slice(0, 8), sig = set.map(i => i.id + ':' + i.png.size).join();
      if (set.length < 2) { if (old) { await db.del('images', id); changed = true; } continue; }
      if (old?.sig === sig) continue;
      const r = await ask({ cmd: 'mix', list: await Promise.all(set.map(pixels)) });
      if (!r) { if (old) { await db.del('images', id); changed = true; } continue; }
      const c = document.createElement('canvas'); c.width = 320; c.height = 240; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(r.rgba), 320, 240), 0, 0);
      await db.put('images', { id, mix: r.used.length, sig, sat: 'iss', ser: SER.no, no, time: set[0].time, lines: 240, q: set[0].q, png: await new Promise(k => c.toBlob(k, 'image/png')) }); changed = true;
    }
  } catch (e) { console.warn(e); } finally { busy = false; }
  return changed;
}

// ---------- mapa signálu ----------
export const skyOf = (sat, time, lq, q) => { const v = lq?.length ? [...lq] : [q, q, q]; return v.map((s, k) => { const p = skyAt(sat, time + (k + 0.5) / v.length * 36000); return p && [Math.round(p.az), Math.round(p.el), +s.toFixed(2)]; }).filter(p => p && p[1] >= 0); };
const pct = q => Math.max(0, Math.min(1, (q - 0.1) / 0.75));
const tint = v => { const s = [[92, 58, 44], [255, 127, 63], [255, 243, 222]], a = v < 0.5 ? 0 : 1, f = v * 2 - a; return `rgb(${s[a].map((c, k) => Math.round(c + (s[a + 1][k] - c) * f))})`; };
export async function renderMap(im) {
  const pick = $('m-ant').value, cells = {}, by = {};
  for (const i of im) {
    if (i.mix || i.sat === 'test') continue; const sat = i.sat || 'iss';
    if (!i.sky) { i.sky = skyOf(sat, i.time, null, i.q); await db.put('images', i); }
    const a = i.ant || 'moxon'; if (!i.sky.length) continue;
    (by[a] ||= []).push(pct(i.q)); if (pick && pick !== a) continue;
    for (const [az, el, q] of i.sky) { const k = `${Math.floor(az / 15) % 24},${Math.min(8, Math.floor(el / 10))}`; (cells[k] ||= []).push(pct(q)); }
  }
  const c = $('smap'), wd = c.clientWidth || 320, k = devicePixelRatio || 1, x = c.getContext('2d'), m = wd / 2, r = m - 24; c.width = c.height = Math.round(wd * k); x.setTransform(k, 0, 0, k, 0, 0);
  x.fillStyle = '#221b17'; x.beginPath(); x.arc(m, m, r, 0, 7); x.fill();
  for (const key in cells) {
    const [a, e] = key.split(',').map(Number), v = cells[key].reduce((s, q) => s + q, 0) / cells[key].length, t0 = (a * 15 - 90) * Math.PI / 180, t1 = t0 + 15 * Math.PI / 180;
    x.fillStyle = tint(v); x.beginPath(); x.arc(m, m, (90 - e * 10) / 90 * r, t0, t1); x.arc(m, m, (80 - e * 10) / 90 * r, t1, t0, true); x.closePath(); x.fill();
  }
  x.strokeStyle = '#5a493f'; for (const e of [0, 30, 60]) { x.beginPath(); x.arc(m, m, (90 - e) / 90 * r, 0, 7); x.stroke(); }
  x.fillStyle = '#d3c1b3'; x.font = '600 16px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle'; [['S', 0, -1], ['V', 1, 0], ['J', 0, 1], ['Z', -1, 0]].forEach(([t, a, b]) => x.fillText(t, m + a * (r + 13), m + b * (r + 13)));
  $('m-sum').textContent = Object.entries(by).map(([a, v]) => `${ANT[a]}: ${v.length} obr., priemerný signál ${Math.round(v.reduce((s, q) => s + q, 0) / v.length * 100)} %`).join(' · ') || 'Mapa sa zaplní po prvom obrázku.';
}

// ---------- podklady pre diplom ----------
function locator({ lat, lon }) { const a = lon + 180, b = lat + 90, L = n => String.fromCharCode(65 + n); return L(a / 20 | 0) + L(b / 10 | 0) + (a % 20 / 2 | 0) + (b % 10 | 0) + L(a % 2 * 12 | 0).toLowerCase() + L(b % 1 * 24 | 0).toLowerCase(); }
export function diploma(i, done) {
  const d = new Date(i.time), el = Math.max(0, ...(i.sky || []).map(s => s[1])), box = $('dip-rows'); box.textContent = '';
  const name = `ISS_SSTV_${d.toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '_')}UTC.png`;
  for (const [k, v, copy] of [['Callsign', 'SWL, ak nemáš volaciu značku', 'SWL'], ['General location', 'Europe'], ['Detailed location', locator(place()), 1], ['SSTV campaign', 'Expedition 75, ARISS Series 36 Holidays 2026'], ['Date (UTC)', `${d.getUTCFullYear()} / ${d.getUTCMonth() + 1} / ${d.getUTCDate()}`], ['Time (UTC)', `${d.getUTCHours()} : ${two(d.getUTCMinutes())}`], ['Comments', `Handheld ${{ moxon: '2 element Moxon', dipol: 'dipole', qfh: 'QFH', ina: 'antenna' }[i.ant || 'moxon']}, handheld FM receiver, 437.550 MHz${el ? `, elevation ${el} deg` : ''}`, 1]]) {
    const r = document.createElement('div'), a = document.createElement('span'), b = document.createElement('b'); a.textContent = k; b.textContent = v; r.append(a, b);
    if (copy) { const c = document.createElement('button'); c.textContent = 'Kopírovať'; c.onclick = () => navigator.clipboard.writeText(copy === 1 ? v : copy).then(() => toast('Skopírované.'), () => toast('Nepodarilo sa skopírovať.')); r.append(c); }
    box.append(r);
  }
  const end = SATS.iss.on.at(-1)[1] + 72 * 36e5;
  $('dip-note').textContent = `Meno a e-mail vyplníš sám. O diplom treba požiadať zvyčajne do 72 hodín po skončení série, teda do ${new Date(end).toLocaleString('sk', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}. Zložené obrázky ARISS neprijíma, preto sa ukladá originál.`;
  $('dip-save').onclick = () => save(i.png, name);
  $('dip-sent').checked = !!i.sent; $('dip-sent').onchange = async e => { i.sent = e.target.checked; await db.put('images', i); done(); };
  $('dip').showModal();
}

// ---------- záloha ----------
const KEEP = ['loc', 'decl', 'minmax', 'smooth', 'blocks', 'order', 'ant', 'night'], plain = o => Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'png').map(([k, v]) => [k, ArrayBuffer.isView(v) ? [...v] : v]));
export async function backup(audio, wav) {
  const say = s => $('b-st').textContent = s, z = new Zip(), im = await db.all('images'), ss = audio ? await db.all('sessions') : [], data = { app: 'iss-prijimac', v: 1, made: Date.now(), images: [], sessions: [], settings: {} };
  for (const k of KEEP) { const v = cfg.get(k, null); if (v != null) data.settings[k] = v; }
  for (const [k, i] of im.entries()) { const file = `obrazky/${i.mix ? 'zlozeny' : SATS[i.sat || 'iss']?.name || 'skuska'}_${stamp(i.time).replace(/ /g, '_')}_${k + 1}.png`; await z.add(file, i.png); data.images.push({ ...plain(i), file }); }
  for (const [k, s] of ss.entries()) { say(`Ukladám nahrávku ${k + 1} z ${ss.length}`); const file = `nahravky/${s.name.replace(/[^\w-]/g, '_')}_${stamp(s.started).replace(/ /g, '_')}.wav`; await z.add(file, wav(await db.audio(s.id), s.fs)); data.sessions.push({ ...s, file }); }
  await z.add('data.json', new Blob([JSON.stringify(data)], { type: 'application/json' }));
  const b = z.blob(); save(b, `ISS zaloha ${stamp(Date.now()).slice(0, 10)}.zip`); cfg.set('backup', Date.now()); say(`Uložené: ${im.length} obr.${ss.length ? `, nahrávky: ${ss.length}` : ''}, ${(b.size / 1e6).toFixed(1)} MB. Súbor je v Stiahnutých, odlož si ho aj inam.`);
}
export async function restore(f, done) {
  const say = s => $('b-st').textContent = s; if (!f) return; say('Čítam zálohu');
  try {
    const z = await unzip(f), data = JSON.parse(await z.get('data.json').text()); if (data.app !== 'iss-prijimac') throw 0; let a = 0, b = 0;
    for (const { file, ...i } of data.images) { if (await db.get('images', i.id)) continue; if (i.off) i.off = new Float32Array(i.off); if (i.sw) i.sw = new Uint8Array(i.sw); await db.put('images', { ...i, png: new Blob([await z.get(file).arrayBuffer()], { type: 'image/png' }) }); a++; }
    for (const { file, ...s } of data.sessions) {
      if (await db.get('sessions', s.id)) continue; say(`Obnovujem nahrávku ${++b}`);
      const p = new Int16Array(await z.get(file).slice(44).arrayBuffer()), step = Math.round(s.fs * 5); for (let k = 0; k * step < p.length; k++) await db.put('chunks', p.slice(k * step, (k + 1) * step), [s.id, k]); await db.put('sessions', s);
    }
    for (const k of KEEP) if (data.settings[k] != null && cfg.get(k, null) == null) cfg.set(k, data.settings[k]);
    say(a || b ? `Obnovené: ${a} obr., nahrávky: ${b}.` : 'Všetko zo zálohy už v telefóne máš.'); done();
  } catch { say('Tento súbor nie je záloha tejto appky.'); }
}
export async function lastBackup() { const t = cfg.get('backup', 0), c = (await db.all('images')).filter(i => !i.mix && i.time > t).length; if (!$('b-st').textContent) $('b-st').textContent = !c ? (t ? 'Všetky obrázky sú zálohované.' : '') : `Nezálohované obrázky: ${c}.`; }
