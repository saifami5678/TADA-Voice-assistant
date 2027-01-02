/**
 * The real thing, end to end: Chrome opens the built app from a plain web
 * server under a sub-path (as on GitHub Pages), hears recorded speech through a
 * pretend microphone, answers out loud, and then does it all again with the
 * server switched off.
 *
 *   npm run build && npm run test:e2e
 */
import { chromium } from 'playwright-core';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { serve } from './serve.mjs';

const root = resolve(import.meta.dirname, '../..');
const out = join(root, 'tests/e2e/out');
mkdirSync(out, { recursive: true });
const app = await serve();
const { url } = app;

/** before seconds of quiet, the recording, then a minute of quiet. */
function microphone(name, before = 2.5, after = 90) {
  const wav = readFileSync(join(root, 'tests/e2e/fixtures', name));
  const pcm = wav.subarray(wav.indexOf('data') + 8);
  const quiet = (s) => { const b = Buffer.alloc(Math.round(16000 * s) * 2); for (let i = 0; i < b.length; i += 2) b.writeInt16LE(Math.round((Math.random() - 0.5) * 40), i); return b; };
  const body = Buffer.concat([quiet(before), pcm, quiet(after)]);
  const h = Buffer.alloc(44);
  h.write('RIFF'); h.writeUInt32LE(36 + body.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(16000, 24); h.writeUInt32LE(32000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(body.length, 40);
  const file = join(mkdtempSync(join(tmpdir(), 'tada-')), name);
  writeFileSync(file, Buffer.concat([h, body]));
  return file;
}

/** Later steps speak on cue, by standing in for the microphone inside the page. */
const standIn = () => {
  let ctx; let out;
  const ready = () => { ctx ??= new AudioContext(); out ??= ctx.createMediaStreamDestination(); return ctx.resume(); };
  navigator.mediaDevices.getUserMedia = async () => { await ready(); const quiet = ctx.createConstantSource(); quiet.offset.value = 1e-5; quiet.connect(out); quiet.start(); return out.stream.clone(); };
  window.speakInto = async (b64) => {
    await ready();
    const src = ctx.createBufferSource();
    src.buffer = await ctx.decodeAudioData(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer);
    src.connect(out);
    return new Promise((r) => { src.onended = () => r(); src.start(); });
  };
};
const speak = (p, name) => p.evaluate((b) => window.speakInto(b), readFileSync(join(root, 'tests/e2e/fixtures', name)).toString('base64'));
const status = (p, re, timeout = 90000) => p.waitForFunction((r) => new RegExp(r).test(document.querySelector('.status').textContent), re, { timeout, polling: 50 });

const profile = mkdtempSync(join(tmpdir(), 'tada-profile-'));
const foreign = new Set();
async function open(mic, options = {}) {
  const ctx = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', viewport: { width: 1280, height: 800 }, permissions: ['microphone'], acceptDownloads: true, ...options,
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...(mic ? [`--use-file-for-fake-audio-capture=${mic}%noloop`] : [])],
  });
  ctx.on('request', (r) => { const u = new URL(r.url()); if (/^(http|ws)/.test(u.protocol) && u.host !== app.host) foreign.add(u.href); });
  await ctx.addInitScript(() => {
    window.heardHere = [];
    const Plain = window.Worker;
    window.Worker = class extends Plain { constructor(...a) { super(...a); this.addEventListener('message', (e) => { if (e.data?.type === 'heard') window.heardHere.push(e.data.text); }); } };
  });
  if (!mic) await ctx.addInitScript(standIn);
  const page = ctx.pages()[0] ?? await ctx.newPage();
  page.on('pageerror', (e) => { console.log('   page error:', e.message); failures.push(`page error: ${e.message}`); });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/ERR_CONNECTION_REFUSED|ERR_INTERNET|WebGPU|adapter/i.test(m.text())) console.log(`   ${m.type()}:`, m.text().slice(0, 300)); });
  await page.goto(url);
  return { ctx, page };
}
const failures = [];
const only = process.argv[2];
let s;
async function step(name, run) {
  const t = Date.now();
  try { const note = await run(); console.log(`✓ ${name} (${((Date.now() - t) / 1000).toFixed(1)} s)${note ? `\n     ${String(note).replaceAll('\n', '\n     ')}` : ''}`); }
  catch (e) { console.log(`✗ ${name}\n     ${e.message.split('\n').slice(0, 6).join('\n     ')}`); failures.push(name);
    const heard = await s?.page.evaluate(() => window.heardHere).catch(() => null);
    if (heard?.length) console.log(`     the microphone heard: ${JSON.stringify(heard)}`);
  }
}
const mind = (p) => p.locator('.talk[data-ready="true"]').waitFor({ timeout: 240000 });
const count = async (p) => Number(await p.locator('.talk').getAttribute('data-count'));
const plain = (l) => l.evaluate((e) => { const c = e.cloneNode(true); c.querySelectorAll('rt').forEach((r) => r.remove()); return c.textContent.trim(); });
/** The n-th answer, once it is finished. */
const answer = async (p, n = 1, timeout = 90000) => {
  await p.waitForFunction((k) => { const e = document.querySelector('.talk'); return Number(e.dataset.count) >= k && e.dataset.busy === 'false'; }, n, { timeout });
  return { you: await plain(p.locator('.side.you .line')), tada: await plain(p.locator('.side.tada .line')) };
};
const type = async (p, text, n) => { await p.locator('.dock input').fill(text); await p.keyboard.press('Enter'); return answer(p, n); };

s = await open(microphone('sum-en.wav'));
await step('first visit: asks before copying anything', async () => {
  await s.page.locator('.setup .primary').waitFor({ timeout: 90000 });
  await s.page.screenshot({ path: join(out, '01-setup.png') });
  return s.page.locator('.setup .primary').innerText();
});
await step('sets itself up, with threads, on a host that sends no special headers', async () => {
  await s.page.locator('.setup .primary').click();
  await s.page.waitForTimeout(600);
  await s.page.screenshot({ path: join(out, '02-copying.png') });
  await mind(s.page);
  assert.equal(await s.page.evaluate(() => crossOriginIsolated), true);
  await s.page.screenshot({ path: join(out, '03-ideas.png') });
});
await step('hears a spoken sum and answers out loud', async () => {
  await s.page.locator('.mic').click();
  const a = await answer(s.page);
  assert.match(a.you, /12|twelve/i); assert.match(a.tada, /84/);
  await s.page.waitForFunction(() => /Speaking/.test(document.querySelector('.status').textContent), null, { timeout: 20000 });
  await s.page.waitForTimeout(500);
  await s.page.screenshot({ path: join(out, '04-sum.png') });
  await s.page.waitForFunction(() => /Listening/.test(document.querySelector('.status').textContent), null, { timeout: 20000 });
  return `heard: ${a.you}\nsaid:  ${a.tada}`;
});
await s.ctx.close();

// From here on the web server does not exist.
await app.off();
console.log('— server switched off —');

s = await open(null);
await step('opens with no server at all', async () => { await s.page.evaluate(() => localStorage.setItem('tada.chat', '[]')); await s.page.reload(); await mind(s.page); });
await step('hears a real question, looks it up, thinks and speaks', async () => {
  await s.page.locator('.mic').click();
  await status(s.page, 'Listening');
  await s.page.waitForTimeout(600);
  await speak(s.page, 'sky-en.wav');
  const t = Date.now();
  await status(s.page, 'Speaking');
  const spoke = Date.now() - t;
  await s.page.screenshot({ path: join(out, '05-sky.png') });
  const a = await answer(s.page);
  assert.match(a.you, /sky/i); assert.match(a.tada, /scatter|blue/i);
  await s.page.waitForTimeout(700);
  await s.page.screenshot({ path: join(out, '06-sky-done.png') });
  await status(s.page, 'Listening');
  return `heard: ${a.you}\nsaid:  ${a.tada}\nfirst sound ${(spoke / 1000).toFixed(1)} s after the question ended`;
});
await step('typed questions', async () => {
  const lines = [];
  let n = await count(s.page);
  for (const [q, want] of [['Remember that my locker number is 12', /your locker number is 12/], ['What is my locker number?', /12/], ['Set a tea timer for 3 minutes', /Tea timer set for 3 minutes/], ['Who painted the Mona Lisa?', /Leonardo|Vinci/], ["What's the weather like today?", /can't check/], ['Add milk and eggs to my shopping list', /Added milk and eggs/], ['富士山について教えて', /富士山|山/]]) {
    const a = await type(s.page, q, ++n);
    lines.push(`${q}  →  ${a.tada}`);
    assert.match(a.tada, want, `${q} → ${a.tada}`);
  }
  await s.page.screenshot({ path: join(out, '07-typed.png') });
  return lines.join('\n');
});
await step('reads text aloud to a file, then writes that file out again', async () => {
  const text = 'The library opens at nine tomorrow morning. Please bring your student card.';
  await s.page.getByRole('button', { name: 'Read aloud', exact: true }).first().click();
  await s.page.locator('textarea').fill(text);
  await s.page.screenshot({ path: join(out, '08-read.png') });
  const [file] = await Promise.all([s.page.waitForEvent('download', { timeout: 90000 }), s.page.getByRole('button', { name: 'Save as audio' }).click()]);
  const wav = join(out, 'read-aloud.wav');
  await file.saveAs(wav);
  await s.page.getByRole('button', { name: 'Transcribe', exact: true }).click();
  await s.page.locator('.page input[type=file]').setInputFiles(wav);
  await s.page.waitForFunction(() => document.querySelectorAll('.script p time').length && !document.querySelector('progress.wide'), null, { timeout: 60000 });
  const got = (await s.page.locator('.script p').allInnerTexts()).join(' ').replace(/\d\d:\d\d/g, '').replace(/\s+/g, ' ').trim();
  await s.page.screenshot({ path: join(out, '09-transcribe.png') });
  assert.match(got, /library opens at (nine|9) tomorrow morning.*bring your student card/i);
  return `wrote: ${got}`;
});
await step('keeps earlier conversations, and finds them again', async () => {
  await s.page.locator('.inside .new').click();
  await s.page.locator('.ideas').waitFor();
  await type(s.page, "What's 9 times 9?", 1);
  await s.page.keyboard.press('Escape'); await s.page.waitForTimeout(900);
  await s.page.reload(); await mind(s.page);
  await s.page.locator('div.thread', { hasText: 'sky' }).locator('button').first().click();
  assert.match(await plain(s.page.locator('.side.you .line')), /富士山/);
  await s.page.getByRole('button', { name: 'Whole conversation' }).click();
  assert.ok(await s.page.locator('.transcript .turn').count() > 10);
  await s.page.screenshot({ path: join(out, '07b-whole.png') });
  await s.page.getByRole('button', { name: 'Face to face' }).click();
});
await step('reads a file it is given, and answers from it', async () => {
  const essay = join(mkdtempSync(join(tmpdir(), 'tada-')), 'Lighthouse notes.txt');
  writeFileSync(essay, 'The harbour lighthouse was built in 1871 by the engineer Anna Lindqvist. It stands 34 metres tall.\n\nIn 1968 the lamp became electric and the last keeper, Tomas Berg, moved to the town.\n');
  await s.page.getByRole('button', { name: 'Work together' }).click();
  await s.page.getByRole('tab', { name: 'Files' }).click();
  await s.page.locator('.work input[type=file]').setInputFiles(essay);
  await s.page.locator('.paper').waitFor();
  const a = await type(s.page, 'who built the lighthouse according to this document?', await count(s.page) + 1);
  assert.match(a.tada, /Lindqvist/);
  await s.page.screenshot({ path: join(out, '07c-document.png') });
  const b = await type(s.page, 'click the first link', await count(s.page) + 1);
  assert.match(b.tada, /May I/);
  const c = await type(s.page, 'yes', await count(s.page) + 1);
  assert.match(c.tada, /Tada Link/);
  await s.page.locator('.tabs .icon').click();
  return `${a.tada}\n${c.tada}`;
});
await step('lists and settings', async () => {
  await s.page.getByRole('button', { name: 'Lists', exact: true }).click();
  assert.match(await s.page.locator('.page').innerText(), /milk[\s\S]*eggs[\s\S]*tea[\s\S]*locker/i);
  await s.page.screenshot({ path: join(out, '10-lists.png') });
  await s.page.getByRole('button', { name: 'Settings' }).click();
  await s.page.waitForTimeout(300);
  await s.page.screenshot({ path: join(out, '11-settings.png') });
});
await s.ctx.close();

s = await open(null, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark' });
await step('Japanese speech on a phone-sized dark screen', async () => {
  await s.page.evaluate(() => { const k = 'tada.settings'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)), ui: 'ja' })); localStorage.setItem('tada.chat', '[]'); });
  await s.page.reload();
  await mind(s.page);
  await s.page.screenshot({ path: join(out, '12-phone-ja.png') });
  await s.page.locator('.mic').click();
  await s.page.waitForTimeout(800);
  await speak(s.page, 'capital-ja.wav');
  const a = await answer(s.page);
  await s.page.waitForTimeout(1200);
  await s.page.screenshot({ path: join(out, '13-phone-ja-answer.png') });
  assert.match(a.you, /フランス.*首都/); assert.match(a.tada, /パリ/);
  return `heard: ${a.you}\nsaid:  ${a.tada}`;
});
await s.ctx.close();

s = await open(null);
const remember = (p, o) => p.keyboard.press('Escape').then(() => p.waitForTimeout(900)).then(() => p.evaluate((x) => { const k = 'tada.settings'; localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)), ...x })); localStorage.setItem('tada.chat', '[]'); }, o)).then(() => p.reload()).then(() => mind(p));
await step('can be interrupted while speaking', async () => {
  await remember(s.page, { ui: 'en' });
  await s.page.locator('.mic').click();
  await s.page.waitForTimeout(800);
  await speak(s.page, 'story-en.wav');
  await status(s.page, 'Speaking');
  await s.page.waitForTimeout(1500);
  await speak(s.page, 'stop-en.wav');
  await s.page.waitForFunction(() => /It.s \d/.test(document.querySelector('.side.tada .line')?.textContent.replace(/\s+/g, ' ') ?? '') || Number(document.querySelector('.talk').dataset.count) > 1, null, { timeout: 30000 });
  const a = await answer(s.page, 2);
  assert.match(a.tada, /It's \d/);
  return a.you;
});
await step('answers only to its name when asked to', async () => {
  await remember(s.page, { wake: true });
  await s.page.locator('.mic').click();
  await s.page.waitForTimeout(800);
  await speak(s.page, 'nocall-en.wav');
  await s.page.waitForTimeout(4000);
  assert.equal(await count(s.page), 0);
  await speak(s.page, 'call-en.wav');
  const a = await answer(s.page);
  assert.match(a.tada, /It's \d/);
});
await s.ctx.close();
await step('never contacted any other site', async () => assert.deepEqual([...foreign], []));

console.log(failures.length ? `\n${failures.length} problem(s)` : '\nAll good.');
process.exit(failures.length ? 1 : 0);
