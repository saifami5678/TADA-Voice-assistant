/** Turns files into plain text, here on the device: text, web pages, PDF, Word and PowerPoint. */
export interface Doc { kind: 'page' | 'file'; title: string; text: string; url?: string }

/** Office files are zip archives. This reads just the entries that are asked for. */
export async function unzip(bytes: Uint8Array<ArrayBuffer>, want: RegExp): Promise<Map<string, string>> {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a zip file');
  const out = new Map<string, string>();
  let at = v.getUint32(end + 16, true);
  for (let i = v.getUint16(end + 10, true); i > 0; i--) {
    const method = v.getUint16(at + 10, true); const size = v.getUint32(at + 20, true);
    const n = v.getUint16(at + 28, true); const x = v.getUint16(at + 30, true); const c = v.getUint16(at + 32, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + n));
    if (want.test(name)) {
      const local = v.getUint32(at + 42, true);
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const raw = bytes.slice(start, start + size);
      out.set(name, method === 0 ? new TextDecoder().decode(raw) : await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text());
    }
    at += 46 + n + x + c;
  }
  return out;
}
const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml');
const paragraphs = (doc: Document, p: string, run: string) => [...doc.getElementsByTagName(p)].map((e) => [...e.getElementsByTagName(run)].map((r) => r.textContent).join('')).filter((s) => s.trim());

async function pdf(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const lib = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  lib.GlobalWorkerOptions.workerSrc = new URL(worker, document.baseURI).href;
  const file = await lib.getDocument({ data: bytes, useSystemFonts: true, isEvalSupported: false } as never).promise;
  const out: string[] = [];
  let size = 0;
  for (let i = 1; i <= file.numPages && size < 400000; i++) {
    const { items } = await (await file.getPage(i)).getTextContent();
    let line = '';
    for (const it of items as { str?: string; hasEOL?: boolean }[]) line += (it.str ?? '') + (it.hasEOL ? ' ' : '');
    out.push(line.replace(/-\s+(?=\p{Ll})/gu, '').replace(/\s+/g, ' ').trim());
    size += line.length;
  }
  void file.cleanup();
  return out.join('\n');
}

export class UnreadableError extends Error { override name = 'UnreadableError'; }

export async function readDocument(name: string, bytes: Uint8Array<ArrayBuffer>): Promise<Doc> {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? '';
  let text = '';
  if (ext === 'pdf') text = await pdf(bytes);
  else if (ext === 'docx') text = [...(await unzip(bytes, /^word\/document\.xml$/)).values()].flatMap((s) => paragraphs(xml(s), 'w:p', 'w:t')).join('\n');
  else if (ext === 'pptx') {
    const slides = [...await unzip(bytes, /^ppt\/slides\/slide\d+\.xml$/)].sort((a, b) => Number(/\d+/.exec(a[0].slice(10))![0]) - Number(/\d+/.exec(b[0].slice(10))![0]));
    text = slides.map(([, s]) => paragraphs(xml(s), 'a:p', 'a:t').join('\n')).join('\n\n');
  } else if (/^html?$/.test(ext)) { const d = new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'text/html'); d.querySelectorAll('script,style,nav,footer').forEach((e) => e.remove()); text = d.body.textContent ?? ''; } else if (/^(txt|md|markdown|csv|tsv|json|log|srt|vtt|xml|ya?ml|ini|py|js|ts|css|java|c|cpp|cs|lua|rs|go|sql|tex)?$/.test(ext)) {
    const start = bytes.subarray(0, 4000);
    if (start.includes(0) && !(start[0] === 0xff || start[0] === 0xfe)) throw new UnreadableError(name);
    text = new TextDecoder(start[0] === 0xff && start[1] === 0xfe ? 'utf-16le' : start[0] === 0xfe ? 'utf-16be' : 'utf-8').decode(bytes);
    // Older Japanese files are often Shift JIS, which shows up as unreadable characters.
    if ((text.match(/\ufffd/g)?.length ?? 0) > 3) text = new TextDecoder('shift_jis').decode(bytes);
  } else throw new UnreadableError(name);
  text = text.replace(/\r\n?/g, '\n').replace(/[ \t\u00a0]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (!/[\p{L}\p{N}]/u.test(text)) throw new UnreadableError(name);
  return { kind: 'file', title: name, text: text.slice(0, 400000) };
}
