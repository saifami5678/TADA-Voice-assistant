/** Listening: voice detection (Silero) on one thread, all the time. Words are worked out next door. */
import { Endpointer, FRAME, RATE } from '../lib/endpoint';
import { Resampler } from '../lib/dsp';
import { open, ort, setThreads } from './ort';
import type { EarsIn, EarsOut } from './protocol';
import type { WordsIn, WordsOut } from './words.worker';

const post = (m: EarsOut) => self.postMessage(m);
const words = new Worker(new URL('./words.worker.ts', import.meta.url), { type: 'module', name: 'tada-words' });
const jobs = new Map<number, { ok(r: { text: string; lang: string }): void; no(e: Error): void }>();
let nextJob = 1;
words.onmessage = ({ data: m }: MessageEvent<WordsOut>) => {
  const j = jobs.get(m.id);
  jobs.delete(m.id);
  if (m.error !== undefined) j?.no(new Error(m.error)); else j?.ok({ text: m.text ?? '', lang: m.lang ?? '' });
};
const ask = (m: Omit<WordsIn, 'id'>) => new Promise<{ text: string; lang: string }>((ok, no) => {
  const id = nextJob++;
  jobs.set(id, { ok, no });
  words.postMessage({ id, ...m });
});

let vad: ort.InferenceSession;
const ends = new Endpointer();
let language = 'auto';
let captions = true;

/** Silero keeps a memory and wants the last 64 samples of the previous frame in front of each new one. */
class Vad {
  private state = new ort.Tensor('float32', new Float32Array(256), [2, 1, 128]);
  private context = new Float32Array(64);
  private readonly sr = new ort.Tensor('int64', BigInt64Array.from([16000n]), []);
  async run(frame: Float32Array): Promise<number> {
    const input = new Float32Array(64 + FRAME);
    input.set(this.context);
    input.set(frame, 64);
    this.context = frame.slice(FRAME - 64);
    const out = await vad.run({ input: new ort.Tensor('float32', input, [1, input.length]), state: this.state, sr: this.sr });
    this.state = out.stateN as typeof this.state;
    return (out.output.data as Float32Array)[0];
  }
}

const fail = (e: unknown) => post({ type: 'error', message: String((e as Error)?.message ?? e) });
// Sound is handled strictly in order.
let chain: Promise<unknown> = Promise.resolve();
const enqueue = (job: () => Promise<void>) => { chain = chain.then(job).catch(fail); };

let live: Vad;
let resampler: Resampler | undefined;
let rest = new Float32Array(0);
let lastCaption = 0;
let captionCost = 0;
let captioning = false;
let turn = 0;

async function hear(samples: Float32Array): Promise<void> {
  const pcm = resampler ? resampler.push(samples) : samples;
  const buf = new Float32Array(rest.length + pcm.length);
  buf.set(rest); buf.set(pcm, rest.length);
  let at = 0;
  for (; at + FRAME <= buf.length; at += FRAME) {
    const frame = buf.slice(at, at + FRAME);
    const ev = ends.push(frame, await live.run(frame));
    if (ev?.type === 'start') { turn++; lastCaption = performance.now(); post({ type: 'start' }); }
    if (ev?.type === 'end') void finish(ev.audio);
  }
  rest = buf.slice(at);
  // Live captions only when this device can afford them.
  const now = performance.now();
  if (captions && ends.speaking && !captioning && captionCost < 600 && now - lastCaption > 600 + captionCost * 2) {
    captioning = true;
    const mine = turn;
    ask({ audio: ends.soFar(), language }).then((r) => {
      if (r.text && ends.speaking && mine === turn) post({ type: 'caption', text: r.text });
    }, fail).finally(() => { captioning = false; captionCost = performance.now() - now; lastCaption = performance.now(); });
  }
}

async function finish(audio: Float32Array): Promise<void> {
  const t = performance.now();
  post({ type: 'end' });
  try { post({ type: 'heard', ...(await ask({ audio, language })), seconds: audio.length / RATE, ms: performance.now() - t }); } catch (e) { fail(e); }
}

async function file(id: number, samples: Float32Array, lang: string): Promise<void> {
  const v = new Vad();
  const cut = new Endpointer({ silenceMs: 420, maxMs: 20000, minSpeechMs: 96 });
  const say = async (ev: ReturnType<Endpointer['push']>) => {
    if (ev?.type !== 'end') return;
    const from = (ev.startFrame * FRAME) / RATE;
    const r = await ask({ audio: ev.audio, language: lang });
    if (r.text) post({ type: 'segment', id, from, to: from + ev.audio.length / RATE, ...r });
  };
  try {
    for (let at = 0; at < samples.length; at += FRAME) {
      const frame = new Float32Array(FRAME);
      frame.set(samples.subarray(at, at + FRAME));
      await say(cut.push(frame, await v.run(frame)));
      if (at % (FRAME * 64) === 0) post({ type: 'progress', id, done: at / samples.length });
    }
    await say(cut.flush());
  } finally { post({ type: 'filedone', id }); }
}

self.onmessage = (e: MessageEvent<EarsIn>) => {
  const m = e.data;
  switch (m.type) {
    case 'load':
      enqueue(async () => {
        setThreads(1);
        vad = await open(m.files['vad.onnx']);
        live = new Vad();
        await ask({ files: m.files, threads: m.threads });
        post({ type: 'ready' });
      });
      break;
    case 'open':
      enqueue(async () => {
        resampler = m.rate === RATE ? undefined : new Resampler(m.rate, RATE);
        rest = new Float32Array(0);
        live = new Vad();
        ends.reset();
      });
      break;
    case 'audio':
      enqueue(() => hear(m.samples));
      break;
    case 'flush':
      enqueue(async () => {
        const ev = ends.flush();
        if (ev?.type === 'end') void finish(ev.audio);
        else post({ type: 'heard', text: '', lang: '', seconds: 0, ms: 0 });
      });
      break;
    case 'reset':
      enqueue(async () => ends.reset());
      break;
    case 'options':
      enqueue(async () => {
        ends.options = { ...ends.options, ...m.endpoint };
        language = m.language ?? language;
        captions = m.captions ?? captions;
      });
      break;
    case 'file':
      enqueue(() => file(m.id, m.samples, m.language));
      break;
  }
};
