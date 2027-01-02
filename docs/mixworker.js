import { prepare, mix, recognize } from './mix.js';
onmessage = ({ data: m }) => {
  let r = null;
  if (m.cmd === 'mix') r = mix(m.list.map(i => prepare(i.rgba, i.lines)));
  if (m.cmd === 'which') { const known = m.known.map(k => ({ no: k.no, p: prepare(k.rgba, k.lines) })); r = m.list.map(i => recognize(prepare(i.rgba, i.lines), known, m.area)); }
  postMessage({ n: m.n, r });
};
