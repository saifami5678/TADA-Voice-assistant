/** Serves the built app the way GitHub Pages does: under a sub-path, and with no special headers. */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { extname, join, normalize, resolve } from 'node:path';

const dist = resolve(import.meta.dirname, '../../dist');
const SUB = '/tada-voice-assistant/';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
/** missing: files to leave out, as if they had not been published. slow: files that arrive at about this many bytes a second. */
export async function serve(port = 0, { missing, slow, speed = 12e6 } = {}) {
  const server = createServer((q, s) => {
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    const f = join(dist, normalize(path.slice(SUB.length) || 'index.html'));
    if (!path.startsWith(SUB) || !f.startsWith(dist) || !existsSync(f) || (missing?.test(path)) || statSync(f).isDirectory()) { s.writeHead(404).end(); return; }
    s.writeHead(200, { 'Content-Type': types[extname(f)] ?? 'application/octet-stream', 'Content-Length': statSync(f).size });
    if (slow?.test(path)) void pipeline(createReadStream(f, { highWaterMark: 256 * 1024 }), async function* (from) { for await (const piece of from) { yield piece; await new Promise((r) => setTimeout(r, (piece.length / speed) * 1000)); } }, s).catch(() => {});
    else createReadStream(f).pipe(s);
  });
  const at = await new Promise((r) => server.listen(port, '127.0.0.1', () => r(server.address().port)));
  return { url: `http://127.0.0.1:${at}${SUB}`, host: `127.0.0.1:${at}`, off: () => { server.closeAllConnections(); return new Promise((r) => server.close(r)); } };
}
