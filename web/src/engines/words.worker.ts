/** Speech-to-text (SenseVoice). Lives apart from the voice detector, so neither waits for the other. */
import { RATE } from '../lib/endpoint';
import { Fbank, stackFrames } from '../lib/dsp';
import { open, ort, setThreads } from './ort';

interface Config {
  negMean: number[]; invStddev: number[]; lfrWindow: number; lfrShift: number;
  languages: Record<string, number>; withItn: number; tokens: string[];
}
export type WordsIn = { id: number; files?: Record<string, Blob>; threads?: number; audio?: Float32Array; language?: string };
export type WordsOut = { id: number; text?: string; lang?: string; error?: string };

let asr: ort.InferenceSession;
let cfg: Config;
const fbank = new Fbank();

async function transcribe(audio: Float32Array, language: string): Promise<{ text: string; lang: string }> {
  // A short tail of silence keeps the last syllable from being swallowed.
  const padded = new Float32Array(audio.length + RATE * 0.3);
  padded.set(audio);
  const x = stackFrames(fbank.compute(padded), cfg.lfrWindow, cfg.lfrShift, cfg.negMean, cfg.invStddev);
  if (!x.frames) return { text: '', lang: '' };
  const i32 = (v: number) => new ort.Tensor('int32', Int32Array.from([v]), [1]);
  const { logits } = await asr.run({
    x: new ort.Tensor('float32', x.data, [1, x.frames, x.data.length / x.frames]),
    x_length: i32(x.frames), language: i32(cfg.languages[language] ?? 0), text_norm: i32(cfg.withItn),
  });
  const data = logits.data as Float32Array;
  const [, steps, vocab] = logits.dims;
  let prev = -1;
  let text = '';
  let heard = '';
  for (let t = 0; t < steps; t++) {
    let best = 0;
    let max = -Infinity;
    for (let v = 0, at = t * vocab; v < vocab; v++, at++) if (data[at] > max) { max = data[at]; best = v; }
    if (best !== prev && best !== 0) {
      const tok = cfg.tokens[best];
      const tag = /^<\|(.*)\|>$/.exec(tok);
      if (!tag) text += tok;
      else if (tag[1] in cfg.languages) heard = tag[1];
    }
    prev = best;
  }
  logits.dispose();
  text = text.replaceAll('▁', ' ').replace(/\s+/g, ' ')
    // The recogniser sometimes glues a number to the word before it: "at9".
    .replace(/\b(at|in|on|of|for|to|by|and|is|until|from|than)(\d)/gi, '$1 $2').trim()
    .replace(/([a-z]{4,})(\d)/gi, '$1 $2').replace(/(?<=[\u3040-\u9fff、。]) (?=[\u3040-\u9fff])/g, '');
  // Noise and breathing come out as a lone full stop or filler.
  return { text: /[\p{L}\p{N}]/u.test(text) ? text : '', lang: heard || language };
}

let chain: Promise<unknown> = Promise.resolve();
self.onmessage = ({ data: m }: MessageEvent<WordsIn>) => {
  const post = (o: WordsOut) => self.postMessage(o);
  chain = chain.then(async () => {
    if (m.files) {
      setThreads(m.threads ?? 1);
      cfg = JSON.parse(await m.files['ears.json'].text());
      asr = await open(m.files['sensevoice.onnx']);
      await transcribe(new Float32Array(RATE), 'auto'); // warm up, so the first real sentence is quick
      post({ id: m.id });
    } else post({ id: m.id, ...(await transcribe(m.audio!, m.language ?? 'auto')) });
  }).catch((e) => post({ id: m.id, error: String((e as Error)?.message ?? e) }));
};
