/** Speaking: Supertonic 3 text-to-speech, 31 languages, off the main thread. */
import { open, ort, setThreads } from './ort';
import { prepare } from '../lib/speakable';
import type { VoiceIn, VoiceOut } from './protocol';

interface Config {
  sampleRate: number; baseChunk: number; compress: number; latentDim: number; ttl: number[]; dp: number[];
}
let cfg: Config;
let indexer: Int32Array;
let styles: Float32Array;
let duration: ort.InferenceSession;
let encoder: ort.InferenceSession;
let estimator: ort.InferenceSession;
let vocoder: ort.InferenceSession;
let cancelled = -1;

const post = (m: VoiceOut, t: Transferable[] = []) => self.postMessage(m, { transfer: t });
const f32 = (d: Float32Array, dims: number[]) => new ort.Tensor('float32', d, dims);

function style(voice: number) {
  const [, a, b] = cfg.ttl;
  const [n, c, d] = cfg.dp;
  const dpStart = n * a * b;
  return {
    ttl: f32(styles.slice(voice * a * b, (voice + 1) * a * b), [1, a, b]),
    dp: f32(styles.slice(dpStart + voice * c * d, dpStart + (voice + 1) * c * d), [1, c, d]),
  };
}

function noise(size: number): Float32Array {
  const out = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    out[i] = Math.sqrt(-2 * Math.log(Math.max(1e-4, Math.random()))) * Math.cos(2 * Math.PI * Math.random());
  }
  return out;
}

async function speak(m: Extract<VoiceIn, { type: 'say' }>): Promise<Float32Array | null> {
  const text = prepare(m.text, m.lang);
  const known = Array.from({ length: text.length }, (_, i) => indexer[text.charCodeAt(i)] ?? -1).filter((id) => id >= 0);
  const ids = BigInt64Array.from(known, BigInt);
  const text_ids = new ort.Tensor('int64', ids, [1, ids.length]);
  const text_mask = f32(new Float32Array(ids.length).fill(1), [1, 1, ids.length]);
  const s = style(m.voice);

  const d = await duration.run({ text_ids, style_dp: s.dp, text_mask });
  const samples = Math.floor(((d.duration.data as Float32Array)[0] / m.speed) * cfg.sampleRate);
  const { text_emb } = await encoder.run({ text_ids, style_ttl: s.ttl, text_mask });

  const chunk = cfg.baseChunk * cfg.compress;
  const length = Math.max(1, Math.ceil(samples / chunk));
  const width = cfg.latentDim * cfg.compress;
  const latent_mask = f32(new Float32Array(length).fill(1), [1, 1, length]);
  let latent: ort.Tensor = f32(noise(width * length), [1, width, length]);
  for (let step = 0; step < m.steps; step++) {
    if (m.id <= cancelled) return null;
    const out = await estimator.run({
      noisy_latent: latent, text_emb, style_ttl: s.ttl, latent_mask, text_mask,
      current_step: f32(Float32Array.of(step), [1]), total_step: f32(Float32Array.of(m.steps), [1]),
    });
    latent = out.denoised_latent as ort.Tensor;
  }
  const { wav_tts } = await vocoder.run({ latent });
  return trim((wav_tts.data as Float32Array).slice(0, samples), cfg.sampleRate);
}

/** Cut dead air at both ends and fade the edges, so sentences join without clicks or long gaps. */
function trim(x: Float32Array, rate: number): Float32Array {
  const hop = Math.round(rate * 0.01);
  const loud = (i: number) => {
    let e = 0;
    for (let k = i; k < Math.min(i + hop, x.length); k++) e += x[k] * x[k];
    return Math.sqrt(e / hop) > 0.004;
  };
  let a = 0;
  let b = x.length - hop;
  while (a < b && !loud(a)) a += hop;
  while (b > a && !loud(b)) b -= hop;
  const out = x.slice(Math.max(0, a - hop * 4), Math.min(x.length, b + hop * 9));
  const fade = Math.min(Math.round(rate * 0.008), out.length >> 1);
  for (let i = 0; i < fade; i++) {
    out[i] *= i / fade;
    out[out.length - 1 - i] *= i / fade;
  }
  return out;
}

let chain: Promise<unknown> = Promise.resolve();
self.onmessage = (e: MessageEvent<VoiceIn>) => {
  const m = e.data;
  if (m.type === 'cancel') { cancelled = Math.max(cancelled, m.before); return; }
  chain = chain.then(async () => {
    if (m.type === 'load') {
      setThreads(m.threads);
      cfg = JSON.parse(await m.files['voice.json'].text());
      indexer = new Int32Array(await m.files['indexer.i32'].arrayBuffer());
      styles = new Float32Array(await m.files['styles.f32'].arrayBuffer());
      duration = await open(m.files['duration_predictor.onnx']);
      encoder = await open(m.files['text_encoder.onnx']);
      estimator = await open(m.files['vector_estimator.onnx']);
      vocoder = await open(m.files['vocoder.onnx']);
      await speak({ type: 'say', id: 0, text: 'Hi.', lang: 'en', voice: 0, steps: 1, speed: 1 });
      post({ type: 'ready' });
      return;
    }
    if (m.id <= cancelled) { post({ type: 'skipped', id: m.id }); return; }
    const t = performance.now();
    const samples = await speak(m);
    if (samples) post({ type: 'audio', id: m.id, samples, rate: cfg.sampleRate, ms: performance.now() - t }, [samples.buffer]);
    else post({ type: 'skipped', id: m.id });
  }).catch((err) => post({ type: 'error', id: m.type === 'say' ? m.id : undefined, message: String((err as Error)?.message ?? err) }));
};
