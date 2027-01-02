import { useEffect, useRef, useState } from 'preact/hooks';
import { settings } from '../app/state';
import { tada } from '../app/tada';
import { activity, doc, files, workspace, type Found } from '../hands/desk';
import { canPick, folderName, forgetFolder, pickFolder } from '../hands/folder';
import { checkLink, desktop, inBrowser, link, page } from '../hands/reach';
import { address, searchUrl } from '../hands/sites';
import { t } from '../i18n';
import { Back, Cross, Forward, Hash, Out, Reload } from './icons';

/** Ask as if the person had said it, so buttons and voice do exactly the same thing. */
const ask = (en: string, ja: string) => void tada.answer(settings.value.ui === 'ja' ? ja : en, settings.value.ui);

function AddressBar() {
  const [text, setText] = useState('');
  const p = page.value;
  useEffect(() => setText(p?.url ?? ''), [p?.url]);
  const go = () => { const url = address(text) ?? searchUrl(text); if (text.trim()) void inBrowser('browser.open', { url }); };
  return (
    <form class="address" onSubmit={(e) => { e.preventDefault(); go(); (document.activeElement as HTMLElement)?.blur(); }}>
      <button type="button" class="icon" aria-label={t('wBack')} disabled={!p?.back} onClick={() => void inBrowser('browser.go', { to: 'back' })}><Back /></button>
      <button type="button" class="icon" aria-label={t('wForward')} disabled={!p?.forward} onClick={() => void inBrowser('browser.go', { to: 'forward' })}><Forward /></button>
      <button type="button" class="icon" aria-label={t('wReload')} disabled={!p} onClick={() => void inBrowser('browser.go', { to: 'reload' })}><Reload /></button>
      <input value={text} onInput={(e) => setText(e.currentTarget.value)} onFocus={(e) => e.currentTarget.select()} placeholder={t('wAddress')} aria-label={t('wAddress')} spellcheck={false} />
      <button type="button" class="icon" aria-label={t('wNumbers')} title={t('wNumbers')} disabled={!p} onClick={() => ask('Show numbers', '番号を表示して')}><Hash /></button>
      <button type="button" class="icon" aria-label={t('wOut')} title={t('wOut')} disabled={!p} onClick={() => void desktop!.do('browser.external')}><Out /></button>
    </form>
  );
}

/** The desktop browser is a real window layer. This tells it exactly where to sit, and when to hide. */
function View({ covered }: { covered: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const open = !!page.value;
  useEffect(() => {
    if (!desktop) return;
    const el = ref.current!;
    const put = () => { const r = el.getBoundingClientRect(); void desktop!.do('browser.show', { bounds: covered || !open ? null : { x: r.x, y: r.y, width: r.width, height: r.height } }); };
    const watch = new ResizeObserver(put);
    watch.observe(el); addEventListener('resize', put); put();
    const settle = setTimeout(put, 350);
    return () => { watch.disconnect(); removeEventListener('resize', put); clearTimeout(settle); void desktop!.do('browser.show', { bounds: null }); };
  }, [covered, open]);
  return <div class="view" ref={ref}>{!open && <div class="empty"><h3>{t('wBrowserTitle')}</h3><p>{t('wBrowserBody')}</p></div>}{covered && open && <div class="empty"><p>{page.value!.title}</p></div>}</div>;
}

function LinkPanel() {
  const state = link.value;
  const p = page.value;
  useEffect(() => { void checkLink().then((s) => { if (s === 'on') void inBrowser('browser.state'); }); }, [state]);
  return (
    <div class="sheet">
      {state === 'on' ? <>
        <h3>{t('lOn')}</h3>
        {p ? <p class="current"><b>{p.title || p.url}</b><span>{p.url.replace(/^https?:\/\//, '')}</span></p> : <p>{t('lNoPage')}</p>}
        <div class="actions">
          <button disabled={!p} onClick={() => ask('Summarize this page', 'このページを要約して')}>{t('aSummary')}</button>
          <button disabled={!p} onClick={() => ask('Read this page aloud', 'このページを読み上げて')}>{t('aRead')}</button>
          <button disabled={!p} onClick={() => ask('Show numbers', '番号を表示して')}>{t('wNumbers')}</button>
        </div>
      </> : state === 'off' ? <><h3>{t('lOff')}</h3><p>{t('lOffBody')}</p><button onClick={() => void checkLink()}>{t('lCheck')}</button></> : <>
        <h3>{t('lMissing')}</h3><p>{t('lMissingBody')}</p>
        <ol><li><a href="./tada-link.zip" download>{t('lStep1')}</a></li><li>{t('lStep2')}</li><li>{t('lStep3')}</li><li>{t('lStep4')}</li></ol>
        <button onClick={() => void checkLink()}>{t('lCheck')}</button>
        <p class="hint">{t('lPhone')}</p>
      </>}
    </div>
  );
}

const when = (ms: number) => new Date(ms).toLocaleDateString(settings.value.ui, { year: 'numeric', month: 'short', day: 'numeric' });
function Files() {
  const pick = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const add = async (list?: FileList | null) => {
    const f = list?.[0];
    if (!f) return;
    setError('');
    files.value = [{ file: f, name: f.name, folder: '', size: f.size, when: f.lastModified }];
    try { await tada.hands.read(files.value[0]); workspace.value = 'document'; } catch { setError(t('fBad')); }
  };
  const nth = (i: number, en: string, ja: string) => ask(`${en} number ${i + 1}`, `${i + 1}番目を${ja}`);
  return (
    <div class="sheet" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void add(e.dataTransfer?.files); }}>
      {files.value.length > 0 ? <ol class="found">{files.value.map((f: Found, i) => (
        <li key={`${f.name}${i}`}>
          <p><b>{f.name}</b><span>{[f.folder, when(f.when)].filter(Boolean).join(', ')}</span></p>
          <div class="actions"><button onClick={() => nth(i, 'Open', '開いて')}>{t('aOpen')}</button><button onClick={() => nth(i, 'Summarize', '要約して')}>{t('aSummary')}</button><button onClick={() => nth(i, 'Read', '読んで')}>{t('aRead')}</button></div>
        </li>
      ))}</ol> : <><h3>{t('fTitle')}</h3><p>{desktop ? t('fBodyDesktop') : canPick ? t('fBodyFolder') : t('fBodyPick')}</p></>}
      <div class="actions">
        <button onClick={() => pick.current?.click()}>{t('fChoose')}</button>
        {!desktop && canPick && <button onClick={() => void pickFolder()}>{folderName.value ? t('fOther') : t('fFolder')}</button>}
        {folderName.value && <button class="quiet" onClick={() => void forgetFolder()}>{t('fForget')} {folderName.value}</button>}
        <input ref={pick} type="file" hidden accept=".txt,.md,.pdf,.docx,.pptx,.csv,.json,.html,.srt,.log" onChange={(e) => { void add(e.currentTarget.files); e.currentTarget.value = ''; }} />
      </div>
      {error && <p class="error" role="alert">{error}</p>}
      <p class="hint">{t('fDrop')}</p>
    </div>
  );
}
function Document() {
  const d = doc.value;
  if (!d) return <div class="sheet"><h3>{t('dTitle')}</h3><p>{t('dBody')}</p></div>;
  return (
    <div class="sheet paper">
      <h3>{d.title}</h3>
      <div class="actions"><button onClick={() => ask('Summarize this document', 'この文書を要約して')}>{t('aSummary')}</button><button onClick={() => ask('Read this page aloud', 'このページを読み上げて')}>{t('aRead')}</button><button class="quiet" onClick={() => { doc.value = null; workspace.value = 'files'; }}>{t('dClose')}</button></div>
      <p class="hint">{t('dAsk')}</p>
      {d.text.slice(0, 40000).split(/\n+/).map((x, i) => <p key={i}>{x}</p>)}
    </div>
  );
}
function Activity() {
  return (
    <div class="sheet">
      {activity.value.length ? <>
        <ul class="deeds">{activity.value.map((d, i) => <li key={`${d.at}${i}`} data-ok={d.ok}><time>{new Date(d.at).toLocaleTimeString(settings.value.ui, { hour: '2-digit', minute: '2-digit' })}</time><span>{d.what}</span></li>)}</ul>
        <button class="quiet" onClick={() => { activity.value = []; }}>{t('clear')}</button>
      </> : <><h3>{t('logTitle')}</h3><p>{t('logBody')}</p></>}
    </div>
  );
}

export function Work({ covered }: { covered: boolean }) {
  const tab = workspace.value!;
  const tabs = ['browser', 'files', 'document', 'log'] as const;
  return (
    <section class="work" aria-label={t('work')}>
      <div class="tabs" role="tablist">
        {tabs.map((x) => <button key={x} role="tab" aria-selected={tab === x} onClick={() => { workspace.value = x; }}>{t(`w_${x}`)}</button>)}
        <button class="icon" aria-label={t('wClose')} onClick={() => { workspace.value = null; }}><Cross /></button>
      </div>
      {tab === 'browser' ? desktop ? <><AddressBar /><View covered={covered} /></> : <LinkPanel /> : tab === 'files' ? <Files /> : tab === 'document' ? <Document /> : <Activity />}
    </section>
  );
}
