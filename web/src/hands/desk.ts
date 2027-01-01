import { signal } from '@preact/signals';
import { saved } from '../app/state';
import type { Doc } from './documents';

/** What is open beside the conversation. */
export const workspace = signal<'browser' | 'document' | 'files' | 'log' | null>(null);
export const doc = signal<Doc | null>(null);
/** id in the desktop app, file in the web version. */
export interface Found { id?: number; file?: File; name: string; folder: string; size: number; when: number }
export const files = signal<Found[]>([]);

/** Everything Tada did outside the conversation, newest first, so the person can always check. */
export interface Deed { at: number; what: string; ok: boolean }
export const activity = saved<Deed[]>('activity', []);
export const addActivity = (what: string, ok: boolean) => { if (what) activity.value = [{ at: Date.now(), what, ok }, ...activity.value].slice(0, 200); };
