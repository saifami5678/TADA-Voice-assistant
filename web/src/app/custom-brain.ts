/** A language model file the person adds from their own disk, kept in this browser's private storage. */
const FILE = 'own-brain.gguf';
const dir = () => navigator.storage?.getDirectory?.();

export async function loadCustomBrain(): Promise<File | null> {
  try { return await (await (await dir())!.getFileHandle(FILE)).getFile(); } catch { return null; }
}
/** Returns false if this browser can use the file now but cannot keep it for next time. */
export async function keepCustomBrain(file: File, onProgress: (p: number) => void): Promise<boolean> {
  try {
    const h = await (await dir())!.getFileHandle(FILE, { create: true });
    const w = await h.createWritable();
    const step = 16 * 1024 * 1024;
    for (let at = 0; at < file.size; at += step) { await w.write(file.slice(at, at + step)); onProgress(Math.min(1, (at + step) / file.size)); }
    await w.close();
    return true;
  } catch { await removeCustomBrain(); return false; }
}
export async function removeCustomBrain(): Promise<void> {
  try { await (await dir())!.removeEntry(FILE); } catch { /* nothing there */ }
}
/** Every GGUF file starts with the same four letters. */
export async function looksLikeModel(file: File): Promise<boolean> {
  return (await file.slice(0, 4).text()) === 'GGUF';
}
