import { computed, effect, signal } from '@preact/signals';
import type { GroupId } from '../lib/store';

export function saved<T>(name: string, fallback: T) {
  let start = fallback;
  try {
    const raw = localStorage.getItem(`tada.${name}`);
    if (raw) {
      const v = JSON.parse(raw);
      start = fallback && typeof fallback === 'object' && !Array.isArray(fallback) ? { ...fallback, ...v } : v;
    }
  } catch { /* a private window may refuse storage: carry on without it */ }
  const s = signal<T>(start);
  let wait: ReturnType<typeof setTimeout> | undefined;
  const write = () => { wait = undefined; try { localStorage.setItem(`tada.${name}`, JSON.stringify(s.peek())); } catch { /* as above */ } };
  let first = true;
  effect(() => {
    void s.value;
    if (first) { first = false; return; }
    wait ??= setTimeout(write, 400); // answers arrive word by word: no need to save each one
  });
  addEventListener('pagehide', () => { if (wait) write(); });
  return s;
}

/** The three things Tada may be allowed to do outside the conversation. */
export type Power = 'web' | 'apps' | 'files';

export interface Settings {
  ui: 'en' | 'ja';
  voice: number;
  speed: number;
  quality: 'auto' | 'fast' | 'best';
  reply: 'auto' | string;
  mic: 'handsfree' | 'hold';
  interrupt: boolean;
  wake: boolean;
  ipa: boolean;
  speakReplies: boolean;
  gpu: boolean;
  sayAs: { from: string; to: string }[];
  may: Record<Power, 'ask' | 'yes' | 'no'>;
  calm: boolean;
  /** Without the language model: smaller, and still able to listen, speak, calculate and look things up. */
  light: boolean;
}
export const settings = saved<Settings>('settings', {
  ui: navigator.language.startsWith('ja') ? 'ja' : 'en', voice: 0, speed: 1.05, quality: 'auto', reply: 'auto', mic: 'handsfree',
  interrupt: true, wake: false, ipa: true, speakReplies: true, gpu: true, sayAs: [],
  may: { web: 'ask', apps: 'ask', files: 'ask' }, calm: false, light: false,
});
export const set = <K extends keyof Settings>(k: K, v: Settings[K]) => { settings.value = { ...settings.value, [k]: v }; };

export interface Turn { id: number; who: 'you' | 'tada'; text: string; lang: string; /** An encyclopedia article. */ source?: string; /** A page or file. */ from?: string; done: boolean; at: number }
/** True once Tada has been set up here, so later visits skip the introduction. */
export const met = saved('met', false);
/** The conversation on screen. The others wait in threads. */
export const turns = saved<Turn[]>('chat', []);
export interface Thread { id: number; title: string; at: number; turns: Turn[] }
export const threads = saved<Thread[]>('threads', []);
export const titleOf = (ts: Turn[]) => { const q = ts.find((x) => x.who === 'you')?.text ?? ''; return q.length > 48 ? `${q.slice(0, 46).trimEnd()}…` : q; };
/** Puts the current conversation away, newest first. */
function shelve(all = turns.value): void {
  const keep = all.filter((x) => x.text);
  if (keep.some((x) => x.who === 'you')) threads.value = [{ id: Date.now(), title: titleOf(keep), at: keep.at(-1)!.at, turns: keep }, ...threads.value].slice(0, 60);
}
/** keep: how many of the newest turns stay on screen. */
export function newThread(keep = 0): void { const all = turns.value; shelve(all.slice(0, all.length - keep)); turns.value = keep ? all.slice(-keep) : []; }
export function openThread(id: number): void {
  const t = threads.value.find((x) => x.id === id);
  if (!t) return;
  threads.value = threads.value.filter((x) => x.id !== id);
  shelve();
  turns.value = t.turns;
}
export const dropThread = (id: number) => { threads.value = threads.value.filter((x) => x.id !== id); };
export const list = saved<string[]>('list', []);
export const notes = saved<string[]>('notes', []);
export interface Timer { id: number; at: number; label: string; alarm: boolean; lang: string }
export const timers = saved<Timer[]>('timers', []);

export type Phase = 'off' | 'listening' | 'hearing' | 'thinking' | 'speaking';
export const phase = signal<Phase>('off');
export const caption = signal('');
/** The sentence being spoken right now, for highlighting. */
export const saying = signal<{ turn: number; text: string } | null>(null);
export const problem = signal<string | null>(null);

export type PartState = { status: 'absent' | 'copying' | 'starting' | 'ready' | 'failed'; done: number; total: number; error?: string };
export const parts = signal<Record<GroupId, PartState>>({
  ears: { status: 'absent', done: 0, total: 0 }, voice: { status: 'absent', done: 0, total: 0 }, brain: { status: 'absent', done: 0, total: 0 },
});
export const setPart = (id: GroupId, p: Partial<PartState>) => { parts.value = { ...parts.value, [id]: { ...parts.value[id], ...p } }; };
export const ready = (id: GroupId) => parts.value[id].status === 'ready';
export const allReady = computed(() => ready('ears') && ready('voice') && ready('brain'));
/** Enough to hold a conversation. The mind may still be on its way. */
export const usable = computed(() => ready('ears') && ready('voice'));
/** Seconds until everything is copied, once there is something to go by. */
export const timeLeft = signal<number | null>(null);
/** How many bytes this browser still lets Tada keep, when it says so. */
export const space = signal<number | null>(null);
/** "checking" until we know whether the models are already on this device. */
export const setup = signal<'checking' | 'needed' | 'running' | 'done'>('checking');
export const brainInfo = signal<{ name: string; gpu: boolean; custom: boolean } | null>(null);
