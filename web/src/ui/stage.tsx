import { useEffect, useRef, useState } from 'preact/hooks';
import { brainInfo, caption, met, newThread, parts, phase, problem, ready, saying, settings, setup, turns, type PartState, type Turn } from '../app/state';
import { tada } from '../app/tada';
import { workspace } from '../hands/desk';
import { approval, offer } from '../hands/hands';
import { desktop } from '../hands/reach';
import { t } from '../i18n';
import { Cross, Ear, Mic, MicOff, Pages, Plus, Send, Square } from './icons';
import { Timers } from './lists';
import { Plate, vowel } from './plate';
import { Pronounced } from './pronounced';

const IDEAS = {
  en: { talk: ['Why is the sky blue?', 'Tell me a short story about a fox'], exact: ["What's 18% of 245?", 'Set a timer for 5 minutes'], web: ['Open Wikipedia and search for octopus', 'Summarize this page'], laptop: ['Find my history essay', 'Open the calculator'] },
  ja: { talk: ['富士山について教えて', '狐の短いお話をして'], exact: ['245の18パーセントは？', '5分のタイマーをセットして'], web: ['ウィキペディアを開いて、富士山を検索して', 'このページを要約して'], laptop: ['「作文」というファイルを探して', '電卓を開いて'] },
};
export const size = (n: number) => `${Math.round(n / 1e6)} MB`;

function Setup() {
  const p = parts.value;
  const total = p.ears.total + p.voice.total + p.brain.total;
  const running = setup.value === 'running';
  const failed = Object.values(p).some((x) => x.status === 'failed');
  const word = (x: PartState) => x.status === 'ready' ? t('ready') : x.status === 'starting' ? t('starting') : x.status === 'failed' ? t('failed')
    : x.status === 'copying' ? `${Math.round(x.done / 1e6)} / ${size(x.total)}` : running ? t('waiting') : size(x.total);
  return (
    <section class="setup" aria-labelledby="setup-title">
      <h2 id="setup-title">{t('setupTitle')}</h2>
      <p>{desktop ? t('setupDesktop') : t('setupBody')}</p>
      <ul>
        {(['ears', 'voice', 'brain'] as const).map((id) => (
          <li key={id} data-status={p[id].status}>
            <span class="name">{t(id)}</span><span class="amount">{word(p[id])}</span>
            <progress max={1} value={p[id].status === 'ready' || p[id].status === 'starting' ? 1 : p[id].total ? p[id].done / p[id].total : 0} aria-label={t(id)} />
            {p[id].error && <p class="error">{p[id].error}</p>}
          </li>
        ))}
      </ul>
      {!running && <button class="primary" onClick={() => void tada.install()}>{failed ? t('setupRetry') : `${t('setupButton')} (${size(total)})`}</button>}
      {!desktop && <p class="hint">{t('setupWifi')}</p>}
    </section>
  );
}

export function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return <button class="quiet" onClick={() => { void navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }); }}><Pages />{done ? t('copied') : t('copy')}</button>;
}
const Waiting = () => <span class="dots" aria-label={t('thinking')}><i /><i /><i /></span>;

/** Pronunciation needs room. Where there is little, long answers go without it and are set smaller. */
const tight = () => workspace.value !== null || innerWidth < 821;
function Words({ x, big }: { x: Turn; big: boolean }) {
  const now = saying.value?.turn === x.id ? saying.value.text : null;
  return x.text ? <Pronounced text={x.text} lang={x.lang} show={big && settings.value.ipa && x.who === 'tada' && x.done && x.text.length < (tight() ? 130 : 420)} now={now} /> : <Waiting />;
}

/** Everything said so far, as plain reading. */
function Transcript() {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [turns.value.length]);
  return (
    <div class="transcript" tabIndex={0}>
      {turns.value.map((x) => <article key={x.id} class={`turn ${x.who}`} lang={x.lang}><h3>{x.who === 'you' ? t('you') : t('tada')}</h3><p>{x.text || <Waiting />}</p></article>)}
      <div ref={end} />
    </div>
  );
}

function Dock() {
  const [draft, setDraft] = useState('');
  const p = phase.value;
  const hold = settings.value.mic === 'hold';
  const live = tada.sound.micOn && p !== 'off';
  const send = () => { const text = draft; if (!text.trim()) return; setDraft(''); void tada.answer(text); };
  return (
    <form class="dock" onSubmit={(e) => { e.preventDefault(); send(); }}>
      {hold
        ? <button type="button" class="mic" disabled={!ready('ears')} data-on={p === 'hearing'} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); void tada.holdStart(); }} onPointerUp={() => tada.holdEnd()} onPointerCancel={() => tada.holdEnd()} onContextMenu={(e) => e.preventDefault()}><Mic /><span>{t('hold')}</span></button>
        : <button type="button" class="mic" disabled={!ready('ears')} data-on={live} onClick={() => { if (tada.sound.micOn) tada.mute(); else void tada.listen(); }}>{live ? <MicOff /> : <Mic />}<span>{live ? t('mute') : t('start')}</span></button>}
      <input value={draft} onInput={(e) => setDraft(e.currentTarget.value)} placeholder={t('type')} aria-label={t('type')} enterkeyhint="send" autocomplete="off" />
      {draft.trim() || !(p === 'speaking' || p === 'thinking')
        ? <button class="icon send" aria-label={t('send')} disabled={!draft.trim()}><Send /></button>
        : <button type="button" class="stop" onClick={() => tada.stop()}><Square /><span>{t('stop')}</span></button>}
    </form>
  );
}

export function Stage({ whole, setWhole }: { whole: boolean; setWhole(v: boolean): void }) {
  const all = turns.value;
  const p = phase.value;
  const ui = settings.value.ui;
  const line = useRef<HTMLDivElement>(null);
  const you = all.findLast((x) => x.who === 'you');
  const last = all.at(-1);
  const me = last?.who === 'tada' ? last : undefined;
  // The set-up panel is for the first visit, or when something has to be copied again. After that, waking up is just a word in the corner.
  const settingUp = setup.value === 'needed' || (setup.value === 'running' && (!met.value || Object.values(parts.value).some((x) => x.status === 'copying' || x.status === 'failed')));
  const hearing = p === 'hearing' || !!caption.value;
  const fresh = !settingUp && setup.value !== 'checking' && !all.length && !hearing;
  // Long answers scroll by themselves, so the words being spoken stay in view.
  useEffect(() => { line.current?.querySelector('.now')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [saying.value?.text]);
  useEffect(() => { if (!me?.done) line.current?.scrollTo({ top: line.current.scrollHeight }); }, [me?.text]);

  const status = setup.value === 'done' ? t(p) : setup.value === 'running' ? t('starting') : '';
  return (
    <div class="talk" data-ready={setup.value === 'done'} data-phase={p} data-count={all.filter((x) => x.who === 'tada').length} data-busy={!!me && !me.done}>
      <Plate />
      <header class="bar">
        <p class="status" role="status">{status}</p>
        {all.length > 0 && <button class="quiet" aria-pressed={whole} onClick={() => setWhole(!whole)}>{whole ? t('faceToFace') : t('whole')}</button>}
        {all.length > 0 && <button class="quiet fresh" onClick={() => { tada.stop(); newThread(); setWhole(false); }}><Plus /><span>{t('newChat')}</span></button>}
      </header>
      {whole && all.length ? <Transcript /> : <>
        <section class="side tada" aria-live="polite" lang={me?.lang ?? ui}>
          {settingUp ? <Setup /> : <>
            <h2>{t('tada')} {p === 'speaking' && vowel.value && <span class="vowel" aria-hidden="true">{vowel.value}</span>}</h2>
            <div class="line" ref={line}>{me ? <p data-long={me.text.length > (tight() ? 130 : 220)}><Words x={me} big /></p> : <p>{setup.value === 'checking' ? t('checking') : t('hello')}</p>}</div>
            {approval.value && me?.done && (
              <div class="choice" role="group" aria-label={approval.value.text}>
                <button class="primary" onClick={() => tada.decide(true)}>{approval.value.yes}</button><button onClick={() => tada.decide(false)}>{approval.value.no}</button><span class="hint">{t('orSay')}</span>
              </div>
            )}
            {offer.value && <div class="choice"><a class="primary" href={offer.value.url} target="_blank" rel="noopener noreferrer" onClick={() => { offer.value = null; }}>{t('openIt')} {offer.value.name}</a></div>}
            {me?.done && me.text && !approval.value && (
              <footer>
                <button class="quiet" disabled={!ready('voice')} onClick={() => { tada.stop(); void tada.replay(me); }}><Ear />{t('sayAgain')}</button>
                <CopyButton text={me.text} />
                {me.source && <span class="source">{t('source')} {me.source}</span>}
                {me.from && <span class="source">{t('from')} {me.from}</span>}
              </footer>
            )}
          </>}
        </section>
        <div class="gap" />
        <section class="side you" lang={you?.lang ?? ui}>
          {fresh ? (
            <div class="ideas">
              {(Object.entries(IDEAS[ui]) as [keyof (typeof IDEAS)['en'], string[]][]).filter(([k]) => k !== 'laptop' || desktop).map(([k, qs]) => (
                <div key={k}><h3>{t(`idea_${k}`)}</h3>{qs.map((q) => <button key={q} onClick={() => void tada.answer(q)}>{q}</button>)}</div>
              ))}
            </div>
          ) : (hearing || you) && <>
            <h2>{t('you')} {p === 'hearing' && vowel.value && <span class="vowel" aria-hidden="true">{vowel.value}</span>}</h2>
            <div class="line"><p>{hearing ? caption.value || <Waiting /> : you!.text}</p></div>
          </>}
        </section>
      </>}
      <div class="chips"><Timers compact /></div>
      {problem.value && <p class="problem" role="alert">{problem.value}<button class="icon" aria-label={t('close')} onClick={() => { problem.value = null; }}><Cross /></button></p>}
      <Dock />
      {brainInfo.value && <span hidden data-gpu={brainInfo.value.gpu} />}
    </div>
  );
}
