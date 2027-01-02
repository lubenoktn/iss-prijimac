import { initPass } from './pass.js';
import { initRx, renderArchive, recording } from './rx.js';
import { initField } from './field.js';
import { initLayout } from './layout.js';
export const VERSION = 11;
export const $ = id => document.getElementById(id);
let tt;
export function toast(s) { const t = $('toast'); t.textContent = s; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, 4500); }
export const cfg = { get(k, d) { try { return JSON.parse(localStorage.getItem('iss.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('iss.' + k, JSON.stringify(v)); } catch { } } };
export function save(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }
export const two = n => String(n).padStart(2, '0');
export const stamp = ms => { const d = new Date(ms); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}`; };
export function show(p) {
  for (const b of document.querySelectorAll('nav [data-p]')) { const on = b.dataset.p === p; $('p-' + b.dataset.p).hidden = !on; on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); }
  scrollTo(0, 0); if (p === 'arc') renderArchive(); if (p === 'pass') dispatchEvent(new Event('resize'));
}
document.querySelector('nav').onclick = e => e.target.dataset.p && show(e.target.dataset.p);
queueMicrotask(() => { initPass(); initRx(); initField(); initLayout(); });
// Nové vydanie sa stiahne na pozadí celé naraz a stránka sa sama obnoví, nikdy však počas nahrávania
if ('serviceWorker' in navigator) {
  const sw = navigator.serviceWorker, had = !!sw.controller;
  const reload = () => recording() || !$('field').hidden ? setTimeout(reload, 5000) : location.reload();
  sw.addEventListener('controllerchange', () => had && reload());
  sw.register('sw.js', { updateViaCache: 'none' }).then(r => document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => { }); })).catch(() => { });
}
