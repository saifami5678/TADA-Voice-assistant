/** Everything that turns written text into text that can be read aloud. */

export const SPOKEN = ['en', 'ja', 'ko', 'ar', 'bg', 'cs', 'da', 'de', 'el', 'es', 'et', 'fi', 'fr', 'hi', 'hr', 'hu',
  'id', 'it', 'lt', 'lv', 'nl', 'pl', 'pt', 'ro', 'ru', 'sk', 'sl', 'sv', 'tr', 'uk', 'vi'] as const;
export const canSpeak = (lang: string) => (SPOKEN as readonly string[]).includes(lang);

const SWAP: [RegExp, string][] = [
  [/[–‑—]/g, '-'], [/[_[\]|/#→←]/g, ' '], [/[“”]/g, '"'], [/[‘’´`]/g, "'"], [/[♥☆♡©\\]/g, ''],
  [/@/g, ' at '], [/\be\.g\.,?/g, 'for example,'], [/\bi\.e\.,?/g, 'that is,'],
  [/ ([,.!?;:'])/g, '$1'], [/"{2,}/g, '"'], [/'{2,}/g, "'"],
];

/** The exact input format the voice model was trained on. */
export function prepare(text: string, lang: string): string {
  let t = text.normalize('NFKD').replace(/\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}]/gu, '');
  for (const [a, b] of SWAP) t = t.replace(a, b);
  t = t.replace(/\s+/g, ' ').trim();
  if (!/[.!?;:,'")\]}…。」』】〉》›»]$/.test(t)) t += '.';
  return `<${lang}>${t}</${lang}>`;
}

/** Strips formatting a language model might add, which would sound silly aloud. */
export function plain(text: string): string {
  return text
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/!?\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>|[-*•]|\d+[.)])\s+/gm, '')
    .replace(/(\*\*|__|\*|~~|`)/g, '')
    .replace(/\p{Extended_Pictographic}|\u{FE0F}|\u{200D}/gu, '')
    .replace(/[ \t]+/g, ' ');
}

const ABBREV = /\b(Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e|No|Inc|Ltd|Co|a\.m|p\.m|U\.S|U\.K|[A-Z])\.$/;

/**
 * Hands out whole sentences as text streams in, so the voice can start on the
 * first one while the rest is still being written.
 */
export class Sentences {
  private buf = '';
  private first = true;
  push(text: string): string[] {
    this.buf += text;
    const out: string[] = [];
    for (;;) {
      const cut = this.next();
      if (cut < 0) return out;
      const s = this.buf.slice(0, cut).trim();
      this.buf = this.buf.slice(cut);
      if (/[\p{L}\p{N}]/u.test(s)) { out.push(s); this.first = false; }
    }
  }
  end(): string[] {
    const s = this.buf.trim();
    this.buf = '';
    return /[\p{L}\p{N}]/u.test(s) ? [s] : [];
  }
  private next(): number {
    const re = /[。！？]+[」』）]?|\n+|[.!?…]+["')\]]*(?=\s)|[,;:、]\s?/g;
    for (let m = re.exec(this.buf); m; m = re.exec(this.buf)) {
      const end = m.index + m[0].length;
      const head = this.buf.slice(0, end);
      if (/^[,;:、]/.test(m[0])) {
        // A long opening clause may go early: it is what makes the reply feel quick.
        const enough = /[\u3040-\u9fff]/.test(head) ? 14 : 34;
        if ((this.first && head.length >= enough) || head.length >= (enough < 20 ? 60 : 170)) return end;
        continue;
      }
      if (m[0][0] === '.' && ABBREV.test(head.trimEnd())) continue;
      if (head.trim().length < 2) continue;
      return end;
    }
    return -1;
  }
}

/** Splits long text into pieces the voice reads well, keeping whole sentences together. */
export function chunks(text: string, lang: string, limit?: number): string[] {
  const max = limit ?? /^(ja|ko|zh|yue)$/.test(lang) ? 110 : 260;
  const out: string[] = [];
  for (const para of text.split(/\n+/)) {
    let cur = '';
    const parts = para.trim().split(/(?<=[。！？])|(?<=[.!?…]["')\]]*)\s+/).filter(Boolean);
    for (const p of parts) {
      const pieces = p.length <= max ? [p] : hardSplit(p, max);
      for (const s of pieces) {
        if (cur && (cur.length + s.length + 1 > max)) { out.push(cur); cur = ''; }
        cur += (cur && !/[。！？、]$/.test(cur) ? ' ' : '') + s;
      }
    }
    if (cur) out.push(cur);
  }
  return out.filter((s) => /[\p{L}\p{N}]/u.test(s));
}

function hardSplit(s: string, max: number): string[] {
  const out: string[] = [];
  let rest = s;
  while (rest.length > max) {
    const head = rest.slice(0, max);
    const at = Math.max(head.lastIndexOf(', '), head.lastIndexOf('、'), head.lastIndexOf('; '));
    const cut = at > max * 0.4 ? at + 1 : head.lastIndexOf(' ') > max * 0.4 ? head.lastIndexOf(' ') : max;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/** Best guess at the language of typed text. Speech brings its own answer. */
export function guessLanguage(text: string, fallback = 'en'): string {
  if (/[\u3040-\u30ff]/.test(text)) return 'ja';
  if (/[\uac00-\ud7af]/.test(text)) return 'ko';
  if (/[\u4e00-\u9fff]/.test(text)) return fallback === 'ja' ? 'ja' : 'zh';
  if (/[\u0600-\u06ff]/.test(text)) return 'ar';
  if (/[\u0900-\u097f]/.test(text)) return 'hi';
  if (/[\u0370-\u03ff]/.test(text)) return 'el';
  if (/[іїєґ]/i.test(text)) return 'uk';
  if (/[\u0400-\u04ff]/.test(text)) return 'ru';
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  const hit = (list: string) => words.filter((w) => list.split(' ').includes(w)).length;
  const scores: [string, number][] = [
    ['en', hit('the is are what how who when where why do does can you i to of and a in it my me please tell for')],
    ['es', hit('el la los las qué cómo es son dónde cuándo por para una un y de que está quién hola')],
    ['fr', hit('le la les est sont quoi comment où quand pourquoi je vous une un et de que qui bonjour des')],
    ['de', hit('der die das ist sind was wie wer wann wo warum ich du ein eine und zu nicht hallo bitte')],
    ['it', hit('il lo gli è sono che come dove quando perché una un e di chi ciao per')],
    ['pt', hit('o os as é são que como onde quando por uma um e de quem olá não você')],
    ['id', hit('apa bagaimana siapa kapan di mana yang dan adalah saya kamu untuk dengan halo itu ini')],
  ];
  const best = scores.reduce((a, b) => (b[1] > a[1] ? b : a));
  return best[1] > 0 ? best[0] : canSpeak(fallback) ? fallback : 'en';
}
