/**
 * Draws the pictures of the README and the link preview.
 *   node tools/pictures/make.mjs          (needs Chrome, and Python with Pillow for the moving banner)
 */
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '../..');
const to = (f) => join(root, 'docs/pictures', f);
const temp = mkdtempSync(join(tmpdir(), 'tada-pictures-'));
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--allow-file-access-from-files'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 2 });
await page.goto(pathToFileURL(join(import.meta.dirname, 'banner.html')).href);
await page.evaluate(() => document.fonts.ready);
for (const lang of ['en', 'ja']) {
  await page.evaluate((l) => words(l), lang);
  await page.waitForTimeout(200);
  for (const b of ['web', 'get']) await page.locator(`#${b}`).screenshot({ path: to(`button-${b}${lang === 'ja' ? '-ja' : ''}.png`), omitBackground: true });
}
// Six seconds: quiet, you speak, Tada answers, quiet again. Every vowel has its own figure.
const SAID = [[2.1, 5.2], [3.9, 6.1], [1.7, 6.9], [3.1, 8.3]]; const ANSWER = [[2.6, 7.8], [4.3, 9.2], [1.9, 4.6], [3.4, 6.4], [2.2, 8.8]];
const frames = await page.evaluate(([said, answer]) => {
  window.at = (t) => { const rest = [3 + .3 * Math.sin(t), 7 + .4 * Math.sin(t * .7), .12, .5]; if (t < 1) return rest; if (t < 2.6) return [...said[Math.floor((t - 1) / .4) % said.length], .62 + .2 * Math.sin(t * 9), 0]; if (t < 5) return [...answer[Math.floor((t - 2.6) / .48) % answer.length], .7 + .2 * Math.sin(t * 8), 1]; return rest; };
  for (let i = 0; i < 200; i++) step(-7 + i / 30, 3, 7, .3, .5);
  return 6.6 * 15;
}, [SAID, ANSWER]);
const shot = async (lang) => {
  await page.evaluate((l) => words(l), lang);
  await page.locator('#banner').screenshot({ path: to(`banner-still${lang === 'ja' ? '-ja' : ''}.png`), omitBackground: true });
};
const size = [930, 222, 560];
for (let i = 0; i < frames; i++) {
  const t = i / 15;
  await page.evaluate(([t, s]) => { for (const u of [t, t + 1 / 30]) step(u, ...at(u)); draw(t, ...s); }, [t, size]);
  for (const lang of ['en', 'ja']) {
    await page.evaluate((l) => words(l), lang);
    await page.locator('#banner').screenshot({ path: join(temp, `${lang}${String(i).padStart(3, '0')}.png`), omitBackground: true, scale: 'css' });
    if (i === 66) await shot(lang);
  }
}
await page.evaluate((s) => { words('en'); banner.classList.add('social'); const c = document.querySelector('canvas'); c.width = 1280; c.height = 640; draw(4, s[0], 312, 600); }, size);
await page.locator('#banner').screenshot({ path: join(root, 'web/public/social.png'), scale: 'css' });
await browser.close();
// The end melts into the beginning, so it goes round without a jump.
for (const lang of ['en', 'ja']) execFileSync('python3', ['-c', `
import glob,sys
from PIL import Image
f=[Image.open(p).convert('RGBA') for p in sorted(glob.glob(sys.argv[1]+'*.png'))]
k=9
for i in range(k): f[i]=Image.blend(f[len(f)-k+i],f[i],(i+1)/(k+1))
f=f[:len(f)-k]
f[0].save(sys.argv[2],save_all=True,append_images=f[1:],duration=66,loop=0,quality=62,method=6,minimize_size=True)
`, join(temp, lang), to(`banner${lang === 'ja' ? '-ja' : ''}.webp`)]);
rmSync(temp, { recursive: true });
