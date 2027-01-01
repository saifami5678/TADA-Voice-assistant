import { useEffect, useRef, useState } from 'preact/hooks';
import { caption, parts, phase, problem, ready, saying, settings, setup, turns, type PartState } from '../app/state';
import { tada } from '../app/tada';
import { t } from '../i18n';
import { Cross, Ear, Pages, Send } from './icons';
import { Pronounced } from './pronounced';

const IDEAS = {
  en: ['Why is the sky blue?', "What's 18% of 245?", 'Set a timer for 5 minutes', 'What time is it in London?', 'Define serendipity', 'Tell me a short story about a fox'],
  ja: ['富士山について教えて', '245の18パーセントは？', '5分のタイマーをセットして', 'ロンドンは今何時？', 'フランスの首都は？', '狐の短いお話をして'],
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
      <p>{t('setupBody')}</p>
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
      <p class="hint">{t('setupWifi')}</p>
    </section>
  );
}

export function Talk() {
  const end = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState('');
  const all = turns.value;
  const last = all.at(-1);
  const waiting = setup.value !== 'done';
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [all.length, last?.text, caption.value, phase.value === 'hearing']);

  const send = (text: string) => { if (!text.trim()) return; setDraft(''); void tada.answer(text); };
  const recent = all.findLastIndex((x) => x.who === 'you');
  return (
    <div class="talk">
      <div class="scroll" role="log" aria-live="polite">
        {waiting && setup.value !== 'checking' && <Setup />}
        {!waiting && !all.length && !caption.value && (
          <div class="ideas">
            <p>{t('tryThese')}</p>
            {IDEAS[settings.value.ui].map((q) => <button key={q} onClick={() => send(q)}>{q}</button>)}
          </div>
        )}
        {all.map((x, i) => {
          const latest = i >= recent && recent >= 0;
          return (
            <article key={x.id} class={`turn ${x.who}${latest ? ' latest' : ''}`} lang={x.lang}>
              <h3>{x.who === 'you' ? t('you') : t('tada')}</h3>
              <p>{x.text ? <Pronounced text={x.text} lang={x.lang} show={settings.value.ipa && latest && x.who === 'tada' && x.done} now={saying.value?.turn === x.id ? saying.value.text : null} /> : <span class="dots" aria-label={t('thinking')}><i /><i /><i /></span>}</p>
              {x.who === 'tada' && latest && x.done && x.text && (
                <footer>
                  {x.source && <span class="source">{t('source')} {x.source}</span>}
                  <button class="quiet" onClick={() => { tada.stop(); void tada.replay(x); }} disabled={!ready('voice')}><Ear />{t('sayAgain')}</button>
                  <CopyButton text={x.text} />
                </footer>
              )}
            </article>
          );
        })}
        {(phase.value === 'hearing' || caption.value) && (
          <article class="turn you latest"><h3>{t('you')}</h3><p>{caption.value || <span class="dots"><i /><i /><i /></span>}</p></article>
        )}
        {all.length > 1 && phase.value !== 'thinking' && !waiting && <button class="quiet fresh" onClick={() => { tada.stop(); turns.value = []; }}><Cross />{t('newChat')}</button>}
        <div ref={end} />
      </div>
      {problem.value && <p class="problem" role="alert">{problem.value}<button class="icon" aria-label={t('close')} onClick={() => { problem.value = null; }}><Cross /></button></p>}
      <form class="composer" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
        <input value={draft} onInput={(e) => setDraft(e.currentTarget.value)} placeholder={t('type')} aria-label={t('type')} enterkeyhint="send" autocomplete="off" />
        <button class="icon send" aria-label={t('send')} disabled={!draft.trim()}><Send /></button>
      </form>
    </div>
  );
}

export function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return <button class="quiet" onClick={() => { void navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }); }}><Pages />{done ? t('copied') : t('copy')}</button>;
}
