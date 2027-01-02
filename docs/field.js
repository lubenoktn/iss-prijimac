// Režim V teréne: čaká na prelet, sám nahráva a po prelete ukáže výsledok.
import { $, show, toast } from './app.js';
import { now, satellite, orbit, target, findPass, nextPass, draw, guide, compass, khz, hm, left, deg } from './pass.js';
import { side, at, high, fists, grade } from './orbit.js';
import { onRx, recording, level, openMic, closeMic, start, stop, wake, warning, nextImage, showNext } from './rx.js';
import * as db from './db.js';

const LEAD = 60e3, TAIL = 60e3;                       // ISS počuť aj kúsok pod 5°, preto minúta navyše
let phase = '', P = null, timer = 0, early = false, retry = 0, urls = [], loud = -99, peak = 0, sids = [];
const IDS = { pre: 'f-pre', live: 'f-live', post: 'f-post' };
function go(p) { phase = p; $('field').hidden = !p; document.body.style.overflow = p ? 'hidden' : ''; for (const k in IDS) $(IDS[k]).hidden = k !== p; $('field').scrollTop = 0; }

async function arm(p) {
  if (!p) return toast('V zozname nie je žiadny prelet.');
  if (recording()) return toast('Najprv zastav počúvanie v Príjme.');
  P = p; early = false; retry = 0; loud = -99; peak = 0; sids = [];
  go('pre'); wake(); await openMic(); clearInterval(timer); timer = setInterval(tick, 250); tick();
}
function close() { clearInterval(timer); if (!recording()) closeMic(); go(''); dispatchEvent(new Event('resize')); }

function tick() {
  P = findPass(P.start) || P;                         // po obnovení dráhy sú prelety nové objekty
  const t = now(), from = P.start - LEAD, to = P.end + TAIL;
  if (phase === 'pre') {
    if (early || t >= from) { clear(); go('live'); } else return pre(t, from);
  }
  if (phase !== 'live') return;
  if (t > to) return end();
  const r = recording();
  if (r && !sids.includes(r.id)) sids.push(r.id);
  if (!r && Date.now() > retry) { retry = Date.now() + 5000; start().then(() => { const x = recording(); if (x && !sids.includes(x.id)) sids.push(x.id); }); }
  liveView(t, r);
}

function pre(t, from) {
  $('f-cd').textContent = left(from - t);
  $('f-when').textContent = `Prelet ${hm(P.start)} až ${hm(P.end)}, ${satellite().name} vyjde na ${at(P.track[0].az)}. Prelet bude ${grade(P.max)}.`;
  $('f-first').textContent = khz(P.first);
  const l = level(); if (l) { loud = Math.max(l.db, loud - 0.5); peak = Math.max(l.peak, peak - 0.02); }
  const age = (t - orbit().epoch) / 864e5, far = from - t > 20 * 6e4;
  const rows = [
    !l ? [0, 'Mikrofón nepočúva', warning() || 'Povoľ mikrofón'] : peak > 0.98 ? [0, 'Zvuk je príliš hlasný', 'Stíš stanicu alebo ju trochu oddiaľ'] : loud < -50 ? [0, 'Nepočujem šum stanice', 'Zapni stanicu, squelch 0, mikrofón k reproduktoru'] : [1, 'Mikrofón počúva', 'Šum zo stanice je dosť hlasný'],
    age < 4 ? [1, 'Dráha družice je čerstvá', 'Časy sedia na sekundy'] : [0, 'Dráha družice je stará', `Má ${Math.round(age)} dní, obnov ju cez internet`],
    guide({ az: 0, el: 0 }) ? [1, 'Kompas beží', 'Ukáže, kam sa otočiť'] : [0, 'Kompas je vypnutý', 'Nemusí byť, smer ti napíšem', compass, 'Zapnúť']];
  if (far) rows.push([1, 'Máš ešte čas', 'Appku môžeš zavrieť a zapnúť znova 5 minút vopred']);
  const key = JSON.stringify(rows), ul = $('f-chk'); if (ul.dataset.k === key) return; ul.dataset.k = key; ul.textContent = '';
  for (const [ok, a, b, f, n] of rows) {
    const li = document.createElement('li'), i = document.createElement('i'), d = document.createElement('div'), h = document.createElement('b'), s = document.createElement('small');
    li.className = ok ? '' : 'no'; i.textContent = ok ? '✓' : '!'; h.textContent = a; s.textContent = b; d.append(h, s); li.append(i, d);
    if (f) { const x = document.createElement('button'); x.textContent = n; x.onclick = f; li.append(x); }
    ul.append(li);
  }
}

let lastCh = -1;
function liveView(t, r) {
  const s = orbit().at(t); if (!s) return;
  const up = t >= P.start && t <= P.end, ch = t < P.start ? P.first : orbit().channel(Math.min(t, P.end));
  const k = P.switches.findIndex(x => x.ms > t && x.ch !== ch), n = P.switches[k], a = k > 0 ? P.switches[k - 1].ms : P.start;
  $('f-top').textContent = t < P.start ? `${satellite().name} vyjde za ${left(P.start - t)}` : up ? `${satellite().name} zapadne za ${left(P.end - t)}` : `${satellite().name} už zapadla, o chvíľu končím`;
  $('f-ch').textContent = khz(ch);
  $('f-n1').textContent = n ? `prepni za ${left(n.ms - t)}` : 'posledný kanál'; $('f-n2').textContent = n ? `na ${khz(n.ch)}` : '';
  $('f-pg').style.width = n ? Math.max(0, Math.min(1, (t - a) / (n.ms - a))) * 100 + '%' : '100%';
  if (lastCh >= 0 && ch !== lastCh) { $('f-tune').classList.add('flash'); setTimeout(() => $('f-tune').classList.remove('flash'), 2200); }
  lastCh = ch;
  const q = t < P.start ? P.track[0] : t > P.end ? P.track[60] : s, g = guide(q);
  $('f-a1').textContent = g ? g.t : `Mier na ${side(q.az)}`; $('f-a2').textContent = high(q.el);
  $('f-a3').textContent = `${g ? side(q.az) + ', ' : ''}asi ${fists(q.el)}`;
  $('f-rec').textContent = r ? `Nahrávam ${left(Date.now() - r.t)}, po prelete sa zastavím sám` : warning() || 'Spúšťam nahrávanie';
  $('f-rec').parentNode.classList.toggle('off', !r);
  showNext($('f-next'), t < P.start - 5e3 ? null : nextImage(P.end + 15e3));
  draw(s, $('f-radar'), P);
}
function clear() { lastCh = -1; $('f-img').getContext('2d').clearRect(0, 0, 320, 240); $('f-st').textContent = 'Čakám na signál'; $('f-qb').style.width = '0'; $('f-qn').textContent = ''; }

function rx(m) {
  if (phase === 'live') {
    if (m.rgba) $('f-img').getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(m.rgba), 320, 240), 0, 0);
    if (m.type === 'line') $('f-st').textContent = `Kreslím ${Math.round(m.lines / 2.4)} %`;
    if (m.type === 'done') $('f-st').textContent = m.lines >= 16 ? 'Uložený' : 'Čakám na signál';
    if (m.type === 'drop') $('f-st').textContent = 'Čakám na signál';
    if (m.q != null) { const p = qual(m.q); $('f-qb').style.width = p + '%'; $('f-qn').textContent = p + ' %'; }
  }
  if (m.type === 'stopped' && phase === 'post') summary();
}
const qual = q => Math.round(Math.max(0, Math.min(1, (q - 0.1) / 0.75)) * 100);

function end() { clearInterval(timer); go('post'); $('f-sum').textContent = 'Ukladám'; $('f-sum2').textContent = ''; $('f-pics').textContent = ''; if (recording()) stop(); else { closeMic(); summary(); } }
async function summary() {
  const im = (await db.all('images')).filter(i => sids.includes(i.sid)).sort((a, b) => b.q * b.lines - a.q * a.lines);
  const ss = (await db.all('sessions')).filter(s => sids.includes(s.id)), sec = ss.reduce((a, s) => a + s.len / s.fs, 0), n = im.length;
  $('f-sum').textContent = n === 0 ? 'Obraz sa nenašiel' : n === 1 ? '1 obrázok uložený' : n < 5 ? `${n} obrázky uložené` : `${n} obrázkov uložených`;
  $('f-sum2').textContent = sec ? `Nahrávka ${left(sec * 1000)} je v archíve` + (n ? '.' : ', dá sa dekódovať znova.') : 'Nahrávka sa nespustila. ' + warning();
  urls.forEach(URL.revokeObjectURL); urls = []; const box = $('f-pics'); box.textContent = '';
  for (const i of im.slice(0, 5)) { const d = document.createElement('div'), e = new Image(), u = URL.createObjectURL(i.png); urls.push(u); e.src = u; e.alt = 'Prijatý obrázok'; d.append(e, `${hm(i.time)}, ${i.lines > 230 ? 'celý' : 'neúplný'}, signál ${qual(i.q)} %`); box.append(d); }
  const p = nextPass(now()); $('f-nx').textContent = p ? `Ďalší prelet o ${hm(p.start)}, bude ${grade(p.max)}` : ''; $('f-again').hidden = !p;
}

export function initField() {
  onRx(rx);
  $('arm').onclick = () => arm(target());
  $('f-cancel').onclick = close; $('f-now').onclick = () => { early = true; tick(); };
  $('f-stop').onclick = e => { const b = e.target; if (b.dataset.s) { delete b.dataset.s; b.textContent = 'Ukončiť'; return end(); } b.dataset.s = 1; b.textContent = 'Naozaj?'; setTimeout(() => { b.textContent = 'Ukončiť'; delete b.dataset.s; }, 3000); };
  $('f-arc').onclick = () => { close(); show('arc'); }; $('f-again').onclick = () => arm(nextPass(now()));
}
