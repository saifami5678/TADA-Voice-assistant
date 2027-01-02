// Checks every bundled model file against its recorded fingerprint: npm run verify-models
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
const base = new URL('../web/public/models/', import.meta.url);
const { groups } = JSON.parse(readFileSync(new URL('manifest.json', base), 'utf8'));
let bad = 0;
for (const g of groups) for (const f of g.files) {
  const whole = createHash('sha256');
  for (const p of f.parts) {
    const data = readFileSync(new URL(p.path, base));
    whole.update(data);
    if (data.length !== p.bytes || createHash('sha256').update(data).digest('hex') !== p.sha256) { console.error(`✗ ${p.path}`); bad++; }
  }
  const ok = whole.digest('hex') === f.sha256;
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'} ${g.id}/${f.name} (${(f.bytes / 1e6).toFixed(1)} MB)`);
}
process.exit(bad ? 1 : 0);
