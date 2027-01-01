import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import type { World } from '../../web/src/brain/skills';

export const data = (f: string) => gunzipSync(readFileSync(new URL(`../../web/public/data/${f}`, import.meta.url))).toString('utf8');
const table = (f: string) => new Map(data(f).split('\n').map((l) => [l.slice(0, l.indexOf('\t')), l.slice(l.indexOf('\t') + 1)] as const));
const dict = table('words.bin');
const ipa = table('ipa-en.bin');
const jaEn = table('ja-en.bin');
const enJa = table('en-ja.bin');
const countries = JSON.parse(data('countries.bin'));

export function world(now = new Date(2027, 0, 1, 19, 30)) {
  const list: string[] = []; const notes: string[] = [];
  const timers: { label: string; left: number; at: number; alarm: boolean }[] = [];
  const log: string[] = [];
  const w: World = {
    now: () => new Date(now), random: () => 0.3,
    knowledge: {
      countries: async () => countries,
      define: async (x) => (dict.has(x) ? { word: x, entry: dict.get(x)! } : null),
      translate: async (x, to) => { const h = (to === 'ja' ? enJa : jaEn).get(to === 'ja' ? x.toLowerCase() : x); if (!h) return null; const [first, second = ''] = h.split('\t'); return { first, second }; },
      ipa: async (_, xs) => xs.map((x) => ipa.get(x.toLowerCase()) ?? null),
    },
    list: {
      items: () => list, add: (x) => { list.push(x); }, clear: () => { list.length = 0; },
      remove: (x) => { const i = list.findIndex((y) => y.toLowerCase().includes(x.toLowerCase())); return i < 0 ? null : list.splice(i, 1)[0]; },
    },
    notes: { items: () => notes, add: (x) => { notes.push(x); }, clear: () => { notes.length = 0; } },
    timers: {
      add: (s, label) => { timers.push({ label, left: s, at: +now + s * 1000, alarm: false }); },
      alarm: (at, label) => { timers.push({ label, left: (+at - +now) / 1000, at: +at, alarm: true }); },
      items: () => timers, clear: () => timers.splice(0).length,
    },
    lastReply: () => 'The last thing.', setSpeed: (c) => { log.push(`speed ${c}`); }, clearChat: () => { log.push('clear'); },
  };
  return { w, list, notes, timers, log };
}
