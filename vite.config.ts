import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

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
        .filter((p) => p !== 'sw.js' && !/^models\/.*\.bin$/.test(p));
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(join(out, f)));
      const sw = join(out, 'sw.js');
      writeFileSync(sw, readFileSync(sw, 'utf8')
        .replace('"__VERSION__"', JSON.stringify(hash.digest('hex').slice(0, 12)))
        .replace('["__FILES__"]', JSON.stringify(['./', ...files])));
    },
  };
}

export default defineConfig({
  root: 'web',
  base: './',
  publicDir: 'public',
  plugins: [preact(), offline()],
  worker: { format: 'es' },
  optimizeDeps: { include: ['preact', 'preact/hooks', 'preact/jsx-runtime', '@preact/signals'], exclude: ['onnxruntime-web', '@wllama/wllama'] },
  build: { outDir: '../dist', emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 1500 },
  server: { headers: isolation },
  preview: { headers: isolation },
  test: { root: '.', include: ['tests/unit/**/*.test.ts'] },
} as Parameters<typeof defineConfig>[0]);
