/**
 * Decides when a person starts and stops talking, from a stream of speech
 * probabilities (one per 32 ms). Pure logic, so it can be tested without audio.
 */
export const FRAME = 512;
export const RATE = 16000;
const MS = (FRAME / RATE) * 1000;

export interface EndpointOptions {
  /** How sure the detector must be to open a turn. */
  threshold: number;
  /** Speech needed before a turn opens, so a cough or a click does not count. */
  minSpeechMs: number;
  /** Silence that closes a turn. */
  silenceMs: number;
  /** Sound kept from just before the turn opened, so first syllables survive. */
  preRollMs: number;
  /** A turn is cut here even if the person keeps going. */
  maxMs: number;
}

export const defaults: EndpointOptions = {
  threshold: 0.5, minSpeechMs: 160, silenceMs: 640, preRollMs: 320, maxMs: 28000,
};

export type EndpointEvent =
  | { type: 'start' }
  | { type: 'end'; audio: Float32Array; startFrame: number }
  | null;

export class Endpointer {
  options: EndpointOptions;
  speaking = false;
  private frames: Float32Array[] = [];
  private voiced = 0;
  private quiet = 0;
  private count = 0;
  private startFrame = 0;

  constructor(options: Partial<EndpointOptions> = {}) {
    this.options = { ...defaults, ...options };
  }

  push(frame: Float32Array, prob: number): EndpointEvent {
    const o = this.options;
    this.frames.push(frame);
    this.count++;
    if (!this.speaking) {
      this.voiced = prob >= o.threshold ? this.voiced + 1 : Math.max(0, this.voiced - 1);
      const keep = Math.ceil((o.preRollMs + o.minSpeechMs) / MS);
      if (this.frames.length > keep) this.frames.splice(0, this.frames.length - keep);
      if (this.voiced * MS >= o.minSpeechMs) {
        this.speaking = true;
        this.quiet = 0;
        this.startFrame = this.count - this.frames.length;
        return { type: 'start' };
      }
      return null;
    }
    // Leaving needs to be harder than entering, or soft word endings split a sentence.
    this.quiet = prob < o.threshold - 0.15 ? this.quiet + 1 : 0;
    if (this.quiet * MS >= o.silenceMs || this.frames.length * MS >= o.maxMs) return this.finish();
    return null;
  }

  /** Close the turn now (button released, or end of a file). */
  flush(): EndpointEvent {
    if (this.speaking) return this.finish();
    this.reset();
    return null;
  }

  /** Everything heard so far in this turn, for live captions. */
  soFar(): Float32Array {
    return join(this.frames);
  }

  reset(): void {
    this.speaking = false;
    this.frames = [];
    this.voiced = 0;
    this.quiet = 0;
  }

  private finish(): EndpointEvent {
    const drop = Math.max(0, this.quiet - Math.ceil(200 / MS));
    const audio = join(drop ? this.frames.slice(0, -drop) : this.frames);
    const startFrame = this.startFrame;
    this.reset();
    return { type: 'end', audio, startFrame };
  }
}

function join(frames: Float32Array[]): Float32Array {
  const out = new Float32Array(frames.length * FRAME);
  frames.forEach((f, i) => out.set(f, i * FRAME));
  return out;
}
