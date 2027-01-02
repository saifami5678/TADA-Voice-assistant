/** Everything about getting Tada as an app: what this device can do, and where the downloads are. */
import { signal } from '@preact/signals';
import { desktop } from '../hands/reach';

interface InstallPrompt extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
/** The browser's own install window, once it offers one. */
export const offer = signal<InstallPrompt | null>(null);
export const installed = signal(!!desktop || matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true);
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer.value = e as InstallPrompt; });
addEventListener('appinstalled', () => { installed.value = true; offer.value = null; });
export async function install(): Promise<void> {
  const o = offer.value;
  if (!o) return;
  offer.value = null; // it can only be used once
  await o.prompt();
}

const ua = navigator.userAgent;
const touchMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1; // an iPad says that it is a Mac
export const system: 'windows' | 'mac' | 'linux' | 'ios' | 'android' = /iPhone|iPad|iPod/.test(ua) || touchMac ? 'ios' : /Android/.test(ua) ? 'android' : /Windows/.test(ua) ? 'windows' : /Macintosh/.test(ua) ? 'mac' : 'linux';
export const onPhone = system === 'ios' || system === 'android';
export const browser: 'chrome' | 'firefox' | 'safari' = /Firefox|FxiOS/.test(ua) ? 'firefox' : /Chrome|Chromium|CriOS|Edg/.test(ua) ? 'chrome' : 'safari';

export const SOURCE = 'https://github.com/saifami5678/TADA-Voice-assistant';
/** These names never change, so a link to them always gives the newest version. */
export const DOWNLOADS = [
  { system: 'windows', file: 'Tada-Windows.exe', label: 'Windows' },
  { system: 'mac', file: 'Tada-Mac-Apple-chip.dmg', label: 'Mac (Apple chip)' },
  { system: 'mac', file: 'Tada-Mac-Intel-chip.dmg', label: 'Mac (Intel chip)' },
  { system: 'linux', file: 'Tada-Linux.AppImage', label: 'Linux (AppImage)' },
  { system: 'linux', file: 'Tada-Linux.deb', label: 'Linux (Debian, Ubuntu)' },
] as const;
export const linkTo = (file: string) => `${SOURCE}/releases/latest/download/${file}`;
