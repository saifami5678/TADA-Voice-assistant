import { pretty, rounded, solve } from './math';
import { convert } from './units';
import { parseClock, parseDuration, sayDuration } from './when';
import { Places, zoneFor } from './places';
import { keywords } from './search';
import type { Country, Knowledge } from './knowledge';

/** What the skills are allowed to see and change. The app supplies it; tests fake it. */
export interface World {
  now(): Date;
  random(): number;
  knowledge: Pick<Knowledge, 'countries' | 'define' | 'ipa' | 'translate'>;
  list: { items(): string[]; add(x: string): void; remove(x: string): string | null; clear(): void };
  notes: { items(): string[]; add(x: string): void; clear(): void };
  timers: {
    add(seconds: number, label: string): void; alarm(at: Date, label: string): void;
    items(): { label: string; left: number; at: number; alarm: boolean }[]; clear(): number;
  };
  lastReply(): string;
  setSpeed(change: 1 | -1): void;
  clearChat(): void;
}
export interface Reply { say: string; stop?: boolean }
type Maybe = Reply | null | Promise<Reply | null>;

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const tidy = (s: string) => s.replace(/[\s.!?。！？、,]+$/u, '').trim();
const join = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0] ?? '');
/** "my keys are" said back to the person becomes "your keys are". */
const turnAround = (s: string) => s.replace(/\b(my|i'm|i am|i|me|mine)\b/gi, (w) =>
  ({ my: 'your', "i'm": "you're", 'i am': 'you are', i: 'you', me: 'you', mine: 'yours' })[w.toLowerCase()]!);

export class Skills {
  private readonly places: Places;
  constructor(private readonly w: World) { this.places = new Places(w.knowledge); }

  /** Exact answers for things a language model should never guess at. Null means "let the model talk". */
  async run(input: string, lang: string): Promise<Reply | null> {
    const text = input.normalize('NFKC').trim();
    const ja = lang === 'ja' || /[\u3040-\u30ff]/.test(text);
    const steps: ((t: string) => Maybe)[] = ja
      ? [this.careJa, this.controlJa, this.timerJa, this.clockJa, this.listJa, (t) => this.sumJa(t), (t) => this.unit(t, 'ja'), this.countryJa, this.wordJa, this.chanceJa, this.liveJa, this.selfJa]
      : [this.care, this.control, this.timer, this.clock, this.keep, (t) => this.sum(t), (t) => this.unit(t, 'en'), this.country, this.dictionary, this.chance, this.live, this.self];
    const t = ja ? text.replace(/^(ねえ|ねぇ|ヘイ|はい|えっと|あの)?[、\s]*(タダ|ただ|tada)[、,\s]+/i, '') : text.replace(/^(hey|hi|ok|okay|hello|so|um|uh|well)[,\s]+(tada[,\s]+)?(?=\S)/i, '').replace(/^tada[,\s]+/i, '').replace(/^stop[.,!\s]+(?=(what|who|when|where|why|how|set|tell|add|is|can|do)\b)/i, '');
    for (const s of steps) {
      const r = await s.call(this, t || text);
      if (r) return r;
    }
    return null;
  }

  // ---------- English ----------

  /** A small language model must never improvise here. */
  private care(t: string): Maybe {
    if (/\b(kill(ing)? myself|suicid\w*|end(ing)? my (own )?life|want(ed)? to die|don'?t want to (live|be alive)|hurt(ing)? myself|self[- ]harm\w*|cut(ting)? myself)\b/i.test(t)) return { say: "I'm really sorry you are going through this. You deserve help from a person, and I'm only a program on this device. Please tell someone you trust right now, or call your local emergency number or a crisis line. If you are in danger, please call now." };
    if (/\b(can'?t breathe|chest pain|heart attack|having a stroke|overdos\w+|unconscious|bleeding (a lot|badly)|call (an ambulance|the police|911|995|999|119|110))\b/i.test(t) && !/^(what|who|why|how does|define)\b/i.test(t)) return { say: "I can't make calls. If this is an emergency, please call your local emergency number now, or ask someone near you to call." };
    return null;
  }

  private control(t: string): Maybe {
    if (/^(stop|be quiet|quiet|shut up|enough|that's enough|never ?mind|cancel( that)?)[.!]*$/i.test(t)) return { say: '', stop: true };
    if (/^(please )?(repeat( that)?|say (that|it) again|what did you say|pardon|come again)( please)?[.?!]*$/i.test(t)) return { say: this.w.lastReply() || "I haven't said anything yet." };
    if (/\b(speak|talk|go|read)\b.*\b(slower|more slowly|slow down)\b|^slow down/i.test(t)) { this.w.setSpeed(-1); return { say: "Okay, I'll speak more slowly." }; }
    if (/\b(speak|talk|go|read)\b.*\b(faster|more quickly|speed up)\b|^speed up/i.test(t)) { this.w.setSpeed(1); return { say: "Okay, I'll speak faster." }; }
    if (/^(clear|delete|erase|forget) (the |this |our )?(chat|conversation|history)|^(new|start a new|start over|restart)( chat| conversation)?[.!]*$/i.test(t)) { this.w.clearChat(); return { say: 'Done. We are starting fresh.' }; }
    return null;
  }

  private timer(t: string): Maybe {
    const low = t.toLowerCase();
    if (/\b(cancel|stop|clear|delete|turn off)\b.*\b(timers?|alarms?|reminders?)\b/.test(low)) {
      const n = this.w.timers.clear();
      return { say: n ? (n === 1 ? 'Cancelled.' : `Cancelled all ${n}.`) : 'There is nothing running.' };
    }
    if (/\bhow (much|long)\b.*\b(left|remaining)\b|\b(check|what|any|list|show)\b.*\b(timers?|alarms?|reminders?)\b/.test(low) && !/\bset\b/.test(low)) {
      const xs = this.w.timers.items();
      if (!xs.length) return /timer|alarm|reminder|left on/.test(low) ? { say: 'There are no timers or alarms running.' } : null;
      return { say: join(xs.map((x) => (x.alarm ? `${x.label || 'an alarm'} at ${this.clockText(new Date(x.at))}` : `${sayDuration(x.left, 'en')} left${x.label ? ` for ${x.label}` : ' on your timer'}`))).replace(/^./, (c) => c.toUpperCase()) + '.' };
    }
    const remind = /\bremind me\b(.*)/i.exec(t);
    if (remind) {
      const what = tidy(remind[1].replace(/\b(in|after) (\S+ ){0,6}?(seconds?|minutes?|mins?|hours?|days?)( and a half)?\b/i, '')
        .replace(/\b(at|by) \d{1,2}([:.]\d{2})?\s*(a\.?m\.?|p\.?m\.?|o'?clock)?/i, '').replace(/\b(tomorrow|tonight|today|this (morning|afternoon|evening))\b/i, '').replace(/^\s*(to|that|about)\b/i, '').replace(/\s+/g, ' ').trim());
      const d = parseDuration(remind[1]);
      if (d && /\b(in|after)\b/i.test(remind[1])) { this.w.timers.add(d, what || 'your reminder'); return { say: `Okay, I'll remind you ${what ? `to ${turnAround(what)} ` : ''}in ${sayDuration(d, 'en')}.` }; }
      const at = parseClock(remind[1], this.w.now());
      if (at) { this.w.timers.alarm(at, what || 'your reminder'); return { say: `Okay, I'll remind you ${what ? `to ${turnAround(what)} ` : ''}at ${this.clockText(at)}${this.dayText(at)}.` }; }
      return { say: 'When should I remind you? For example, say: remind me in ten minutes to check the oven.' };
    }
    if (/\b(wake me|alarm)\b/.test(low)) {
      const d = parseDuration(t);
      if (d && /\b(in|after|for)\b/.test(low) && !/\bat\b/.test(low) && !/\bfor \d+(:|\s*(am|pm))/.test(low)) { this.w.timers.add(d, ''); return { say: `Alarm set for ${sayDuration(d, 'en')} from now.` }; }
      const at = parseClock(t, this.w.now());
      if (at) { this.w.timers.alarm(at, ''); return { say: `Alarm set for ${this.clockText(at)}${this.dayText(at)}.` }; }
      return /\b(set|wake)\b/.test(low) ? { say: 'What time should the alarm be for?' } : null;
    }
    if (/\btimers?\b|\bcount ?down\b/.test(low)) {
      const d = parseDuration(t);
      if (!d) return /\b(set|start|need|make)\b/.test(low) ? { say: 'How long should the timer be?' } : null;
      const label = tidy(/\btimer\b.*\b(?:called|named|for (?:the|my))\s+(.+)$/i.exec(t)?.[1]?.replace(/\bfor .*$/, '') ?? /\b(?:a|an)\s+(\w+) timer\b/i.exec(t)?.[1]?.replace(/^(\d+.*|new|quick|second|minute|hour|countdown)$/i, '') ?? '');
      const clean = parseDuration(label) ? '' : label;
      this.w.timers.add(d, clean);
      return { say: `${clean ? `${cap(clean)} timer` : 'Timer'} set for ${sayDuration(d, 'en')}.` };
    }
    return null;
  }

  private clockText(d: Date, zone?: string): string {
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: zone }).replace('\u202f', ' ');
  }
  private dayText(d: Date): string {
    return d.toDateString() === this.w.now().toDateString() ? '' : ' tomorrow';
  }

  private clock(t: string): Maybe {
    const low = tidy(t.toLowerCase()).replace(/^(can|could|would) you /, '').replace(/^(please )?(tell me )?/, '');
    const now = this.w.now();
    const where = /\b(?:time|clock)\b.*?\b(?:in|at) (?!the (?:morning|afternoon|evening)|what)([\p{L}\s.'-]+?)(?: (?:right )?now)?$/u.exec(low);
    if (where && /\b(what|time is it|current)\b/.test(low)) {
      const z = zoneFor(where[1]);
      if (z) {
        const day = (zone?: string) => now.toLocaleDateString('en-US', { weekday: 'long', timeZone: zone });
        return { say: `It's ${this.clockText(now, z.zone)}${day(z.zone) === day() ? '' : ` on ${day(z.zone)}`} in ${z.name}.` };
      }
    }
    if (/^(what time is it|what's the time|what is the time|the time|time|current time|what's the current time|what is the current time)( now| right now| please)*$/.test(low)) return { say: `It's ${this.clockText(now)}.` };
    const date = (d: Date) => d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    const shift = /\btomorrow\b/.test(low) ? 1 : /\byesterday\b/.test(low) ? -1 : 0;
    if (/^(what|which)('s| is| was| will| day| date)*\b.*\b(date|day)\b.*\b(today|tomorrow|yesterday|is it|it is)\b/.test(low) || /^(what's|what is) (today's|tomorrow's|yesterday's|the) date( today)?$/.test(low) || /^what day is (today|tomorrow|it)/.test(low)) {
      const d = new Date(now); d.setDate(d.getDate() + shift);
      return { say: `${shift === 1 ? 'Tomorrow is' : shift === -1 ? 'Yesterday was' : "It's"} ${date(d)}.` };
    }
    const until = /\bhow many days (?:is it |are there |are left )?(?:until|till|to|before) (?:the )?(.+)$/.exec(low);
    if (until) {
      const at = this.holiday(until[1], now);
      if (at) {
        const n = Math.round((at.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 864e5);
        return { say: n === 0 ? "It's today!" : `There ${n === 1 ? 'is 1 day' : `are ${n} days`} until ${cap(until[1])}.` };
      }
    }
    return null;
  }

  private holiday(name: string, now: Date): Date | null {
    const fixed: Record<string, [number, number]> = { christmas: [11, 25], 'christmas day': [11, 25], 'christmas eve': [11, 24], 'new year': [0, 1], "new year's day": [0, 1], 'new years': [0, 1], "new year's eve": [11, 31], halloween: [9, 31], "valentine's day": [1, 14], 'national day': [7, 9] };
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let md = fixed[name];
    if (!md) {
      const m = /^(?:(\d{1,2})(?:st|nd|rd|th)?(?: of)? (\p{L}+)|(\p{L}+) (\d{1,2})(?:st|nd|rd|th)?)$/u.exec(name);
      const month = m && ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf((m[2] ?? m[3]).slice(0, 3));
      if (!m || month === null || month < 0) return null;
      md = [month, Number(m[1] ?? m[4])];
    }
    const d = new Date(now.getFullYear(), md[0], md[1]);
    return d >= today ? d : new Date(now.getFullYear() + 1, md[0], md[1]);
  }

  private keep(t: string): Maybe {
    let m = /^(?:please )?(?:add|put) (.+?) (?:to|on|onto|in) (?:my |the )?(?:(?:shopping|to-?do|to do|grocery|task) )?list[.!]*$/i.exec(t);
    if (m) {
      const xs = m[1].split(/,\s*(?:and\s+)?|\s+and\s+/).map(tidy).filter(Boolean);
      xs.forEach((x) => this.w.list.add(x));
      return { say: `Added ${join(xs)} to your list.` };
    }
    m = /^(?:please )?(?:remove|delete|take|cross|tick|check) (?:off )?(.+?)(?: (?:from|off|on) (?:my |the )?(?:(?:shopping|to-?do|to do|grocery|task) )?list)[.!]*$/i.exec(t);
    if (m) {
      const gone = this.w.list.remove(tidy(m[1]));
      return { say: gone ? `Removed ${gone}.` : `I can't find ${tidy(m[1])} on your list.` };
    }
    if (/^(please )?(clear|empty|delete|erase) (my |the )?((shopping|to-?do|to do|grocery|task) )?list/i.test(t)) { this.w.list.clear(); return { say: 'Your list is empty now.' }; }
    if (/\b(what's|what is|what do i have|read|show|tell me|check)\b.*\b(shopping|to-?do|to do|grocery|task|my)\b.*\blist\b/i.test(t)) {
      const xs = this.w.list.items();
      return { say: xs.length ? `You have ${xs.length} ${xs.length === 1 ? 'thing' : 'things'} on your list: ${join(xs)}.` : 'Your list is empty.' };
    }
    m = /^(?:please )?(?:remember|don't forget|note|make a note|take a note)(?: down)?(?: that|:|,)? (.{4,})$/i.exec(t);
    if (m && !/^(when|what|who|how|me|the time|to)\b/i.test(m[1])) { this.w.notes.add(tidy(m[1])); return { say: `Okay, I'll remember that ${turnAround(tidy(m[1]))}.` }; }
    if (/^(what|when|where|who|which|how)\b.*\bmy\b/i.test(t)) {
      // Something the person asked Tada to remember: give it back word for word.
      const want = keywords(t);
      const hit = this.w.notes.items().findLast((n) => want.length > 0 && want.every((k) => keywords(n).includes(k)));
      if (hit) return { say: `You told me that ${turnAround(hit)}.` };
    }
    if (/^(what do you (remember|know) about me|what have i told you|read my notes|what are my notes)/i.test(t)) {
      const xs = this.w.notes.items();
      return { say: xs.length ? `You told me that ${join(xs.map(turnAround))}.` : "You haven't asked me to remember anything yet." };
    }
    if (/^(forget everything|forget (all )?(my|your) notes|delete (all )?my notes)/i.test(t)) { this.w.notes.clear(); return { say: "Done. I've forgotten everything you told me to remember." }; }
    return null;
  }

  private sum(t: string): Maybe {
    const r = solve(t);
    if (r) return { say: `That's ${rounded(r.value) ? 'about ' : ''}${pretty(r.value)}.` };
    if (/\bdivided? by (zero|0)\b/i.test(t)) return { say: "You can't divide by zero. There is no answer." };
    return null;
  }
  private unit(t: string, lang: 'en' | 'ja'): Maybe {
    const r = convert(t);
    return r ? { say: r[lang] } : null;
  }

  private async country(t: string): Promise<Reply | null> {
    const low = tidy(t).replace(/^(and |please |can you |could you )?(tell me |do you know )?/i, '');
    const ask = async (re: RegExp, give: (c: Country) => string | null): Promise<Reply | null> => {
      const m = re.exec(low);
      const c = m && await this.places.find(m.slice(1).find(Boolean)!);
      const say = c && give(c);
      return say ? { say } : null;
    };
    const the = (c: Country) => (/^(United|Netherlands|Philippines|Maldives|Czech Republic|Central African|Solomon|Marshall)/.test(c.n) ? `the ${c.n}` : c.n);
    return await ask(/\bcapital(?: city)? of (.+)$|^(.+?)'s capital(?: city)?$/i, (c) => c.capital ? (c.capital === c.n ? `${c.n} is a city-state, so its capital is ${c.n} itself.` : `The capital of ${the(c)} is ${c.capital}.`) : null)
      ?? await ask(/\bpopulation (?:of|in) (.+)$|\bhow many people (?:live|are there|are) in (.+)$/i, (c) => c.population ? `${cap(the(c))} has about ${this.round(c.population)} people${c.year ? `, as estimated in ${c.year}` : ''}.` : null)
      ?? await ask(/\bcurrency (?:of|in|does|used in|is used in) (.+?)(?: use)?$|\bwhat money (?:do they use|is used) in (.+)$/i, (c) => c.currency ? `The currency of ${the(c)} is ${c.currency.replace(/ \(.*/, '')}.` : null)
      ?? await ask(/\blanguages? (?:do they speak|do people speak|is spoken|are spoken|is used|spoken) in (.+)$|\blanguages? of (.+)$/i, (c) => c.languages ? `In ${the(c)}: ${c.languages.split(/[;]/)[0].replace(/\((?!official)[^)]*\)/g, '').replace(/\s*\d+(\.\d+)?%/g, '').replace(/,?\s*\bother\b[^,]*/gi, '').replace(/\s+,/g, ',').trim()}.` : null)
      ?? await ask(/\bhow (?:big|large) is (.+)$|\b(?:area|size) of (.+)$/i, (c) => c.area ? `${cap(the(c))} covers about ${c.area.replace('sq km', 'square kilometres')}.` : null)
      ?? await ask(/\b(?:highest|tallest) (?:mountain|point|peak) (?:in|of) (.+)$/i, (c) => c.highest ? `The highest point in ${the(c)} is ${c.highest.replace(/\s*([\d,]+) m\b.*/, ', at $1 metres')}.` : null)
      ?? await ask(/^where(?:'s| is) (.+)$/i, (c) => c.location ? `${cap(the(c))} is in ${c.location.replace(/^(\w+(?:ern)?) (\w+), /, '$1 $2, ')}.` : null);
  }
  private round(p: string): string {
    const n = Number(p.replace(/[^\d.]/g, ''));
    return n >= 1e9 ? `${(n / 1e9).toFixed(2)} billion` : n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, '')} million` : n.toLocaleString('en');
  }

  private async dictionary(t: string): Promise<Reply | null> {
    const q = tidy(t);
    let m = /^(?:how do (?:you|i) )?(?:spell)(?: the word)? ['"]?([a-z'-]+)['"]?$/i.exec(q);
    if (m) return { say: `${cap(m[1])} is spelled: ${m[1].toUpperCase().split('').join(', ')}.` };
    m = /^(?:how do (?:you|i) say|how to say|what(?:'s| is)(?: the)?(?: word for)?|translate|say) ['"]?([a-z' -]+?)['"]? (?:in|into|to) japanese$/i.exec(q);
    if (m) { const x = await this.w.knowledge.translate(m[1], 'ja'); if (x) return { say: `"${cap(m[1])}" in Japanese is ${x.first}${x.second ? `, read ${x.second}` : ''}.` }; }
    m = /^(?:how do (?:you|i) |how to )?pronounce(?: the word)? ['"]?([a-z'-]+)['"]?$/i.exec(q);
    if (m) { const [p] = await this.w.knowledge.ipa('en', [m[1]]); return { say: p ? `${cap(m[1])}. In the phonetic alphabet that is /${p}/.` : `${cap(m[1])}.` }; }
    m = /^(?:define|definition of|what(?:'s| is) the (?:definition|meaning) of|what does|meaning of)(?: the word)? ['"]?([a-z' -]+?)['"]?(?: mean(?:s)?)?$/i.exec(q);
    if (!m || m[1].split(' ').length > 3 || (/^what does/i.test(q) && !/means?$/i.test(q)) || /^(it|that|this|life)$/i.test(m[1])) return null;
    const d = await this.w.knowledge.define(m[1]);
    if (!d) return null;
    const kind: Record<string, string> = { n: 'a noun', v: 'a verb', a: 'an adjective', r: 'an adverb' };
    const [first] = d.entry.split('\t');
    const senses = first.slice(2).split('|');
    return { say: `${cap(d.word)}, ${kind[first[0]]}: ${senses[0]}.${senses[1] ? ` It can also mean ${senses[1]}.` : ''}` };
  }

  private chance(t: string): Maybe {
    const low = t.toLowerCase();
    if (/\b(flip|toss) (a |the )?coin\b|^heads or tails/.test(low)) return { say: this.w.random() < 0.5 ? 'Heads.' : 'Tails.' };
    const dice = /\b(?:roll|throw) (?:a |an |the |(\d+|two|three) )?(?:(\d+)[- ]sided )?(?:dice|die)\b/.exec(low);
    if (dice) {
      const n = Math.min(10, { two: 2, three: 3 }[dice[1] ?? ''] ?? (Number(dice[1]) || 1)); const sides = Number(dice[2]) || 6;
      const rolls = Array.from({ length: n }, () => 1 + Math.floor(this.w.random() * sides));
      return { say: n === 1 ? `You rolled a ${rolls[0]}.` : `You rolled ${join(rolls.map(String))}. That makes ${rolls.reduce((a, b) => a + b)}.` };
    }
    const r = /\b(?:random number|pick a number|number) (?:between|from) (-?\d+) (?:and|to) (-?\d+)/.exec(low);
    if (r) { const a = Math.min(+r[1], +r[2]); const b = Math.max(+r[1], +r[2]); return { say: `${a + Math.floor(this.w.random() * (b - a + 1))}.` }; }
    return null;
  }

  private live(t: string): Maybe {
    const low = t.toLowerCase();
    const say = (x: string): Reply => ({ say: `I can't check ${x}. I work without the internet, so I only know what is stored on this device.` });
    if (/\b(weather|forecast|temperature)\b.*\b(today|tomorrow|tonight|now|outside|this week|weekend|in|like)\b|\b(will|is) it (going to )?(rain|raining|snow|snowing|be (hot|cold|sunny))\b|^(what's|how's|how is|what is) the weather\b|\b(umbrella|jacket)\b.*\btoday\b/.test(low)) return say('live weather');
    if (/\b(latest|today's|breaking|recent|current) (news|headlines)\b|\bwhat's (happening|new) in the (world|news)\b|^(the )?news\b/.test(low)) return say('the news');
    if (/\b(stock|share|bitcoin|crypto|gold|oil) price|\bprice of (bitcoin|gold|oil|ethereum)|\bexchange rate\b|\b(dollars?|yen|euros?|pounds sterling|sgd|usd) (to|in|into) (\w+ )?(dollars?|yen|euros?|sgd|usd|jpy)\b/.test(low)) return say('live prices');
    if (/\bwho won (the )?(game|match|last night|yesterday|today)|\b(score|result)s? (of|for|from) (the )?(game|match|last night|yesterday|today)/.test(low)) return say('live scores');
    if (/\b(traffic|next (bus|train)|bus arriv|when is the next (bus|train|mrt))/.test(low)) return say('live transport times');
    if (/\b(20(2[5-9]|[3-9]\d))\b/.test(low) && /\b(who|won|winner|elected|president|happened|news|champion)/.test(low)) return { say: "That's too recent for me to know reliably. I work without the internet, so I'd only be guessing." };
    if (/^(play|put on) (some |a )?(music|song|video|youtube|spotify)|\b(send|write) (an? )?(email|text|message) to\b|^call \w+/.test(low)) return { say: "I can't send messages or make calls. I can open apps and websites, work on web pages, find files, answer questions and keep your lists." };
    return null;
  }

  private self(t: string): Maybe {
    const low = tidy(t.toLowerCase());
    if (/^(who|what) are you$|^what's your name$|^what is your name$|^introduce yourself$|^tell me about yourself$/.test(low)) return { say: "I'm Tada, your voice assistant. I listen, think and speak entirely on this device, so nothing you say ever leaves it." };
    if (/^what can you do( for me)?$|^(help|how can you help( me)?)$|^what (are|do) you (good at|know)$/.test(low)) return { say: 'I can talk with you, answer questions, do maths, set timers and keep your lists. I can also work on web pages, open apps, and find, read and sum up files when you ask me to.' };
    if (/^(are you (listening|recording)|do you (record|spy|store)).*|^is (this|it) private$/.test(low)) return { say: 'Everything stays on this device. I have no server to send it to.' };
    if (/^(hi|hey|hello|good (morning|afternoon|evening))( there| tada)*$/.test(low)) { const h = this.w.now().getHours(); return { say: `Good ${h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'}! What can I do for you?` }; }
    if (/^(thanks|thank you|cheers)( so much| very much| a lot| tada)*$/.test(low)) return { say: "You're welcome." };
    return null;
  }

  // ---------- 日本語 ----------

  private careJa(t: string): Maybe {
    if (/(死にたい|消えたい|自殺|自傷|生きていたくない|命を絶)/.test(t)) return { say: 'とてもつらい気持ちの中にいるのですね。私はこの端末の中のプログラムにすぎず、あなたには人の助けが必要です。今すぐ、信頼できる人に話すか、相談窓口や緊急の電話番号に連絡してください。危険があるときは、迷わず電話してください。' };
    if (/(救急車|息ができない|胸が痛い|意識がない|警察を?呼んで)/.test(t)) return { say: '私は電話をかけられません。緊急のときは、すぐに緊急の電話番号にかけるか、近くの人に頼んでください。' };
    return null;
  }

  private controlJa(t: string): Maybe {
    if (/^(ストップ|止まって|止めて|やめて|静かに(して)?|もういい(よ)?|キャンセル)[。！!]*$/.test(t)) return { say: '', stop: true };
    if (/^(もう一度|もう一回|繰り返して)(言って|お願いします?|ください)?[。！!]*$/.test(t)) return { say: this.w.lastReply() || 'まだ何も話していません。' };
    if (/(もっと|もう少し)?ゆっくり(話して|しゃべって|お願い)/.test(t)) { this.w.setSpeed(-1); return { say: 'わかりました。ゆっくり話します。' }; }
    if (/(もっと|もう少し)?(速く|早く)(話して|しゃべって)/.test(t)) { this.w.setSpeed(1); return { say: 'わかりました。少し速く話します。' }; }
    if (/(会話|履歴|チャット)を?(消|削除|リセット|クリア)/.test(t)) { this.w.clearChat(); return { say: '会話を消しました。' }; }
    return null;
  }
  private timerJa(t: string): Maybe {
    if (/(タイマー|アラーム|リマインダー).*(止め|消|キャンセル|解除|取り消)/.test(t)) return { say: this.w.timers.clear() ? '取り消しました。' : '動いているものはありません。' };
    if (/あと(何分|どのくらい|どれくらい)|タイマー.*(残り|確認)/.test(t)) {
      const xs = this.w.timers.items();
      return { say: xs.length ? xs.map((x) => (x.alarm ? `${this.clockJaText(new Date(x.at))}に${x.label || 'アラーム'}` : `${x.label ? `${x.label}まで` : ''}あと${sayDuration(x.left, 'ja')}`)).join('、') + 'です。' : '動いているタイマーはありません。' };
    }
    const d = parseDuration(t);
    if (/タイマー|(測|計|はか)って/.test(t)) {
      if (!d) return /タイマー/.test(t) ? { say: '何分のタイマーにしますか？' } : null;
      this.w.timers.add(d, ''); return { say: `${sayDuration(d, 'ja')}のタイマーをセットしました。` };
    }
    if (/アラーム|起こして|(教えて|知らせて|リマインド)/.test(t)) {
      const what = /(?:後|ごろ|時|分|半)?に(.+?)(?:と|って|を)(?:教えて|知らせて|リマインド)/.exec(t)?.[1] ?? '';
      if (d && /(後|あと)に?/.test(t)) { this.w.timers.add(d, what); return { say: `${sayDuration(d, 'ja')}後にお知らせします。` }; }
      const at = /時/.test(t) && !/何時/.test(t) ? parseClock(t, this.w.now()) : null;
      if (at) { this.w.timers.alarm(at, what); return { say: `${this.dayText(at) ? '明日の' : ''}${this.clockJaText(at)}にお知らせします。` }; }
    }
    return null;
  }
  private clockJaText(d: Date, zone?: string): string {
    const [h, m] = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: zone }).split(':').map(Number);
    return `${h < 12 ? '午前' : '午後'}${h % 12 || (h === 12 ? 12 : 0)}時${m ? `${m}分` : ''}`;
  }
  private clockJa(t: string): Maybe {
    const now = this.w.now();
    const m = /^(.+?)(?:は|の時間は|の時刻は)?(?:今|いま)?(?:は)?何時/.exec(t);
    if (m) { const z = zoneFor(m[1].replace(/(の|は|今|いま|、)+$/, '')); if (z) return { say: `${z.name}は今、${this.clockJaText(now, z.zone)}です。` }; }
    if (/^(今|いま|ただいま|現在)?(の時間|の時刻)?は?、?何時|^(今|いま)の(時間|時刻)|^時間を教えて/.test(t)) return { say: `${this.clockJaText(now)}です。` };
    if (/(今日|明日|昨日|きょう|あした|きのう).*(何日|何曜日|日付)/.test(t)) {
      const shift = /明日|あした/.test(t) ? 1 : /昨日|きのう/.test(t) ? -1 : 0;
      const d = new Date(now); d.setDate(d.getDate() + shift);
      return { say: `${shift === 1 ? '明日' : shift ? '昨日' : '今日'}は${d.toLocaleDateString('ja-JP', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })}です。` };
    }
    return null;
  }
  private listJa(t: string): Maybe {
    let m = /^(.+?)を?(?:買い物|やること|ToDo)?リストに(?:追加|入れ|加え)/i.exec(t) ?? /^(?:買い物|やること|ToDo)?リストに(.+?)を?(?:追加|入れ|加え)/i.exec(t);
    if (m) { const xs = m[1].split(/、|と(?=.)/).map(tidy).filter(Boolean); xs.forEach((x) => this.w.list.add(x)); return { say: `${xs.join('と')}をリストに追加しました。` }; }
    m = /^(.+?)を(?:買い物|やること|ToDo)?リストから(?:消|削除|外)/i.exec(t);
    if (m) { const g = this.w.list.remove(tidy(m[1])); return { say: g ? `${g}を消しました。` : `${tidy(m[1])}はリストにありません。` }; }
    if (/リストを?(全部|ぜんぶ|すべて)?(消|空|クリア|削除)/.test(t)) { this.w.list.clear(); return { say: 'リストを空にしました。' }; }
    if (/リスト.*(何|なに|読|見せ|教えて|確認)/.test(t)) { const xs = this.w.list.items(); return { say: xs.length ? `リストには${xs.join('、')}があります。` : 'リストは空です。' }; }
    m = /^(.{3,}?)(?:こと|の)?を?(?:覚えておいて|覚えて|メモして)/.exec(t);
    if (m) { this.w.notes.add(tidy(m[1].replace(/(って|と|という)$/, ''))); return { say: '覚えました。' }; }
    return null;
  }
  private sumJa(t: string): Maybe {
    const r = solve(t);
    return r ? { say: `${rounded(r.value) ? '約' : ''}${pretty(r.value)}です。` } : null;
  }
  private async countryJa(t: string): Promise<Reply | null> {
    const m = /^(.+?)の(首都|人口|通貨|面積)/.exec(t);
    const c = m && await this.places.findJapanese(m[1]);
    if (!c) return null;
    const man = (p: string) => { const n = Number(p.replace(/[^\d.]/g, '')); const oku = Math.floor(n / 1e8); const rest = Math.round((n % 1e8) / 1e4); return `${oku ? `${oku}億` : ''}${rest ? `${rest.toLocaleString()}万` : ''}` || String(n); };
    if (m[2] === '首都' && c.capital) return { say: `${m[1]}の首都は${Places.capitalInJapanese(c)}です。` };
    if (m[2] === '人口' && c.population) return { say: `${m[1]}の人口は約${man(c.population)}人です${c.year ? `。${c.year}年の推計です` : ''}。` };
    if (m[2] === '面積' && c.area) return { say: `${m[1]}の面積は約${c.area.replace(/\s*sq km.*/, '')}平方キロメートルです。` };
    if (m[2] === '通貨' && c.currency) { const code = /\((\w{3})\)/.exec(c.currency)?.[1]; const name = code && new Intl.DisplayNames('ja', { type: 'currency' }).of(code); if (name) return { say: `${m[1]}の通貨は${name}です。` }; }
    return null;
  }
  private async wordJa(t: string): Promise<Reply | null> {
    let m = /^[「『]?(.+?)[」』]?(?:は|を|って)英語で(?:何|なん|どう|言|教)/.exec(t);
    if (m) { const x = await this.w.knowledge.translate(m[1], 'en'); if (x?.second) return { say: `${m[1]}は英語で「${x.second.split('; ')[0]}」です。` }; }
    m = /^[「『]?([a-z' -]+?)[」』]?(?:は|を|って)日本語で(?:何|なん|どう|言|教)/i.exec(t);
    if (m) { const x = await this.w.knowledge.translate(m[1], 'ja'); if (x) return { say: `${m[1]}は日本語で「${x.first}」${x.second ? `、読み方は「${x.second}」` : ''}です。` }; }
    m = /^[「『]?([^「」『』]+?)[」』]?(?:の|は)?(?:読み方|何て読む|なんて読む|どう読む)/.exec(t);
    if (m) { const x = await this.w.knowledge.translate(m[1], 'en'); if (x?.first) return { say: `「${x.first}」と読みます。` }; }
    return null;
  }
  private chanceJa(t: string): Maybe {
    if (/コイン(を)?(投げ|トス)|裏か表|表か裏/.test(t)) return { say: this.w.random() < 0.5 ? '表です。' : '裏です。' };
    if (/(サイコロ|さいころ)(を)?(振|ふ)/.test(t)) return { say: `${1 + Math.floor(this.w.random() * 6)}が出ました。` };
    return null;
  }
  private liveJa(t: string): Maybe {
    const say = (x: string): Reply => ({ say: `${x}は確認できません。インターネットを使わずに動いているので、この端末にある情報だけでお答えしています。` });
    if (/(天気|気温|雨).*(今日|明日|今|どう|降|週|教えて)|(今日|明日|今週).*(天気|雨|気温|傘)/.test(t)) return say('実際の天気');
    if (/(最新|今日)の?(ニュース|出来事)|ニュースを?(教えて|読んで)/.test(t)) return say('ニュース');
    if (/(株価|為替|ビットコイン)/.test(t) && /(今|いくら|教えて|現在)/.test(t)) return say('今の価格');
    return null;
  }
  private selfJa(t: string): Maybe {
    const q = tidy(t);
    if (/^(あなた|君|きみ)?は?(誰|だれ|何者)(ですか|なの)?$|(名前|お名前)(は|を)(何|なに|教えて)?(ですか)?$|^自己紹介/.test(q)) return { say: 'ただ、です。聞くことも、考えることも、話すことも、すべてこの端末の中だけで行う音声アシスタントです。' };
    if (/^(何|なに)が?(できる|できます)(の|か)?$|^使い方/.test(q)) return { say: 'お話をしたり、質問に答えたり、計算やタイマー、リストの管理ができます。頼まれれば、ウェブページの操作、アプリの起動、ファイルを探して読むこともできます。' };
    if (/^(おはよう(ございます)?|こんにちは|こんばんは)$/.test(q)) return { say: `${/おはよう/.test(q) ? 'おはようございます' : q}。何をお手伝いしましょうか？` };
    if (/^(今日は|もう|すごく|とても|ああ|あー|、)*(疲れた|つかれた|疲れました)(よ|な|なあ|ね)?$/.test(q)) return { say: 'おつかれさまでした。今日はゆっくり休んでくださいね。' };
    if (/^おやすみ(なさい)?$/.test(q)) return { say: 'おやすみなさい。よい夢を。' };
    if (/^(ただいま)$/.test(q)) return { say: 'おかえりなさい。' };
    if (/^(どうも)?ありがとう(ございます|ございました)?$/.test(q)) return { say: 'どういたしまして。' };
    return null;
  }
}
