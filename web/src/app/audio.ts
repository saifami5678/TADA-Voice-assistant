/** One audio graph for the microphone and the loudspeaker. */
export class Sound {
  private ctx?: AudioContext;
  private out?: GainNode;
  outMeter?: AnalyserNode;
  micMeter?: AnalyserNode;
  private stream?: MediaStream;
  private micNodes: AudioNode[] = [];
  private playing = new Set<AudioBufferSourceNode>();
  private freeAt = 0;
  onMic: (samples: Float32Array) => void = () => {};
  /** Fires when the last queued sound has finished, not when it was stopped. */
  onQuiet: () => void = () => {};

  private context(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      this.out = this.ctx.createGain();
      this.outMeter = this.ctx.createAnalyser();
      this.outMeter.fftSize = 2048;
      this.out.connect(this.outMeter).connect(this.ctx.destination);
    }
    return this.ctx;
  }
  /** Browsers only allow sound after a tap or key press, so call this from one. */
  async unlock(): Promise<void> {
    const c = this.context();
    if (c.state !== 'running') await c.resume();
  }
  get rate() { return this.context().sampleRate; }
  get micOn() { return !!this.stream; }

  async openMic(): Promise<number> {
    const c = this.context();
    await this.unlock();
    if (this.stream) return c.sampleRate;
    if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('no microphone support', 'NotSupportedError');
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    await c.audioWorklet.addModule(new URL('mic-worklet.js', document.baseURI).href);
    const src = c.createMediaStreamSource(this.stream);
    const node = new AudioWorkletNode(c, 'tada-mic', { numberOfInputs: 1, numberOfOutputs: 0 });
    node.port.onmessage = (e) => this.onMic(e.data as Float32Array);
    this.micMeter = c.createAnalyser();
    this.micMeter.fftSize = 2048;
    src.connect(node);
    src.connect(this.micMeter);
    this.micNodes = [src, node, this.micMeter];
    return c.sampleRate;
  }
  closeMic(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.micNodes.forEach((n) => n.disconnect());
    this.stream = undefined;
    this.micNodes = [];
    this.micMeter = undefined;
  }

  /** Seconds of sound still waiting to be heard. */
  get queued() { return this.ctx && this.playing.size ? Math.max(0, this.freeAt - this.ctx.currentTime) : 0; }
  get busy() { return this.playing.size > 0; }

  /** Adds speech to the end of the queue. onStart runs when it becomes audible. */
  play(samples: Float32Array, rate: number, onStart?: () => void, gap = 0.16): void {
    const c = this.context();
    const buf = c.createBuffer(1, samples.length, rate);
    buf.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
    const node = c.createBufferSource();
    node.buffer = buf;
    node.connect(this.out!);
    const at = Math.max(c.currentTime + 0.02, this.freeAt + (this.playing.size ? gap : 0));
    this.freeAt = at + buf.duration;
    node.start(at);
    this.playing.add(node);
    if (onStart) {
      const wait = setTimeout(onStart, Math.max(0, (at - c.currentTime) * 1000));
      node.addEventListener('ended', () => clearTimeout(wait));
    }
    node.onended = () => {
      if (!this.playing.delete(node)) return;
      if (!this.playing.size) this.onQuiet();
    };
  }
  stop(): void {
    if (!this.ctx || !this.out) return;
    const t = this.ctx.currentTime;
    const old = this.out;
    old.gain.setTargetAtTime(0, t, 0.015);
    for (const n of this.playing) n.stop(t + 0.08);
    this.playing.clear();
    this.freeAt = 0;
    this.out = this.ctx.createGain();
    this.out.connect(this.outMeter!);
    setTimeout(() => old.disconnect(), 200);
  }

  /** "Ta-da!": a short note, then the fifth above it, held. */
  chime(times = 1): void {
    const c = this.context();
    for (let k = 0; k < times; k++) {
      const t0 = c.currentTime + 0.03 + k * 1.3;
      for (const [f, at, len] of [[523.25, 0, 0.13], [659.25, 0, 0.13], [783.99, 0.17, 0.75], [1046.5, 0.17, 0.75], [1318.5, 0.17, 0.75]]) {
        const o = c.createOscillator(); const g = c.createGain();
        o.type = 'triangle'; o.frequency.value = f;
        g.gain.setValueAtTime(0, t0 + at); g.gain.linearRampToValueAtTime(0.09, t0 + at + 0.012); g.gain.exponentialRampToValueAtTime(0.0005, t0 + at + len);
        o.connect(g).connect(this.outMeter!); o.start(t0 + at); o.stop(t0 + at + len + 0.05);
      }
    }
  }
  async decode(file: Blob): Promise<{ samples: Float32Array; rate: number }> {
    const c = this.context();
    const b = await c.decodeAudioData(await file.arrayBuffer());
    const mono = new Float32Array(b.length);
    for (let ch = 0; ch < b.numberOfChannels; ch++) { const x = b.getChannelData(ch); for (let i = 0; i < x.length; i++) mono[i] += x[i] / b.numberOfChannels; }
    return { samples: mono, rate: b.sampleRate };
  }
}
