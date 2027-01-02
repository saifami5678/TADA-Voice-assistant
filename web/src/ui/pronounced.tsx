import { useEffect, useState } from 'preact/hooks';
import { tada } from '../app/tada';
import { kanaToIpa } from '../lib/kana';

type Token = { text: string; word: boolean };
function split(text: string, lang: string): Token[] {
  if (lang === 'ja' && 'Segmenter' in Intl) {
    return [...new Intl.Segmenter('ja', { granularity: 'word' }).segment(text)].map((s) => ({ text: s.segment, word: !!s.isWordLike }));
  }
  return (text.match(/[\p{L}'’]+|[^\p{L}'’]+/gu) ?? []).map((s) => ({ text: s, word: /\p{L}/u.test(s) }));
}

/** Text with its pronunciation above each word, like furigana, and the part being spoken marked. */
export function Pronounced({ text, lang, show, now }: { text: string; lang: string; show: boolean; now: string | null }) {
  const [ipa, setIpa] = useState<Map<string, string>>(new Map());
  const known = lang === 'en' || lang === 'ja';
  useEffect(() => {
    if (!show || !known || !text) return;
    let live = true;
    const need = [...new Set(split(text, lang).filter((x) => x.word).map((x) => x.text.replace(/’/g, "'")))].filter((w) => !ipa.has(w));
    if (need.length) void tada.knowledge.ipa(lang as 'en' | 'ja', need).then((found) => {
      if (live) setIpa((m) => new Map([...m, ...need.map((w, i) => [w, (lang === 'ja' && w.length < 2 ? kanaToIpa(w) : null) ?? found[i] ?? (lang === 'ja' ? kanaToIpa(w) : null) ?? ''] as const)]));
    }).catch(() => {});
    return () => { live = false; };
  }, [text, lang, show]);

  const from = now ? text.indexOf(now) : -1;
  const to = from + (now?.length ?? 0);
  let at = 0;
  return <>{split(text, lang).map((tok, i) => {
    const inside = from >= 0 && at >= from && at < to;
    at += tok.text.length;
    const p = show && known && tok.word ? ipa.get(tok.text.replace(/’/g, "'")) : undefined;
    const cls = inside ? 'now' : undefined;
    return p ? <ruby key={i} class={cls}>{tok.text}<rt aria-hidden="true">{p}</rt></ruby> : <span key={i} class={cls}>{tok.text}</span>;
  })}</>;
}
