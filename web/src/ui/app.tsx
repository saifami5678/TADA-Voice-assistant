import { useEffect, useState } from 'preact/hooks';
import { phase, ready, settings, type Phase } from '../app/state';
import { tada } from '../app/tada';
import { t } from '../i18n';
import { Gear, Mic, MicOff, Square } from './icons';
import { Lists, Timers } from './lists';
import { MouthMap } from './mouth-map';
import { Read } from './read';
import { SettingsDialog } from './settings';
import { Talk } from './talk';
import { Transcribe } from './transcribe';

type Tab = 'talk' | 'read' | 'transcribe' | 'lists';
const TABS: Tab[] = ['talk', 'read', 'transcribe', 'lists'];
interface InstallPrompt extends Event { prompt(): Promise<void> }

function Controls() {
  const p: Phase = phase.value;
  const hold = settings.value.mic === 'hold';
  const on = p !== 'off';
  const talking = p === 'speaking' || p === 'thinking';
  return (
    <div class="controls">
      <p class="status" role="status">{t(p)}</p>
      <div class="buttons">
        {hold
          ? <button class="mic" disabled={!ready('ears')} data-on={p === 'hearing'}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); void tada.holdStart(); }} onPointerUp={() => tada.holdEnd()} onPointerCancel={() => tada.holdEnd()} onContextMenu={(e) => e.preventDefault()}><Mic />{t('hold')}</button>
          : <button class="mic" disabled={!ready('ears')} data-on={tada.sound.micOn && on} onClick={() => { if (tada.sound.micOn) tada.mute(); else void tada.listen(); }}>{tada.sound.micOn && on ? <MicOff /> : <Mic />}{tada.sound.micOn && on ? t('mute') : t('start')}</button>}
        {talking && <button class="stop" onClick={() => tada.stop()}><Square />{t('stop')}</button>}
      </div>
      <div class="chips"><Timers compact /></div>
    </div>
  );
}

export function App() {
  const [tab, setTab] = useState<Tab>('talk');
  const [open, setOpen] = useState(false);
  const [install, setInstall] = useState<InstallPrompt | null>(null);
  const ja = settings.value.ui === 'ja';
  useEffect(() => { document.documentElement.lang = settings.value.ui; }, [ja]);
  useEffect(() => {
    const offer = (e: Event) => { e.preventDefault(); setInstall(e as InstallPrompt); };
    const typing = (e: KeyboardEvent) => /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test((e.target as HTMLElement).tagName) || !!document.querySelector('dialog[open]');
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Escape') tada.stop();
      if (e.code === 'Space' && settings.value.mic === 'hold' && !typing(e)) { e.preventDefault(); if (!e.repeat) void tada.holdStart(); }
    };
    const up = (e: KeyboardEvent) => { if (e.code === 'Space' && settings.value.mic === 'hold' && !typing(e)) tada.holdEnd(); };
    addEventListener('beforeinstallprompt', offer); addEventListener('keydown', down); addEventListener('keyup', up);
    return () => { removeEventListener('beforeinstallprompt', offer); removeEventListener('keydown', down); removeEventListener('keyup', up); };
  }, []);
  return (
    <>
      <aside class="stage">
        <h1>{ja ? <ruby>ただ<rt>tada</rt></ruby> : <ruby>Tada<rt>təˈdɑː</rt></ruby>}</h1>
        <MouthMap />
        <Controls />
      </aside>
      <main>
        <nav aria-label="Tada">
          {TABS.map((x) => <button key={x} aria-current={tab === x ? 'page' : undefined} onClick={() => setTab(x)}>{t(x)}</button>)}
          <span class="grow" />
          {install && <button class="install" onClick={() => void install.prompt().then(() => setInstall(null))}>{t('installApp')}</button>}
          <button class="icon" aria-label={t('settings')} onClick={() => setOpen(true)}><Gear /></button>
        </nav>
        {tab === 'talk' ? <Talk /> : tab === 'read' ? <Read /> : tab === 'transcribe' ? <Transcribe /> : <Lists />}
      </main>
      <SettingsDialog open={open} onClose={() => setOpen(false)} onInstall={install ? () => void install.prompt().then(() => setInstall(null)) : undefined} />
    </>
  );
}
