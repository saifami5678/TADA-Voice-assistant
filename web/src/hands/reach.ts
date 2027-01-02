/**
 * What Tada can reach from here. The desktop app reaches the laptop and has a
 * browser of its own. The web version reaches another tab through the add-on,
 * and one folder if the person picks one.
 */
import { signal } from '@preact/signals';

export type Result = { ok: true; [k: string]: unknown } | { ok: false; why: string };
interface Desktop { platform: string; do(job: string, args?: unknown): Promise<Result>; on(fn: (name: string, data: unknown) => void): void }
declare global { interface Window { tadaDesktop?: Desktop; chrome?: { runtime?: { sendMessage?(id: string, m: unknown, done: (r?: Result) => void): void; lastError?: unknown } } } }

export const desktop = window.tadaDesktop;
export const LINK_ID = 'ajklkdekfakfngfmlcoiaijcdinifldi';
export interface Page { url: string; title: string; loading?: boolean; back?: boolean; forward?: boolean }
/** The page Tada is working on, if any. */
export const page = signal<Page | null>(null);
/** The add-on: missing, switched off, or ready. Never checked in the desktop app. */
export const link = signal<'missing' | 'off' | 'on'>('missing');

desktop?.on((name, data) => { if (name === 'browser') page.value = data as Page | null; });

const ask = (job: string, args?: unknown) => new Promise<Result>((done) => {
  const send = window.chrome?.runtime?.sendMessage;
  if (!send) { done({ ok: false, why: 'missing' }); return; }
  const late = setTimeout(() => done({ ok: false, why: 'slow' }), 30000);
  try {
    send(LINK_ID, { job, args }, (r) => { clearTimeout(late); void window.chrome?.runtime?.lastError; done(r ?? { ok: false, why: 'missing' }); });
  } catch { clearTimeout(late); done({ ok: false, why: 'missing' }); }
});
export async function checkLink(): Promise<'missing' | 'off' | 'on'> {
  if (desktop) return 'missing';
  const r = await ask('hello');
  link.value = r.ok ? (r.on ? 'on' : 'off') : 'missing';
  return link.value;
}
if (!desktop) { void checkLink(); addEventListener('focus', () => void checkLink()); }

/** Does one browser job, wherever a browser can be reached. */
export async function inBrowser(job: string, args?: Record<string, unknown>): Promise<Result> {
  if (desktop) return desktop.do(job, args);
  if (link.value !== 'on' && (await checkLink()) !== 'on') return { ok: false, why: link.value === 'off' ? 'link-off' : 'no-link' };
  const r = await ask(job, job === 'browser.open' ? { ...args, area: { left: (screen as Screen & { availLeft?: number }).availLeft ?? 0, top: (screen as Screen & { availTop?: number }).availTop ?? 0, width: screen.availWidth, height: screen.availHeight } } : args);
  if (!r.ok && r.why === 'off') link.value = 'off';
  if (r.ok && 'url' in r) page.value = r.url ? { url: String(r.url), title: String(r.title ?? '') } : null;
  if (r.ok && job === 'browser.close') page.value = null;
  return r;
}
