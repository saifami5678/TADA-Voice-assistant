/** Exact arithmetic from spoken or typed words. Returns null when the text is not a sum. */

const SMALL: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30,
  forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const BIG: Record<string, number> = { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9 };
const KANJI: Record<string, number> = { 〇: 0, 零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

/** "twenty-five thousand and two" -> "25002", leaving every other word alone. */
export function digits(text: string): string {
  const out: string[] = [];
  let total = 0;
  let cur = 0;
  let open = false;
  const close = () => { if (open) out.push(String(total + cur)); total = 0; cur = 0; open = false; };
  const toks = text.replace(/(\p{L})-(\p{L})/gu, (m, a, b) => (/[a-z]/i.test(a + b) ? `${a} ${b}` : m)).split(/\s+/);
  toks.forEach((raw, i) => {
    const m = /^(.*?)([.,?!]*)$/.exec(raw)!;
    const w = m[1].toLowerCase();
    if (w in SMALL) {
      if (open && cur % 100 !== 0 && !(cur % 10 === 0 && SMALL[w] < 10 && SMALL[w] > 0)) close();
      cur += SMALL[w]; open = true;
    } else if (w in BIG && (open || /^(a|an)$/i.test(out.at(-1) ?? ''))) {
      if (!open) { out.pop(); cur = 1; open = true; }
      if (w === 'hundred') cur *= 100; else { total += (cur || 1) * BIG[w]; cur = 0; }
    } else if (w in BIG && /^[\d.,]+$/.test(out.at(-1) ?? '')) {
      out.push(String(Number(out.pop()!.replace(/,/g, '')) * BIG[w]));
    } else if (w === 'and' && open && cur % 100 === 0 && (toks[i + 1] ?? '').toLowerCase().replace(/\W/g, '') in SMALL) {
      return;
    } else { close(); out.push(raw); return; }
    if (m[2]) { close(); out[out.length - 1] += m[2]; }
  });
  close();
  return out.join(' ');
}

/** 二百五十三 -> 253, 3万 -> 30000. */
export function kanjiDigits(text: string): string {
  const unit: Record<string, number> = { 十: 10, 百: 100, 千: 1000 };
  let t = text.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  t = t.replace(/[一二三四五六七八九十百千]+(?:万[一二三四五六七八九十百千]*)?/g, (s) => {
    const part = (p: string) => {
      let sum = 0; let n = 0; let seen = false;
      for (const c of p) {
        if (c in KANJI) { n = n * (seen && !(p.match(/[十百千]/)) ? 10 : 0) + KANJI[c]; seen = true; }
        else { sum += (n || 1) * unit[c]; n = 0; }
      }
      return sum + n;
    };
    const [a, b] = s.split('万');
    return String(b === undefined ? part(a) : part(a) * 10000 + (b ? part(b) : 0));
  });
  return t.replace(/(\d+(?:\.\d+)?)(万|億)/g, (_, n, u) => String(Number(n) * (u === '万' ? 1e4 : 1e8)));
}

const EN: [RegExp, string][] = [
  [/(\d(?:[\d.]*\d)?)\s*(?:%|percent|per cent)\s+of\s+/g, '($1/100)*'],
  [/(\d(?:[\d.]*\d)?)\s*(?:%|percent|per cent)\s+(?:tip|gst|tax)\s+on\s+/g, '($1/100)*'],
  [/(?:the\s+)?square root of/g, 'sqrt'], [/(?:the\s+)?cube root of/g, 'cbrt'],
  [/to the power of|raised to(?: the)?/g, '^'], [/\bsquared\b/g, '^2'], [/\bcubed\b/g, '^3'],
  [/multiplied by|\btimes\b|×|✕/g, '*'], [/divided by|\bover\b|÷/g, '/'], [/\bplus\b|\badd(?:ed to)?\b/g, '+'],
  [/\bminus\b|−|–|\bsubtract\b|\btake away\b|\bless\b/g, '-'], [/([\d)])\s*x\s*(?=[\d(])/g, '$1*'],
  [/\bpoint\s+(\d)/g, '.$1'], [/\bpi\b|π/g, 'pi'], [/\bsquare\b(?=\s*\d)/g, 'sq'],
];
const JA: [RegExp, string][] = [
  [/(\d(?:[\d.]*\d)?)\s*の\s*(\d(?:[\d.]*\d)?)\s*(?:%|％|パーセント)/g, '$1*($2/100)'], [/(\d(?:[\d.]*\d)?)\s*の\s*(\d(?:[\d.]*\d)?)\s*乗/g, '$1^$2'],
  [/(\d(?:[\d.]*\d)?)\s*の\s*(?:平方根|ルート)|ルート\s*(\d(?:[\d.]*\d)?)/g, 'sqrt($1$2)'],
  [/(\d(?:[\d.]*\d)?)\s*の\s*(\d(?:[\d.]*\d)?)\s*倍/g, '$1*$2'],
  [/かける|掛ける|×/g, '*'], [/わる|割る|÷/g, '/'], [/たす|足す|プラス|＋/g, '+'], [/ひく|引く|マイナス|－/g, '-'],
];

export function solve(text: string): { value: number; expression: string } | null {
  const ja = /[\u3040-\u9fff]/.test(text);
  let t = ja ? kanjiDigits(text) : digits(text.toLowerCase());
  t = t.replace(/(\d),(?=\d{3}\b)/g, '$1');
  if (ja) {
    for (const [a, b] of JA) t = t.replace(a, b);
    t = t.replace(/(は|って|を)?(いくつ|いくら|何|なに|なん)?(ですか|でしょう|になりますか|になる|計算して(ください)?|教えて(ください)?)?[？?。\s]*$/, '').replace(/^(計算して|えっと|ねえ)[、,\s]*/, '');
  } else {
    for (const [a, b] of EN) t = t.replace(a, b);
    t = t.replace(/^(hey |ok |okay |so |and |please |can you |could you |tell me |do you know )*(what's|whats|what is|what are|how much is|how much are|calculate|compute|work out|solve|evaluate)?\s*/, '')
      .replace(/(\s*(equal(s)?( to)?|=|please|for me))*[\s?.!=]*$/, '');
  }
  if (!/\d/.test(t) || !/[-+*/^]|sqrt|cbrt|sq/.test(t) || !/^(?:[\d\s.+\-*/^()%]|sqrt|cbrt|sq|pi)+$/.test(t)) return null;
  // Dates and phone numbers look like subtraction. They are not.
  if (/^\s*\d{2,4}\s*[-/]\s*\d{1,4}\s*[-/]\s*\d{1,4}\s*$/.test(t) && !/[×÷]|minus|divided/i.test(text)) return null;
  const value = evaluate(t);
  return value === null || !Number.isFinite(value) ? null : { value, expression: t.replace(/\s+/g, '') };
}

/** A small recursive-descent parser. Nothing here ever runs text as code. */
export function evaluate(src: string): number | null {
  const toks = src.match(/\d+(?:\.\d+)?|\.\d+|sqrt|cbrt|sq|pi|[-+*/^()%]/g) ?? [];
  if (toks.join('') !== src.replace(/\s+/g, '')) return null;
  let i = 0;
  const fail = () => { throw new Error('syntax'); };
  const sum = (): number => {
    let v = product();
    while (toks[i] === '+' || toks[i] === '-') v = toks[i++] === '+' ? v + product() : v - product();
    return v;
  };
  const product = (): number => {
    let v = unary();
    while (toks[i] === '*' || toks[i] === '/') v = toks[i++] === '*' ? v * unary() : v / unary();
    return v;
  };
  const unary = (): number => {
    if (toks[i] === '-') { i++; return -unary(); }
    if (toks[i] === 'sqrt') { i++; return Math.sqrt(unary()); }
    if (toks[i] === 'cbrt') { i++; return Math.cbrt(unary()); }
    if (toks[i] === 'sq') { i++; return unary() ** 2; }
    return power();
  };
  const power = (): number => {
    const v = atom();
    if (toks[i] === '^') { i++; return v ** unary(); }
    return v;
  };
  const atom = (): number => {
    const t = toks[i++];
    let v: number;
    if (t === '(') { v = sum(); if (toks[i++] !== ')') fail(); }
    else if (t === 'pi') v = Math.PI;
    else if (t !== undefined && /^[\d.]/.test(t)) v = Number(t);
    else return fail() as never;
    while (toks[i] === '%') { i++; v /= 100; }
    return v;
  };
  try {
    const v = sum();
    return i === toks.length ? v : null;
  } catch { return null; }
}

export function pretty(v: number, lang = 'en'): string {
  const r = Math.abs(v) >= 1e15 || (v !== 0 && Math.abs(v) < 1e-6) ? v.toPrecision(6) : String(Number(v.toPrecision(12)));
  const n = Number(r);
  return Number.isInteger(n) ? n.toLocaleString(lang) : n.toLocaleString(lang, { maximumFractionDigits: Math.abs(n) < 1 ? 6 : 4 });
}

/** True when pretty() had to round, so the answer should say "about". */
export const rounded = (v: number) => Math.abs(Number(pretty(v).replace(/,/g, '')) - v) > Math.abs(v) * 1e-11;
