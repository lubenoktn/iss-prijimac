class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(4096); this.n = 0; }
  process(inp) {
    const c = inp[0] && inp[0][0]; if (!c) return true;
    for (let i = 0; i < c.length; i++) {
      this.b[this.n++] = c[i];
      if (this.n === 4096) { this.port.postMessage(this.b, [this.b.buffer]); this.b = new Float32Array(4096); this.n = 0; }
    }
    return true;
  }
}
registerProcessor('tap', Tap);
