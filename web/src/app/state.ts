import { computed, effect, signal } from '@preact/signals';
import type { GroupId } from '../lib/store';

function saved<T>(name: string, fallback: T) {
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
}
export const settings = saved<Settings>('settings', {
  ui: navigator.language.startsWith('ja') ? 'ja' : 'en', voice: 0, speed: 1.05, quality: 'auto', reply: 'auto', mic: 'handsfree',
  interrupt: true, wake: false, ipa: true, speakReplies: true, gpu: true, sayAs: [],
});
export const set = <K extends keyof Settings>(k: K, v: Settings[K]) => { settings.value = { ...settings.value, [k]: v }; };

export interface Turn { id: number; who: 'you' | 'tada'; text: string; lang: string; source?: string; done: boolean; at: number }
export const turns = saved<Turn[]>('chat', []);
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
/** "checking" until we know whether the models are already on this device. */
export const setup = signal<'checking' | 'needed' | 'running' | 'done'>('checking');
export const brainInfo = signal<{ name: string; gpu: boolean; custom: boolean } | null>(null);
