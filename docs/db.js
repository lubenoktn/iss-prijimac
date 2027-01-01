// images: hotové obrázky · sessions: nahrávky · chunks: zvuk po 5 s [sid, n]
const open = new Promise((ok, no) => {
  const r = indexedDB.open('iss-sstv', 1);
  r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('images', { keyPath: 'id' }); d.createObjectStore('sessions', { keyPath: 'id' }); d.createObjectStore('chunks'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const run = async (s, mode, f) => { const d = await open; return new Promise((ok, no) => { const t = d.transaction(s, mode), q = f(t.objectStore(s)); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error); }); };
export const put = (s, v, k) => run(s, 'readwrite', o => o.put(v, k));
export const get = (s, k) => run(s, 'readonly', o => o.get(k));
export const all = s => run(s, 'readonly', o => o.getAll());
export const del = (s, k) => run(s, 'readwrite', o => o.delete(k));
const range = (sid, a = 0, b = Infinity) => IDBKeyRange.bound([sid, a], [sid, b]);
export const delAudio = sid => del('chunks', range(sid));
export async function audio(sid, a, b) {
  const p = await run('chunks', 'readonly', o => o.getAll(range(sid, a, b)));
  const o = new Int16Array(p.reduce((s, c) => s + c.length, 0)); let i = 0;
  for (const c of p) { o.set(c, i); i += c.length; }
  return o;
}
