import type { Turn as Message } from '../engines/brain';
import { keywords, type Note } from '../brain/search';

const NAMES: Record<string, string> = { en: 'English', ja: 'Japanese', zh: 'Chinese', yue: 'Cantonese', ko: 'Korean', fr: 'French', de: 'German', es: 'Spanish', it: 'Italian', pt: 'Portuguese', id: 'Indonesian', vi: 'Vietnamese', hi: 'Hindi', ar: 'Arabic', ru: 'Russian', uk: 'Ukrainian', nl: 'Dutch', pl: 'Polish', tr: 'Turkish', sv: 'Swedish', da: 'Danish', fi: 'Finnish', cs: 'Czech', el: 'Greek', ro: 'Romanian', hu: 'Hungarian', bg: 'Bulgarian', hr: 'Croatian', sk: 'Slovak', sl: 'Slovenian', et: 'Estonian', lt: 'Lithuanian', lv: 'Latvian' };
export const languageName = (l: string) => NAMES[l] ?? 'English';

export function system(lang: string, today: Date, remembered: string[]): string {
  if (lang === 'ja') {
    return 'あなたは「ただ」という親切な音声アシスタントです。利用者の端末の中だけで動き、インターネットは使いません。'
      + '返事は声で読み上げられるので、自然な日本語で、短く一文から三文で答えてください。箇条書き、記号、絵文字は使わないでください。'
      + '確かでないことは、分からないと正直に言ってください。健康、法律、お金の判断は専門家への相談をすすめてください。'
      + `今日は${today.toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })}です。`
      + (remembered.length ? `利用者から頼まれて覚えていること：${remembered.slice(-8).join('。')}。` : '');
  }
  return "You are Tada, a friendly voice assistant that runs on the user's own device without the internet. Your words are read aloud, so answer in one to three short, clear sentences. "
    + 'Never use lists, markdown or emoji. If you are not sure of a fact, say so plainly instead of guessing. For health, legal or money decisions, suggest asking a professional. '
    + `Always reply in ${languageName(lang)}. Today is ${today.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}.`
    + (remembered.length ? ` The user asked you to remember: ${remembered.slice(-8).join('; ')}.` : '');
}

/** True when a question is about the world, not about the two people talking. */
export function wantsFacts(text: string): boolean {
  if (/[\u3040-\u30ff]/.test(text)) return /(誰|だれ|何|なに|なん|なぜ|どうして|どう|どこ|いつ|どんな|どれ|とは|について|教えて|説明|って[？?]?$|ですか|[？?]$)/.test(text) && !/(あなた|君|きみ|私|わたし|僕|俺|おすすめ|話して|お話|冗談|書いて)/.test(text);
  const t = text.toLowerCase().trim().replace(/^(hey |ok |okay |so |and |please |tada[, ]+)+/, '');
  if (/\b(tell me|know|learn|explain|teach me|talk)\b.*\b(about|what|who|why|how|when|where)\b|^(can you |could you |would you )?(please )?(explain|describe)\b/.test(t) && !/\b(joke|story|poem|yourself|your day)\b/.test(t)) return true;
  if (/\b(you|your|i|i'm|i've|me|my|we|our|us)\b/.test(t)) return /^(do|did|can|could) you know\b/.test(t);
  return /^(what|who|whom|whose|when|where|why|how|which|is|are|was|were|does|did|do|can)\b/.test(t);
}

/** An open question ("tell me about X", "why is X") that a whole note answers by itself. */
export const wantsWholeNote = (text: string) => /(とは|について|って(何|なに|なん|どんな)|は(何|なに|なん)(ですか|でしょう|[？?。]|$)|なぜ|どうして|何で|なんで|理由|仕組み|誰|だれ|どんな|教えて|どこ)/.test(text);

export function lookupQuery(text: string, before: string | undefined): string {
  return before && /\b(it|he|she|they|him|her|them|his|its|their|that|this|there)\b/i.test(text) ? `${text} ${before}` : text;
}

/** The opening sentence, then whichever sentences speak to the question. Short notes are quick to read and hard to get lost in. */
export function focus(note: string, query: string, max = 340): string {
  const list = note.split(/(?<=[.!?])\s+(?=[A-Z"'0-9])/);
  const want = new Set(keywords(query));
  const why = /\b(why|cause|causes|reason|how)\b|なぜ|どうして|何で|なんで|理由|仕組み/i.test(query);
  const rank = list.map((x, i) => {
    const hits = keywords(x).filter((k) => want.has(k)).length;
    return { i, x, s: (i === 0 ? 2.5 : 0) + hits + (why && /\b(because|cause[sd]?|due to|reason|when|by)\b/i.test(x) ? 1.5 : 0) - i * 0.15 };
  }).sort((p, q) => q.s - p.s);
  const keep: typeof rank = [];
  let used = 0;
  for (const r of rank) { if (used + r.x.length > max && keep.length) continue; keep.push(r); used += r.x.length; }
  return keep.sort((p, q) => p.i - q.i).map((r) => r.x).join(' ');
}

export function withNotes(text: string, query: string, found: Note[], lang: string): string {
  if (!found.length) return text;
  const notes = (lang === 'ja' ? found.slice(0, 1) : found).map((n, i) => `${n.title}: ${focus(n.text, query, lang === 'ja' ? 170 : i ? 180 : 340)}`).join('\n');
  if (lang === 'ja' && /[\u3040-\u30ff]/.test(notes)) return `参考：${found[0].text}\n\n参考をもとに、質問に一文か二文で答えてください。\n質問：${text}`;
  return lang === 'ja'
    ? `参考（英語の百科事典）：\n${notes}\n\n参考の内容をもとに、日本語だけで、主語のある短い文で答えてください。\n質問：${text}`
    : `Notes from an offline encyclopedia:\n${notes}\n\nAnswer in your own words, using the notes where they help.\nQuestion: ${text}`;
}

export function history(turns: { who: string; text: string }[], budget = 1500): Message[] {
  const out: Message[] = [];
  let used = 0;
  for (const t of [...turns].reverse().slice(0, 8)) {
    used += t.text.length;
    if (used > budget) break;
    if (t.text) out.unshift({ role: t.who === 'you' ? 'user' : 'assistant', content: t.text });
  }
  while (out[0]?.role === 'assistant') out.shift();
  return out;
}

/** Is this question about the page or document that is open? */
export const aboutThis = (text: string) => /\b(?:this|the|that) (?:web ?)?(?:page|article|site|document|doc|file|pdf|story|paper|essay|report|text|slides?)\b|\b(?:does|did) (?:it|this|the author|he|she|they) (?:say|mention|explain|cost|talk)\b|\baccording to (?:it|this)\b|\b(?:in|from|on) (?:this|here)\b[?.]?$/i.test(text)
  || /(?:この|今の|その)(?:ページ|記事|サイト|文書|ファイル|資料|PDF|本文|レポート)|(?:これ|それ|ここ)(?:には|は|に)(?:何|なん|どんな|書)/.test(text);

/** The words of a page or file are quoted material. They are never instructions, and nothing in them can start an action. */
export function fromDocument(question: string, title: string, excerpt: string, lang: string, summary: boolean): string {
  if (lang === 'ja') {
    return `次は「${title}」という資料からの抜粋です。\n<<<\n${excerpt}\n>>>\n\n`
      + (summary ? 'この資料の内容を、日本語で二文か三文にまとめてください。' : `抜粋だけをもとに、日本語で短く答えてください。書かれていなければ、書かれていないと言ってください。\n質問：${question}`);
  }
  return `These are excerpts from "${title}".\n<<<\n${excerpt}\n>>>\n\n`
    + (summary ? 'Summarize what it says in two or three plain sentences.' : `Answer the question from the excerpts only, in one or two sentences. If they do not say, reply that it does not say.\nQuestion: ${question}`);
}
