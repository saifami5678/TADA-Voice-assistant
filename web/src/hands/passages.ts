/** Picks the parts of a long text that matter, so a small model can handle a whole article or document. */
const STOP = new Set('the a an and or but of to in on at by for with from as is are was were be been it its this that these those he she they his her their i you we my your our not no so if than then there here have has had do does did will would can could may might should about into over after before also more most other some any all what who when where why how which page article document file say says said tell me'.split(' '));
const jp = /[\u3040-\u30ff\u4e00-\u9fff]/;
/** Words for spaced languages, and pairs of characters for Japanese and Chinese. */
export function terms(s: string): string[] {
  const t = s.normalize('NFKC').toLowerCase();
  const out = (t.match(/[a-z0-9À-ɏ]+/g) ?? []).filter((w) => !STOP.has(w) && w.length > 1).map((w) => (w.length > 4 ? w.replace(/(ies|es|s|ing|ed)$/, '') : w));
  for (const run of t.match(/[\u30a0-\u30ff]{2,}|[\u4e00-\u9fff]{2,}/g) ?? []) for (let i = 0; i + 1 < run.length; i++) out.push(run.slice(i, i + 2));
  return out;
}
export const sentences = (text: string): string[] => text.split(/\n+/).flatMap((l) => l.split(/(?<=[。！？])|(?<=[.!?]["')\]]?)\s+(?=[\p{Lu}\d"'(])/u)).map((s) => s.trim()).filter((s) => s.length > 1);

/** The passages that speak to a question, in the order they appear. score 0 means none do. */
export function relevant(text: string, question: string, budget: number): { text: string; score: number } {
  const want = [...new Set(terms(question))];
  const all = sentences(text);
  const size = jp.test(text) ? 160 : 380;
  const groups: { i: number; text: string }[] = [];
  let cur = '';
  all.forEach((s) => { if (cur && cur.length + s.length > size) { groups.push({ i: groups.length, text: cur }); cur = ''; } cur += (cur ? (jp.test(s) ? '' : ' ') : '') + s; });
  if (cur) groups.push({ i: groups.length, text: cur });
  const sets = groups.map((g) => new Set(terms(g.text)));
  const weight = new Map(want.map((w) => { const n = sets.filter((s) => s.has(w)).length; return [w, n ? Math.log(1 + groups.length / n) : 0] as const; }));
  const ranked = groups.map((g, k) => ({ g, s: want.reduce((a, w) => a + (sets[k].has(w) ? weight.get(w)! : 0), 0) + (k === 0 ? 0.3 : 0) })).sort((a, b) => b.s - a.s);
  const keep: typeof ranked = [];
  let used = 0;
  for (const r of ranked) { if (r.s <= 0.3 && keep.length) break; if (used + r.g.text.length > budget) { if (!keep.length) keep.push({ ...r, g: { ...r.g, text: r.g.text.slice(0, budget) } }); break; } keep.push(r); used += r.g.text.length; }
  const found = want.filter((w) => weight.get(w)).length;
  return { text: keep.sort((a, b) => a.g.i - b.g.i).map((r) => r.g.text).join('\n'), score: want.length ? found / want.length : 0 };
}

/** The opening, then the sentences that share the most with the rest of the text. */
export function gist(text: string, budget: number): string {
  const all = sentences(text).filter((s) => s.length > (jp.test(s) ? 12 : 30));
  if (!all.length) return text.slice(0, budget);
  const count = new Map<string, number>();
  for (const s of all) for (const w of new Set(terms(s))) count.set(w, (count.get(w) ?? 0) + 1);
  const ranked = all.map((s, i) => { const ts = [...new Set(terms(s))]; return { s, i, v: ts.reduce((a, w) => a + Math.log(count.get(w)!), 0) / Math.sqrt(ts.length + 4) + (i < 2 ? 50 - i : i < 6 ? 0.8 : 0) }; }).sort((a, b) => b.v - a.v);
  const keep: typeof ranked = [];
  let used = 0;
  for (const r of ranked) { const s = r.s.slice(0, 420); if (used + s.length > budget) continue; keep.push({ ...r, s }); used += s.length; }
  return keep.sort((a, b) => a.i - b.i).map((r) => r.s).join(jp.test(text) ? '' : ' ');
}

/** Whole sentences that share the rarest words with the question, in the order they appear. Empty when none do. */
export function pick(all: string[], question: string, most: number): string[] {
  const sets = all.map((s) => new Set(terms(s)));
  const want = [...new Set(terms(question))].map((w) => ({ w, n: sets.filter((s) => s.has(w)).length })).filter((x) => x.n);
  return all.map((s, i) => ({ s, i, v: want.reduce((a, x) => a + (sets[i].has(x.w) ? Math.log(1 + all.length / x.n) : 0), 0) }))
    .filter((x) => x.v > 0.9).sort((a, b) => b.v - a.v || a.i - b.i).slice(0, most).sort((a, b) => a.i - b.i).map((x) => x.s);
}
/** The opening of an encyclopedia article, and the sentence that fits the question best when the opening does not hold it. */
export function lead(text: string, question: string): string {
  const all = sentences(text);
  return [...new Set([...all.slice(0, 2), ...pick(all, question, 1)])].join(' ').replace(/\s+/g, ' ').trim();
}
