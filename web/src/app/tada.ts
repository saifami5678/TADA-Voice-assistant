import { Ears } from '../engines/ears';
import { Voice, type Spoken } from '../engines/voice';
import { Brain, type Turn as Message } from '../engines/brain';
import type { EarsOut } from '../engines/protocol';
import { Knowledge } from '../brain/knowledge';
import { echoes } from '../lib/echo';
import { Skills } from '../brain/skills';
import { approval, Hands, type Outcome } from '../hands/hands';
import { doc } from '../hands/desk';
import { page } from '../hands/reach';
import { gist, lead, pick, relevant, sentences } from '../hands/passages';
import { understand, yesNo } from '../hands/understand';
import type { Doc } from '../hands/documents';
import { Sentences, canSpeak, chunks, guessLanguage, plain } from '../lib/speakable';
import { defaults } from '../lib/endpoint';
import { afterName } from '../lib/name';
import { dropOldParts, groupSizes, hasGroup, isDesktop, loadGroup, type GroupId } from '../lib/store';
import { brainInfo, caption, list, met, newThread, notes, parts, phase, problem, ready, saying, set, setPart, settings, setup, space, timeLeft, timers, titleOf, turns, usable, type Turn } from './state';
import { aboutThis, fromDocument, history, lookupQuery, system, wantsFacts, wantsWholeNote, withNotes } from './prompt';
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
  readonly hands = new Hands(() => ({
    reply: turns.value.filter((x) => x.who === 'tada' && x.done && x.text).at(-1)?.text ?? '',
    chat: turns.value.filter((x) => x.text).map((x) => `${x.who === 'you' ? t('you') : t('tada')}: ${x.text}`).join('\n\n'), title: titleOf(turns.value),
  }));
  private abort?: AbortController;
  /** What was said out loud lately, to tell our own voice from the person's. */
  private aloud: { text: string; at: number }[] = [];
  /** Turns that speak words from a page or a file. */
  private readonly quotes = new Set<number>();
  private spokeAt = 0; private quotedAt = 0;
  /** Did the words now being heard begin over our own voice? Over someone else's words that we were reading? */
  private over = false; private wary = false;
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
      clearChat: () => newThread(2),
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
      const [ears, voice, brain] = await Promise.all((['ears', 'voice', 'brain'] as const).map(hasGroup));
      const go = sessionStorage.getItem('tada.go');
      sessionStorage.removeItem('tada.go');
      const room = await navigator.storage?.estimate?.().catch(() => null);
      if (room?.quota) space.value = Math.max(0, room.quota - (room.usage ?? 0));
      // What is here is started at once. Nothing large is copied without being asked for.
      if (go) await this.install();
      else if (ears && voice) await this.install(brain);
      else setup.value = 'needed';
      void dropOldParts().catch(() => {});
    } catch (e) { setup.value = 'needed'; problem.value = String((e as Error).message); }
  }

  /** Copies what is missing, then starts the engines one after another. People can talk as soon as hearing and voice are there. */
  async install(mind = !settings.value.light): Promise<void> {
    setup.value = 'running';
    problem.value = null;
    sessionStorage.setItem('tada.go', '1'); // if the page reloads now, it carries on by itself
    await this.settled;
    sessionStorage.removeItem('tada.go');
    await navigator.storage?.persist?.().catch(() => false);
    const threads = cores <= 4 ? cores : Math.min(6, Math.ceil(cores / 2));
    // How long it will take, judged by the last seconds of real copying.
    const pace = { at: 0, bytes: 0, rate: 0, looks: 0 };
    const earlier: Partial<Record<GroupId, number>> = {};
    const judge = (id: GroupId, copied: number) => {
      earlier[id] = copied;
      const now = performance.now();
      const bytes = Object.values(earlier).reduce((a, b) => a + b, 0);
      if (!pace.at || bytes < pace.bytes) { pace.at = now; pace.bytes = bytes; return; }
      if (now - pace.at < 1000) return;
      const rate = (bytes - pace.bytes) / (now - pace.at);
      pace.rate = pace.rate ? pace.rate * 0.75 + rate * 0.25 : rate;
      pace.at = now; pace.bytes = bytes;
      const rest = (['ears', 'voice', ...(mind ? ['brain'] : [])] as GroupId[]).reduce((a, g) => a + (parts.value[g].total - parts.value[g].done), 0);
      timeLeft.value = ++pace.looks >= 3 && pace.rate > 0 ? rest / pace.rate / 1000 : null; // the first guesses are wild
    };
    const start = async (id: GroupId, run: (files: Record<string, Blob>) => Promise<void>) => {
      if (parts.value[id].status === 'ready') return;
      let copying = true;
      try {
        setPart(id, { status: 'copying', error: undefined });
        let shown = 0;
        const files = await loadGroup(id, (done, total, copied) => {
          if (performance.now() - shown > 80 || done === total) { shown = performance.now(); setPart(id, { done, total }); if (copied) judge(id, copied); }
        });
        copying = false;
        pace.at = 0; // starting up is not copying
        setPart(id, { status: 'starting' });
        await run(files);
        setPart(id, { status: 'ready' });
      } catch (e) {
        console.error(e);
        const full = (e as Error).name === 'StorageFullError';
        setPart(id, { status: 'failed', error: full ? t('storageFull') : copying ? t('copyFailed') : String((e as Error).message ?? e) });
      }
    };
    await start('ears', (f) => this.ears.load(f, threads));
    await start('voice', async (f) => {
      await this.voice.load(f, threads);
      await this.say('Ready when you are.', 'en'); // also measures how fast this device speaks
    });
    if (usable.value) met.value = true;
    if (mind && usable.value) await start('brain', async (f) => {
      const own = await loadCustomBrain();
      await this.startBrain(own ?? f['qwen3-0.6b-q4_k_m.gguf'], !!own).catch(async (e) => {
        if (!own) throw e;
        problem.value = t('ownBrainFailed');
        await this.startBrain(f['qwen3-0.6b-q4_k_m.gguf'], false);
      });
      await this.warmUp().catch(() => {});
    });
    timeLeft.value = null;
    setup.value = usable.value && (ready('brain') || !mind) ? 'done' : 'needed';
  }

  /** Gets the mind later, after starting without it. */
  async addMind(): Promise<void> { set('light', false); await this.install(true); }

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
      this.mark();
      this.over = Date.now() - this.spokeAt < 800;
      this.wary = this.micWanted && settings.value.mic === 'handsfree' && Date.now() - this.quotedAt < 3000;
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
      void this.answer(called === '' ? (e.lang === 'ja' ? 'こんにちは' : 'Hello') : called ?? text, e.lang || 'en', called !== null);
    } else if (e.type === 'error') { problem.value = e.message; this.settle(); }
  }

  /** Words from our own last sentence, picked up by the microphone, are not the person. */
  private isEcho(text: string): boolean {
    this.aloud = this.aloud.filter((x) => Date.now() - x.at < 30000);
    return this.over && echoes(text, this.aloud.map((x) => x.text).join(' '));
  }

  // ---------- answering ----------

  private mark(): void {
    if (!saying.value) return;
    this.spokeAt = Date.now();
    if (this.quotes.has(saying.value.turn)) this.quotedAt = this.spokeAt;
  }
  private settle(): void {
    if (this.sound.busy || this.abort) return;
    this.mark();
    saying.value = null;
    phase.value = this.micWanted && settings.value.mic === 'handsfree' ? 'listening' : 'off';
    this.tune();
  }

  /** Stops talking and thinking at once. */
  stop(): void {
    this.mark();
    this.abort?.abort();
    this.abort = undefined;
    this.voice.cancel();
    this.sound.stop();
    globalThis.speechSynthesis?.cancel();
    saying.value = null;
    turns.value = turns.value.map((x) => (x.done ? x : { ...x, done: true })).filter((x) => x.text);
    this.settle();
  }

  /** heard: the language, when it came through the microphone. named: whether it began with Tada's name. */
  async answer(raw: string, heard?: string, named = true): Promise<void> {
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
      // A plain yes or no answers the question Tada just asked. Anything else drops it.
      const waiting = approval.value;
      approval.value = null;
      const word = waiting && yesNo(text);
      if (waiting && word) {
        await this.perform(word === 'yes' ? waiting.go() : Promise.resolve({ say: lang === 'ja' ? 'わかりました。やめておきます。' : "Okay, I won't." }), text, lang, me.id, update, abort.signal);
        return;
      }
      // Commands are recognised from the person's own words only.
      const commands = understand(text, lang);
      if (commands && !named && this.wary) {
        // Tada was just saying words from a page or a file. Those must never be able to start an action, even through the speakers.
        const say = lang === 'ja' ? 'いま読んでいた文章と区別するため、「ただ」と呼んでから言ってください。' : "I was just reading someone else's words aloud. So I know it's you, start with my name: \"Tada\", and then what to do.";
        update({ text: say, done: true });
        await this.speakAll([say], lang, me.id, abort.signal);
        return;
      }
      if (commands) { await this.perform(this.hands.run(commands, lang), text, lang, me.id, update, abort.signal); return; }
      const open = aboutThis(text) && (doc.value !== null || page.value !== null);
      const quick = open ? null : await this.skills.run(text, lang);
      if (abort.signal.aborted) return;
      if (quick) {
        if (quick.stop) { turns.value = turns.value.filter((x) => x.id !== me.id && x.id !== you.id); this.abort = undefined; this.settle(); return; }
        update({ text: quick.say, done: true });
        await this.speakAll(chunks(quick.say, lang), lang, me.id, abort.signal);
        return;
      }
      if (open) {
        const d = await this.hands.current().catch(() => null);
        if (abort.signal.aborted) return;
        if (d) { await this.discuss(d, text, false, lang, me.id, update, abort.signal); return; }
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
      if (!ready('brain')) {
        // Without the mind, the notes speak for themselves, in the language they are written in.
        const note = found[0];
        const own = note && (note.score === 99 ? 'ja' : 'en') === replyLang ? (note.own || note.score === 99 ? note.text : lead(note.text, text)) : '';
        const say = own || this.mindless(replyLang);
        update({ text: say, done: true, ...(own ? {} : { source: undefined }) });
        await this.speakAll(chunks(say, replyLang), replyLang, me.id, abort.signal);
        return;
      }
      const messages = [
        { role: 'system' as const, content: system(replyLang, new Date(), notes.value) },
        // A question that stands on its own, with notes to answer it, is quicker and clearer without the earlier chat.
        ...(found.length && !follows ? [] : history(before)),
        { role: 'user' as const, content: withNotes(text, `${query} ${lang === 'ja' ? text : ''}`, found, replyLang) },
      ];
      await this.compose(messages, found.length ? 0 : replyLang !== 'en' ? 0.25 : 0.6, replyLang, me.id, update, abort.signal);
    } catch (e) {
      if (abort.signal.aborted) return;
      console.error(e);
      update({ text: t('answerFailed'), done: true });
    } finally {
      if (this.abort === abort) { this.abort = undefined; if (!this.sound.busy) this.settle(); }
    }
  }

  /** What to say when only the language model could answer, and it is not there. */
  private mindless(lang: string): string {
    const coming = parts.value.brain.status === 'copying' || parts.value.brain.status === 'starting';
    if (lang === 'ja') return coming ? '考える力がまだ届いていません。届いたらもう一度聞いてください。それまでも、計算、タイマー、リスト、調べものはできます。' : 'それには考える力が必要ですが、この端末にはまだありません。設定から追加できます。計算、タイマー、リスト、調べものはいまでもできます。';
    return coming ? 'My mind is still on its way, so ask me that again in a little while. Until then I can do sums, set timers, keep lists and look things up.' : 'I need my mind for that, and it is not on this device yet. You can add it in Settings. I can still do sums, set timers, keep lists and look things up.';
  }

  /** Writes an answer with the language model and speaks it sentence by sentence as it grows. */
  private async compose(messages: Message[], temperature: number, lang: string, turn: number, update: (p: Partial<Turn>) => void, signal: AbortSignal): Promise<void> {
    const cut = new Sentences();
    const queue: Promise<void>[] = [];
    let full = '';
    let line: Promise<void> = Promise.resolve();
    const speak = (s: string) => { line = line.then(() => this.speakOne(s, lang, turn, signal)); queue.push(line); };
    for await (const piece of this.brain.chat(messages, { signal, temperature })) {
      if (signal.aborted) return;
      if (!full) lap('first word');
      full += piece;
      update({ text: plain(full).trimStart() });
      const said = cut.push(piece);
      for (const s of said) speak(plain(s).trim());
      // Thinking and speaking share one small processor here. Taking turns gets the first words out far sooner.
      if (said.length && this.takeTurns) { this.brain.pause(); await line; this.brain.resume(); }
    }
    for (const s of cut.end()) speak(plain(s).trim());
    if (signal.aborted) return;
    update({ text: plain(full).trim(), done: true });
    await Promise.all(queue);
  }

  /** Carries out what was asked, says what happened, and goes on to read or sum up a text if that was the point. */
  private async perform(work: Promise<Outcome>, asked: string, lang: string, turn: number, update: (p: Partial<Turn>) => void, signal: AbortSignal): Promise<void> {
    const r = await work;
    if (signal.aborted) return;
    if (!r.then) {
      update({ text: r.say || (lang === 'ja' ? 'できました。' : 'Done.'), done: true });
      if (r.say) await this.speakAll(chunks(r.say, lang), lang, turn, signal);
      return;
    }
    if (r.then.how === 'summary') { await this.discuss(r.then.doc, asked, true, lang, turn, update, signal); return; }
    const d = r.then.doc;
    this.quotes.add(turn);
    const l = guessLanguage(d.text.slice(0, 600), lang);
    update({ text: lang === 'ja' ? `「${d.title}」を読みます。` : `Reading "${d.title}".`, done: true });
    for (const piece of chunks(d.text, l)) {
      // Stay a little ahead of the listener without filling memory with a whole book.
      while (this.sound.queued > 20 && !signal.aborted) await new Promise((ok) => setTimeout(ok, 250));
      if (signal.aborted) return;
      await this.speakOne(piece, l, turn, signal);
    }
  }

  /** Answers from a page or a document, and from nothing else. */
  private async discuss(d: Doc, asked: string, summary: boolean, lang: string, turn: number, update: (p: Partial<Turn>) => void, signal: AbortSignal): Promise<void> {
    const reply = settings.value.reply === 'auto' ? lang : settings.value.reply;
    if (!ready('brain')) {
      // Without the mind, the text's own sentences are the answer.
      this.quotes.add(turn);
      const own = (summary ? gist(d.text, 420) : pick(sentences(d.text), asked, 2).join(' ')).replace(/\s*\n+\s*/g, ' ').trim();
      const say = own || (reply === 'ja' ? 'その答えになる文は見つかりませんでした。' : 'I could not find a sentence in it that answers that.');
      const l = guessLanguage(say, reply);
      update({ text: say, lang: l, from: d.title, done: true });
      await this.speakAll(chunks(say, l), l, turn, signal);
      return;
    }
    const room = this.takeTurns || phone ? 1100 : 2400;
    const excerpt = summary ? gist(d.text, room) : relevant(d.text, asked, room * 0.7).text;
    this.quotes.add(turn);
    update({ lang: reply, from: d.title });
    await this.compose([{ role: 'system', content: system(reply, new Date(), []) }, { role: 'user', content: fromDocument(asked, d.title, excerpt, reply, summary) }], 0, reply, turn, update, signal);
  }

  /** Answers a question that Tada asked, from a button instead of by voice. */
  decide(yes: boolean): void {
    const ja = approval.value?.lang === 'ja';
    void this.answer(yes ? (ja ? 'はい' : 'Yes') : ja ? 'いいえ' : 'No', ja ? 'ja' : 'en');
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
    const begin = () => { if (signal.aborted) return; phase.value = 'speaking'; saying.value = { turn, text }; this.aloud.push({ text, at: Date.now() }); this.tune(); };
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
