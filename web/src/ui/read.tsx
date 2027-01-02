import { useRef, useState } from 'preact/hooks';
import { phase, ready, set, settings } from '../app/state';
import { tada } from '../app/tada';
import { SPOKEN, chunks, guessLanguage, plain } from '../lib/speakable';
import { toWav } from '../lib/dsp';
import { t } from '../i18n';

export const VOICES = Array.from({ length: 10 }, (_, i) => i);
/** The bundle holds five women's voices, then five men's. */
export const voiceName = (i: number) => `${i < 5 ? t('female') : t('male')} ${(i % 5) + 1}`;
export const langName = (l: string) => new Intl.DisplayNames(settings.value.ui, { type: 'language' }).of(l) ?? l;
export const download = (b: Blob, name: string) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(b); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
};

export function VoicePicker() {
  return (
    <label>{t('voiceLabel')}
      <select value={settings.value.voice} onChange={(e) => set('voice', Number(e.currentTarget.value))}>{VOICES.map((i) => <option key={i} value={i}>{voiceName(i)}</option>)}</select>
    </label>
  );
}
export function SpeedPicker() {
  return (
    <label>{t('speed')} <output>{settings.value.speed.toFixed(2)}×</output>
      <input type="range" min="0.7" max="1.6" step="0.05" value={settings.value.speed} onInput={(e) => set('speed', Number(e.currentTarget.value))} />
    </label>
  );
}

export function Read() {
  const [text, setText] = useState('');
  const [lang, setLang] = useState('auto');
  const [work, setWork] = useState<{ done: number; of: number; kind: 'play' | 'save' } | null>(null);
  const [now, setNow] = useState('');
  const [error, setError] = useState('');
  const job = useRef(0);

  const halt = () => { job.current++; tada.stop(); setWork(null); setNow(''); };
  const run = async (kind: 'play' | 'save') => {
    halt();
    const id = ++job.current;
    const clean = plain(text);
    const l = lang === 'auto' ? guessLanguage(clean, settings.value.ui) : lang;
    const bits = chunks(clean, l);
    if (!bits.length) return;
    setError('');
    if (!(SPOKEN as readonly string[]).includes(l)) { setError(`${langName(l)}: ${t('voiceLabel')} ✕`); return; }
    await tada.sound.unlock();
    const made: Float32Array[] = [];
    let rate = 44100;
    try {
      for (let i = 0; i < bits.length; i++) {
        setWork({ done: i, of: bits.length, kind });
        // Stay a little ahead of the listener without filling memory with a whole book.
        while (kind === 'play' && tada.sound.queued > 25 && job.current === id) await new Promise((r) => setTimeout(r, 250));
        if (job.current !== id) return;
        const a = await tada.say(bits[i], l);
        if (job.current !== id || !a) return;
        rate = a.rate;
        if (kind === 'play') tada.sound.play(a.samples, a.rate, () => { if (job.current === id) { phase.value = 'speaking'; setNow(bits[i]); } }, 0.25);
        else made.push(a.samples, new Float32Array(Math.round(rate * 0.3)));
      }
      setWork(null);
      if (kind === 'save') {
        const all = new Float32Array(made.reduce((n, x) => n + x.length, 0));
        let at = 0;
        for (const x of made) { all.set(x, at); at += x.length; }
        download(toWav(all, rate), 'tada.wav');
      }
    } catch (e) { setWork(null); setError(String((e as Error).message)); }
  };
  const busy = !!work || phase.value === 'speaking';
  return (
    <div class="page">
      <h2>{t('readTitle')}</h2>
      <textarea value={text} onInput={(e) => setText(e.currentTarget.value)} placeholder={t('readPlaceholder')} aria-label={t('readTitle')} />
      <div class="row">
        <label>{t('language')}
          <select value={lang} onChange={(e) => setLang(e.currentTarget.value)}>
            <option value="auto">{t('detect')}</option>
            {[...SPOKEN].map((l) => [l, langName(l)] as const).sort((a, b) => a[1].localeCompare(b[1])).map(([l, n]) => <option key={l} value={l}>{n}</option>)}
          </select>
        </label>
        <VoicePicker /><SpeedPicker />
      </div>
      <div class="actions">
        {busy ? <button class="primary" onClick={halt}>{t('stop')}</button> : <button class="primary" disabled={!ready('voice') || !text.trim()} onClick={() => void run('play')}>{t('readGo')}</button>}
        <button disabled={!ready('voice') || !text.trim() || !!work} onClick={() => void run('save')}>{t('readSave')}</button>
        {work && <span class="hint">{t('making')} {work.done + 1} / {work.of}</span>}
      </div>
      {!ready('voice') && <p class="hint">{t('needVoice')}</p>}
      {error && <p class="error" role="alert">{error}</p>}
      {now && <p class="reading" aria-live="off">{now}</p>}
    </div>
  );
}
