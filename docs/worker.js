import { Receiver, Decimator, Analyzer } from './decoder.js';
let dec, rx, sink, buf = [], len = 0, no = 0, cnt = 0, edit = null;
const send = (m, t = []) => postMessage(m, t);
const emit = m => { if (m.rgba) send(m, [m.rgba.buffer]); else send(m); };

function start(rate, opt) {
  dec = new Decimator(rate); rx = new Receiver(dec.fs, emit, opt); buf = []; len = 0; no = 0; cnt = 0;
  send({ type: 'ready', fs: dec.fs });
}
function flush() {                                    // zvuk sa ukladá po 5 s, aby ho pád appky nezničil
  if (!len) return;
  const o = new Int16Array(len); let p = 0;
  for (const b of buf) for (let i = 0; i < b.length; i++) o[p++] = Math.max(-1, Math.min(1, b[i])) * 32767;
  buf = []; len = 0; send({ type: 'chunk', n: no++, pcm: o }, [o.buffer]);
}
function feed(x) {
  const y = dec.push(x); if (!y.length) return;
  buf.push(y.slice()); len += y.length; if (len >= dec.fs * 5) flush();
  rx.push(y);
}
onmessage = ({ data: m }) => {
  if (m.cmd === 'start') start(m.rate, m.opt);
  else if (m.cmd === 'pcm') { rx.opt.behind = m.at ? Date.now() - m.at > 1200 : false; feed(m.x); if (++cnt % 6 === 0) send({ type: 'q', q: rx.quality(), busy: !!rx.img }); }
  else if (m.cmd === 'opt') Object.assign(rx.opt, m.opt);
  else if (m.cmd === 'manual') rx.manual();
  else if (m.cmd === 'stop') { rx.finish(); flush(); send({ type: 'stopped' }); }
  else if (m.cmd === 'file') {
    start(m.rate, m.opt);
    for (let i = 0; i < m.x.length; i += 48000) { feed(m.x.subarray(i, i + 48000)); send({ type: 'progress', p: i / m.x.length }); }
    rx.finish(); if (!m.nosave) flush(); send({ type: 'stopped' });
  } else if (m.cmd === 'load') {
    const f = new Float32Array(m.pcm.length); for (let i = 0; i < f.length; i++) f[i] = m.pcm[i] / 32767;
    edit = new Analyzer(m.fs, f.length / m.fs + 1); edit.push(f); edit.push(new Float32Array(64));
  } else if (m.cmd === 'render' && edit)
    emit({ type: 'view', rgba: edit.render(m.t0, m.T, m.lines, { smooth: m.smooth, parity: m.parity, off: m.off, sw: m.sw }) });
};
