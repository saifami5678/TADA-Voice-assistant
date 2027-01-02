/** Kana to IPA, for the names and loanwords a dictionary does not list. */
const ROW: Record<string, string> = { '': 'アイウエオ', k: 'カキクケコ', s: 'サシスセソ', t: 'タチツテト', n: 'ナニヌネノ', h: 'ハヒフヘホ', m: 'マミムメモ', j: 'ヤ ユ ヨ', ɾ: 'ラリルレロ', w: 'ワ   ヲ', g: 'ガギグゲゴ', z: 'ザジズゼゾ', d: 'ダヂヅデド', b: 'バビブベボ', p: 'パピプペポ' };
const V = ['a', 'i', 'ɯ', 'e', 'o'];
const MAP: Record<string, string> = { ン: 'n', ー: 'ː', シ: 'ɕi', チ: 'tɕi', ツ: 'tsɯ', ヒ: 'çi', フ: 'ɸɯ', ジ: 'dʑi', ヂ: 'dʑi', ヅ: 'zɯ', ヲ: 'o', ヴ: 'bɯ', ァ: 'a', ィ: 'i', ゥ: 'ɯ', ェ: 'e', ォ: 'o', ャ: 'ja', ュ: 'jɯ', ョ: 'jo' };
for (const [c, row] of Object.entries(ROW)) [...row].forEach((k, i) => { if (k !== ' ') MAP[k] ??= c + V[i]; });
const PARTICLE: Record<string, string> = { は: 'wa', へ: 'e', を: 'o' };

export function kanaToIpa(word: string): string | null {
  if (PARTICLE[word]) return PARTICLE[word];
  const k = [...word].map((c) => (c >= 'ぁ' && c <= 'ゖ' ? String.fromCharCode(c.charCodeAt(0) + 0x60) : c));
  let out = '';
  for (let i = 0; i < k.length; i++) {
    const c = k[i];
    if (c === 'ッ') { const next = MAP[k[i + 1]]; if (next) out += next[0]; continue; }
    const s = MAP[c];
    if (!s) return null;
    // キャ is one beat, and so is ファ: the small kana replaces the vowel before it.
    if (/[ャュョ]/.test(c) && /i$/.test(out)) out = out.slice(0, -1) + (/[ɕʑç]i$/.test(out) ? s.slice(1) : s);
    else if (/[ァィゥェォ]/.test(c) && /[iɯo]$/.test(out)) out = out.slice(0, -1) + (out.length === 1 ? 'w' : '') + s;
    else out += s;
  }
  return out;
}
