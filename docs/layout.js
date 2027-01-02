// Čo je na ktorej stránke vidieť, v akom poradí, a nočný režim.
// Blok má data-b (kľúč), data-l (názov) a data-off, ak je na začiatku skrytý.
import { $, cfg, VERSION } from './app.js';
let pick = {}, order = {}; const slots = {};
const key = b => b.closest('section').id + '.' + b.dataset.b;
const on = b => pick[key(b)] ?? !('off' in b.dataset);
const page = () => document.querySelector('main section:not([hidden])');
// Bloky stránky v zvolenom poradí; nové bloky, ktoré uložené poradie nepozná, ostanú na svojom mieste
function sorted(id) {
  const all = slots[id].map(s => s.b), o = (order[id] || []).map(k => all.find(b => b.dataset.b === k)).filter(Boolean);
  if (!o.length) return all;
  all.forEach((b, i) => { if (!o.includes(b)) o.splice(Math.min(i, o.length), 0, b); }); return o;
}
function apply() {
  for (const id in slots) { const o = sorted(id); slots[id].forEach((s, i) => s.at.after(o[i])); for (const b of o) b.classList.toggle('gone', !on(b)); }
  dispatchEvent(new Event('resize'));
}
function fill() {
  const box = $('lay-list'), id = page().id, o = sorted(id); box.textContent = '';
  o.forEach((b, i) => {
    const r = document.createElement('div'), l = document.createElement('label'), c = document.createElement('input'), s = document.createElement('span');
    for (const [t, d, n] of [['↑', -1, 'vyššie'], ['↓', 1, 'nižšie']]) {
      const m = document.createElement('button'); m.textContent = t; m.setAttribute('aria-label', `${b.dataset.l} ${n}`); m.disabled = !o[i + d];
      m.onclick = () => { const k = o.map(x => x.dataset.b); [k[i], k[i + d]] = [k[i + d], k[i]]; order[id] = k; cfg.set('order', order); apply(); fill(); }; r.append(m);
    }
    c.type = 'checkbox'; c.checked = on(b); s.textContent = b.dataset.l;
    c.onchange = () => { pick[key(b)] = c.checked; cfg.set('blocks', pick); apply(); };
    l.append(s, c); r.append(l); box.append(r);
  });
}
export function night(v = cfg.get('night', false)) { cfg.set('night', v); document.documentElement.classList.toggle('night', v); $('red').hidden = !v; $('night').checked = v; }
export function initLayout() {
  pick = cfg.get('blocks', {}); order = cfg.get('order', {});
  for (const s of document.querySelectorAll('main section')) slots[s.id] = [...s.querySelectorAll('[data-b]')].map(b => { const at = document.createComment(''); b.before(at); return { at, b }; });
  apply(); night(); $('ver').textContent = `Verzia ${VERSION}`;
  $('night').onchange = e => night(e.target.checked); for (const b of document.querySelectorAll('.moon')) b.onclick = () => night(!cfg.get('night', false));
  $('edit').onclick = () => { fill(); $('lay').showModal(); };
  $('lay-ok').onclick = () => $('lay').close();
  $('lay-def').onclick = () => { const p = page().id; pick = Object.fromEntries(Object.entries(pick).filter(([k]) => !k.startsWith(p + '.'))); delete order[p]; cfg.set('blocks', pick); cfg.set('order', order); apply(); fill(); };
  $('lay').onclick = e => { if (e.target === $('lay')) $('lay').close(); };
}
