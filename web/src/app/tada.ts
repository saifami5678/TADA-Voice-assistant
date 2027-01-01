import { Ears } from '../engines/ears';
import { Voice, type Spoken } from '../engines/voice';
import { Brain } from '../engines/brain';
import type { EarsOut } from '../engines/protocol';
import { Knowledge } from '../brain/knowledge';
import { Skills } from '../brain/skills';
import { Sentences, canSpeak, chunks, guessLanguage, plain } from '../lib/speakable';
import { defaults } from '../lib/endpoint';
import { afterName } from '../lib/name';
import { dropOldParts, groupSizes, hasGroup, isDesktop, loadGroup, type GroupId } from '../lib/store';
import { brainInfo, caption, list, notes, parts, phase, problem, ready, saying, set, setPart, settings, setup, timers, turns, type Turn } from './state';
import { history, lookupQuery, system, wantsFacts, wantsWholeNote, withNotes } from './prompt';
import { loadCustomBrain } from './custom-brain';
import { Sound } from './audio';
import { t } from '../i18n';

/** Timings for anyone curious: open the developer tools and show "Verbose" messages. */
const lap = (what: string) => console.debug(`tada: ${what} @${Math.round(performance.now())}`);
const cores = navigator.hardwareConcurrency || 4;
const phone = /Android|iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));

/** Runs the whole conversation: hears, decides, answers and speaks. */
class Tada {
  readonly sound = new Sound();
  readonly ears = new Ears();
  readonly voice = new Voice();
  readonly brain = new Brain();
  readonly knowledge = new Knowledge();
  private readonly skills: Skills;
  private abort?: AbortController;
  private nextId = Math.max(0, ...turns.value.map((x) => x.id)) + 1;
  private micWanted = false;
  private holding = false;
  private settled: Promise<void> = Promise.resolve();
  private steps = 5;
  private takeTurns = false;
  /** When set, what is heard goes here and not into the conversation. */
  dictate: ((text: string, lang: string) => void) | null = null;

  constructor() {
    this.skills = new Skills({
      now: () => new Date(), random: Math.random, knowledge: this.knowledge,
      list: {
        items: () => list.value, add: (x) => { list.value = [...list.value, x]; }, clear: () => { list.value = []; },
        remove: (x) => {
          const i = list.value.findIndex((y) => y.toLowerCase().includes(x.toLowerCase()));
          if (i < 0) return null;
          const gone = list.value[i];
          list.value = list.value.filter((_, k) => k !== i);
          return gone;
        },
      },
      notes: { items: () => notes.value, add: (x) => { notes.value = [...notes.value, x]; }, clear: () => { notes.value = []; } },
      timers: {
        add: (s, label) => this.addTimer(Date.now() + s * 1000, label, false),
        alarm: (at, label) => this.addTimer(+at, label, true),
        items: () => timers.value.map((x) => ({ label: x.label, at: x.at, alarm: x.alarm, left: (x.at - Date.now()) / 1000 })),
        clear: () => { const n = timers.value.length; timers.value = []; return n; },
      },
      lastReply: () => turns.value.filter((x) => x.who === 'tada' && x.done && x.text).at(-1)?.text ?? '',
      setSpeed: (c) => set('speed', Math.min(1.6, Math.max(0.7, Number((settings.value.speed + c * 0.15).toFixed(2))))),
      clearChat: () => { turns.value = turns.value.slice(-2); },
    });
    this.sound.onMic = (x) => { if (ready('ears') && this.micOpen()) this.ears.audio(x); };
    this.sound.onQuiet = () => this.settle();
    this.ears.onEvent = (e) => this.onEars(e);
    setInterval(() => this.checkTimers(), 500);
  }

  // ---------- starting up ----------

  /** settled: resolves once the page will not reload itself any more. */
  async begin(settled: Promise<void>): Promise<void> {
    this.settled = settled;
    try {
      const sizes = await groupSizes();
      for (const id of Object.keys(sizes) as GroupId[]) setPart(id, { total: sizes[id] });
      const have = await Promise.all((['ears', 'voice', 'brain'] as const).map(hasGroup));
      const go = sessionStorage.getItem('tada.go');
      sessionStorage.removeItem('tada.go');
      if (have.every(Boolean) || go) await this.install();
      else setup.value = 'needed';
      void dropOldParts().catch(() => {});
    } catch (e) { setup.value = 'needed'; problem.value = String((e as Error).message); }
  }

  /** Copies what is missing, then starts the three engines one after another. */
  async install(): Promise<void> {
    setup.value = 'running';
    problem.value = null;
    sessionStorage.setItem('tada.go', '1'); // if the page reloads now, it carries on by itself
    await this.settled;
    sessionStorage.removeItem('tada.go');
    await navigator.storage?.persist?.().catch(() => false);
    const threads = cores <= 4 ? cores : Math.min(6, Math.ceil(cores / 2));
    const start = async (id: GroupId, run: (files: Record<string, Blob>) => Promise<void>) => {
      if (parts.value[id].status === 'ready') return;
      try {
        setPart(id, { status: 'copying', error: undefined });
        let shown = 0;
        const files = await loadGroup(id, (done, total) => {
          if (performance.now() - shown > 80 || done === total) { shown = performance.now(); setPart(id, { done, total }); }
        });
        setPart(id, { status: 'starting' });
        await run(files);
        setPart(id, { status: 'ready' });
      } catch (e) {
        console.error(e);
        const full = (e as Error).name === 'StorageFullError';
        setPart(id, { status: 'failed', error: full ? t('storageFull') : String((e as Error).message ?? e) });
      }
    };
    await start('ears', (f) => this.ears.load(f, threads));
    await start('voice', async (f) => {
      await this.voice.load(f, threads);
      await this.say('Ready when you are.', 'en'); // also measures how fast this device speaks
    });
    await start('brain', async (f) => {
      const own = await loadCustomBrain();
      await this.startBrain(own ?? f['qwen3-0.6b-q4_k_m.gguf'], !!own).catch(async (e) => {
        if (!own) throw e;
        problem.value = t('ownBrainFailed');
        await this.startBrain(f['qwen3-0.6b-q4_k_m.gguf'], false);
      });
      await this.warmUp().catch(() => {});
    });
    setup.value = Object.values(parts.value).every((p) => p.status === 'ready') ? 'done' : 'needed';
  }

  async startBrain(model: Blob, custom: boolean): Promise<void> {
    await this.brain.load(model, { threads: cores <= 4 ? cores : Math.min(8, Math.round(cores * 0.75)), context: phone || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) < 8 ? 2048 : 4096, useGpu: settings.value.gpu });
    brainInfo.value = { name: this.brain.name, gpu: this.brain.gpu, custom };
    this.takeTurns = !this.brain.gpu && cores <= 6;
  }

  /** Does the slow first-time work now, so the first question does not have to wait for it. */
  private async warmUp(): Promise<void> {
    await this.knowledge.warm().catch(() => {});
    const lang = settings.value.reply === 'auto' ? settings.value.ui : settings.value.reply;
    const abort = new AbortController();
    const hush = setTimeout(() => abort.abort(), 20000);
    for await (const _ of this.brain.chat([{ role: 'system', content: system(lang, new Date(), notes.value) }, { role: 'user', content: 'Hi' }], { maxTokens: 1, signal: abort.signal })) { /* only the reading of the instructions matters */ }
    clearTimeout(hush);
  }

  // ---------- listening ----------

  private micOpen(): boolean {
    if (!this.micWanted) return false;
    if (settings.value.mic === 'hold' && !this.dictate) return this.holding;
    return settings.value.interrupt || this.dictate !== null || (phase.value !== 'speaking' && phase.value !== 'thinking');
  }

  async listen(): Promise<boolean> {
    problem.value = null;
    try {
      const rate = await this.sound.openMic();
      this.ears.open(rate);
      this.tune();
      this.micWanted = true;
      if (phase.value === 'off') phase.value = 'listening';
      return true;
    } catch (e) {
      const n = (e as Error).name;
      problem.value = n === 'NotAllowedError' ? t('micBlocked') : n === 'NotFoundError' ? t('micMissing') : n === 'NotReadableError' ? t('micBusy') : t('micFailed');
      return false;
    }
  }
  mute(): void {
    this.micWanted = false;
    this.holding = false;
    this.sound.closeMic();
    this.ears.reset();
    caption.value = '';
    if (phase.value === 'listening' || phase.value === 'hearing') phase.value = 'off';
  }
  async holdStart(): Promise<void> {
    this.stop();
    if (!this.micWanted && !(await this.listen())) return;
    this.holding = true;
    phase.value = 'hearing';
  }
  holdEnd(): void {
    if (!this.holding) return;
    // Let the last block of sound arrive before closing the turn.
    setTimeout(() => { this.holding = false; this.ears.flush(); }, 120);
  }

  /** While Tada talks, it takes a clearer voice to interrupt, so it does not hear itself. */
  private tune(): void {
    const loud = phase.value === 'speaking';
    this.ears.options({
      endpoint: loud ? { threshold: 0.82, minSpeechMs: 320 } : { threshold: defaults.threshold, minSpeechMs: defaults.minSpeechMs },
      captions: !loud,
    });
  }

  private onEars(e: EarsOut): void {
    if (e.type === 'start') {
      if (this.dictate) { phase.value = 'hearing'; return; }
      if (phase.value === 'speaking' || phase.value === 'thinking') this.stop();
      phase.value = 'hearing';
      this.tune();
    } else if (e.type === 'caption') caption.value = e.text;
    else if (e.type === 'end') { lap('turn ended'); if (!this.dictate) phase.value = 'thinking'; } else if (e.type === 'heard') {
      caption.value = '';
      const { text } = e;
      lap(`heard in ${Math.round(e.ms)} ms`);
      if (this.dictate) { if (text) this.dictate(text, e.lang); phase.value = this.micWanted ? 'listening' : 'off'; return; }
      if (!text || this.isEcho(text)) { this.settle(); return; }
      const called = afterName(text);
      if (called === null && settings.value.wake && settings.value.mic === 'handsfree') { this.settle(); return; }
      // Just the name, and nothing else: Tada is being called, so answer like someone who is listening.
      void this.answer(called === '' ? (e.lang === 'ja' ? 'こんにちは' : 'Hello') : called ?? text, e.lang || 'en');
    } else if (e.type === 'error') { problem.value = e.message; this.settle(); }
  }

  /** Words from our own last sentence, picked up by the microphone, are not the person. */
  private isEcho(text: string): boolean {
    const last = turns.value.at(-1);
    if (!last || last.who !== 'tada' || Date.now() - last.at > 30000) return false;
    const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    return bare(text).length > 8 && bare(last.text).includes(bare(text));
  }

  // ---------- answering ----------

  private settle(): void {
    if (this.sound.busy || this.abort) return;
    saying.value = null;
    phase.value = this.micWanted && settings.value.mic === 'handsfree' ? 'listening' : 'off';
    this.tune();
  }

  /** Stops talking and thinking at once. */
  stop(): void {
    this.abort?.abort();
    this.abort = undefined;
    this.voice.cancel();
    this.sound.stop();
    globalThis.speechSynthesis?.cancel();
    saying.value = null;
    turns.value = turns.value.map((x) => (x.done ? x : { ...x, done: true })).filter((x) => x.text);
    this.settle();
  }

  async answer(raw: string, heard?: string): Promise<void> {
    const text = raw.trim();
    if (!text) return;
    this.stop();
    await this.sound.unlock().catch(() => {});
    const abort = new AbortController();
    this.abort = abort;
    const lang = heard ?? guessLanguage(text, settings.value.ui);
    const before = turns.value;
    const you: Turn = { id: this.nextId++, who: 'you', text, lang, done: true, at: Date.now() };
    const me: Turn = { id: this.nextId++, who: 'tada', text: '', lang, done: false, at: Date.now() };
    turns.value = [...before, you, me].slice(-80);
    phase.value = 'thinking';
    const update = (p: Partial<Turn>) => { turns.value = turns.value.map((x) => (x.id === me.id ? { ...x, ...p, at: Date.now() } : x)); };

    try {
      const quick = await this.skills.run(text, lang);
      if (abort.signal.aborted) return;
      if (quick) {
        if (quick.stop) { turns.value = turns.value.filter((x) => x.id !== me.id && x.id !== you.id); this.abort = undefined; this.settle(); return; }
        update({ text: quick.say, done: true });
        await this.speakAll(chunks(quick.say, lang), lang, me.id, abort.signal);
        return;
      }
      if (!ready('brain')) {
        const say = lang === 'ja' ? 'まだ考える準備をしています。もう少し待ってください。' : 'My thinking part is still starting. Give me a moment and ask again.';
        update({ text: say, done: true });
        await this.speakAll([say], lang, me.id, abort.signal);
        return;
      }
      const replyLang = settings.value.reply === 'auto' ? lang : settings.value.reply;
      update({ lang: replyLang });
      let found: Awaited<ReturnType<Knowledge['search']>> = [];
      const previous = before.filter((x) => x.who === 'you').at(-1)?.text;
      const follows = lookupQuery(text, previous) !== text || /^(and|what about|how about|why|really|more|それ|その|では|じゃあ|もっと)\b/i.test(text) || text.length < 9;
      let query = lookupQuery(text, previous);
      if ((lang === 'en' || lang === 'ja') && wantsFacts(text)) {
        const note = lang === 'ja' ? await this.knowledge.noteJa(text).catch(() => null) : null;
        if (note && replyLang === 'ja' && wantsWholeNote(text)) {
          update({ text: note.text, done: true });
          await this.speakAll(chunks(note.text, 'ja', 60), 'ja', me.id, abort.signal);
          return;
        }
        if (lang === 'ja') query = note ? '' : await this.knowledge.bridge(text).catch(() => '');
        if (note) found = [{ ...note, score: 99 }];
        const hits = query ? await this.knowledge.search(query).catch(() => []) : [];
        if (!note) found = hits.filter((h, i) => h.score >= 4 && (i === 0 || (h.score >= 4.5 && h.score > hits[0].score * 0.88)));
        if (found.length && !note && !found[0].own) update({ source: found[0].title });
      }
      lap(`looked up ${found.map((f) => f.title).join(', ') || 'nothing'}`);
      const messages = [
        { role: 'system' as const, content: system(replyLang, new Date(), notes.value) },
        // A question that stands on its own, with notes to answer it, is quicker and clearer without the earlier chat.
        ...(found.length && !follows ? [] : history(before)),
        { role: 'user' as const, content: withNotes(text, `${query} ${lang === 'ja' ? text : ''}`, found, replyLang) },
      ];
      const cut = new Sentences();
      const queue: Promise<void>[] = [];
      let full = '';
      let line: Promise<void> = Promise.resolve();
      const speak = (s: string) => { line = line.then(() => this.speakOne(s, replyLang, me.id, abort.signal)); queue.push(line); };
      for await (const piece of this.brain.chat(messages, { signal: abort.signal, temperature: found.length ? 0 : replyLang !== 'en' ? 0.25 : 0.6 })) {
        if (abort.signal.aborted) return;
        if (!full) lap('first word');
        full += piece;
        update({ text: plain(full).trimStart() });
        const said = cut.push(piece);
        if (said.length) lap(`sentence written: ${said.join(' ').length} letters`);
        for (const s of said) speak(plain(s).trim());
        // Thinking and speaking share one small processor here. Taking turns gets the first words out far sooner.
        if (said.length && this.takeTurns) { this.brain.pause(); await line; this.brain.resume(); }
      }
      for (const s of cut.end()) speak(plain(s).trim());
      if (abort.signal.aborted) return;
      update({ text: plain(full).trim(), done: true });
      await Promise.all(queue);
    } catch (e) {
      if (abort.signal.aborted) return;
      console.error(e);
      update({ text: t('answerFailed'), done: true });
    } finally {
      if (this.abort === abort) { this.abort = undefined; if (!this.sound.busy) this.settle(); }
    }
  }

  /** Says an earlier answer again. */
  async replay(x: Turn): Promise<void> {
    const abort = new AbortController();
    this.abort = abort;
    await this.sound.unlock().catch(() => {});
    await this.speakAll(chunks(x.text, x.lang), x.lang, x.id, abort.signal);
    if (this.abort === abort) { this.abort = undefined; if (!this.sound.busy) this.settle(); }
  }

  private async speakAll(list: string[], lang: string, turn: number, signal: AbortSignal): Promise<void> {
    await Promise.all(list.reduce<Promise<void>[]>((all, s) => [...all, (all.at(-1) ?? Promise.resolve()).then(() => this.speakOne(s, lang, turn, signal))], []));
  }

  private async speakOne(text: string, lang: string, turn: number, signal: AbortSignal): Promise<void> {
    if (signal.aborted || !settings.value.speakReplies || !text) return;
    const begin = () => { if (signal.aborted) return; phase.value = 'speaking'; saying.value = { turn, text }; this.tune(); };
    if (!canSpeak(lang) || !ready('voice')) { await this.deviceVoice(text, lang, begin, signal); return; }
    const a = await this.say(text, lang);
    if (!a || signal.aborted) return;
    this.sound.play(a.samples, a.rate, begin);
  }

  /** Makes speech with the current voice settings. Also used by the Read aloud page. */
  async say(text: string, lang: string): Promise<Spoken | null> {
    const s = settings.value;
    let out = text;
    for (const { from, to } of s.sayAs) if (from) out = out.replaceAll(new RegExp(from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), to);
    const steps = s.quality === 'fast' ? 4 : s.quality === 'best' ? 12 : this.steps;
    const a = await this.voice.say(out, { lang, voice: s.voice, steps, speed: s.speed });
    if (a) {
      lap(`${(a.samples.length / a.rate).toFixed(1)} s of speech made in ${Math.round(a.ms)} ms, ${steps} steps`);
      // Keep ahead of the listener: fewer refinement steps on slow devices, more on fast ones.
      const cost = a.ms / 1000 / (a.samples.length / a.rate) / steps;
      this.steps = cost * 8 < 0.4 ? 8 : cost * 5 < 0.9 ? 5 : 4;
    }
    return a;
  }

  /** Chinese and Cantonese have no bundled voice. Most devices have one built in that works offline. */
  private deviceVoice(text: string, lang: string, begin: () => void, signal: AbortSignal): Promise<void> {
    const want = lang === 'yue' ? /^(zh-HK|yue)/i : new RegExp(`^${lang}`, 'i');
    const v = globalThis.speechSynthesis?.getVoices().find((x) => x.localService && want.test(x.lang));
    if (!v) return Promise.resolve();
    return new Promise((done) => {
      const u = new SpeechSynthesisUtterance(text);
      u.voice = v; u.lang = v.lang; u.rate = settings.value.speed;
      u.onstart = begin;
      u.onend = u.onerror = () => done();
      signal.addEventListener('abort', () => { speechSynthesis.cancel(); done(); });
      speechSynthesis.speak(u);
    });
  }

  // ---------- timers ----------

  private addTimer(at: number, label: string, alarm: boolean): void {
    timers.value = [...timers.value, { id: this.nextId++, at, label, alarm, lang: turns.value.at(-1)?.lang ?? 'en' }].sort((a, b) => a.at - b.at);
  }
  private checkTimers(): void {
    const due = timers.value.filter((x) => x.at <= Date.now());
    if (!due.length) return;
    timers.value = timers.value.filter((x) => x.at > Date.now());
    for (const x of due) void this.ring(x.label, x.lang, x.alarm);
  }
  private async ring(label: string, lang: string, alarm: boolean): Promise<void> {
    this.stop();
    const ja = lang === 'ja';
    const text = label ? (ja ? `時間です。${label}。` : `It's time: ${label}.`) : ja ? (alarm ? 'アラームの時間です。' : 'タイマーが終わりました。') : alarm ? "It's time. Your alarm is ringing." : 'Your timer is done.';
    const id = this.nextId++;
    turns.value = [...turns.value, { id, who: 'tada', text, lang: ja ? 'ja' : 'en', done: true, at: Date.now() }];
    await this.sound.unlock().catch(() => {});
    this.sound.chime(2);
    const abort = new AbortController();
    this.abort = abort;
    await new Promise((r) => setTimeout(r, 2500));
    if (!abort.signal.aborted) await this.speakOne(text, ja ? 'ja' : 'en', id, abort.signal);
    if (this.abort === abort) { this.abort = undefined; if (!this.sound.busy) this.settle(); }
  }
}

export const tada = new Tada();
if (isDesktop) document.documentElement.classList.add('desktop');
