import { Orbit, SEED, CHANNELS, parseTLE, facing, turn, rose, side, from, at, high, fists, grade } from './orbit.js';
import { $, toast, cfg, save, two, stamp } from './app.js';

// Posledná známa séria vysielania (ariss.org). Po skončení appka odkáže na aktuálny rozvrh.
const EVENT = { from: Date.UTC(2026, 11, 31, 9, 45), to: Date.UTC(2027, 0, 8, 16, 30) };
const shiftT = (() => { const t = new URLSearchParams(location.search).get('t'); return t ? Date.parse(t) - Date.now() : 0; })();
export const now = () => Date.now() + shiftT;
const khz = c => CHANNELS[c].toFixed(3).replace('.', ',');
const hm = ms => { const d = new Date(ms); return two(d.getHours()) + ':' + two(d.getMinutes()); };
const hms = ms => hm(ms) + ':' + two(new Date(ms).getSeconds());
const left = ms => { let s = Math.max(0, Math.round(ms / 1000)); const h = s / 3600 | 0; s %= 3600; return (h ? h + ':' + two(s / 60 | 0) : (s / 60 | 0)) + ':' + two(s % 60); };
const deg = v => Math.round(v) + '°';
let orb, list = [], sel = null, head = null, lastCh = -1, loc, tle, on0 = null;

function rebuild() {
  orb = new Orbit(tle.l, loc); sel = null;
  list = orb.passes(now(), 5, 5, cfg.get('minmax', 10));
  $('loc').textContent = `${loc.name || 'Moja poloha'}: ${loc.lat.toFixed(3)}° s. š., ${loc.lon.toFixed(3)}° v. d.`;
  const age = (now() - orb.epoch) / 864e5;
  $('tle').textContent = `Údaje o dráhe sú z ${new Date(orb.epoch).toLocaleDateString('sk')}.` + (age > 5 ? ' Sú staré, obnov ich cez internet, inak časy nebudú presné.' : '');
  renderList();
}
function renderList() {
  const box = $('list'); box.textContent = ''; let day = '';
  for (const p of list) {
    const d = new Date(p.start).toLocaleDateString('sk', { weekday: 'long', day: 'numeric', month: 'numeric' });
    if (d !== day) { const h = document.createElement('p'); h.className = 'day'; h.textContent = day = d; box.append(h); }
    const b = document.createElement('button'); b.className = 'pass' + (p.max >= 40 ? ' good' : ''); b.setAttribute('aria-pressed', p === sel);
    const t = document.createElement('b'), m = document.createElement('span'), x = document.createElement('span'), s = document.createElement('small');
    t.textContent = hm(p.start); m.textContent = `${from(p.track[0].az)} na ${side(p.track[60].az)}`;
    x.className = 'mx'; x.textContent = grade(p.max);
    s.textContent = `${Math.round((p.end - p.start) / 6e4)} minút, vystúpi ${high(p.max)}${p.eye ? ', uvidíš ju aj okom' : ''}`;
    b.append(t, m, x, s); b.onclick = () => { sel = sel === p ? null : p; renderList(); renderSel(); draw(); if (sel) $('radar').scrollIntoView({ block: 'center' }); };
    box.append(b);
  }
  if (!list.length) box.textContent = 'V najbližších 5 dňoch nič. Skús znížiť minimálnu výšku alebo obnoviť dráhu.';
  renderSel();
}
const cur = () => sel || list.find(p => p.end > now());
function renderSel() {
  const p = cur(), box = $('sel'); box.textContent = ''; if (!p) return;
  const h = document.createElement('h2'); h.textContent = `Kedy prepnúť kanál (prelet ${hm(p.start)})`;
  const g = document.createElement('div'); g.className = 'sw';
  for (const s of [{ ms: p.start, ch: p.first }, ...p.switches]) { const a = document.createElement('span'), b = document.createElement('b'); a.textContent = hms(s.ms); b.textContent = khz(s.ch) + ' MHz'; g.append(a, b); }
  const c = document.createElement('button'); c.textContent = 'Pridať do kalendára'; c.onclick = () => ics(p);
  box.append(h, g, c);
}
function ics(p) {
  const z = ms => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '');
  const ch = [{ ms: p.start, ch: p.first }, ...p.switches].map(s => `${hms(s.ms)} ${khz(s.ch)}`).join('\\n');
  const t = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//iss-prijimac//SK', 'BEGIN:VEVENT', `UID:iss-${p.start}@iss-prijimac`, `DTSTAMP:${z(Date.now())}`, `DTSTART:${z(p.start)}`, `DTEND:${z(p.end)}`,
    `SUMMARY:ISS ${deg(p.max)}\\, ${rose(p.track[0].az)} → ${rose(p.track[60].az)}`, `DESCRIPTION:${ch.replace(/,/g, '\\,')}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:ISS', 'TRIGGER:-PT15M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'];
  save(new Blob([t.join('\r\n') + '\r\n'], { type: 'text/calendar' }), `ISS ${stamp(p.start)}.ics`);
}

function tick() {
  const t = now();
  if (list.length && list[0].end < t) { list.shift(); if (sel && sel.end < t) sel = null; renderList(); }
  const p = list[0], s = orb.at(t); if (!s) return;
  const live = p && p.start <= t;
  const g = $('guide'); g.className = 'guide' + (live ? ' live' : '');
  const set = (a, b, c, d) => { g.innerHTML = '<span><b></b><i></i></span><span><b></b><i></i></span>'; [a, b, c, d].forEach((v, i) => g.querySelectorAll('b,i')[i].textContent = v); };
  $('tune').hidden = !live;
  if (live) {
    const ch = orb.channel(t), n = p.switches.find(x => x.ms > t && x.ch !== ch);
    const next = n ? `za ${left(n.ms - t)} prepni na ${khz(n.ch)}` : `koniec preletu za ${left(p.end - t)}`;
    $('nx-label').textContent = 'ISS práve letí nad nami'; $('nx-time').textContent = left(p.end - t);
    $('nx-sub').textContent = 'do konca preletu';
    $('tn-f').textContent = khz(ch); $('tn-n').textContent = next;
    set(khz(ch), next, side(s.az), high(s.el));
    if (lastCh >= 0 && ch !== lastCh) for (const e of [$('tune'), g]) { e.classList.add('flash'); setTimeout(() => e.classList.remove('flash'), 2200); }
    lastCh = ch;
  } else {
    lastCh = -1;
    if (p) {
      $('nx-label').textContent = 'Do preletu ostáva'; $('nx-time').textContent = left(p.start - t);
      $('nx-sub').textContent = `Začne o ${hm(p.start)} a bude ${grade(p.max)}.${best(p)}`;
      set(left(p.start - t), 'do preletu', khz(p.first), `naladiť o ${hm(p.start)}`);
    } else { $('nx-time').textContent = '–'; set('–', '', '', ''); }
  }
  $('n-az').textContent = `${rose(s.az)} ${deg(s.az)}`; $('n-el').textContent = s.el < 0 ? 'je za obzorom' : deg(s.el);
  $('n-d').textContent = Math.round(s.range).toLocaleString('sk') + ' km'; $('n-f').textContent = s.freq.toFixed(4).replace('.', ',');
  if ($('p-pass').hidden) return;
  todo(t, p, s, live);
  if (head) {                                         // smer k ISS, pred preletom k miestu, kde vyjde
    const q = live && !sel ? s : cur()?.track[0], a = $('aim'); a.hidden = !q;
    if (q) { const g = guide(q); a.className = 'aim' + (g.hit ? ' hit' : ''); a.textContent = g.hit ? `${live && !sel ? 'Stojíš správne' : 'Tu vyjde ISS'}` : g.t + (live && !sel ? '' : ', tam vyjde'); }
  }
  draw(s);
}

const best = p => { const b = p.max < 40 && list.find(x => x.max >= 40); return b ? ` Najbližší výborný je o ${hm(b.start)}.` : ''; };
// Čo mám teraz robiť: pár viet, bez stupňov
let told = '';
function todo(t, p, s, live) {
  let rows;
  if (!p) rows = [];
  else if (live) rows = [['big', `Mier na ${side(s.az)}, ${high(s.el)}`], ['howto', `To je asi ${fists(s.el)} (päsť na natiahnutej ruke). Anténu pomaly veď za ISS na ${side(p.track[60].az)}.`]];
  else {
    const min = (p.start - t) / 6e4, a = p.track[0].az, k = p.track[60].az;
    rows = [['big', min > 20 ? 'Teraz nerob nič' : min > 3 ? 'Choď von a priprav sa' : 'Priprav sa, už letí'],
      ['howto', 'ISS je ešte za obzorom, nepočuť ju. Smery platia až počas preletu.'],
      ['step', hm(p.start - 6e5), `Choď von, zapni stanicu a nalaď ${khz(p.first)}`],
      ['step', hm(p.start), `Mier na ${side(a)}, ${high(5)}`],
      ['step', hm(p.peak), `ISS je najvyššie, mier ${high(p.max)}`],
      ['step', hm(p.end), `Koniec, ISS zapadne na ${at(k)}`]];
  }
  const key = JSON.stringify(rows); if (key === told) return; told = key;
  const box = $('todo'); box.textContent = '';
  for (const [c, x, y] of rows) { const e = document.createElement('p'); e.className = c; if (y) { const b = document.createElement('b'), d = document.createElement('span'); b.textContent = x; d.textContent = y; e.append(b, d); } else e.textContent = x; box.append(e); }
}

export function draw(s = orb.at(now()), c = $('radar'), pass = null) {
  const small = c.id !== 'radar', w = c.clientWidth; if (!w || !s) return;
  const k = devicePixelRatio || 1; if (c.width !== Math.round(w * k)) c.width = c.height = Math.round(w * k);
  const x = c.getContext('2d'); x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, w, w);
  const m = w / 2, r = m - (small ? 20 : 24), rot = head ? head.az : 0;
  const pt = (az, el, e = 0) => { const a = (az - rot) * Math.PI / 180, d = (90 - el) / 90 * r + e; return [m + Math.sin(a) * d, m - Math.cos(a) * d]; };
  x.fillStyle = '#221b17'; x.beginPath(); x.arc(m, m, r, 0, 7); x.fill();
  x.strokeStyle = '#4b3c33'; x.lineWidth = 1;
  for (const e of [0, 30, 60]) { x.beginPath(); x.arc(m, m, (90 - e) / 90 * r, 0, 7); x.stroke(); }
  for (let a = 0; a < 180; a += 45) { x.beginPath(); x.moveTo(...pt(a, 0)); x.lineTo(...pt(a + 180, 0)); x.stroke(); }
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '600 16px system-ui';
  ['S', 'V', 'J', 'Z'].forEach((t, i) => { x.fillStyle = i ? '#b9a596' : '#ff7f3f'; x.fillText(t, ...pt(i * 90, 0, 13)); });
  const p = pass || cur();
  if (p) {
    x.strokeStyle = '#ff7f3f'; x.lineWidth = 4; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath();
    p.track.forEach((q, i) => i ? x.lineTo(...pt(q.az, q.el)) : x.moveTo(...pt(q.az, q.el))); x.stroke();
    const [ax, ay] = pt(p.track[60].az, p.track[60].el), [bx, by] = pt(p.track[57].az, p.track[57].el), an = Math.atan2(ay - by, ax - bx);
    x.fillStyle = '#ff7f3f'; x.beginPath(); x.moveTo(ax + 10 * Math.cos(an), ay + 10 * Math.sin(an)); for (const d of [2.5, -2.5]) x.lineTo(ax + 9 * Math.cos(an + d), ay + 9 * Math.sin(an + d)); x.fill();
    x.font = '600 13px system-ui';
    if (!small) for (const q of p.switches) {         // body, kde sa prepína kanál
      const i = Math.min(59, Math.max(0, Math.round((q.ms - p.start) / (p.end - p.start) * 60))), a = p.track[i], [u, v] = pt(a.az, a.el);
      const b = p.track[i + 1], [u2, v2] = pt(b.az, b.el), l = Math.hypot(u2 - u, v2 - v) || 1;
      let nx = -(v2 - v) / l, ny = (u2 - u) / l; if ((nx * (u - m) + ny * (v - m) < 0) !== (a.el < 20)) { nx = -nx; ny = -ny; }
      x.fillStyle = '#f6ece2'; x.beginPath(); x.arc(u, v, 4, 0, 7); x.fill(); x.fillText(CHANNELS[q.ch].toFixed(3).slice(4), u + nx * 18, v + ny * 18);
    }
  }
  if (head) {                                         // hore je smer, ktorým stojíš
    x.strokeStyle = x.fillStyle = '#63d2bd'; x.lineWidth = 3; x.setLineDash([2, 7]); x.beginPath(); x.moveTo(m, m); x.lineTo(m, m - r); x.stroke(); x.setLineDash([]);
    x.beginPath(); x.moveTo(m, m - r - 4); x.lineTo(m - 9, m - r + 12); x.lineTo(m + 9, m - r + 12); x.fill();
  }
  if (s.el > 0) { const [u, v] = pt(s.az, s.el); x.fillStyle = '#fff'; x.strokeStyle = '#ff7f3f'; x.lineWidth = 4; x.beginPath(); x.arc(u, v, 9, 0, 7); x.fill(); x.stroke(); }
}

// Pokyn, kam sa otočiť, aby si stál čelom k q. Výšku telefón nemeria, tú má anténa. Bez kompasu null.
export function guide(q) {
  if (!head) return null;
  const dx = turn(q.az - head.az), hit = Math.abs(dx) < 10 || q.el > 80;
  return { hit, t: hit ? (q.el > 80 ? 'je nad hlavou' : 'smer sedí') : Math.abs(dx) > 140 ? 'otoč sa dozadu' : `${Math.abs(dx) < 35 ? 'kúsok ' : ''}${dx > 0 ? 'doprava' : 'doľava'}` };
}
export const orbit = () => orb;
export const target = () => cur();
export const findPass = ms => list.find(p => Math.abs(p.start - ms) < 6e5);
export const nextPass = ms => list.find(p => p.start > ms);
export { khz, hm, left, deg };

export async function compass() {
  if (head) return;
  try { await window.DeviceOrientationEvent?.requestPermission?.(); } catch { }
  let v = null;
  const on = e => {
    if (e.alpha == null || (e.type === 'deviceorientation' && e.webkitCompassHeading == null)) return;
    const h = e.webkitCompassHeading, c = h != null ? [Math.sin(h * Math.PI / 180), Math.cos(h * Math.PI / 180)] : facing(e.alpha, e.beta, e.gamma), l = Math.hypot(...c);
    if (l < 0.3) return;                              // obrazovkou k zemi sa smer nedá určiť, platí posledný
    v = v ? v.map((x, i) => x * 0.85 + c[i] / l * 0.15) : c.map(x => x / l);
    head = { az: (Math.atan2(v[0], v[1]) * 180 / Math.PI + cfg.get('decl', 5.5) + 360) % 360 };
  };
  if (on0) { removeEventListener('deviceorientationabsolute', on0); removeEventListener('deviceorientation', on0); } on0 = on;
  addEventListener('deviceorientationabsolute', on); addEventListener('deviceorientation', on);
  $('compass').textContent = 'Hľadám kompas…';
  setTimeout(() => { $('compass').textContent = head ? 'Kompas beží, hore je smer pred tebou' : 'Kompas nie je dostupný. Skúsiť znova'; $('compass').disabled = !!head; if (head) toast('Ak smer nesedí, zakrúž telefónom v tvare osmičky. Magnet v reproduktore stanice kompas ruší, daj ho aspoň 30 cm ďalej.'); }, 1500);
}

async function fetchTLE(force) {
  const last = cfg.get('tleTry', 0); if (!force && Date.now() - last < 6 * 36e5) return;
  cfg.set('tleTry', Date.now());
  const src = [
    ['https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE', r => r.text()],
    ['https://tle.ivanstanojevic.me/api/tle/25544', r => r.json().then(j => j.line1 + '\n' + j.line2)],
    ['https://api.wheretheiss.at/v1/satellites/25544/tles', r => r.json().then(j => j.line1 + '\n' + j.line2)]];
  for (const [u, f] of src) try {
    const r = await fetch(u, { signal: AbortSignal.timeout(9000) }); if (!r.ok) continue;
    const l = parseTLE(await f(r)); if (!l) continue;
    if (new Orbit(l, loc).epoch >= orb.epoch) { tle = { l }; cfg.set('tle', tle); rebuild(); }
    return force && toast('Dráha ISS je aktuálna.');
  } catch { }
  if (force) toast('Dráhu sa nepodarilo stiahnuť. Platí posledná uložená.');
}

export function initPass() {
  loc = cfg.get('loc', { lat: 48.894, lon: 18.04, alt: 210, name: 'Trenčín' });
  tle = cfg.get('tle', { l: SEED });
  if (new Orbit(SEED, loc).epoch > new Orbit(tle.l, loc).epoch) tle = { l: SEED };
  const e = $('event'), t = now(), a = document.createElement('a'); a.href = 'https://www.ariss.org/upcoming-sstv-events.html'; a.target = '_blank'; a.rel = 'noopener';
  if (t > EVENT.from && t < EVENT.to) { e.textContent = `ISS vysiela obrázky do ${new Date(EVENT.to).toLocaleString('sk', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}. `; a.textContent = 'Rozvrh ARISS'; }
  else { e.textContent = 'Séria obrázkov, o ktorej viem, sa skončila. '; a.textContent = 'Kedy bude ďalšia'; }
  e.append(a);
  $('decl').value = cfg.get('decl', 5.5); $('decl').onchange = e => cfg.set('decl', +e.target.value || 0);
  $('minmax').value = cfg.get('minmax', 10); $('minmax').onchange = e => { cfg.set('minmax', +e.target.value); rebuild(); };
  $('compass').onclick = compass; $('tle-get').onclick = () => fetchTLE(true);
  $('tle-set').onclick = () => { const l = parseTLE($('tle-in').value); if (!l) return toast('Toto nie je platné TLE pre ISS.'); tle = { l }; cfg.set('tle', tle); rebuild(); toast('TLE je uložené.'); };
  $('gps').onclick = () => navigator.geolocation?.getCurrentPosition(p => { loc = { lat: p.coords.latitude, lon: p.coords.longitude, alt: p.coords.altitude || 200 }; cfg.set('loc', loc); rebuild(); toast('Poloha je uložená.'); }, () => toast('Polohu sa nepodarilo zistiť.'), { timeout: 15000 });
  rebuild(); tick(); setInterval(tick, 250); addEventListener('resize', () => draw()); fetchTLE(false);
}
