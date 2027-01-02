import { useEffect, useState } from 'preact/hooks';
import { dropThread, newThread, openThread, settings, threads, titleOf, turns } from '../app/state';
import { installed } from '../app/install';
import { tada } from '../app/tada';
import { workspace } from '../hands/desk';
import { t } from '../i18n';
import { Cross, Down, Gear, List, Menu, Panel, Plus, Speak, Write } from './icons';
import { InstallDialog } from './install';
import { Lists } from './lists';
import { Read } from './read';
import { SettingsDialog } from './settings';
import { Stage } from './stage';
import { Transcribe } from './transcribe';
import { Work } from './work';

type Tab = 'talk' | 'read' | 'transcribe' | 'lists';
const TOOLS = [['read', Speak], ['transcribe', Write], ['lists', List]] as const;

function Rail({ tab, go, openSettings, openGet }: { tab: Tab; go(t: Tab): void; openSettings(): void; openGet(): void }) {
  const [find, setFind] = useState('');
  const q = find.trim().toLowerCase();
  const shown = threads.value.filter((x) => !q || x.title.toLowerCase().includes(q) || x.turns.some((y) => y.text.toLowerCase().includes(q)));
  const now = titleOf(turns.value);
  return (
    <>
      <button class="new" title={t('newChat')} aria-label={t('newChat')} onClick={() => { tada.stop(); newThread(); go('talk'); }}><Plus /><span>{t('newChat')}</span></button>
      <div class="threads">
        {threads.value.length > 4 && <input type="search" value={find} onInput={(e) => setFind(e.currentTarget.value)} placeholder={t('findChat')} aria-label={t('findChat')} />}
        {now && !q && <button class="thread" aria-current={tab === 'talk' ? 'true' : undefined} onClick={() => go('talk')}><span>{now}</span></button>}
        {shown.map((x) => (
          <div class="thread" key={x.id}>
            <button onClick={() => { tada.stop(); openThread(x.id); go('talk'); }}><span>{x.title}</span></button>
            <button class="icon" aria-label={`${t('remove')}: ${x.title}`} onClick={() => dropThread(x.id)}><Cross /></button>
          </div>
        ))}
      </div>
      <nav aria-label={t('tools')}>
        {TOOLS.map(([id, Icon]) => <button key={id} title={t(id)} aria-label={t(id)} aria-current={tab === id ? 'page' : undefined} onClick={() => go(id)}><Icon /><span>{t(id)}</span></button>)}
        <button title={t('work')} aria-label={t('work')} aria-pressed={workspace.value !== null} onClick={() => { workspace.value = workspace.value ? null : 'browser'; go('talk'); }}><Panel /><span>{t('work')}</span></button>
        {!installed.value && <button title={t('getApp')} aria-label={t('getApp')} onClick={openGet}><Down /><span>{t('getApp')}</span></button>}
        <button title={t('settings')} aria-label={t('settings')} onClick={openSettings}><Gear /><span>{t('settings')}</span></button>
      </nav>
    </>
  );
}

/** settled: once the page will not reload itself any more. Until then the address keeps its question. */
export function App({ settled }: { settled: Promise<void> }) {
  const [tab, setTab] = useState<Tab>('talk');
  const [whole, setWhole] = useState(false);
  const [open, setOpen] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [get, setGet] = useState(false);
  const ja = settings.value.ui === 'ja';
  const go = (x: Tab) => { setTab(x); setDrawer(false); };
  useEffect(() => { document.documentElement.lang = settings.value.ui; }, [ja]);
  useEffect(() => {
    // Links such as ?install and ?open=read come from the guide on GitHub and from the app's own shortcuts.
    const ask = new URLSearchParams(location.search);
    const wanted = TOOLS.find(([id]) => id === ask.get('open'))?.[0];
    if (wanted) setTab(wanted);
    if (ask.has('install') && !installed.value) setGet(true);
    if (ask.has('install') || ask.has('open')) void settled.then(() => history.replaceState(null, '', location.pathname));
    const typing = (e: KeyboardEvent) => /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test((e.target as HTMLElement).tagName) || !!document.querySelector('dialog[open]');
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { tada.stop(); setDrawer(false); }
      if (e.code === 'Space' && settings.value.mic === 'hold' && !typing(e)) { e.preventDefault(); if (!e.repeat) void tada.holdStart(); }
    };
    const up = (e: KeyboardEvent) => { if (e.code === 'Space' && settings.value.mic === 'hold' && !typing(e)) tada.holdEnd(); };
    addEventListener('keydown', down); addEventListener('keyup', up);
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); };
  }, []);
  const working = workspace.value !== null && tab === 'talk';
  return (
    <div class="app" data-working={working} data-drawer={drawer}>
      <aside class="rail">
        <h1>{ja ? <ruby>ただ<rt>tada</rt></ruby> : <ruby>Tada<rt>təˈdɑː</rt></ruby>}</h1>
        <button class="icon menu" aria-label={t('menu')} aria-expanded={drawer} onClick={() => setDrawer(!drawer)}>{drawer ? <Cross /> : <Menu />}</button>
        <div class="inside"><Rail tab={tab} go={go} openSettings={() => { setOpen(true); setDrawer(false); }} openGet={() => { setGet(true); setDrawer(false); }} /></div>
      </aside>
      <main>{tab === 'talk' ? <Stage whole={whole} setWhole={setWhole} onGet={() => setGet(true)} /> : tab === 'read' ? <Read /> : tab === 'transcribe' ? <Transcribe /> : <Lists />}</main>
      {working && <Work covered={open || drawer || get} />}
      <SettingsDialog open={open} onClose={() => setOpen(false)} onGet={installed.value ? undefined : () => { setOpen(false); setGet(true); }} />
      <InstallDialog open={get} onClose={() => setGet(false)} />
    </div>
  );
}
