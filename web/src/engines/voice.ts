import type { VoiceIn, VoiceOut } from './protocol';

export interface Spoken { samples: Float32Array; rate: number; ms: number }
export interface SayOptions { lang: string; voice: number; steps: number; speed: number }

export class Voice {
  private worker = new Worker(new URL('./voice.worker.ts', import.meta.url), { type: 'module', name: 'tada-voice' });
  private jobs = new Map<number, { ok(s: Spoken | null): void; no(e: Error): void }>();
  private next = 1;

  load(files: Record<string, Blob>, threads: number): Promise<void> {
    return new Promise((resolve, reject) => {
      this.worker.onerror = (e) => reject(new Error(e.message || 'The voice could not start.'));
      this.worker.onmessage = ({ data: m }: MessageEvent<VoiceOut>) => {
        if (m.type === 'ready') { resolve(); return; }
        if (m.type === 'error' && m.id === undefined) { reject(new Error(m.message)); return; }
        const job = this.jobs.get(m.id!);
        this.jobs.delete(m.id!);
        if (m.type === 'audio') job?.ok(m);
        else if (m.type === 'skipped') job?.ok(null);
        else if (m.type === 'error') job?.no(new Error(m.message));
      };
      this.send({ type: 'load', files, threads });
    });
  }
  private send(m: VoiceIn) { this.worker.postMessage(m); }

  /** Resolves to null when cancelled before it was finished. */
  say(text: string, o: SayOptions): Promise<Spoken | null> {
    const id = this.next++;
    return new Promise((ok, no) => {
      this.jobs.set(id, { ok, no });
      this.send({ type: 'say', id, text, ...o });
    });
  }
  /** Drops everything asked for so far. */
  cancel() { this.send({ type: 'cancel', before: this.next - 1 }); }
}
