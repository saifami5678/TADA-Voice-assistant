import type { EarsIn, EarsOut } from './protocol';
import type { EndpointOptions } from '../lib/endpoint';

export interface Segment { from: number; to: number; text: string; lang: string }

export class Ears {
  private worker = new Worker(new URL('./ears.worker.ts', import.meta.url), { type: 'module', name: 'tada-ears' });
  private files = new Map<number, { onSegment(s: Segment): void; onProgress(p: number): void; done(): void }>();
  private nextFile = 1;
  onEvent: (e: EarsOut) => void = () => {};

  load(files: Record<string, Blob>, threads: number): Promise<void> {
    return new Promise((resolve, reject) => {
      this.worker.onerror = (e) => reject(new Error(e.message || 'Hearing could not start.'));
      this.worker.onmessage = ({ data: m }: MessageEvent<EarsOut>) => {
        if (m.type === 'ready') resolve();
        else if (m.type === 'error') { reject(new Error(m.message)); this.onEvent(m); }
        else if (m.type === 'segment') this.files.get(m.id)?.onSegment(m);
        else if (m.type === 'progress') this.files.get(m.id)?.onProgress(m.done);
        else if (m.type === 'filedone') { this.files.get(m.id)?.done(); this.files.delete(m.id); }
        else this.onEvent(m);
      };
      this.send({ type: 'load', files, threads });
    });
  }
  private send(m: EarsIn, transfer: Transferable[] = []) { this.worker.postMessage(m, transfer); }

  open(rate: number) { this.send({ type: 'open', rate }); }
  audio(samples: Float32Array) { this.send({ type: 'audio', samples }, [samples.buffer]); }
  flush() { this.send({ type: 'flush' }); }
  reset() { this.send({ type: 'reset' }); }
  options(o: { endpoint?: Partial<EndpointOptions>; language?: string; captions?: boolean }) { this.send({ type: 'options', ...o }); }

  file(samples: Float32Array, language: string, onSegment: (s: Segment) => void, onProgress: (p: number) => void): Promise<void> {
    const id = this.nextFile++;
    return new Promise((done) => {
      this.files.set(id, { onSegment, onProgress, done });
      this.send({ type: 'file', id, samples, language }, [samples.buffer]);
    });
  }
}
