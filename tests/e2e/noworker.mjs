/**
 * Some browsers, private windows and school computers do not allow the offline
 * worker, and sometimes it cannot be installed. Tada must still set itself up and
 * answer then, only a little slower. It used to wait for the worker for ever.
 *   npm run build && node tests/e2e/noworker.mjs
 */
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from './serve.mjs';

let bad = 0;
async function check(name, { missing, ...options }) {
  const app = await serve(0, { missing });
  const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'tada-profile-')), { executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', viewport: { width: 1000, height: 760 }, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'], ...options });
  const t = Date.now();
  try {
    const page = ctx.pages()[0] ?? await ctx.newPage();
    await page.goto(app.url);
    await page.locator('.setup .primary').click({ timeout: 60000 });
    await page.locator('.talk[data-ready="true"]').waitFor({ timeout: 90000 });
    assert.equal(await page.evaluate(() => crossOriginIsolated), false, 'the worker is really out of the way');
    await page.locator('.dock input').fill("What's 9 times 9?");
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /81/.test(document.querySelector('.side.tada .line')?.textContent ?? ''), null, { timeout: 60000 });
    await page.waitForSelector('.talk[data-phase="speaking"]', { timeout: 60000 });
    // On a narrow screen the menu shows only pictures, so each button needs its name.
    for (const name of ['New conversation', 'Read aloud', 'Transcribe', 'Lists', 'Work together', 'Settings']) assert.equal(await page.getByRole('button', { name, exact: true }).count(), 1, name);
    console.log(`✓ ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  } catch (e) { bad++; console.log(`✗ ${name}\n     ${e.message.split('\n').slice(0, 4).join('\n     ')}`); }
  await ctx.close(); await app.off();
}
await check('works in a browser that blocks the offline worker', { serviceWorkers: 'block' });
await check('works when the offline worker cannot be installed', { missing: /icon-180\.png$/ });
console.log(bad ? `${bad} problem(s)` : 'All good.');
process.exit(bad ? 1 : 0);
