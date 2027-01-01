import { useEffect, useState } from 'preact/hooks';
import { list, notes, settings, timers } from '../app/state';
import { t } from '../i18n';
import { Cross } from './icons';

const clock = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); const p = (n: number) => String(n).padStart(2, '0'); return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`; };
function useTick(on: boolean) { const [, set] = useState(0); useEffect(() => { if (!on) return; const i = setInterval(() => set((x) => x + 1), 250); return () => clearInterval(i); }, [on]); }

export function Timers({ compact = false }: { compact?: boolean }) {
  useTick(timers.value.length > 0);
  return <>{timers.value.map((x) => (
    <div key={x.id} class={compact ? 'chip' : 'item'}>
      <span>{x.label || (x.alarm ? t('alarm') : t('timer'))}</span>
      <b>{x.alarm ? new Date(x.at).toLocaleTimeString(settings.value.ui, { hour: 'numeric', minute: '2-digit' }) : clock(x.at - Date.now())}</b>
      <button class="icon" aria-label={`${t('cancel')}: ${x.label || t('timer')}`} onClick={() => { timers.value = timers.value.filter((y) => y.id !== x.id); }}><Cross /></button>
    </div>
  ))}</>;
}

function Items({ of, empty }: { of: typeof list; empty: string }) {
  return of.value.length ? <>{of.value.map((x, i) => (
    <div key={`${x}${i}`} class="item"><span>{x}</span><button class="icon" aria-label={`${t('remove')}: ${x}`} onClick={() => { of.value = of.value.filter((_, k) => k !== i); }}><Cross /></button></div>
  ))}</> : <p class="hint">{empty}</p>;
}

export function Lists() {
  const [item, setItem] = useState('');
  return (
    <div class="page">
      <h2>{t('listTitle')}</h2>
      <Items of={list} empty={t('listEmpty')} />
      <form class="actions" onSubmit={(e) => { e.preventDefault(); if (item.trim()) { list.value = [...list.value, item.trim()]; setItem(''); } }}>
        <input value={item} onInput={(e) => setItem(e.currentTarget.value)} placeholder={t('addItem')} aria-label={t('addItem')} /><button disabled={!item.trim()}>{t('add')}</button>
      </form>
      <h2>{t('timersTitle')}</h2>
      {timers.value.length ? <Timers /> : <p class="hint">{t('timersEmpty')}</p>}
      <h2>{t('notesTitle')}</h2>
      <Items of={notes} empty={t('notesEmpty')} />
    </div>
  );
}
