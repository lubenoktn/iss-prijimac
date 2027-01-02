import { $, toast, cfg, save, stamp } from './app.js';
import { now, satellite } from './pass.js';
import { SATS } from './orbit.js';
import { Cycle } from './cycle.js';
import { inSeries, organize, renderMap, skyOf, antenna, ANT, diploma, backup, restore, lastBackup } from './extras.js';
import * as db from './db.js';
const W = 320, H = 240;
let live = null, lock = null, devs = false, mic = null, hook = null;
export const onRx = f => { hook = f; };              // režim V teréne dostáva všetko, čo Príjem
export const recording = () => live && { t: live.t, id: live.id };
const opt = () => ({ smooth: cfg.get('smooth', 1) });
const paint = (c, rgba) => c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba), W, H), 0, 0);
const png = rgba => new Promise(r => { const c = document.createElement('canvas'); c.width = W; c.height = H; paint(c, rgba); c.toBlob(r, 'image/png'); });
const mmss = s => `${s / 60 | 0}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const nice = ms => new Date(ms).toLocaleString('sk', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

// Spoločná obsluha workera: ukladá zvuk a obrázky, zvyšok odovzdá obrazovke
function session(name, on, keep = true, sid = Date.now(), started = now(), sat = satellite().id) {
  const w = new Worker('worker.js', { type: 'module' }), s = { id: sid, name, started, fs: 12000, len: 0, sat };
  let chain = Promise.resolve(); const job = f => chain = chain.then(f).catch(() => toast('Ukladanie zlyhalo. Je v telefóne voľné miesto?'));
  w.onerror = () => { toast('Dekodér sa nepodarilo spustiť.'); on({ type: 'fail' }); };
  w.onmessage = ({ data: m }) => {
    if (m.type === 'ready') s.fs = m.fs;
    if (m.type === 'chunk' && keep) { s.len += m.pcm.length; const c = { ...s }; job(async () => { await db.put('chunks', m.pcm, [s.id, m.n]); await db.put('sessions', c); }); }
    if (m.type === 'done' && m.lines >= 16) { const { rgba, t0, T, lines, parity, q, off, sw, lq } = m, time = s.started + t0 * 1000; s.count = (s.count || 0) + 1;
      job(async () => { const id = `${s.id}-${Math.round(t0 * 10)}`, { ser, no, auto, sent, ant = antenna() } = await db.get('images', id) || {};   // číslo v albume prežije aj nové dekódovanie
        await db.put('images', { id, ser, no, auto, sent, ant, sky: s.sat === 'test' ? [] : skyOf(s.sat || 'iss', time, lq, q), sid: s.id, sat: s.sat, time, fs: s.fs, t0, T, lines, parity, q, off, sw, smooth: opt().smooth, png: await png(rgba) }); }); }
    if (m.type === 'stopped') { job(() => on({ ...m, count: s.count || 0, sid: s.id })); w.terminate(); return; }
    on(m);
  };
  return w;
}

// Odpočet do ďalšieho obrázka, zvlášť pre každú družicu
const cycles = {}; let drawing = false;
const cycle = () => { const s = satellite(); return cycles[s.id] ||= new Cycle(SATS[s.id], cfg.get('cyc.' + s.id, 0)); };
function track(m) {
  if (m.type === 'start' || m.type === 'line') drawing = true;
  if (m.type === 'drop' || m.type === 'done' || m.type === 'restart') drawing = false;
  if (m.type !== 'done' || m.lines < 16 || m.q < 0.25 || m.how === 'manual') return;
  const c = cycle(), end = now() - m.ago * 1000;      // obraz bez úvodného kódu má istý skôr koniec než začiatok
  c.seen(m.how === 'vis' ? end - m.lines * m.T * 1000 - 910 : end - 36910, m.how === 'vis');
  if (c.known) cfg.set('cyc.' + satellite().id, c.P);
}
// Text pod obrázok: [nadpis, rada, je to súrne]; null počas kreslenia
export function nextImage(until = Infinity) {
  if (drawing) return null;
  const c = cycle(), n = c.next(now()), s = n && Math.round(n.left);
  if (!n) return ['Čakám na prvý obrázok', `Vysiela sa jeden asi každé ${c.P < 165 ? '2 a pol minúty' : '3 minúty'}.`, false];
  if (n.at > until) return ['V tomto prelete už ďalší nepríde', '', false];
  if (n.due) return ['Teraz má prísť ďalší!', 'Mier presne a drž anténu pokojne.', true];
  return [`Ďalší obrázok ${c.sure && c.known ? '' : 'asi '}za ${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`, s <= 25 ? 'Namier anténu, už ide!' : n.missed ? 'Predošlý sa nezachytil.' : 'Ruku si zatiaľ oddýchni.', s <= 25];
}
export function showNext(box, n) {
  box.hidden = !n; if (!n) return; box.className = 'nextimg' + (n[2] ? ' hot' : '');
  box.firstElementChild.textContent = n[0]; box.lastElementChild.textContent = n[1];
}
setInterval(() => showNext($('next'), live && $('field').hidden ? nextImage() : null), 300);

function screen(m) {
  hook?.(m); if (!$('field').hidden) return;
  if (m.type === 'start') { $('hint').hidden = true; $('st').textContent = 'Kreslím'; }
  if (m.type === 'line') { paint($('img'), m.rgba); $('hint').hidden = true; $('st').textContent = `Kreslím ${Math.round(m.lines / 2.4)} %`; qual(m.q); }
  if (m.type === 'drop') $('st').textContent = 'Čakám na signál';
  if (m.type === 'done') { paint($('img'), m.rgba); $('st').textContent = m.lines >= 16 ? 'Uložené v archíve' : 'Čakám na signál'; }
  if (m.type === 'q') { qual(m.q); if (!m.busy && /^(Čakám|Kreslím)/.test($('st').textContent)) $('st').textContent = 'Počúvam'; }
}
function qual(q) { const p = Math.round(Math.max(0, Math.min(1, (q - 0.1) / 0.75)) * 100); $('qb').style.width = p + '%'; $('qn').textContent = p + ' %'; }

export async function wake() { try { lock = await navigator.wakeLock?.request('screen'); } catch { } }
// Stráži, či ide zvuk a či dekodér odpovedá. Ak nie, všetko spustí odznova; nahrávka ostane.
async function watch() {
  const l = live; if (!l) return; const t = Date.now();
  if (t - l.heard > 2500) l.ctx.resume();
  if (t - l.heard < 7000 && t - l.alive < 12000) return;
  const dead = t - l.alive >= 12000; stop(dead); warn(''); if (await start()) { warn('Príjem sa zasekol, spustil som ho znova.'); hook?.({ type: 'restart' }); }
}
setInterval(watch, 1000);
export function level() {                             // hlasitosť v dB a špička 0 až 1
  if (!mic) return null;
  const b = new Float32Array(mic.an.fftSize); mic.an.getFloatTimeDomainData(b);
  let s = 0, p = 0; for (const v of b) { s += v * v; p = Math.max(p, Math.abs(v)); }
  return { db: 10 * Math.log10(s / b.length + 1e-12), peak: p };
}
export async function openMic() {
  if (mic) return true;
  if (!navigator.mediaDevices?.getUserMedia) return warn('Mikrofón funguje len na adrese s https://.');
  let st; const id = cfg.get('dev', '');
  const c = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 };
  try { st = await navigator.mediaDevices.getUserMedia({ audio: id ? { ...c, deviceId: { exact: id } } : c }); }
  catch (e) {
    if (e.name === 'OverconstrainedError' && id) { cfg.set('dev', ''); return openMic(); }
    return warn({
      NotAllowedError: 'Mikrofón je zakázaný. Povoľ ho v nastaveniach stránky (ikona vedľa adresy) aj v nastaveniach systému.',
      NotFoundError: 'Toto zariadenie nemá pripojený mikrofón. Pripoj ho, alebo otvor appku na telefóne.',
      NotReadableError: 'Mikrofón používa iná aplikácia, alebo ho blokuje systém. Zavri ju a skús znova.'
    }[e.name] || `Mikrofón sa nepodarilo zapnúť (${e.name}).`);
  }
  const ctx = new AudioContext({ latencyHint: 'playback' });  // väčšie zásobníky, menej výpadkov
  try { await ctx.audioWorklet.addModule('worklet.js'); } catch { st.getTracks().forEach(t => t.stop()); ctx.close(); return warn('Tento prehliadač nevie spracovať zvuk. Skús Chrome.'); }
  const src = ctx.createMediaStreamSource(st), tap = new AudioWorkletNode(ctx, 'tap'), an = ctx.createAnalyser(), g = ctx.createGain();
  g.gain.value = 0; an.fftSize = 4096; an.smoothingTimeConstant = 0.3; src.connect(tap); src.connect(an); tap.connect(g).connect(ctx.destination);
  mic = { st, ctx, tap, an }; ctx.resume(); warn('');
  const t = st.getAudioTracks()[0], set = t.getSettings?.() || {};
  if (set.noiseSuppression || set.echoCancellation) warn('Telefón nechal zapnuté potlačenie šumu. Obraz môže byť horší, skús iný zdroj zvuku.');
  t.onended = () => { const was = live; if (was) stop(); closeMic(); if (was) warn('Mikrofón sa odpojil. Nahrávka do tej chvíle je uložená.'); };
  ctx.onstatechange = () => { if (mic?.ctx === ctx && ctx.state !== 'running') { ctx.resume(); warn('Zvuk sa prerušil. Nechaj appku otvorenú na obrazovke.'); } };
  listDevs(); return true;
}
export function closeMic() { const m = mic; if (!m) return; mic = null; m.st.getTracks().forEach(t => t.stop()); m.ctx.close(); }
export async function start() {
  if (live || !await openMic() || live) return !!live;
  const { ctx, tap, an } = mic, id = Date.now();
  const w = session(satellite().name, m => {
    if (m.type === 'stopped') { hook?.(m); if ($('field').hidden) toast(m.count ? `Uložené obrázky: ${m.count}` : 'Nahrávka je v archíve, obraz sa nenašiel.'); return; }
    if (live?.id === id) live.alive = Date.now();
    track(m); screen(m);
  }, true, id);
  w.postMessage({ cmd: 'start', rate: ctx.sampleRate, opt: opt() });
  tap.port.onmessage = e => { if (live) live.heard = Date.now(); w.postMessage({ cmd: 'pcm', x: e.data, at: Date.now() }, [e.data.buffer]); };
  drawing = false; live = { ctx, w, tap, id, t: Date.now(), heard: Date.now(), alive: Date.now() };
  $('go').textContent = 'Zastaviť a uložiť'; $('go').classList.add('on'); $('man').hidden = false; $('st').textContent = 'Počúvam'; $('hint').hidden = false;
  $('img').getContext('2d').clearRect(0, 0, W, H); wake(); navigator.storage?.persist?.(); spectrum(an); return true;
}
export function stop(dead) {
  const l = live; if (!l) return; live = null;
  l.tap.port.onmessage = null; closeMic(); if (dead) l.w.terminate(); else l.w.postMessage({ cmd: 'stop' }); lock?.release?.(); lock = null;
  $('go').textContent = 'Začať počúvať'; $('go').classList.remove('on'); $('man').hidden = true; $('st').textContent = 'Vypnuté'; qual(0);
}
let lastWarn = '';
export const warning = () => lastWarn;
function warn(s) { lastWarn = s; $('warn').textContent = s; $('warn').hidden = !s; return false; }
async function listDevs() {
  if (devs) return; devs = true; const s = $('dev');
  for (const d of await navigator.mediaDevices.enumerateDevices()) if (d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default') { const o = new Option(d.label || 'Mikrofón', d.deviceId); s.add(o); }
  s.value = cfg.get('dev', ''); if (s.selectedIndex < 0) s.value = '';
}
// Vodopád 1000–2500 Hz so značkami synchronizácie a čiernej a bielej
function spectrum(an) {
  const c = $('spec'), x = c.getContext('2d'), f = new Uint8Array(an.frequencyBinCount), hz = an.context.sampleRate / an.fftSize, top = 20; let last = 0;
  const px = v => (v - 1000) / 1500 * c.width;
  x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.font = '14px system-ui'; x.textAlign = 'center';
  const row = x.createImageData(c.width, 2);
  const loop = t => {
    if (!live) return; requestAnimationFrame(loop); if (t - last < 60) return; last = t;
    an.getByteFrequencyData(f); x.drawImage(c, 0, top, c.width, c.height - top - 2, 0, top + 2, c.width, c.height - top - 2);
    for (let i = 0; i < c.width; i++) { const v = Math.max(0, f[Math.round((1000 + i / c.width * 1500) / hz)] - 60) * 1.35; for (const r of [0, c.width]) { const o = (i + r) * 4; row.data[o] = v * 1.5; row.data[o + 1] = v * 0.9; row.data[o + 2] = v * 0.5; row.data[o + 3] = 255; } }
    x.putImageData(row, 0, top); x.fillStyle = '#15110f'; x.fillRect(0, 0, c.width, top);
    for (const [v, s] of [[1200, 'sync'], [1500, 'čierna'], [2300, 'biela']]) { x.fillStyle = '#b9a596'; x.fillText(s, px(v), 14); }
  };
  requestAnimationFrame(loop);
}

async function testSignal(rate, snr) { const e = await import('./encoder.js'); return e.addNoise(e.encode(e.testImage(), rate, { lead: 1.5, tail: 1.5, ppm: 150 }), snr, rate); }
async function demo() {
  if (live) return toast('Najprv zastav počúvanie.');
  $('demo').disabled = true; $('hint').hidden = true; $('st').textContent = 'Pripravujem'; scrollTo(0, 0);
  const x = await testSignal(48000, 8), w = session('Skúška', m => { screen(m); if (m.type === 'stopped') $('demo').disabled = false; }, true, Date.now(), now(), 'test');
  w.postMessage({ cmd: 'start', rate: 48000, opt: opt() });
  for (let i = 0; i < x.length; i += 24000) { w.postMessage({ cmd: 'pcm', x: x.slice(i, i + 24000) }); await new Promise(r => setTimeout(r, 60)); }
  w.postMessage({ cmd: 'stop' });
}
let player = null;
async function play() {
  if (player) { player.close(); player = null; $('play').textContent = 'Prehrať nahlas'; return; }
  const c = player = new AudioContext(), x = await testSignal(c.sampleRate, 25), b = c.createBuffer(1, x.length, c.sampleRate); b.copyToChannel(x, 0);
  const s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(); $('play').textContent = 'Stíšiť'; s.onended = () => { if (player === c) play(); };
}

// ---------- archív ----------
let urls = [];
const satName = x => SATS[x.sat || 'iss']?.name || 'Skuska';
const SER = SATS.iss.series;
// Album série: z viacerých kópií toho istého čísla ukáže najlepšiu
function renderAlbum(im) {
  const box = $('album'), best = {}; box.textContent = '';
  for (const i of im) if (i.ser === SER.no && i.no && (!best[i.no] || i.mix || !best[i.no].mix && i.q * i.lines > best[i.no].q * best[i.no].lines)) best[i.no] = i;
  const n = Object.keys(best).length, h = document.createElement('h2'), g = document.createElement('div'); g.className = 'alb';
  h.textContent = n === SER.count ? `Séria ${SER.no} je kompletná!` : `Séria ${SER.no}: máš ${n} z ${SER.count}`;
  for (let k = 1; k <= SER.count; k++) {
    const b = document.createElement('button'), i = best[k];
    if (i) { const e = new Image(), s = document.createElement('span'), u = URL.createObjectURL(i.png); urls.push(u); e.src = u; e.alt = `Obrázok ${k}`; s.textContent = `${k}${i.mix ? ' ×' + i.mix : ''}${im.some(x => x.no === k && x.ser === SER.no && x.sent) ? ' ✓' : ''}`; b.className = 'has'; b.append(e, s); b.onclick = () => openImg(i); }
    else { b.textContent = k; b.setAttribute('aria-label', `Obrázok ${k} chýba`); b.onclick = () => toast(`Obrázok ${k} ti ešte chýba. Ak ho máš nižšie, otvor ho a vyber číslo.`); }
    g.append(b);
  }
  box.append(h, g);
}
export async function renderArchive() {
  const [im, ss] = await Promise.all([db.all('images'), db.all('sessions')]).catch(() => [[], []]);
  urls.forEach(URL.revokeObjectURL); urls = []; im.sort((a, b) => b.time - a.time); ss.sort((a, b) => b.started - a.started);
  renderAlbum(im); renderMap(im); lastBackup(); if (!live) organize().then(c => c && renderArchive());
  const g = $('grid'), r = $('recs'); g.textContent = r.textContent = '';
  for (const i of im) {
    if (i.mix) continue;
    const b = document.createElement('button'), e = new Image(), u = URL.createObjectURL(i.png); urls.push(u); e.src = u; e.alt = 'Obrázok z ' + nice(i.time);
    const em = document.createElement('em'); em.textContent = (i.sat || 'iss') !== 'iss' ? satName(i) + ' ' : i.ser === SER.no && i.no ? `${i.no}/${SER.count} ` : inSeries(i) ? 'priraď číslo ' : ''; b.append(e, em, nice(i.time)); b.onclick = () => openImg(i); g.append(b);
  }
  if (!im.length) g.innerHTML = '<p class="empty">Zatiaľ nič. Prijaté obrázky sa uložia samy.</p>';
  for (const s of ss) {
    const d = document.createElement('div'); d.className = 'rec'; const p = document.createElement('p'); p.textContent = `${s.name} ${nice(s.started)}, ${mmss(s.len / s.fs)}`;
    const row = document.createElement('div'); row.className = 'row';
    for (const [t, f] of [['Dekódovať znova', () => again(s)], ['Stiahnuť WAV', async () => save(wav(await db.audio(s.id), s.fs), `${satName(s)} ${stamp(s.started)}.wav`)], ['Zmazať', e => sure(e.target, async () => { await db.delAudio(s.id); await db.del('sessions', s.id); renderArchive(); })]]) { const b = document.createElement('button'); b.textContent = t; b.onclick = f; row.append(b); }
    d.append(p, row); r.append(d);
  }
  if (!ss.length) r.innerHTML = '<p class="empty">Každé počúvanie sa nahrá, aby sa dalo dekódovať znova.</p>';
}
function sure(b, f) { if (b.dataset.s) return f(); b.dataset.s = 1; const t = b.textContent; b.textContent = 'Naozaj zmazať?'; setTimeout(() => { b.textContent = t; delete b.dataset.s; }, 3000); }
function wav(p, fs) {
  const h = new DataView(new ArrayBuffer(44)), s = (o, t) => [...t].forEach((c, i) => h.setUint8(o + i, c.charCodeAt(0))); fs = Math.round(fs);
  s(0, 'RIFF'); h.setUint32(4, 36 + p.length * 2, true); s(8, 'WAVEfmt '); h.setUint32(16, 16, true); h.setUint16(20, 1, true); h.setUint16(22, 1, true); h.setUint32(24, fs, true); h.setUint32(28, fs * 2, true); h.setUint16(32, 2, true); h.setUint16(34, 16, true); s(36, 'data'); h.setUint32(40, p.length * 2, true);
  return new Blob([h, p], { type: 'audio/wav' });
}
const prog = m => { if (m.type === 'progress') $('fst').textContent = `Dekódujem ${Math.round(m.p * 100)} %`; if (m.type === 'stopped') { $('fst').textContent = m.count ? `Nájdené obrázky: ${m.count}` : 'Obraz Robot36 sa v nahrávke nenašiel.'; renderArchive(); } };
async function again(s) {
  const p = await db.audio(s.id), x = new Float32Array(p.length); for (let i = 0; i < x.length; i++) x[i] = p[i] / 32767;
  $('fst').textContent = 'Dekódujem'; $('fst').scrollIntoView({ block: 'center' });
  session(s.name, prog, false, s.id, s.started, s.sat).postMessage({ cmd: 'file', x, rate: s.fs, opt: opt(), nosave: true }, [x.buffer]);
}
async function file(f) {
  if (!f) return; $('fst').textContent = 'Čítam súbor';
  try {
    const c = new OfflineAudioContext(1, 1, 48000), b = await c.decodeAudioData(await f.arrayBuffer()), x = b.getChannelData(0).slice();
    for (let k = 1; k < b.numberOfChannels; k++) { const y = b.getChannelData(k); for (let i = 0; i < x.length; i++) x[i] += y[i]; }
    session(f.name.replace(/\.\w+$/, ''), prog, true, Date.now(), f.lastModified || Date.now()).postMessage({ cmd: 'file', x, rate: b.sampleRate, opt: opt() }, [x.buffer]);
  } catch { $('fst').textContent = 'Tento súbor sa nedá prečítať ako zvuk.'; }
}

// ---------- úprava obrázka ----------
let ed = null;
function numbers(i) {
  $('d-no').hidden = !inSeries(i); const box = $('d-nums'); box.textContent = ''; if ($('d-no').hidden) return;
  for (let k = 1; k <= SER.count; k++) {
    const b = document.createElement('button'); b.textContent = k; b.setAttribute('aria-pressed', i.no === k);
    b.onclick = async () => { i.no = i.no === k ? 0 : k; i.ser = SER.no; i.auto = i.no ? false : 'off'; await db.put('images', i); numbers(i); renderArchive(); };
    box.append(b);
  }
}
async function openImg(i) {
  const c = $('big'), x = c.getContext('2d'), bm = await createImageBitmap(i.png); x.drawImage(bm, 0, 0);
  $('d-info').textContent = i.mix ? `Obrázok ${i.no}/${SER.count}, zložený z ${i.mix} kópií. Originály ostali medzi všetkými obrázkami.` : `${nice(i.time)}, ${i.lines} z 240 riadkov, kvalita ${Math.round(Math.max(0, Math.min(1, (i.q - 0.1) / 0.75)) * 100)} %${i.auto === true ? `. Číslo ${i.no} doplnila appka, ak nesedí, zmeň ho.` : ''}`;
  numbers(i); $('d-dip').hidden = !inSeries(i); $('d-del').hidden = !!i.mix; $('d-edit').hidden = $('d-save').hidden = true; $('dlg').showModal(); ed = { i, png: i.png };
  if (i.mix) return; const s = await db.get('sessions', i.sid); if (!s || ed?.i !== i) return;
  const ch = Math.floor(Math.max(0, i.t0 - 2) / 5), pcm = await db.audio(i.sid, Math.max(0, ch - 1), Math.floor((i.t0 + 40) / 5) + 1); if (!pcm.length || ed?.i !== i) return;
  const first = await db.audio(i.sid, 0, 0), w = new Worker('worker.js', { type: 'module' });
  ed = { i, w, off: Math.max(0, ch - 1) * first.length / i.fs, par: i.parity, png: i.png };
  w.onmessage = async ({ data: m }) => { if (m.type !== 'view') return; paint(c, m.rgba); if (ed?.w === w) ed.rgba = m.rgba; };
  w.postMessage({ cmd: 'load', pcm, fs: i.fs }, [pcm.buffer]);
  $('d-s').value = i.smooth; $('d-x').value = 0; $('d-k').value = 0; $('d-edit').hidden = $('d-save').hidden = false; 
}
function params() {
  const { i } = ed, T = i.T + +$('d-k').value * 0.088 / W / 240, mid = i.t0 + 120 * i.T;
  return { t0: mid - 120 * T - +$('d-x').value * 0.088 / W, T, lines: i.lines, off: i.off, sw: i.sw, smooth: +$('d-s').value, parity: ed.par };
}
const redraw = () => { if (!ed?.w) return; const p = params(); ed.w.postMessage({ cmd: 'render', ...p, t0: p.t0 - ed.off }); };
const shot = () => ed.rgba ? png(ed.rgba) : ed.png;

export function initRx() {
  $('go').onclick = () => live ? stop() : start();
  $('man').onclick = () => { live?.w.postMessage({ cmd: 'manual' }); };
  $('smooth').value = opt().smooth; $('smooth').onchange = e => { cfg.set('smooth', +e.target.value); live?.w.postMessage({ cmd: 'opt', opt: opt() }); };
  $('dev').onchange = e => { cfg.set('dev', e.target.value); if (live) toast('Platí od ďalšieho spustenia.'); };
  $('demo').onclick = demo; $('play').onclick = play; $('file').onchange = e => { file(e.target.files[0]); e.target.value = ''; };
  document.addEventListener('visibilitychange', () => { if (mic && !document.hidden) { wake(); mic.ctx.resume(); } });
  for (const k of ['d-s', 'd-x', 'd-k']) $(k).oninput = redraw;
  $('d-c').onclick = () => { ed.par = -ed.par; redraw(); };
  $('d-save').onclick = async () => { const p = params(); await db.put('images', { ...ed.i, ...p, png: await shot() }); $('dlg').close(); renderArchive(); };
  $('d-dl').onclick = async () => save(await shot(), `${satName(ed.i)} SSTV ${stamp(ed.i.time)}.png`);
  $('d-share').onclick = async () => { const f = new File([await shot()], `${satName(ed.i)} SSTV ${stamp(ed.i.time)}.png`, { type: 'image/png' }); if (navigator.canShare?.({ files: [f] })) navigator.share({ files: [f] }).catch(() => { }); else save(f, f.name); };
  $('d-del').onclick = e => sure(e.target, async () => { await db.del('images', ed.i.id); $('dlg').close(); renderArchive(); });
  $('d-dip').onclick = () => { const i = ed.i; $('dlg').close(); diploma(i, renderArchive); }; $('dip-x').onclick = () => $('dip').close();
  for (const k in ANT) { $('ant').add(new Option(ANT[k], k)); $('m-ant').add(new Option(ANT[k], k)); }
  $('ant').value = antenna(); $('ant').onchange = e => cfg.set('ant', e.target.value); $('m-ant').onchange = async () => renderMap(await db.all('images'));
  $('b-img').onclick = () => backup(false, wav); $('b-all').onclick = () => backup(true, wav); $('b-in').onchange = e => { restore(e.target.files[0], renderArchive); e.target.value = ''; };
  $('d-x0').onclick = () => $('dlg').close(); $('dlg').onclose = () => { ed?.w?.terminate(); ed = null; };
}
