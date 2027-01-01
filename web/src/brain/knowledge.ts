import type { Ask, Country } from './knowledge.worker';
import type { Note } from './search';

export type { Country, Note };

/** Facts that ship with Tada: encyclopedia, countries, dictionary and pronunciations. */
export class Knowledge {
  private worker = new Worker(new URL('./knowledge.worker.ts', import.meta.url), { type: 'module', name: document.baseURI });
  private jobs = new Map<number, { ok(v: unknown): void; no(e: Error): void }>();
  private next = 1;
  constructor() {
    this.worker.onmessage = ({ data }) => {
      const j = this.jobs.get(data.id);
      this.jobs.delete(data.id);
      if (data.error) j?.no(new Error(data.error)); else j?.ok(data.a);
    };
  }
  private ask<T>(q: Ask): Promise<T> {
    const id = this.next++;
    return new Promise<T>((ok, no) => {
      this.jobs.set(id, { ok: ok as (v: unknown) => void, no });
      this.worker.postMessage({ id, q });
    });
  }
  search(query: string) { return this.ask<Note[]>({ type: 'search', query }); }
  countries() { return this.ask<Country[]>({ type: 'countries' }); }
  define(word: string) { return this.ask<{ word: string; entry: string } | null>({ type: 'define', word }); }
  /** English search words for a Japanese question. */
  bridge(text: string) { return this.ask<string>({ type: 'bridge', text }); }
  /** One of Tada's own Japanese notes, if the question is about its topic. */
  noteJa(text: string) { return this.ask<{ title: string; text: string } | null>({ type: 'noteJa', text }); }
  translate(word: string, to: 'ja' | 'en') { return this.ask<{ first: string; second: string } | null>({ type: 'translate', word, to }); }
  /** Builds the search index ahead of the first question. */
  warm() { return this.ask<null>({ type: 'warm' }); }
  ipa(lang: 'en' | 'ja', words: string[]) { return this.ask<(string | null)[]>({ type: 'ipa', lang, words }); }
}
