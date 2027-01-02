/**
 * Tada Link, the Chrome and Edge add-on: taken from the zip that the site offers,
 * switched on, and used from Tada's page to work in another tab.
 *   npm run build && npm run test:link
 */
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { serve } from './serve.mjs';
import { site } from './site.mjs';

const root = resolve(import.meta.dirname, '../..');
const out = join(root, 'tests/e2e/out');
mkdirSync(out, { recursive: true });
const temp = mkdtempSync(join(tmpdir(), 'tada-link-'));
const home = await serve(4173); // the add-on only listens to Tada's own addresses, and this is one of them
const web = await site();

// Unpack the zip that people download. It is stored without compression, so this is short.
const zip = Buffer.from(await (await fetch(`${home.url}tada-link.zip`)).arrayBuffer());
for (let at = 0; zip.readUInt32LE(at) === 0x04034b50;) {
  const n = zip.readUInt16LE(at + 26); const size = zip.readUInt32LE(at + 18); const name = zip.toString('utf8', at + 30, at + 30 + n);
  mkdirSync(dirname(join(temp, name)), { recursive: true }); writeFileSync(join(temp, name), zip.subarray(at + 30 + n, at + 30 + n + size));
  at += 30 + n + size;
}
const ctx = await chromium.launchPersistentContext(join(temp, 'profile'), { executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: !process.env.DISPLAY, viewport: null, ignoreDefaultArgs: ['--disable-extensions'], args: ['--no-sandbox', '--enable-unsafe-extension-debugging', '--autoplay-policy=no-user-gesture-required'] });
const cdp = await ctx.browser().newBrowserCDPSession();
const { id } = await cdp.send('Extensions.loadUnpacked', { path: join(temp, 'tada-link') });
assert.equal(id, /LINK_ID = '(\w+)'/.exec(readFileSync(join(root, 'web/src/hands/reach.ts'), 'utf8'))[1]);
console.log('✓ the add-on loads, with the identity that Tada expects');

const page = ctx.pages()[0] ?? await ctx.newPage();
page.on('pageerror', (e) => console.log('page error:', e.message));
await page.goto(home.url);
await page.locator('.setup .primary').click({ timeout: 60000 });
await page.locator('.talk[data-ready="true"]').waitFor({ timeout: 240000 });
const words = () => page.locator('.side.tada .line').evaluate((e) => { const c = e.cloneNode(true); c.querySelectorAll('rt').forEach((r) => r.remove()); return c.textContent.trim(); });
const ask = async (q) => {
  const n = Number(await page.locator('.talk').getAttribute('data-count'));
  await page.locator('.dock input').fill(q);
  await page.locator('.dock input').press('Enter');
  await page.waitForFunction((c) => { const e = document.querySelector('.talk'); return Number(e.dataset.count) > c && e.dataset.busy === 'false'; }, n, { timeout: 90000, polling: 200 });
  const said = await words();
  console.log(`  ${q}\n    ${said}`);
  return said;
};
await ask('click the first link');
assert.match(await ask('yes'), /switched off/);
console.log('✓ does nothing until its button is pressed');

const worker = ctx.serviceWorkers().find((w) => w.url().includes(id)) ?? await ctx.waitForEvent('serviceworker', { timeout: 10000 });
await worker.evaluate(() => chrome.storage.local.set({ on: true })); // what pressing the toolbar button does
assert.match(await ask(`open ${web.url}/`), /Here is/);
assert.deepEqual(web.seen, ['GET /']);
assert.match(await ask('type octopus in the search box and press enter'), /Results for octopus/);
assert.match(await ask('click articles'), /lighthouse keepers/);
assert.match(await ask('who built the lighthouse according to this page?'), /Lindqvist/);
await ask('click shop');
assert.match(await ask('click buy now'), /Shall I\?/);
await ask('no');
assert.ok(!web.seen.includes('POST /buy') && !web.seen.some((x) => /trap/.test(x)));
console.log('✓ works in another tab, and asks before buying');
await page.getByRole('button', { name: 'Work together' }).click().catch(() => {});
await page.waitForTimeout(500);
await page.screenshot({ path: join(out, 'link.png') });

const stranger = await ctx.newPage();
await stranger.goto(`${web.url}/`);
const got = await stranger.evaluate((i) => new Promise((r) => { if (!globalThis.chrome?.runtime?.sendMessage) { r('no way in'); return; } chrome.runtime.sendMessage(i, { job: 'browser.state' }, (x) => r(chrome.runtime.lastError ? 'no answer' : JSON.stringify(x))); }), id);
assert.match(got, /no way in|no answer|refused/);
console.log(`✓ other sites cannot use it (${got})`);
await ctx.close(); await home.off(); web.close();
console.log('All good.');
