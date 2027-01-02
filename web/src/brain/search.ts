/** A small full-text search (BM25) over encyclopedia introductions. */
export interface Note { title: string; text: string; score: number; own?: boolean }

const STOP = new Set(('a an the is are was were be been being am do does did done can could will would shall should may might must have has had '
  + 'i you he she it we they me him her us them my your his its our their this that these those who whom whose what which when where why how '
  + 'of in on at to from by for with about into over after before between out up down off and or but if then than as so not no yes '
  + 'tell explain describe give show say know please tada hey hi hello ok okay something anything someone thing things some any many much more most very '
  + 'just also there here now get got make made let want need like long many kind mean means called work works happen happens use used question '
  + 'whats hows whos wheres short quick simple briefly fact facts').split(' '));

/** Light stemming: enough to match "volcanoes" with "volcano" and "scattering" with "scatter". */
export function stem(w: string): string {
  if (w.length > 4) {
    if (w.endsWith('ies')) return w.slice(0, -3) + 'y';
    if (/(s|x|z|ch|sh|o)es$/.test(w)) return w.slice(0, -2);
    if (/[^su]s$/.test(w)) w = w.slice(0, -1);
    if (w.length > 6 && w.endsWith('ing')) return w.slice(0, -3);
    if (w.length > 5 && w.endsWith('ed')) return w.slice(0, -2);
  } else if (w.length === 4 && /[^su]s$/.test(w)) return w.slice(0, -1);
  return w;
}
/** People ask how far; encyclopedias write about distance. */
const ALSO: Record<string, string[]> = {
  far: ['distance'], tallest: ['highest'], highest: ['tallest'], biggest: ['largest'], big: ['large'], fly: ['flight'], flies: ['flight'], plane: ['airplane'],
  aeroplane: ['airplane'], salty: ['salt'], invented: ['inventor'], invent: ['inventor'], fastest: ['fast'], died: ['extinction'], extinct: ['extinction'],
};
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const words = (s: string) => fold(s).replace(/['’]s\b/g, '')
  .replace(/\bworld war (1|one|i)\b/g, 'world war i').replace(/\bworld war (2|two|ii)\b|\bww2\b/g, 'world war ii')
  .match(/[a-z0-9]+/g) ?? [];
export const keywords = (s: string) => words(s).filter((w) => !STOP.has(w) && (w.length > 1 || /\d/.test(w) || w === 'i' && /world war i\b/.test(s.toLowerCase().replace(/(1|one)\b/, 'i')))).map(stem);

export class Search {
  private readonly titles: string[] = [];
  private readonly texts: string[] = [];
  private readonly own = new Set<number>();
  private readonly lengths: Uint16Array;
  private readonly average: number;
  private readonly index = new Map<string, number[]>(); // term -> doc, count, doc, count...
  private readonly byTitle = new Map<string, number[]>();

  constructor(lines: string[]) {
    this.lengths = new Uint16Array(lines.length);
    let total = 0;
    lines.forEach((line, d) => {
      const tab = line.indexOf('\t');
      const title = line.slice(0, tab);
      const own = line.endsWith('\t1');
      const text = own ? line.slice(tab + 1, -2) : line.slice(tab + 1);
      if (own) this.own.add(d);
      this.titles.push(title);
      this.texts.push(text);
      const counts = new Map<string, number>();
      const ks = keywords(text);
      for (const k of ks) counts.set(k, (counts.get(k) ?? 0) + 1);
      for (const [k, n] of counts) {
        const list = this.index.get(k);
        if (list) list.push(d, n); else this.index.set(k, [d, n]);
      }
      for (const k of new Set(keywords(title.replace(/\(.*?\)/, '')))) {
        const list = this.byTitle.get(k);
        if (list) list.push(d); else this.byTitle.set(k, [d]);
      }
      this.lengths[d] = ks.length;
      total += ks.length;
    });
    this.average = total / lines.length;
  }

  get size() { return this.titles.length; }

  find(query: string, limit = 2): Note[] {
    const asked = [...words(query), ...keywords(query)];
    const terms = [...new Set([...keywords(query), ...asked.flatMap((w) => ALSO[w] ?? [])])];
    if (!terms.length) return [];
    const N = this.titles.length;
    const score = new Map<number, number>();
    const idf = new Map<string, number>();
    for (const t of terms) {
      const list = this.index.get(t) ?? [];
      const w = Math.log(1 + (N - list.length / 2 + 0.5) / (list.length / 2 + 0.5));
      idf.set(t, w);
      for (let i = 0; i < list.length; i += 2) {
        const n = list[i + 1];
        const norm = 0.4 + 0.6 * (this.lengths[list[i]] / this.average);
        score.set(list[i], (score.get(list[i]) ?? 0) + (w * n * 2.2) / (n + 1.2 * norm));
      }
    }
    const all = terms.reduce((s, t) => s + idf.get(t)!, 0);
    for (const t of terms) {
      for (const d of this.byTitle.get(t) ?? []) {
        const title = keywords(this.titles[d].replace(/\(.*?\)/, ''));
        const hit = title.filter((x) => idf.has(x));
        // A title made only of words from the question is almost always the right article.
        const cover = hit.length / title.length;
        const share = hit.reduce((s, x) => s + idf.get(x)!, 0) / all;
        score.set(d, (score.get(d) ?? 0) + (cover === 1 ? 14 * share + 5 : 5 * cover * share) / hit.length);
      }
    }
    // "Titanic" should mean the ship unless the question says film, song or band.
    for (const [d, s] of score) {
      const about = /\((.*?)\)/.exec(this.titles[d])?.[1];
      if (about && !keywords(about).some((k) => terms.includes(k))) score.set(d, s * 0.6);
    }
    // Tada's own notes were written for exactly these questions.
    for (const d of this.own) { const s = score.get(d); if (s && s > 9) score.set(d, s * 1.5); }
    return [...score].sort((a, b) => b[1] - a[1]).slice(0, limit)
      .map(([d, s]) => ({ title: this.titles[d], text: this.texts[d], score: s / Math.sqrt(all + 4), own: this.own.has(d) }));
  }
}
