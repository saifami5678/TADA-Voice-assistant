import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { brainInfo, parts, problem, ready, set, settings, usable, type Power, type Settings } from '../app/state';
import { desktop, page } from '../hands/reach';
import { tada } from '../app/tada';
import { keepCustomBrain, looksLikeModel, removeCustomBrain } from '../app/custom-brain';
import { isDesktop, removeAll } from '../lib/store';
import { SPOKEN } from '../lib/speakable';
import { t } from '../i18n';
import { Cross } from './icons';
import { SpeedPicker, VoicePicker, langName } from './read';

const Check = ({ k, children, hint }: { k: { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings]; children: ComponentChildren; hint?: string }) => (
  <label class="check"><input type="checkbox" checked={settings.value[k]} onChange={(e) => set(k, e.currentTarget.checked)} /><span>{children}{hint && <small>{hint}</small>}</span></label>
);

export function SettingsDialog({ open, onClose, onGet }: { open: boolean; onClose(): void; onGet?: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState('');
  const [sure, setSure] = useState(false);
  const [forgot, setForgot] = useState(false);
  const s = settings.value;
  useEffect(() => { if (open) ref.current?.showModal(); else ref.current?.close(); setSure(false); setForgot(false); setNote(''); }, [open]);

  const own = async (f?: File) => {
    if (!f) return;
    if (!(await looksLikeModel(f))) { setNote(t('notModel')); return; }
    setNote(t('starting'));
    try { await tada.startBrain(f, true); } catch { setNote(t('ownBrainFailed')); await tada.install(); return; }
    setNote((await keepCustomBrain(f, (p) => setNote(`${Math.round(p * 100)}%`))) ? t('ready') : t('notKept'));
  };
  const preview = async () => {
    tada.stop();
    await tada.sound.unlock();
    const a = await tada.say(s.ui === 'ja' ? 'こんにちは。ただです。今日は何をしましょうか？' : "Hi, I'm Tada. This is how I sound.", s.ui);
    if (a) tada.sound.play(a.samples, a.rate);
  };
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }} aria-labelledby="settings-title">
      <div class="sheet">
        <header><h2 id="settings-title">{t('settings')}</h2><button class="icon" aria-label={t('close')} onClick={onClose}><Cross /></button></header>

        <label>{t('appLanguage')}<select value={s.ui} onChange={(e) => set('ui', e.currentTarget.value as 'en')}><option value="en">English</option><option value="ja">日本語</option></select></label>

        {onGet && <button class="primary" onClick={onGet}>{t('getApp')}</button>}

        <h3>{t('sMay')}</h3>
        <p class="hint">{t('sMayHint')}</p>
        {(['web', 'apps', 'files'] as Power[]).filter((k) => k !== 'apps' || desktop).map((k) => (
          <label key={k}>{t(`may_${k}`)}<select value={s.may[k]} onChange={(e) => set('may', { ...s.may, [k]: e.currentTarget.value as 'ask' })}><option value="ask">{t('mAsk')}</option><option value="yes">{t('mYes')}</option><option value="no">{t('mNo')}</option></select></label>
        ))}
        {desktop && <div class="actions"><button onClick={() => void desktop!.do('browser.forget').then(() => { page.value = null; setForgot(true); })}>{t('forgetWeb')}</button>{forgot && <span class="hint" role="status">{t('forgotten')}</span>}</div>}

        <h3>{t('sVoice')}</h3>
        <div class="row"><VoicePicker /><SpeedPicker />
          <label>{t('quality')}<select value={s.quality} onChange={(e) => set('quality', e.currentTarget.value as 'auto')}><option value="auto">{t('qAuto')}</option><option value="fast">{t('qFast')}</option><option value="best">{t('qBest')}</option></select></label>
        </div>
        <button disabled={!ready('voice')} onClick={() => void preview()}>{t('preview')}</button>
        <Check k="speakReplies">{t('speakReplies')}</Check>
        <div class="field"><span>{t('sayAs')}</span><small>{t('sayAsHint')}</small>
          {s.sayAs.map((x, i) => (
            <div class="pair" key={i}>
              <input value={x.from} placeholder={t('written')} aria-label={t('written')} onInput={(e) => set('sayAs', s.sayAs.map((y, k) => (k === i ? { ...y, from: e.currentTarget.value } : y)))} />
              <input value={x.to} placeholder={t('spoken')} aria-label={t('spoken')} onInput={(e) => set('sayAs', s.sayAs.map((y, k) => (k === i ? { ...y, to: e.currentTarget.value } : y)))} />
              <button class="icon" aria-label={t('remove')} onClick={() => set('sayAs', s.sayAs.filter((_, k) => k !== i))}><Cross /></button>
            </div>
          ))}
          <button onClick={() => set('sayAs', [...s.sayAs, { from: '', to: '' }])}>{t('add')}</button>
        </div>

        <h3>{t('sListening')}</h3>
        <label>{t('micMode')}<select value={s.mic} onChange={(e) => { tada.mute(); set('mic', e.currentTarget.value as 'hold'); }}><option value="handsfree">{t('handsfree')}</option><option value="hold">{t('holdMode')}</option></select></label>
        <Check k="interrupt" hint={t('interruptHint')}>{t('interrupt')}</Check>
        <Check k="wake">{t('wake')}</Check>

        <h3>{t('sAnswers')}</h3>
        <label>{t('replyIn')}<select value={s.reply} onChange={(e) => set('reply', e.currentTarget.value)}><option value="auto">{t('sameLanguage')}</option>{SPOKEN.map((l) => <option key={l} value={l}>{langName(l)}</option>)}</select></label>
        <Check k="ipa">{t('showIpa')}</Check>

        <h3>{t('sDevice')}</h3>
        {!isDesktop && usable.value && parts.value.brain.status === 'absent' && <div class="field"><span>{t('mindMissing')}</span><button onClick={() => { onClose(); void tada.addMind(); }}>{t('mindGet')} ({Math.round(parts.value.brain.total / 1e6)} MB)</button></div>}
        {brainInfo.value && <p>{brainInfo.value.name} {t('runsOn')} {brainInfo.value.gpu ? t('gpu') : t('cpu')}</p>}
        <Check k="calm">{t('calm')}</Check>
        <Check k="gpu" hint={t('restartNeeded')}>{t('useGpu')}</Check>
        <div class="field"><span>{t('ownBrain')}</span><small>{t('ownBrainHint')}</small>
          <div class="actions">
            <button disabled={!ready('brain')} onClick={() => pick.current?.click()}>{t('chooseFile')}</button>
            {brainInfo.value?.custom && <button onClick={() => void removeCustomBrain().then(() => location.reload())}>{t('useBuiltIn')}</button>}
            <input ref={pick} type="file" accept=".gguf" hidden onChange={(e) => { void own(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
            {note && <span class="hint" role="status">{note}</span>}
          </div>
        </div>
        {!isDesktop && (sure
          ? <div class="field"><p>{t('removeConfirm')}</p><div class="actions"><button class="danger" onClick={() => void (async () => {
            try { await removeAll(); await removeCustomBrain(); for (const k of Object.keys(localStorage)) if (k.startsWith('tada.')) localStorage.removeItem(k); location.reload(); } catch (e) { problem.value = String(e); }
          })()}>{t('removeYes')}</button><button onClick={() => setSure(false)}>{t('cancel')}</button></div></div>
          : <button class="quiet" onClick={() => setSure(true)}>{t('removeModels')}</button>)}
        <p><a href="./licences.html" target="_blank" rel="noopener">{t('licences')}</a></p>
      </div>
    </dialog>
  );
}
