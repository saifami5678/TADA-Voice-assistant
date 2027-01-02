/**
 * Finds where the mouth is, from sound alone. The first two resonances of the
 * vocal tract (F1, F2) say how open the mouth is and how far forward the tongue
 * sits, which is exactly what the two axes of the IPA vowel chart mean.
 */
export interface Mouth { f1: number; f2: number; loud: number }

const ORDER = 12;
const GRID = 160;
const TOP = 4200;

export function mouth(x: Float32Array, rate: number): Mouth | null {
  const step = Math.max(1, Math.round(rate / 11025));
  const sr = rate / step;
  const n = Math.min(Math.floor(x.length / step), Math.round(sr * 0.032));
  const start = x.length - n * step;
  const s = new Float64Array(n);
  let energy = 0;
  let crossings = 0;
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let k = 0; k < step; k++) v += x[start + i * step + k];
    s[i] = v / step;
    energy += s[i] * s[i];
    if (i && s[i] >= 0 !== s[i - 1] >= 0) crossings++;
  }
  const loud = Math.sqrt(energy / n);
  // Silence has no vowel, and neither does a hiss such as "s".
  if (loud < 0.008 || crossings / n > 0.32) return null;
  for (let i = n - 1; i > 0; i--) s[i] -= 0.95 * s[i - 1];
  for (let i = 0; i < n; i++) s[i] *= 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (n - 1));

  const r = new Float64Array(ORDER + 1);
  for (let k = 0; k <= ORDER; k++) for (let i = k; i < n; i++) r[k] += s[i] * s[i - k];
  if (r[0] <= 0) return null;
  r[0] *= 1.0001;
  const a = new Float64Array(ORDER + 1);
  a[0] = 1;
  let err = r[0];
  for (let i = 1; i <= ORDER; i++) {
    let acc = r[i];
    for (let j = 1; j < i; j++) acc += a[j] * r[i - j];
    const k = -acc / err;
    const prev = a.slice();
    for (let j = 1; j < i; j++) a[j] = prev[j] + k * prev[i - j];
    a[i] = k;
    err *= 1 - k * k;
  }
  const env = new Float64Array(GRID);
  for (let g = 0; g < GRID; g++) {
    const w = (2 * Math.PI * ((g * TOP) / GRID)) / sr;
    let re = 0;
    let im = 0;
    for (let k = 0; k <= ORDER; k++) { re += a[k] * Math.cos(w * k); im -= a[k] * Math.sin(w * k); }
    env[g] = -Math.log(re * re + im * im + 1e-12);
  }
  const peaks: number[] = [];
  for (let g = 1; g < GRID - 1; g++) if (env[g] > env[g - 1] && env[g] >= env[g + 1]) peaks.push((g * TOP) / GRID);
  const f1 = peaks.find((p) => p > 220 && p < 1000);
  if (!f1) return null;
  const f2 = peaks.find((p) => p > Math.max(600, f1 + 180) && p < 3000);
  return f2 ? { f1, f2, loud } : null;
}

/** F1 and F2 to a position on the chart: 0..1 from front to back, 0..1 from closed to open. */
export function place(f1: number, f2: number): { x: number; y: number } {
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const y = clamp((f1 - 270) / (800 - 270));
  const x = clamp((Math.log(2450) - Math.log(f2)) / (Math.log(2450) - Math.log(760)));
  // Keep the point inside the trapezoid: the more open the mouth, the less room the tongue has.
  const left = y * 0.36;
  const right = 1 - y * 0.24;
  return { x: Math.min(right, Math.max(left, x)), y };
}

export const VOWELS: [string, number, number][] = [
  ['i', 270, 2400], ['e', 400, 2120], ['ɛ', 560, 1850], ['æ', 700, 1720], ['a', 800, 1480],
  ['ɯ', 320, 1230], ['ə', 500, 1400], ['ʌ', 650, 1230], ['u', 270, 760], ['o', 430, 820], ['ɔ', 590, 900], ['ɑ', 790, 1020],
];
