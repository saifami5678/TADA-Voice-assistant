import { useEffect, useRef } from 'preact/hooks';
import { browser, DOWNLOADS, install, installed, linkTo, offer, onPhone, SOURCE, system } from '../app/install';
import { t } from '../i18n';
import { Cross, Down } from './icons';

/** The steps for a browser that has no install button of its own to offer. */
const steps = () => system === 'ios' ? [t('iosStep1'), t('iosStep2'), t('iosStep3')]
  : system === 'android' ? [t('androidStep1'), t('androidStep2')]
    : browser === 'chrome' ? [t('chromeStep1'), t('chromeStep2')]
      : browser === 'safari' ? [t('safariStep1'), t('safariStep2')] : null;

export function InstallDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (open) ref.current?.showModal(); else ref.current?.close(); }, [open]);
  const list = steps();
  const mine = DOWNLOADS.filter((d) => d.system === system);
  const others = DOWNLOADS.filter((d) => d.system !== system);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }} aria-labelledby="get-title">
      <div class="sheet get">
        <header><h2 id="get-title">{t('getTitle')}</h2><button class="icon" aria-label={t('close')} onClick={onClose}><Cross /></button></header>

        <h3>{t('getWeb')}</h3>
        <p>{t('getWebBody')}</p>
        {installed.value ? <p class="done">{t('getDone')}</p>
          : offer.value && system !== 'ios' ? <button class="primary" onClick={() => void install()}><Down />{t('getNow')}</button>
            : list ? <ol>{list.map((x) => <li key={x}>{x}</li>)}</ol> : <p>{t('getFirefox')}</p>}

        {!onPhone && <>
          <h3>{t('getDesktop')}</h3>
          <p>{t('getDesktopBody')}</p>
          <div class="actions">{mine.map((d, i) => <a key={d.file} class={i ? 'button' : 'primary'} href={linkTo(d.file)}><Down />{d.label}</a>)}</div>
          <p class="hint">{system === 'windows' ? t('warnWindows') : system === 'mac' ? t('warnMac') : t('warnLinux')}</p>
          <p class="hint">{t('getOthers')} {others.map((d, i) => <span key={d.file}>{i > 0 && ', '}<a href={linkTo(d.file)}>{d.label}</a></span>)}</p>
        </>}
        <p class="hint"><a href={SOURCE} target="_blank" rel="noopener">{t('getSource')}</a></p>
      </div>
    </dialog>
  );
}
