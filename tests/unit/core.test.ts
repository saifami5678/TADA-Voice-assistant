import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { Endpointer, FRAME } from '../../web/src/lib/endpoint';
import { FFT, Fbank, Resampler, resample, toWav } from '../../web/src/lib/dsp';
import { Sentences, chunks, guessLanguage, plain, prepare } from '../../web/src/lib/speakable';
import { Search } from '../../web/src/brain/search';
import { afterName } from '../../web/src/lib/name';
import { kanaToIpa } from '../../web/src/lib/kana';
import { mouth, place } from '../../web/src/lib/formants';
import { data } from './helpers';

const tone = (hz: number, rate: number, seconds: number) => Float32Array.from({ length: rate * seconds }, (_, i) => Math.sin((2 * Math.PI * hz * i) / rate));
const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

describe('audio', () => {
  test('resampling keeps speech and removes what would alias', () => {
    const mid = (x: Float32Array) => x.slice(2000, -2000);
    expect(rms(mid(resample(tone(1000, 48000, 1), 48000, 16000)))).toBeCloseTo(0.7071, 2);
    expect(rms(mid(resample(tone(11000, 48000, 1), 48000, 16000)))).toBeLessThan(0.01);
  });
  test('streaming in small blocks gives the same result as all at once', () => {
    const x = tone(440, 44100, 0.5);
    const whole = new Resampler(44100, 16000).push(x);
    const r = new Resampler(44100, 16000);
    const parts: number[] = [];
    for (let i = 0; i < x.length; i += 128) parts.push(...r.push(x.slice(i, i + 128)));
    expect(parts.length).toBe(whole.length);
    expect(Math.max(...parts.map((v, i) => Math.abs(v - whole[i])))).toBeLessThan(1e-5);
  });
  test('FFT finds a tone', () => {
    const re = Float64Array.from({ length: 512 }, (_, i) => Math.cos((2 * Math.PI * 20 * i) / 512)); const im = new Float64Array(512);
    new FFT(512).run(re, im);
    expect(re[20]).toBeCloseTo(256, 6); expect(Math.hypot(re[21], im[21])).toBeLessThan(1e-6);
  });
  test('fbank shape', () => { const f = new Fbank().compute(tone(300, 16000, 1)); expect(f.frames).toBe(98); expect(f.data.every(Number.isFinite)).toBe(true); });
  test('wav header', async () => { const b = new Uint8Array(await toWav(new Float32Array(100), 44100).arrayBuffer()); expect(b.length).toBe(244); expect(String.fromCharCode(...b.slice(0, 4))).toBe('RIFF'); });
});

describe('turn taking', () => {
  const run = (probs: number[], o = {}) => {
    const e = new Endpointer(o); const ev: { type: string; n?: number }[] = [];
    for (const p of probs) { const r = e.push(new Float32Array(FRAME), p); if (r) ev.push(r.type === 'end' ? { type: 'end', n: r.audio.length / FRAME } : r); }
    return { ev, e };
  };
  const n = (c: number, p: number) => Array<number>(c).fill(p);
  test('a click does not open a turn', () => expect(run([...n(10, 0.05), 0.9, 0.9, ...n(30, 0.05)]).ev).toEqual([]));
  test('speech then silence makes one turn', () => expect(run([...n(20, 0), ...n(30, 0.95), ...n(30, 0)]).ev.map((x) => x.type)).toEqual(['start', 'end']));
  test('a short pause does not split a sentence', () => expect(run([...n(20, 0.95), ...n(10, 0.05), ...n(20, 0.95), ...n(30, 0)]).ev.map((x) => x.type)).toEqual(['start', 'end']));
  test('a very long turn is cut', () => expect(run(n(2000, 0.99), { maxMs: 10000 }).ev.filter((x) => x.type === 'end').length).toBeGreaterThan(4));
  test('releasing the button ends the turn', () => { const { e } = run(n(20, 0.95)); expect(e.flush()?.type).toBe('end'); expect(e.flush()).toBeNull(); });
});

describe('text for the voice', () => {
  const stream = (s: string, size = 3) => { const x = new Sentences(); const out: string[] = []; for (let i = 0; i < s.length; i += size) out.push(...x.push(s.slice(i, i + size))); return [...out, ...x.end()]; };
  test('splits sentences as they arrive', () => expect(stream('Hello there. Dr. Tan lives at 3.5 km. Really? Yes!')).toEqual(['Hello there.', 'Dr. Tan lives at 3.5 km.', 'Really?', 'Yes!']));
  test('splits Japanese', () => expect(stream('こんにちは。今日はいい天気です！散歩しましょう。', 2)).toEqual(['こんにちは。', '今日はいい天気です！', '散歩しましょう。']));
  test('removes markdown and emoji', () => expect(plain('**Hi** 😊 [link](http://x) `code`\n- one').replace(/\s+/g, ' ').trim()).toBe('Hi link code one'));
  test('prepare wraps with the language tag', () => expect(prepare('Hello 👋 world', 'en')).toBe('<en>Hello world.</en>'));
  test('chunks keep every word', () => { const t = 'One two three. '.repeat(80); const c = chunks(t, 'en'); expect(c.every((x) => x.length <= 260)).toBe(true); expect(c.join(' ').replace(/\s+/g, ' ')).toBe(t.trim()); });
  test('a sentence with no punctuation is still split', () => expect(chunks('word '.repeat(200), 'en').every((x) => x.length <= 260)).toBe(true));
  test.each([['こんにちは', 'ja'], ['How are you', 'en'], ['Où est la gare', 'fr'], ['¿Dónde está el baño?', 'es'], ['안녕하세요', 'ko'], ['Wo ist der Bahnhof', 'de'], ['你好吗', 'zh']])('guesses %s', (t, l) => expect(guessLanguage(t)).toBe(l));
});

describe('encyclopedia', () => {
  const s = new Search(data('wiki.bin').split('\n'));
  test.each([['Why is the sky blue?', 'Sky'], ['What is photosynthesis?', 'Photosynthesis'], ['Who was Albert Einstein?', 'Albert Einstein'], ['How do volcanoes erupt?', 'Volcano'], ['What is a black hole?', 'Black hole'],
    ['Who painted the Mona Lisa?', 'Mona Lisa'], ['What causes earthquakes?', 'Earthquake'], ['What is the boiling point of water?', 'Boiling point'], ['How do bees make honey?', 'Honey'], ['When did World War 2 end?', 'World War II']])('%s', (q, title) => {
    expect(s.find(q)[0].title.toLowerCase()).toContain(title.toLowerCase());
  });
  test('nothing for small talk', () => expect(s.find('how are you')).toEqual([]));
});

describe('hearing its name', () => {
  test.each([['Tada, what time is it?', 'what time is it?'], ['Hey Tada set a timer', 'set a timer'], ['Toa, what time is it?', 'what time is it?'], ['Ta tell me a joke.', 'tell me a joke.'], ['Ta-da!', ''], ['ねえ、ただ、今何時？', '今何時？']])('%s', (t, want) => expect(afterName(t)).toBe(want));
  test.each(['Today is a nice day', 'Tell me a joke', 'Take a note', 'To be or not to be', 'Total of five and six', 'The tada thing', 'ただいま', 'ただし明日は休みです', 'I think the meeting starts at nine.'])('not a call: %s', (t) => expect(afterName(t)).toBeNull());
});

describe('pronunciation', () => {
  test.each([['フランス', 'ɸɯɾansɯ'], ['パリ', 'paɾi'], ['は', 'wa'], ['キャット', 'kjatto'], ['ファミリー', 'ɸamiɾiː'], ['シャツ', 'ɕatsɯ'], ['ウィーン', 'wiːn'], ['漢字', null]])('%s', (k, want) => expect(kanaToIpa(k)).toBe(want));
});

describe('the mouth map', () => {
  /** A buzz shaped by two resonances, which is all a vowel is. */
  const vowel = (f1: number, f2: number, rate = 48000) => {
    let x = Float32Array.from({ length: 4096 }, (_, i) => (i % Math.round(rate / 120) === 0 ? 1 : 0));
    for (const [f, bw] of [[f1, 70], [f2, 90], [2900, 160]]) {
      const r = Math.exp((-Math.PI * bw) / rate); const b = 2 * r * Math.cos((2 * Math.PI * f) / rate); const c = -r * r;
      const y = new Float32Array(x.length);
      for (let i = 0; i < x.length; i++) y[i] = x[i] * (1 - b - c) + b * (y[i - 1] ?? 0) + c * (y[i - 2] ?? 0);
      x = y;
    }
    const top = Math.max(...x.map(Math.abs));
    return x.map((v) => (v / top) * 0.5);
  };
  test.each([['i', 300, 2250], ['ɑ', 720, 1100], ['ə', 500, 1450], ['u', 320, 850]])('finds %s', (_, f1, f2) => {
    const m = mouth(vowel(f1, f2), 48000)!;
    expect(Math.abs(m.f1 - f1)).toBeLessThan(90); expect(Math.abs(m.f2 - f2)).toBeLessThan(170);
  });
  test('silence has no vowel', () => expect(mouth(new Float32Array(2048), 48000)).toBeNull());
  test('stays on the chart', () => { for (const f1 of [100, 500, 2000]) for (const f2 of [300, 1500, 5000]) { const p = place(f1, f2); expect(p.x).toBeGreaterThanOrEqual(0); expect(p.x).toBeLessThanOrEqual(1); } });
});

test('every download in the app is one that the builder makes', async () => {
  const made = `${readFileSync('.github/workflows/desktop.yml', 'utf8')}`;
  const shown = /file: '([^']+)'/g;
  const names = [...readFileSync('web/src/app/install.ts', 'utf8').matchAll(shown)].map((m) => m[1]);
  expect(names).toHaveLength(5);
  const guide = readFileSync('README.md', 'utf8') + readFileSync('docs/README.ja.md', 'utf8') + readFileSync('docs/RELEASE.md', 'utf8');
  for (const n of names) {
    expect(made).toContain(n.startsWith('Tada-Mac-Intel') ? 'Tada-Mac-Intel-chip.dmg' : n);
    expect(guide.split(`releases/latest/download/${n}`).length, n).toBeGreaterThan(3);
  }
});
