import { digits, kanjiDigits } from './math';

const SEC: Record<string, number> = { second: 1, sec: 1, minute: 60, min: 60, hour: 3600, hr: 3600, day: 86400 };

/** "an hour and a half", "2 minutes 30 seconds", "1時間半" -> seconds. */
export function parseDuration(text: string): number | null {
  const ja = /[\u3040-\u9fff]/.test(text);
  let total = 0;
  if (ja) {
    const t = kanjiDigits(text);
    for (const [, n, unit, half] of t.matchAll(/(\d+(?:\.\d+)?)\s*(時間|分|秒)(半)?/g)) {
      const s = unit === '時間' ? 3600 : unit === '分' ? 60 : 1;
      total += Number(n) * s + (half ? s / 2 : 0);
    }
    return total || null;
  }
  const t = digits(text.toLowerCase()).replace(/\bhalf an? hour\b/g, '30 minutes').replace(/\bhalf a minute\b/g, '30 seconds')
    .replace(/\ban? (hour|minute|second|day)\b/g, '1 $1').replace(/\ba couple of\b/g, '2').replace(/(\d+) and a half (hour|minute)s?/g, '$1.5 $2')
    .replace(/(\d+) (hour|minute)s? and a half/g, '$1.5 $2');
  for (const [, n, unit] of t.matchAll(/(\d+(?:\.\d+)?)[\s-]*(second|sec|minute|min|hour|hr|day)s?\b/g)) total += Number(n) * SEC[unit];
  return total || null;
}

export function sayDuration(seconds: number, lang: string): string {
  const s = Math.round(seconds);
  const parts = [[Math.floor(s / 3600), 'hour', '時間'], [Math.floor((s % 3600) / 60), 'minute', '分'], [s % 60, 'second', '秒']] as const;
  if (lang === 'ja') return parts.filter((p) => p[0]).map((p) => `${p[0]}${p[2]}`).join('') || '0秒';
  const list = parts.filter((p) => p[0]).map((p) => `${p[0]} ${p[1]}${p[0] === 1 ? '' : 's'}`);
  return list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0] ?? '0 seconds';
}

/** "7 am", "19:30", "half past six", "午後3時半" -> the next time the clock shows that. */
export function parseClock(text: string, now: Date): Date | null {
  let h: number; let m = 0; let pm: boolean | null = null;
  const ja = /(午前|午後|朝|夜|夕方)?\s*(\d{1,2})\s*時\s*(?:(\d{1,2})\s*分|(半))?/.exec(kanjiDigits(text));
  const tomorrow = /tomorrow|明日|あした/.test(text);
  if (ja) {
    h = Number(ja[2]); m = ja[4] ? 30 : Number(ja[3] ?? 0);
    if (ja[1]) pm = /午後|夜|夕方/.test(ja[1]);
  } else {
    const t = digits(text.toLowerCase()).replace(/half past (\d+)/, '$1:30').replace(/quarter past (\d+)/, '$1:15')
      .replace(/quarter to (\d+)/, (_, x) => `${(Number(x) + 11) % 12 || 12}:45`).replace(/\bnoon\b/, '12 pm').replace(/\bmidnight\b/, '12 am');
    const e = /\b(\d{1,2})(?:[:.](\d{2})| (\d{2}))?\s*(a\.?\s?m\b|p\.?\s?m\b|o'?clock)?/.exec(t.slice(Math.max(0, t.search(/\b(at|for|by)\s+\d/))));
    if (!e || (!e[2] && !e[4] && !/\b(at|for)\s+\d/.test(t))) return null;
    h = Number(e[1]); m = Number(e[2] ?? e[3] ?? 0);
    if (e[4] && /^[ap]/.test(e[4])) pm = e[4][0] === 'p';
    else if (/evening|tonight|afternoon/.test(t)) pm = true;
    else if (/morning/.test(t)) pm = false;
  }
  if (h > 24 || m > 59) return null;
  const at = (hour: number) => { const d = new Date(now); d.setHours(hour, m, 0, 0); if (tomorrow) d.setDate(d.getDate() + 1); return d; };
  if (pm !== null && h <= 12) h = (h % 12) + (pm ? 12 : 0);
  else if (pm === null && h < 12 && !ja) {
    // No am or pm: take whichever comes next.
    const early = at(h); const late = at(h + 12);
    return early > now ? early : late > now ? late : new Date(early.getTime() + 86400000);
  }
  const d = at(h);
  return d > now ? d : new Date(d.getTime() + 86400000);
}
