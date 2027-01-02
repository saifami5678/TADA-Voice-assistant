import { Search } from './search';

export interface Country {
  n: string; capital?: string; population?: string; year?: string; area?: string; languages?: string; religions?: string;
  government?: string; location?: string; climate?: string; highest?: string; industries?: string; currency?: string;
}
export type Ask =
  | { type: 'search'; query: string }
  | { type: 'countries' }
  | { type: 'define'; word: string }
  | { type: 'ipa'; lang: 'en' | 'ja'; words: string[] }
  | { type: 'bridge'; text: string }
  | { type: 'noteJa'; text: string }
  | { type: 'translate'; word: string; to: 'ja' | 'en' }
  | { type: 'warm' };

const base = new URL('data/', self.name);
async function text(file: string): Promise<string> {
  const res = await fetch(new URL(file, base));
  if (!res.ok || !res.body) throw new Error(`${file} is missing`);
  return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).text();
}
const once = <T>(make: () => Promise<T>) => {
  let p: Promise<T> | undefined;
  return () => (p ??= make().catch((e) => { p = undefined; throw e; }));
};
const table = (file: string) => once(async () => {
  const m = new Map<string, string>();
  for (const line of (await text(file)).split('\n')) {
    const tab = line.indexOf('\t');
    if (!m.has(line.slice(0, tab))) m.set(line.slice(0, tab), line.slice(tab + 1));
  }
  return m;
});
const wiki = once(async () => new Search((await text('wiki.bin')).split('\n')));
const countries = once(async () => JSON.parse(await text('countries.bin')) as Country[]);
const dictionary = table('words.bin');
const notesJa = table('notes-ja.bin');
const jaEn = table('ja-en.bin');
const enJa = table('en-ja.bin');
// Question words and endings that are dictionary entries too, but say nothing about the topic.
const FILLER = /^(について|教え.*|くださ.*|下さい|なぜ|何故|どう.*|なに|なん.*|何.*|だれ|誰.*|いつ|どこ|どんな|どれ|とは|こと|もの|ため|です.*|ます.*|ある|いる|する|した|して|なる|あなた|わたし|私|僕|知っ.*|知る|説明.*|意味|理由|仕組み|簡単.*|詳し.*|ください|ねえ|という|って|から|ので|けど|でも|とき|今|人|の|に|は|を|が)$/;

/** 空はなぜ青いの -> "sky blue": finds the longest known words and returns their English. */
async function bridge(text: string): Promise<string> {
  const d = await jaEn();
  const out: string[] = [];
  for (let at = 0; at < text.length;) {
    let len = Math.min(12, text.length - at);
    for (; len > 0; len--) {
      const w = text.slice(at, at + len);
      if (!d.has(w) || (/^[\u3040-\u309f]+$/.test(w) && len < 4)) continue;
      if (!FILLER.test(w)) {
        const [, a = '', , b = ''] = d.get(w)!.split('\t');
        for (const g of [a, b]) if (g) out.push(g.split('; ')[0].replace(/^(to|a|an|the) /, ''));
      }
      break;
    }
    at += Math.max(1, len);
  }
  return [...new Set(out)].slice(0, 6).join(' ');
}
const ipa = { en: table('ipa-en.bin'), ja: table('ipa-ja.bin') };

async function answer(q: Ask): Promise<unknown> {
  switch (q.type) {
    case 'search': return (await wiki()).find(q.query);
    case 'countries': return countries();
    case 'define': {
      const d = await dictionary();
      const w = q.word.toLowerCase();
      const forms = [w, w.replace(/ies$/, 'y'), w.replace(/es$/, ''), w.replace(/s$/, ''), w.replace(/ing$/, ''), w.replace(/ing$/, 'e'), w.replace(/ed$/, ''), w.replace(/d$/, '')];
      for (const f of forms) if (d.has(f)) return { word: f, entry: d.get(f) };
      return null;
    }
    case 'bridge': return bridge(q.text);
    case 'noteJa': {
      // Keys look like 空&青|青空: any one of the choices, with all of its parts. The most specific wins.
      let best: { title: string; text: string } | null = null;
      let size = 0;
      const t = q.text.normalize('NFKC');
      for (const [keys, text] of await notesJa()) for (const k of keys.split('|')) {
        const need = k.split('&');
        const n = need.join('').length + need.length;
        if (n > size && need.every((x) => t.includes(x))) { best = { title: need[0], text }; size = n; }
      }
      return best;
    }
    case 'translate': {
      const d = await (q.to === 'ja' ? enJa : jaEn)();
      const hit = d.get(q.to === 'ja' ? q.word.toLowerCase().replace(/^(to|a|an|the) /, '') : q.word);
      if (!hit) return null;
      const [first, second = ''] = hit.split('\t');
      return { first, second };
    }
    case 'warm': await wiki(); return null;
    case 'ipa': {
      const d = await ipa[q.lang]();
      return q.words.map((w) => d.get(w) ?? d.get(w.toLowerCase()) ?? null);
    }
  }
}

self.onmessage = async ({ data }: MessageEvent<{ id: number; q: Ask }>) => {
  try { self.postMessage({ id: data.id, a: await answer(data.q) }); }
  catch (e) { self.postMessage({ id: data.id, error: String((e as Error).message ?? e) }); }
};
