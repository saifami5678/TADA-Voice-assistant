import { render } from 'preact';
import '@fontsource-variable/saira/wdth.css';
import '@fontsource/andika/latin-400.css';
import '@fontsource/andika/latin-ext-400.css';
import '@fontsource/andika/extra-400.css';
import './style.css';
import { App } from './ui/app';
import { tada } from './app/tada';

/** Some browsers refuse the offline worker, and some never say so. Nothing may wait for it without an end. */
const within = <T,>(ms: number, work: Promise<T>) => Promise.race([work, new Promise<never>((_, no) => { setTimeout(() => no(new Error(`no answer in ${ms / 1000} s`)), ms); })]);
/** Resolves when the worker is running, and fails if it could not be installed. */
const running = (w: ServiceWorker) => new Promise<void>((ok, no) => {
  const look = () => { if (w.state === 'activated') ok(); else if (w.state === 'redundant') no(new Error('it could not be installed')); };
  w.addEventListener('statechange', look);
  look();
});

/**
 * Installs the offline worker. Threads need the page to be served by that worker,
 * which takes one reload, once. This resolves when the page is as good as it will
 * get, and never resolves if it is about to reload.
 */
async function offline(): Promise<void> {
  if (!import.meta.env.PROD || location.protocol === 'app:' || !('serviceWorker' in navigator)) return;
  try {
    const reg = await within(20000, navigator.serviceWorker.register('./sw.js'));
    if (self.crossOriginIsolated) return;
    const worker = reg?.active ?? reg?.waiting ?? reg?.installing;
    if (!worker) throw new Error('this browser does not allow it');
    await within(180000, running(worker)); // it copies 32 MB first, which a slow connection needs time for
    if (sessionStorage.getItem('tada.reloaded')) return;
    sessionStorage.setItem('tada.reloaded', '1');
    location.reload();
    await new Promise(() => {});
  } catch (e) { console.warn('Tada: offline support is unavailable here.', e); }
}

const settled = offline();
render(<App settled={settled} />, document.getElementById('app')!);
void tada.begin(settled);
