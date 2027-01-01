/**
 * Opens the desktop app, asks it something, and checks that it cannot reach the internet.
 *   npm run build && npm run test:desktop [path/to/a/packaged/tada]
 */
import { _electron } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const packaged = process.argv[2];
const t = Date.now();
const profile = `--user-data-dir=${mkdtempSync(join(tmpdir(), 'tada-desktop-'))}`;
const flags = ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', profile];
const app = await _electron.launch(packaged ? { executablePath: packaged, args: flags } : { args: [...flags, root], cwd: root });
const page = await app.firstWindow();
page.on('pageerror', (e) => console.log('page error:', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('console:', m.text().slice(0, 300)); });
await page.waitForFunction(() => !document.querySelector('.setup') && document.querySelector('.ideas, .turn'), null, { timeout: 240000 });
console.log(`✓ ready ${((Date.now() - t) / 1000).toFixed(1)} s after launch, with nothing to download`);
assert.equal(await page.evaluate(() => crossOriginIsolated), true);
await page.locator('.composer input').fill('Who painted the Mona Lisa?');
await page.keyboard.press('Enter');
await page.waitForFunction(() => document.querySelector('.turn.tada.latest footer'), null, { timeout: 90000 });
const said = await page.locator('.turn.tada p').last().evaluate((e) => { const c = e.cloneNode(true); c.querySelectorAll('rt').forEach((r) => r.remove()); return c.textContent; });
assert.match(said, /Leonardo|Vinci/);
console.log(`✓ answers: ${said}`);
await page.waitForFunction(() => /Speaking/.test(document.querySelector('.status').textContent), null, { timeout: 30000 });
console.log('✓ speaks');
const leak = await app.evaluate(async ({ net, session }) => new Promise((done) => {
  const r = net.request({ url: 'https://example.com/', session: session.defaultSession });
  r.on('response', () => done('reached the internet')); r.on('error', (e) => done(e.message)); r.end();
}));
assert.match(leak, /BLOCKED_BY_CLIENT/);
console.log(`✓ outside requests are refused inside the app (${leak})`);
mkdirSync(join(root, 'tests/e2e/out'), { recursive: true });
await page.screenshot({ path: join(root, 'tests/e2e/out/desktop.png') });
await app.close();
