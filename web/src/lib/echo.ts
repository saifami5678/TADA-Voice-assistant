/** Runs of three letters, which survive a few misheard words. */
const runs = (s: string) => { const b = s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); return Array.from({ length: Math.max(0, b.length - 2) }, (_, i) => b.slice(i, i + 3)); };
/** Is this our own voice, picked up by the microphone? True when most of it was just said out loud. */
export function echoes(heard: string, spoken: string): boolean {
  const mine = new Set(runs(spoken));
  const theirs = runs(heard);
  return theirs.length >= 3 && theirs.filter((x) => mine.has(x)).length / theirs.length > 0.7;
}
