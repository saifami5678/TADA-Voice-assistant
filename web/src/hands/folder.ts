/** For the web version: one folder the person picks, through the browser's own permission window. */
import { signal } from '@preact/signals';

type Dir = FileSystemDirectoryHandle & { queryPermission?(o: unknown): Promise<string>; requestPermission?(o: unknown): Promise<string>; values(): AsyncIterable<FileSystemHandle> };
const picker = (window as unknown as { showDirectoryPicker?(o: unknown): Promise<Dir> }).showDirectoryPicker;
export const canPick = typeof picker === 'function';
export const folderName = signal('');
let dir: Dir | undefined;

const store = <T>(run: (s: IDBObjectStore) => IDBRequest<T>) => new Promise<T>((ok, no) => {
  const o = indexedDB.open('tada', 1);
  o.onupgradeneeded = () => o.result.createObjectStore('keep');
  o.onerror = () => no(o.error);
  o.onsuccess = () => { const r = run(o.result.transaction('keep', 'readwrite').objectStore('keep')); r.onsuccess = () => { ok(r.result); o.result.close(); }; r.onerror = () => no(r.error); };
});
if (canPick) void store((s) => s.get('folder')).then((d) => { if (d) { dir = d as Dir; folderName.value = dir.name; } }).catch(() => {});

export async function pickFolder(): Promise<boolean> {
  try { dir = await picker!.call(window, { id: 'tada', mode: 'readwrite' }); } catch { return false; }
  folderName.value = dir.name;
  await store((s) => s.put(dir, 'folder')).catch(() => {});
  return true;
}
export async function forgetFolder(): Promise<void> { dir = undefined; folderName.value = ''; await store((s) => s.delete('folder')).catch(() => {}); }

/** The browser may ask again after a restart, and it only allows that from a click. */
export async function allowed(): Promise<boolean> {
  if (!dir) return false;
  const o = { mode: 'readwrite' };
  if (await dir.queryPermission?.(o) === 'granted') return true;
  return (await dir.requestPermission?.(o).catch(() => 'denied')) === 'granted';
}

const fold = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[\s_\-.]+/g, ' ').trim();
export function rank(name: string, want: string): number {
  const ext = /\.[a-z0-9]{1,5}$/i.exec(want)?.[0].toLowerCase();
  if (ext && !name.toLowerCase().endsWith(ext)) return 0;
  const a = fold(name.replace(/\.[^.]+$/, '')); const b = fold(ext ? want.slice(0, -ext.length) : want);
  if (!b) return 0;
  if (a === b) return 100;
  if (a.startsWith(b)) return 80;
  if (a.includes(b)) return 60;
  const ws = b.split(' ').filter((w) => !/^(pdf|spreadsheet|document|essay|report|file|presentation|slides)$/.test(w));
  return ws.length && ws.every((w) => a.includes(w)) ? 50 : 0;
}
export async function findHere(want: string): Promise<File[]> {
  const out: { f: FileSystemFileHandle; s: number }[] = [];
  let seen = 0;
  const walk = async (d: Dir, level: number): Promise<void> => {
    for await (const h of d.values()) {
      if (++seen > 8000) return;
      if (h.name.startsWith('.') || h.name === 'node_modules') continue;
      if (h.kind === 'directory') { if (level < 4) await walk(h as Dir, level + 1); } else { const s = rank(h.name, want); if (s) out.push({ f: h as FileSystemFileHandle, s }); }
    }
  };
  await walk(dir!, 0);
  return Promise.all(out.sort((a, b) => b.s - a.s).slice(0, 8).map((x) => x.f.getFile()));
}
/** Never replaces a file that is already there. */
export async function saveHere(name: string, text: string): Promise<string> {
  const base = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Tada';
  for (let i = 1; ; i++) {
    const file = `${base}${i > 1 ? ` (${i})` : ''}.txt`;
    try { await dir!.getFileHandle(file); } catch {
      const w = await (await dir!.getFileHandle(file, { create: true })).createWritable();
      await w.write(text); await w.close();
      return file;
    }
  }
}
