import { useEffect, useRef, useState } from 'preact/hooks';
import { phase, problem, ready } from '../app/state';
import { tada } from '../app/tada';
import type { Segment } from '../engines/ears';
import { resample } from '../lib/dsp';
import { t } from '../i18n';
import { CopyButton } from './stage';
import { download } from './read';

const stamp = (s: number, sep = ',') => {
  const ms = Math.round(s * 1000);
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}${sep}${p(ms % 1000, 3)}`;
};
export const toSrt = (xs: Segment[]) => xs.map((s, i) => `${i + 1}\n${stamp(s.from)} --> ${stamp(s.to)}\n${s.text}\n`).join('\n');

export function Transcribe() {
  const [lines, setLines] = useState<Segment[]>([]);
  const [live, setLive] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');
  const pick = useRef<HTMLInputElement>(null);
  const began = useRef(0);
  const text = lines.map((l) => l.text).join('\n');

  const stop = () => { tada.dictate = null; tada.mute(); setLive(false); };
  useEffect(() => () => { if (tada.dictate) stop(); }, []);
  const start = async () => {
    tada.stop();
    setError('');
    began.current = performance.now();
    tada.dictate = (said, lang) => {
      const to = (performance.now() - began.current) / 1000;
      setLines((x) => [...x, { text: said, lang, from: Math.max(x.at(-1)?.to ?? 0, to - said.length * 0.07), to }]);
    };
    if (await tada.listen()) setLive(true); else tada.dictate = null;
  };
  const open = async (file?: File) => {
    if (!file) return;
    setError('');
    setProgress(0);
    try {
      const { samples, rate } = await tada.sound.decode(file);
      setLines([]);
      await tada.ears.file(resample(samples, rate, 16000), 'auto', (s) => setLines((x) => [...x, s]), setProgress);
    } catch { setError(t('transBad')); }
    setProgress(null);
  };
  return (
    <div class="page" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void open(e.dataTransfer?.files[0]); }}>
      <h2>{t('transTitle')}</h2>
      <p>{t('transBody')}</p>
      <div class="actions">
        {live ? <button class="primary" onClick={stop}>{t('transStop')}</button> : <button class="primary" disabled={!ready('ears') || progress !== null} onClick={() => void start()}>{t('transRecord')}</button>}
        <button disabled={!ready('ears') || live || progress !== null} onClick={() => pick.current?.click()}>{t('transFile')}</button>
        <input ref={pick} type="file" accept="audio/*,video/*" hidden onChange={(e) => { void open(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
      </div>
      {!ready('ears') && <p class="hint">{t('needEars')}</p>}
      {progress !== null && <progress class="wide" max={1} value={progress} aria-label={t('transcribe')} />}
      {(error || problem.value) && <p class="error" role="alert">{error || problem.value}</p>}
      <div class="script" aria-live="polite">
        {lines.length ? lines.map((l, i) => <p key={i} lang={l.lang}><time>{stamp(l.from, '.').slice(3, 8)}</time>{l.text}</p>) : <p class="hint">{live && phase.value === 'hearing' ? t('hearing') : t('transEmpty')}</p>}
      </div>
      {lines.length > 0 && (
        <div class="actions">
          <CopyButton text={text} />
          <button class="quiet" onClick={() => download(new Blob([text + '\n'], { type: 'text/plain' }), 'tada.txt')}>{t('saveTxt')}</button>
          <button class="quiet" onClick={() => download(new Blob([toSrt(lines)], { type: 'text/plain' }), 'tada.srt')}>{t('saveSrt')}</button>
          <button class="quiet" onClick={() => setLines([])}>{t('clear')}</button>
        </div>
      )}
    </div>
  );
}
