/** Streaming resampler: a windowed-sinc low-pass, so nothing folds back into the speech band. */
export class Resampler {
  private tail = new Float32Array(0);
  private pos = 0;
  private readonly half: number;
  private readonly cutoff: number;
  private readonly step: number;

  constructor(from: number, to: number, private readonly zeros = 16) {
    this.step = from / to;
    this.cutoff = Math.min(1, to / from) * 0.94;
    this.half = Math.ceil(this.zeros / this.cutoff);
    this.tail = new Float32Array(this.half);
    this.pos = this.half;
  }

  push(input: Float32Array): Float32Array {
    const buf = new Float32Array(this.tail.length + input.length);
    buf.set(this.tail);
    buf.set(input, this.tail.length);
    const out: number[] = [];
    while (this.pos + this.half < buf.length) {
      const c = Math.floor(this.pos);
      const frac = this.pos - c;
      let sum = 0;
      for (let k = -this.half + 1; k <= this.half; k++) {
        const x = k - frac;
        const px = Math.PI * x * this.cutoff;
        const w = 0.5 + 0.5 * Math.cos((Math.PI * x) / (this.half + 1));
        sum += buf[c + k] * (Math.abs(px) < 1e-9 ? 1 : Math.sin(px) / px) * w;
      }
      out.push(sum * this.cutoff);
      this.pos += this.step;
    }
    const keep = Math.max(0, Math.floor(this.pos) - this.half);
    this.tail = buf.slice(keep);
    this.pos -= keep;
    return Float32Array.from(out);
  }
}

export function resample(x: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return x;
  const r = new Resampler(from, to);
  const a = r.push(x);
  const b = r.push(new Float32Array(Math.ceil((40 * from) / Math.min(from, to))));
  const out = new Float32Array(Math.round((x.length * to) / from));
  out.set(a.subarray(0, out.length));
  if (a.length < out.length) out.set(b.subarray(0, out.length - a.length), a.length);
  return out;
}

/** In-place radix-2 FFT for a fixed power-of-two size. */
export class FFT {
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;
  private readonly rev: Uint16Array;
  constructor(readonly n: number) {
    this.cos = new Float64Array(n / 2);
    this.sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / n);
      this.sin[i] = Math.sin((2 * Math.PI * i) / n);
    }
    const bits = Math.log2(n);
    this.rev = new Uint16Array(n);
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.rev[i] = r;
    }
  }
  run(re: Float64Array, im: Float64Array): void {
    const { n, cos, sin, rev } = this;
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) {
        [re[i], re[j]] = [re[j], re[i]];
        [im[i], im[j]] = [im[j], im[i]];
      }
    }
    for (let size = 2; size <= n; size *= 2) {
      const half = size / 2;
      const stride = n / size;
      for (let s = 0; s < n; s += size) {
        for (let k = 0; k < half; k++) {
          const c = cos[k * stride];
          const d = -sin[k * stride];
          const a = s + k;
          const b = a + half;
          const tr = re[b] * c - im[b] * d;
          const ti = re[b] * d + im[b] * c;
          re[b] = re[a] - tr; im[b] = im[a] - ti;
          re[a] += tr; im[a] += ti;
        }
      }
    }
  }
}

const mel = (hz: number) => 1127 * Math.log(1 + hz / 700);

/** Log-mel features the way Kaldi makes them, which is what the speech model was trained on. */
export class Fbank {
  static readonly bins = 80;
  private readonly fft = new FFT(512);
  private readonly window = new Float64Array(400);
  private readonly filters: { start: number; weights: Float64Array }[] = [];

  constructor() {
    for (let i = 0; i < 400; i++) this.window[i] = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / 399);
    const lo = mel(20);
    const width = (mel(8000) - lo) / (Fbank.bins + 1);
    for (let b = 0; b < Fbank.bins; b++) {
      const left = lo + b * width;
      const center = left + width;
      const right = center + width;
      let start = -1;
      const w: number[] = [];
      for (let i = 0; i < 256; i++) {
        const m = mel((i * 16000) / 512);
        if (m > left && m < right) {
          if (start < 0) start = i;
          w.push(m <= center ? (m - left) / width : (right - m) / width);
        }
      }
      this.filters.push({ start: Math.max(0, start), weights: Float64Array.from(w) });
    }
  }

  /** samples: 16 kHz mono in -1..1. Returns frames × 80, row by row. */
  compute(samples: Float32Array): { data: Float32Array; frames: number } {
    const frames = samples.length < 400 ? 0 : 1 + Math.floor((samples.length - 400) / 160);
    const data = new Float32Array(frames * Fbank.bins);
    const re = new Float64Array(512);
    const im = new Float64Array(512);
    for (let f = 0; f < frames; f++) {
      re.fill(0); im.fill(0);
      let mean = 0;
      for (let i = 0; i < 400; i++) { re[i] = samples[f * 160 + i] * 32768; mean += re[i]; }
      mean /= 400;
      for (let i = 0; i < 400; i++) re[i] -= mean;
      for (let i = 399; i > 0; i--) re[i] -= 0.97 * re[i - 1];
      re[0] -= 0.97 * re[0];
      for (let i = 0; i < 400; i++) re[i] *= this.window[i];
      this.fft.run(re, im);
      for (let b = 0; b < Fbank.bins; b++) {
        const { start, weights } = this.filters[b];
        let e = 0;
        for (let i = 0; i < weights.length; i++) {
          const k = start + i;
          e += weights[i] * (re[k] * re[k] + im[k] * im[k]);
        }
        data[f * Fbank.bins + b] = Math.log(Math.max(e, 1.1920929e-7));
      }
    }
    return { data, frames };
  }
}

/** Stacks neighbouring frames and applies the model's mean and scale. */
export function stackFrames(
  feats: { data: Float32Array; frames: number }, window: number, shift: number, mean: number[], scale: number[],
): { data: Float32Array; frames: number } {
  const bins = Fbank.bins;
  const frames = feats.frames < window ? 0 : Math.floor((feats.frames - window) / shift) + 1;
  const width = bins * window;
  const data = new Float32Array(frames * width);
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < width; i++) data[f * width + i] = (feats.data[f * shift * bins + i] + mean[i]) * scale[i];
  }
  return { data, frames };
}

export function toWav(samples: Float32Array, rate: number): Blob {
  const out = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) out.setUint8(at + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); out.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVEfmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, rate, true); out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true);
  text(36, 'data'); out.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  }
  return new Blob([out.buffer], { type: 'audio/wav' });
}
