import { describe, expect, test } from 'vitest';
import { createRequire } from 'node:module';
import { deflateRawSync } from 'node:zlib';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gist, lead, pick, relevant, sentences } from '../../web/src/hands/passages';
import { unzip } from '../../web/src/hands/documents';

const { findFiles, freshName, pickApp } = createRequire(import.meta.url)('../../desktop/files.cjs');
const article = `Harbour ferries return. The city will bring back its harbour ferries next spring after eleven years. The service stopped in 2015 because too few people used it. ${'Officials spoke about many unrelated matters during the long meeting on Tuesday. '.repeat(20)}
A single ticket will cost three dollars, and children under seven travel free. ${'Several members asked about parking near the market and the colour of the new benches. '.repeat(20)}
The ferries will run on batteries and charge overnight at the east pier. The mayor said the ferries should cut traffic on the harbour bridge.`;

describe('long texts', () => {
  test('finds the passage that answers', () => { const r = relevant(article, 'How much does a ticket cost?', 500); expect(r.text).toMatch(/three dollars/); expect(r.text.length).toBeLessThanOrEqual(500); });
  test('says when nothing answers', () => expect(relevant(article, 'volcano eruption in Iceland', 400).score).toBe(0));
  test('gist keeps the opening and fits', () => { const g = gist(article, 600); expect(g).toMatch(/bring back its harbour ferries/); expect(g.length).toBeLessThanOrEqual(660); });
  test('works in Japanese', () => expect(relevant('市は来年の春に港のフェリーを再開します。運賃は三百円です。会議では駐車場の話も出ました。', '運賃はいくら？', 60).text).toMatch(/三百円/));
});
test('reads a compressed entry from an Office file', async () => {
  const name = Buffer.from('word/document.xml'); const body = Buffer.from('<w>こんにちは</w>'); const z = deflateRawSync(body);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt16LE(name.length, 26);
  const dir = Buffer.alloc(46); dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(8, 10); dir.writeUInt32LE(z.length, 20); dir.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 10); end.writeUInt32LE(30 + name.length + z.length, 16);
  expect((await unzip(new Uint8Array(Buffer.concat([local, name, z, dir, name, end])), /document\.xml/)).get('word/document.xml')).toBe('<w>こんにちは</w>');
});
describe('finding apps and files on the laptop', () => {
  const apps = ['電卓', 'メモ帳', 'Google Chrome', 'Spotify', 'Uninstall Spotify', 'Visual Studio Code'].map((name) => ({ name }));
  test.each([['calculator', '電卓'], ['notepad', 'メモ帳'], ['chrome', 'Google Chrome'], ['spotify', 'Spotify'], ['vs code', 'Visual Studio Code']])('%s', (q, want) => expect(pickApp(apps, q).app.name).toBe(want));
  test('does not guess wildly', () => expect(pickApp(apps, 'photoshop').app).toBeNull());
  const dir = mkdtempSync(join(tmpdir(), 'tada-files-'));
  mkdirSync(join(dir, 'a/b'), { recursive: true }); mkdirSync(join(dir, '.secret'));
  for (const f of ['history essay.docx', 'a/b/budget 2026.xlsx', 'budget.exe', 'a/notes.txt', '.secret/budget.txt']) writeFileSync(join(dir, f), 'x');
  const find = async (q: string) => (await findFiles([dir], q)).map((x: { name: string }) => x.name);
  test('finds by name and kind', async () => { expect(await find('history essay')).toEqual(['history essay.docx']); expect(await find('budget spreadsheet')).toEqual(['budget 2026.xlsx']); });
  test('never offers programs or hidden files', async () => { expect(await find('budget')).toEqual(['budget 2026.xlsx']); expect(await find('budget.exe')).toEqual([]); });
  test('saving never replaces a file or leaves the folder', () => { expect(freshName(join(dir, 'a'), 'notes', '.txt')).toBe(join(dir, 'a', 'notes (2).txt')); expect(freshName(dir, '../../etc/passwd', '.txt').startsWith(dir + '/')).toBe(true); });
});

describe('answers without the language model', () => {
  const text = 'The harbour lighthouse was built in 1871 by the engineer Anna Lindqvist. It stands 34 metres tall. In 1968 the lamp became electric and the last keeper, Tomas Berg, moved to the town. Today the lighthouse is a small museum. It opens on Saturdays, and children enter free.';
  test.each([['who was the last keeper of the lighthouse?', /Tomas Berg/], ['when was it built?', /1871/], ['when is the museum open on saturdays?', /Saturdays/]])('%s', (q, want) => {
    const got = pick(sentences(text), q, 2).join(' ');
    expect(got).toMatch(want);
    expect(got).toMatch(/[.]$/);
  });
  test('says nothing when the text does not say', () => expect(pick(sentences(text), 'what is the price of a boat ticket?', 2)).toEqual([]));
  test('opens an article with whole sentences', () => expect(lead(text, 'who was the last keeper?')).toBe('The harbour lighthouse was built in 1871 by the engineer Anna Lindqvist. It stands 34 metres tall. In 1968 the lamp became electric and the last keeper, Tomas Berg, moved to the town.'));
});
