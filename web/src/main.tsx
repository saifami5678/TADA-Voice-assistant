import { render } from 'preact';
import '@fontsource/andika/latin-400.css';
import '@fontsource/andika/latin-700.css';
import '@fontsource/andika/latin-ext-400.css';
import '@fontsource/andika/latin-ext-700.css';
import '@fontsource/andika/extra-400.css';
import '@fontsource/andika/extra-700.css';
import '@fontsource/andika/vietnamese-400.css';
import '@fontsource/andika/cyrillic-400.css';
import './style.css';
import { App } from './ui/app';
import { tada } from './app/tada';

/**
 * Installs the offline worker. Threads need the page to be served by that worker,
 * which takes one reload, once. This resolves when the page is as good as it will
 * get, and never resolves if it is about to reload.
 */
async function offline(): Promise<void> {
  if (!import.meta.env.PROD || location.protocol === 'app:' || !('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('./sw.js');
    if (self.crossOriginIsolated) return;
    await navigator.serviceWorker.ready;
    if (sessionStorage.getItem('tada.reloaded')) return;
    sessionStorage.setItem('tada.reloaded', '1');
    location.reload();
    await new Promise(() => {});
  } catch (e) { console.warn('Tada: offline support is unavailable here.', e); }
}

render(<App />, document.getElementById('app')!);
void tada.begin(offline());
