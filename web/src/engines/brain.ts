import { Wllama, LoggerWithoutDebug } from '@wllama/wllama';
import wasm from '@wllama/wllama/esm/wasm/wllama.wasm?url';
import compatWasm from '@wllama/wllama-compat/wasm/wllama.wasm?url';
import compatWorker from '@wllama/wllama-compat/wasm/wllama.js?raw';

export interface Turn { role: 'system' | 'user' | 'assistant'; content: string }
const abs = (u: string) => new URL(u, document.baseURI).href;

/** The language model (Qwen3 by default), run by llama.cpp on the graphics chip if there is one, or the processor. */
export class Brain {
  private llama?: Wllama;
  gpu = false;
  name = '';

  async load(model: Blob, o: { threads: number; context: number; useGpu: boolean }): Promise<void> {
    await this.unload();
    const start = async (gpu: boolean) => {
      const w = new Wllama({ default: abs(wasm) }, { logger: LoggerWithoutDebug, suppressNativeLog: true, allowOffline: true });
      // Safari needs a different build. Hand it ours, or the library would reach for a CDN.
      w.setCompat({ wasm: abs(compatWasm), worker: { code: compatWorker } });
      await w.loadModel([model], {
        n_ctx: o.context, n_batch: 512, n_threads: self.crossOriginIsolated ? o.threads : 1,
        n_gpu_layers: gpu ? 999 : 0, n_parallel: 1, reasoning: false, jinja: true,
        default_template_kwargs: { enable_thinking: false },
      });
      this.addGate(w);
      return w;
    };
    const gpu = o.useGpu && 'gpu' in navigator && !!(await (navigator as unknown as { gpu: { requestAdapter(): Promise<unknown> } }).gpu.requestAdapter().catch(() => null));
    try {
      this.llama = await start(gpu);
      this.gpu = gpu;
      if (gpu && !(await this.sane())) throw new Error('graphics output is unusable');
    } catch (e) {
      if (!gpu) throw e;
      console.warn('Tada: the graphics chip did not work out, using the processor.', e);
      await this.unload();
      this.llama = await start(false);
      this.gpu = false;
    }
    this.name = this.llama.getModelMetadata().meta['general.name'] ?? 'language model';
  }

  /** Some graphics drivers load fine and then produce noise. One easy question catches that. */
  private async sane(): Promise<boolean> {
    let out = '';
    for await (const t of this.chat([{ role: 'user', content: 'Reply with one word: what is the capital of France?' }], { maxTokens: 12, temperature: 0 })) out += t;
    return /paris/i.test(out);
  }

  async unload(): Promise<void> {
    const old = this.llama;
    this.llama = undefined;
    await old?.exit().catch(() => {});
  }
  get ready() { return !!this.llama; }

  /**
   * The model only works while its next word is being asked for. Holding that
   * question back pauses it completely, which frees the processor for the voice.
   * (Reaches into the library, whose version is pinned for this reason.)
   */
  private gate: Promise<void> = Promise.resolve();
  private openGate = () => {};
  pause(): void { this.gate = new Promise((r) => { this.openGate = r; }); }
  resume(): void { this.openGate(); }
  private addGate(w: Wllama): void {
    const proxy = (w as unknown as { proxy: { wllamaAction(name: string, body: unknown): Promise<unknown> } }).proxy;
    const act = proxy.wllamaAction.bind(proxy);
    proxy.wllamaAction = async (name, body) => {
      if (name === 'get_result') await this.gate;
      return act(name, body);
    };
  }

  async *chat(messages: Turn[], o: { maxTokens?: number; temperature?: number; signal?: AbortSignal } = {}): AsyncGenerator<string> {
    if (!this.llama) throw new Error('The language model is not loaded.');
    this.resume();
    const ready: string[] = [];
    let over = false;
    let failure: unknown;
    let wake = () => {};
    const abort = () => { this.resume(); wake(); };
    o.signal?.addEventListener('abort', abort, { once: true });
    void this.llama.createChatCompletion({
      messages, stream: true, max_tokens: o.maxTokens ?? 320, temperature: o.temperature ?? 0.6, top_p: 0.9, top_k: 20,
      min_p: 0.05, repeat_penalty: 1.08, cache_prompt: true, chat_template_kwargs: { enable_thinking: false }, abortSignal: o.signal,
      onData: (c: { choices: { delta?: { content?: string | null } }[] }) => { ready.push(c.choices[0]?.delta?.content ?? ''); wake(); },
    } as never).then(() => {}, (e: unknown) => { failure = e; }).finally(() => { over = true; wake(); });

    let hidden = false;
    try {
      for (;;) {
        if (o.signal?.aborted) return;
        let t = ready.shift();
        if (t === undefined) {
          if (failure) throw failure;
          if (over) return;
          await new Promise<void>((r) => { wake = r; });
          continue;
        }
        // Bigger imported models may still think out loud. That is not for reading aloud.
        if (t.includes('<think>')) { hidden = true; t = t.split('<think>')[0]; }
        if (hidden) {
          if (!t.includes('</think>')) continue;
          hidden = false;
          t = t.split('</think>')[1];
        }
        if (t) yield t;
      }
    } finally { o.signal?.removeEventListener('abort', abort); }
  }
}
