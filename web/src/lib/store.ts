/**
 * The models ship with the app, cut into parts. On the web each part is copied
 * once from this same site into the browser's own storage, checked against its
 * fingerprint, and read from there ever after. In the desktop app the parts are
 * already on disk, so nothing is copied.
 */
export type GroupId = 'ears' | 'voice' | 'brain';
interface Part { path: string; bytes: number; sha256: string }
interface ModelFile { name: string; bytes: number; sha256: string; parts: Part[] }
interface Group { id: GroupId; bytes: number; files: ModelFile[] }
interface Manifest { version: string; groups: Group[] }

const CACHE = 'tada-models-1';
export const isDesktop = location.protocol === 'app:';
const base = new URL('models/', document.baseURI);

let manifest: Promise<Manifest> | undefined;
export function getManifest(): Promise<Manifest> {
  manifest ??= fetch(new URL('manifest.json', base)).then((r) => {
    if (!r.ok) throw new Error('The model list is missing from this copy of Tada.');
    return r.json() as Promise<Manifest>;
  }).catch((e) => { manifest = undefined; throw e; });
  return manifest;
}

const key = (p: Part) => new URL(`${p.path}?${p.sha256.slice(0, 16)}`, base).href;

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

async function readPart(p: Part, onBytes: (n: number) => void, signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  let last: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    let got = 0;
    try {
      const res = await fetch(new URL(p.path, base), { signal, cache: 'no-store' });
      if (!res.ok || !res.body) throw new Error(`${p.path}: the site answered ${res.status}`);
      const data = new Uint8Array(p.bytes);
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (got + value.length > p.bytes) throw new Error(`${p.path} is larger than expected`);
        data.set(value, got);
        got += value.length;
        onBytes(value.length);
      }
      if (got !== p.bytes) throw new Error(`${p.path} was cut short`);
      if (hex(await crypto.subtle.digest('SHA-256', data)) !== p.sha256) throw new Error(`${p.path} arrived damaged`);
      return data;
    } catch (e) {
      onBytes(-got);
      if (signal?.aborted) throw e;
      last = e;
      await new Promise((r) => setTimeout(r, 800 * 2 ** attempt));
    }
  }
  throw last;
}

/** True when every part of the group is already on this device. */
export async function hasGroup(id: GroupId): Promise<boolean> {
  if (isDesktop) return true;
  const g = (await getManifest()).groups.find((x) => x.id === id)!;
  const cache = await caches.open(CACHE);
  const have = new Set((await cache.keys()).map((r) => r.url));
  return g.files.every((f) => f.parts.every((p) => have.has(key(p))));
}

/** Copies the group onto this device if needed and returns its files. */
export async function loadGroup(
  id: GroupId, /** copied: bytes that really came over the network, not from this device. */ onProgress: (done: number, total: number, copied: number) => void, signal?: AbortSignal,
): Promise<Record<string, Blob>> {
  const g = (await getManifest()).groups.find((x) => x.id === id)!;
  let done = 0;
  let copied = 0;
  const tick = (n: number, here = false) => { done += n; if (!here) copied += n; onProgress(done, g.bytes, copied); };
  tick(0);
  const cache = isDesktop ? undefined : await caches.open(CACHE);
  const out: Record<string, Blob> = {};
  for (const f of g.files) {
    const blobs: Blob[] = new Array(f.parts.length);
    const queue = f.parts.map((p, i) => ({ p, i }));
    const work = async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const { p, i } = job;
        const hit = await cache?.match(key(p));
        if (hit) { blobs[i] = await hit.blob(); tick(p.bytes, true); continue; }
        const data = await readPart(p, tick, signal);
        if (cache) {
          try {
            await cache.put(key(p), new Response(data, { headers: { 'Content-Length': String(p.bytes) } }));
            blobs[i] = await (await cache.match(key(p)))!.blob(); // disk-backed, so memory is freed
            continue;
          } catch (e) {
            if ((e as Error).name === 'QuotaExceededError') throw new StorageFullError();
            throw e;
          }
        }
        blobs[i] = new Blob([data]);
      }
    };
    await Promise.all([work(), work(), work()]);
    out[f.name] = new Blob(blobs);
  }
  return out;
}

export class StorageFullError extends Error {
  override name = 'StorageFullError';
}

/** Parts from older versions of Tada only waste space. */
export async function dropOldParts(): Promise<void> {
  if (isDesktop) return;
  const wanted = new Set((await getManifest()).groups.flatMap((g) => g.files.flatMap((f) => f.parts.map(key))));
  const cache = await caches.open(CACHE);
  for (const r of await cache.keys()) if (!wanted.has(r.url)) await cache.delete(r);
}

export async function removeAll(): Promise<void> {
  await caches.delete(CACHE);
}

export async function groupSizes(): Promise<Record<GroupId, number>> {
  const m = await getManifest();
  return Object.fromEntries(m.groups.map((g) => [g.id, g.bytes])) as Record<GroupId, number>;
}
