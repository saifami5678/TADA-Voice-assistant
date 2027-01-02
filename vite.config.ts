import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { crc32 } from 'node:zlib';

// Threads in WebAssembly need these two headers. On hosts that cannot set
// headers (GitHub Pages) the service worker adds them instead.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

/** Writes the list of files that must work offline into the service worker. */
function offline(): Plugin {
  let out = '';
  return {
    name: 'tada-offline',
    apply: 'build',
    configResolved: (c) => { out = join(c.root, c.build.outDir); },
    closeBundle() {
      const walk = (d: string): string[] => readdirSync(d).flatMap((f) => {
        const p = join(d, f);
        return statSync(p).isDirectory() ? walk(p) : [p];
      });
      const files = walk(out).map((p) => relative(out, p).split(sep).join('/'))
        .filter((p) => p !== 'sw.js' && !/^(screen-|social)/.test(p) && // pictures for shops and link previews are not part of the app
           !/^models\/.*\.bin$/.test(p));
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(join(out, f)));
      const sw = join(out, 'sw.js');
      writeFileSync(sw, readFileSync(sw, 'utf8')
        .replace('"__VERSION__"', JSON.stringify(hash.digest('hex').slice(0, 12)))
        .replace('["__FILES__"]', JSON.stringify(['./', ...files])));
    },
  };
}

/** A plain, uncompressed zip, so building needs no extra tools. */
function zip(files: [string, Buffer][]): Buffer {
  const body: Buffer[] = []; const index: Buffer[] = [];
  let at = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name);
    const fields = Buffer.alloc(26);
    fields.writeUInt16LE(20, 0); fields.writeUInt16LE(0x21, 8); // version 2.0, 1 January 1980
    fields.writeUInt32LE(crc32(data), 10); fields.writeUInt32LE(data.length, 14); fields.writeUInt32LE(data.length, 18); fields.writeUInt16LE(n.length, 22);
    const where = Buffer.alloc(14);
    where.writeUInt32LE(at, 10);
    body.push(Buffer.from('PK\x03\x04'), fields, n, data);
    index.push(Buffer.from('PK\x01\x02\x14\x00'), fields, where, n);
    at += 30 + n.length + data.length;
  }
  const list = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 0, 'latin1'); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(list.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...body, list, end]);
}

/** Packs the browser add-on, so people get it from Tada itself and from nowhere else. */
function link(): Plugin {
  const root = import.meta.dirname;
  return {
    name: 'tada-link',
    apply: 'build',
    generateBundle() {
      const own = readdirSync(join(root, 'extension')).map((f) => [`tada-link/${f}`, readFileSync(join(root, 'extension', f))] as [string, Buffer]);
      this.emitFile({ type: 'asset', fileName: 'tada-link.zip', source: zip([...own, ['tada-link/page-agent.js', readFileSync(join(root, 'desktop/page-agent.js'))]]) });
    },
  };
}

export default defineConfig({
  root: 'web',
  base: './',
  publicDir: 'public',
  plugins: [preact(), link(), offline()],
  worker: { format: 'es' },
  optimizeDeps: { include: ['preact', 'preact/hooks', 'preact/jsx-runtime', '@preact/signals'], exclude: ['onnxruntime-web', '@wllama/wllama'] },
  build: { outDir: '../dist', emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 1500 },
  server: { headers: isolation },
  preview: { headers: isolation },
  test: { root: '.', include: ['tests/unit/**/*.test.ts'] },
} as Parameters<typeof defineConfig>[0]);
