// Malý ZIP bez kompresie: PNG aj zvuk sú už stlačené alebo sa stláčať neoplatí.
const T = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = ~0; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
const rec = (...f) => { const d = new DataView(new ArrayBuffer(f.reduce((s, [n]) => s + n, 0))); let o = 0; for (const [n, v] of f) { n === 2 ? d.setUint16(o, v, true) : d.setUint32(o, v, true); o += n; } return d; };
export class Zip {
  constructor() { this.parts = []; this.dir = []; this.at = 0; this.count = 0; }
  async add(name, blob) {
    const b = new Uint8Array(await blob.arrayBuffer()), n = new TextEncoder().encode(name), c = crc(b), h = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 33], [4, c], [4, b.length], [4, b.length], [2, n.length], [2, 0]];
    this.parts.push(rec([4, 0x04034b50], ...h), n, blob);
    this.dir.push(rec([4, 0x02014b50], [2, 20], ...h, [2, 0], [2, 0], [2, 0], [4, 0], [4, this.at]), n);
    this.at += 30 + n.length + b.length; this.count++;
  }
  blob() { const s = this.dir.reduce((a, d) => a + d.byteLength, 0); return new Blob([...this.parts, ...this.dir, rec([4, 0x06054b50], [2, 0], [2, 0], [2, this.count], [2, this.count], [4, s], [4, this.at], [2, 0])], { type: 'application/zip' }); }
}
export async function unzip(file) {                   // vráti Map názov -> Blob
  const tail = new DataView(await file.slice(Math.max(0, file.size - 65557)).arrayBuffer()); let e = tail.byteLength - 22;
  while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('nie je ZIP');
  const n = tail.getUint16(e + 10, true), size = tail.getUint32(e + 12, true), at = tail.getUint32(e + 16, true), d = new DataView(await file.slice(at, at + size).arrayBuffer()), out = new Map();
  for (let i = 0, o = 0; i < n; i++) {
    if (d.getUint16(o + 10, true)) throw new Error('komprimovaný ZIP');
    const len = d.getUint32(o + 20, true), nl = d.getUint16(o + 28, true), xl = d.getUint16(o + 30, true), cl = d.getUint16(o + 32, true), off = d.getUint32(o + 42, true), name = new TextDecoder().decode(new Uint8Array(d.buffer, o + 46, nl));
    const l = new DataView(await file.slice(off + 26, off + 30).arrayBuffer()), s = off + 30 + l.getUint16(0, true) + l.getUint16(2, true);
    out.set(name, file.slice(s, s + len)); o += 46 + nl + xl + cl;
  }
  return out;
}
