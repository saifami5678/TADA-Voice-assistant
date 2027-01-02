/** Nothing outside the conversation may happen without the permission that belongs to it, whatever the laptop answers and however slowly. */
import { beforeEach, expect, test, vi } from 'vitest';

type Reply = Record<string, unknown> & { ok: boolean };
const did: string[] = [];
let answers: Record<string, Reply[]> = {};
const laptop = { platform: 'win32', on: () => {}, do: async (job: string, args?: unknown) => { did.push(job); void args; const a = answers[job]; return (a && a.length > 1 ? a.shift() : a?.[0]) ?? { ok: false, why: 'not-found' }; } };
vi.stubGlobal('window', { tadaDesktop: laptop, open: () => null });
vi.stubGlobal('addEventListener', () => {});
vi.stubGlobal('location', { href: 'app://tada/', origin: 'app://tada', hostname: 'tada' });
const { Hands, approval } = await import('../../web/src/hands/hands');
const { settings } = await import('../../web/src/app/state');
const hands = new Hands(() => ({ reply: '', chat: '', title: '' }));
const app = { ok: true, name: 'Notepad', sure: true };
beforeEach(() => { did.length = 0; approval.value = null; settings.value = { ...settings.value, may: { web: 'yes', apps: 'ask', files: 'ask' } }; });

test('asks before opening an app', async () => {
  answers = { 'app.find': [app], 'app.open': [app] };
  expect((await hands.run([{ do: 'open', name: 'notepad', site: null }], 'en')).say).toMatch(/May I open apps/);
  expect(did).not.toContain('app.open');
  expect((await approval.value!.go()).say).toBe('Opening Notepad.');
  expect(did).toContain('app.open');
});
test('a slow laptop that finds the app only the second time does not open it unasked', async () => {
  answers = { 'app.find': [{ ok: false, why: 'failed' }, app], 'app.open': [app] };
  await hands.run([{ do: 'open', name: 'notepad', site: null }], 'en');
  expect(did).not.toContain('app.open');
});
test('does not look through files without permission', async () => {
  answers = { 'file.find': [{ ok: true, list: [{ id: '1', name: 'secret plans.txt', folder: '', size: 1, when: 1 }] }] };
  await hands.run([{ do: 'open', name: 'secret plans', site: null }], 'en');
  expect(did).not.toContain('file.find');
});
test('a switched-off power stays off', async () => {
  settings.value = { ...settings.value, may: { web: 'yes', apps: 'no', files: 'no' } };
  answers = { 'app.find': [app], 'app.open': [app], 'file.find': [{ ok: true, list: [] }] };
  await hands.run([{ do: 'open', name: 'notepad', site: null }], 'en');
  await hands.run([{ do: 'find-file', q: 'essay' }], 'en');
  await hands.run([{ do: 'screenshot' }], 'en');
  expect(did.filter((x) => !/find$/.test(x) || x === 'file.find')).toEqual([]);
});
test('says so when the list of apps does not come, instead of guessing', async () => {
  answers = { 'app.find': [{ ok: false, why: 'failed' }] };
  expect((await hands.run([{ do: 'open', name: 'notepad', site: null }], 'en')).say).toMatch(/ask me again/);
  expect(approval.value).toBeNull();
});
test('the permission for web pages is never enough for an app, even for a name that is also a site', async () => {
  const spotify = { name: 'Spotify', url: 'https://open.spotify.com/' };
  answers = { 'app.find': [{ ok: false, why: 'failed' }, { ok: true, name: 'Spotify', sure: true }], 'app.open': [app], 'browser.open': [{ ok: true }] };
  await hands.run([{ do: 'open', name: 'spotify', site: spotify }], 'en');
  expect(did).not.toContain('app.open');
  expect(did).toContain('browser.open');
});
test('once files are allowed, an unknown name is looked for among them', async () => {
  settings.value = { ...settings.value, may: { web: 'ask', apps: 'ask', files: 'yes' } };
  answers = { 'file.find': [{ ok: true, list: [{ id: '1', name: 'history essay.txt', folder: '', size: 1, when: 1 }] }], 'file.open': [{ ok: true, name: 'history essay.txt' }] };
  await hands.run([{ do: 'open', name: 'history essay', site: null }], 'en');
  expect(did).toContain('file.open');
});
