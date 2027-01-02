// Čo je na ktorej stránke vidieť. Blok má data-b (kľúč), data-l (názov) a data-off, ak je na začiatku skrytý.
import { $, cfg, VERSION } from './app.js';
let pick = {};
const key = b => b.closest('section').id + '.' + b.dataset.b;
const on = b => pick[key(b)] ?? !('off' in b.dataset);
const blocks = () => [...document.querySelectorAll('main [data-b]')];
function apply() { for (const b of blocks()) b.classList.toggle('gone', !on(b)); dispatchEvent(new Event('resize')); }
function fill() {
  const box = $('lay-list'), page = document.querySelector('main section:not([hidden])'); box.textContent = '';
  for (const b of blocks()) if (page.contains(b)) {
    const l = document.createElement('label'), i = document.createElement('input'), s = document.createElement('span');
    i.type = 'checkbox'; i.checked = on(b); s.textContent = b.dataset.l;
    i.onchange = () => { pick[key(b)] = i.checked; cfg.set('blocks', pick); apply(); };
    l.append(s, i); box.append(l);
  }
}
export function initLayout() {
  pick = cfg.get('blocks', {});
  apply(); $('ver').textContent = `Verzia ${VERSION}`;
  $('edit').onclick = () => { fill(); $('lay').showModal(); };
  $('lay-ok').onclick = () => $('lay').close();
  $('lay-def').onclick = () => { const p = document.querySelector('main section:not([hidden])').id; pick = Object.fromEntries(Object.entries(pick).filter(([k]) => !k.startsWith(p + '.'))); cfg.set('blocks', pick); apply(); fill(); };
  $('lay').onclick = e => { if (e.target === $('lay')) $('lay').close(); };
}
