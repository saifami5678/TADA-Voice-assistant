/**
 * The first visit, the way it goes for people: on a slow connection, on a device
 * with little room, when the largest part cannot be fetched, and on the way to
 * installing Tada as an app.
 *   npm run build && node tests/e2e/start.mjs
 */
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { serve } from './serve.mjs';

const out = join(resolve(import.meta.dirname, '../..'), 'tests/e2e/out');
mkdirSync(out, { recursive: true });
let bad = 0;
async function visit(name, { site = {}, at = '', init, ...options }, run) {
  const app = await serve(0, site);
  const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'tada-profile-')), { executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', viewport: { width: 1280, height: 800 }, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'], ...options });
  const t = Date.now();
  try {
    if (init) await ctx.addInitScript(init);
    const page = ctx.pages()[0] ?? await ctx.newPage();
    page.on('pageerror', (e) => { bad++; console.log('   page error:', e.message); });
    await page.goto(app.url + at);
    const note = await run(page);
    console.log(`✓ ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)${note ? `\n     ${note}` : ''}`);
  } catch (e) { bad++; console.log(`✗ ${name}\n     ${e.message.split('\n').slice(0, 6).join('\n     ')}`); await ctx.pages()[0]?.screenshot({ path: join(out, `failed-${bad}.png`) }).catch(() => {}); }
  await ctx.close(); await app.off();
}
const plain = (l) => l.evaluate((e) => { const c = e.cloneNode(true); c.querySelectorAll('rt').forEach((r) => r.remove()); return c.textContent.trim(); });
const ask = async (page, text) => {
  const n = Number(await page.locator('.talk').getAttribute('data-count'));
  await page.locator('.dock input').fill(text);
  await page.locator('.dock input').press('Enter');
  await page.waitForFunction((c) => { const e = document.querySelector('.talk'); return Number(e.dataset.count) > c && e.dataset.busy === 'false'; }, n, { timeout: 60000 });
  return plain(page.locator('.side.tada .line'));
};
const usable = (page) => page.locator('.talk[data-usable="true"]').waitFor({ timeout: 90000 });

await visit('people can talk while the mind is still on its way', { site: { slow: /models\/brain/, speed: 5e6 } }, async (page) => {
  await page.locator('.setup .primary').click({ timeout: 60000 });
  await usable(page);
  assert.equal(await page.locator('.talk').getAttribute('data-ready'), 'false');
  await page.locator('.ideas').waitFor();
  await page.waitForFunction(() => /left/.test(document.querySelector('.arriving')?.textContent ?? ''), null, { timeout: 20000 });
  await page.screenshot({ path: join(out, '20-arriving.png') });
  const line = await page.locator('.arriving').innerText();
  assert.match(await ask(page, "What's 18% of 245?"), /44\.1/);
  assert.match(await ask(page, 'Why is the sky blue?'), /scattered/);
  assert.match(await ask(page, 'Tell me a short story about a fox'), /on its way/);
  await page.locator('.talk[data-ready="true"]').waitFor({ timeout: 200000 });
  assert.equal(await page.locator('.arriving').count(), 0);
  const story = await ask(page, 'Tell me a short story about a fox');
  assert.ok(story.length > 60 && /fox/i.test(story), story);
  return line.replace(/\s+/g, ' ');
});
await visit('starts without the mind, and can get it later', {}, async (page) => {
  await page.locator('.setup .quiet').click({ timeout: 60000 });
  await page.locator('.talk[data-ready="true"]').waitFor({ timeout: 90000 });
  assert.equal(await page.locator('.arriving').count(), 0);
  const fact = await ask(page, 'Who was Marie Curie?');
  assert.match(fact, /Curie/);
  assert.match(await ask(page, 'Write me a poem about rain'), /Settings/);
  await page.reload();
  await page.locator('.talk[data-ready="true"]').waitFor({ timeout: 90000 });
  assert.equal(await page.locator('.setup').count(), 0);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: /Get the mind/ }).click();
  await page.locator('.arriving').waitFor();
  await page.waitForFunction(() => document.querySelector('.talk').dataset.ready === 'true' && !document.querySelector('.arriving'), null, { timeout: 200000 });
  return fact;
});
await visit('an answer is never covered when the mind cannot be fetched', { site: { missing: /models\/brain/ } }, async (page) => {
  await page.locator('.setup .primary').click({ timeout: 60000 });
  await usable(page);
  await page.locator('.arriving', { hasText: 'Mind' }).getByRole('button', { name: 'Try again' }).waitFor({ timeout: 60000 });
  assert.match(await ask(page, "What's 9 times 9?"), /81/);
  await page.screenshot({ path: join(out, '21-no-mind.png') });
  await page.getByRole('button', { name: 'Carry on without it' }).click();
  assert.equal(await page.locator('.arriving').count(), 0);
});
await visit('warns before copying when the browser gives too little room', { init: () => { navigator.storage.estimate = async () => ({ quota: 600e6, usage: 0 }); } }, async (page) => {
  await page.locator('.setup .error').waitFor({ timeout: 60000 });
  assert.match(await page.locator('.setup .error').innerText(), /600 MB/);
  assert.match(await page.locator('.setup button.primary').innerText(), /without the mind \(387 MB\)/);
  await page.screenshot({ path: join(out, '22-little-room.png') });
});
const wanted = ['Tada-Windows.exe', 'Tada-Mac-Apple-chip.dmg', 'Tada-Mac-Intel-chip.dmg', 'Tada-Linux.AppImage', 'Tada-Linux.deb'];
for (const [name, options, want, files] of [
  ['the install link opens the install screen, with every download', {}, /address bar|Install Tada/, wanted],
  ['on Windows, the Windows download comes first', { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36' }, /More info/, wanted],
  ['on an iPhone it explains the home screen', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 20_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/20.0 Mobile/15E148 Safari/604.1', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, /Add to Home Screen/, []],
]) await visit(name, { at: '?install', ...options }, async (page) => {
  const box = page.locator('dialog[open]', { hasText: 'Get Tada as an app' });
  await box.waitFor({ timeout: 60000 });
  await page.waitForFunction(() => !location.search, null, { timeout: 60000 });
  assert.match(await box.innerText(), want);
  const links = await box.locator('a[href*="/releases/latest/download/"]').evaluateAll((a) => a.map((x) => x.href.split('/').at(-1)));
  assert.deepEqual([...links].sort(), [...files].sort());
  if (options.userAgent?.includes('Windows')) assert.equal(links[0], 'Tada-Windows.exe');
  await page.screenshot({ path: join(out, `23-get-${options.isMobile ? 'phone' : options.userAgent ? 'windows' : 'linux'}.png`) });
  await page.keyboard.press('Escape');
  if (options.isMobile) assert.equal(await page.getByRole('button', { name: 'Start talking' }).count(), 1, 'the microphone button has a name');
});
await visit('shortcuts open the right screen', { at: '?open=transcribe' }, async (page) => { await page.locator('.rail nav [aria-current="page"]', { hasText: 'Transcribe' }).waitFor({ timeout: 60000 }); });
console.log(bad ? `${bad} problem(s)` : 'All good.');
process.exit(bad ? 1 : 0);
