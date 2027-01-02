// Kedy príde ďalší obrázok. Vychádza z posledného zachyteného a z periódy vysielania,
// ktorú spresňuje podľa odstupov medzi zachytenými obrázkami.
export class Cycle {
  constructor(sat, learned = 0) { this.sat = sat; this.P = learned || sat.cycle; this.known = !!learned; this.last = 0; }
  // start: začiatok obrázka v ms, sure: začiatok je istý (bol zachytený úvodný kód)
  seen(start, sure) {
    if (this.last && sure && this.sure) {
      for (let k = 1; k <= 3; k++) {
        const p = (start - this.last) / 1000 / k;
        if (p > this.sat.cycle - 15 && p < this.sat.cycle + this.sat.tol) { this.P = this.known ? this.P * 0.5 + p * 0.5 : p; this.known = true; break; }
      }
    }
    this.last = start; this.sure = sure;
  }
  // null = ešte nevieme; inak {left: sekundy, due: má prísť práve teraz, missed: koľko ich neprišlo, at}
  next(t) {
    if (!this.last || t - this.last > 15 * 60e3) return null;
    const tol = this.known ? 8 : this.sat.tol;
    for (let k = 1; ; k++) {
      const at = this.last + k * this.P * 1000;
      if (t < at + (tol + 3 * k) * 1000) return { left: Math.max(0, (at - t) / 1000), due: t > at - 3000, missed: k - 1, at };
    }
  }
}
