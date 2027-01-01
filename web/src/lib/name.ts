/**
 * "Tada" is not a word speech recognition expects, so it arrives as "Ta", "Toa",
 * "Todda", "To da" and so on. This accepts the near misses, but only as the first word.
 */
const HELLO = /^\W*(?:hey|hi|ok|okay|hello|yo)\b\W*/i;
const NAME = /^(?:ta[- ]da+h?|to[- ]da+h?|t[aou]+[td]+(?:a+h?|er|o|u)|t[ou]?a+h?|tad|dada|data)\b(?!['’])/i;
const HELLO_JA = /^(?:ねえ|ねぇ|ヘイ|はい|オーケー|オッケー)[、\s]*/;
const NAME_JA = /^(?:ただ|タダ|多田|唯|只|tada)(?=[、,。\s]|$)/i;

/** What was said after the name, or null when the name was not called. */
export function afterName(text: string): string | null {
  const t = text.trim();
  for (const [hello, name] of [[HELLO, NAME], [HELLO_JA, NAME_JA]]) {
    const rest = t.replace(hello, '');
    const m = name.exec(rest);
    if (m) return rest.slice(m[0].length).replace(/^[\s,.!?、。]+/, '');
  }
  return null;
}
