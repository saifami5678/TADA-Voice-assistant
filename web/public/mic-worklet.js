/* Passes microphone sound to the page in blocks of about 40 ms. */
class Mic extends AudioWorkletProcessor {
  constructor() { super(); this.size = Math.round(sampleRate * 0.04); this.buf = new Float32Array(this.size); this.at = 0; }
  process(inputs) {
    const x = inputs[0][0];
    if (x) {
      for (let i = 0; i < x.length; i++) {
        this.buf[this.at++] = x[i];
        if (this.at === this.size) { this.port.postMessage(this.buf, [this.buf.buffer]); this.buf = new Float32Array(this.size); this.at = 0; }
      }
    }
    return true;
  }
}
registerProcessor('tada-mic', Mic);
