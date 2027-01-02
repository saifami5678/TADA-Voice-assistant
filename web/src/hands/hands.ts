/**
 * Carries out commands, one at a time, and says what happened. Two rules hold
 * everywhere: each kind of power is used only after the person has allowed it,
 * and anything that sends, buys, deletes or signs up asks again every time.
 */
import { signal } from '@preact/signals';
import { set, settings, type Power } from '../app/state';
import { addActivity, doc, files, workspace, type Found } from './desk';
import { canPick, allowed, findHere, folderName, pickFolder, saveHere } from './folder';
import { readDocument, type Doc } from './documents';
import { desktop, inBrowser, link, page, type Result } from './reach';
import { searchUrl } from './sites';
import type { Command } from './understand';

export interface Outcome {
  say: string;
  /** What to do with a text once the command is finished. */
  then?: { how: 'aloud' | 'summary'; doc: Doc };
}
export interface Approval { text: string; yes: string; no: string; lang: string; go: () => Promise<Outcome> }
export const approval = signal<Approval | null>(null);
/** A site the web version could not open by itself, offered as a button. */
export const offer = signal<{ url: string; name: string } | null>(null);

type L = (en: string, ja: string) => string;
const POWER: Partial<Record<Command['do'], Power>> = {
  search: 'web', page: 'web', click: 'web', fill: 'web', enter: 'web', scroll: 'web', go: 'web', 'find-text': 'web', numbers: 'web',
  folder: 'files', 'find-file': 'files', 'open-file': 'files', 'use-file': 'files', save: 'files', screenshot: 'files',
};
const num = (v: unknown) => `${(Number(v) / 1e9).toFixed(Number(v) > 1e11 ? 0 : 1)} GB`;

class Stop extends Error { constructor(readonly say: string) { super(say); } }

export class Hands {
  constructor(private readonly last: () => { reply: string; chat: string; title: string }) {}

  async run(commands: Command[], lang: string, once: { /** Exactly what the person said yes to. */ risky?: string } = {}): Promise<Outcome> {
    const l: L = (en, ja) => (lang === 'ja' ? ja : en);
    const said: string[] = [];
    let then: Outcome['then'];
    offer.value = null;
    for (let i = 0; i < commands.length; i++) {
      const c = commands[i];
      // Decided once. What permission is asked for and what is then done must come from the same decision,
      // or a slow laptop that answers differently the second time could open an app on the permission for web pages.
      let power: Power | null;
      try { power = await this.power(c, l); } catch (e) { const say = e instanceof Stop ? e.say : l('Something went wrong while I was doing that.', '操作の途中で問題が起きました。'); addActivity(say, false); return { say: [...said, say].join(lang === 'ja' ? '' : ' ') }; }
      if (power && settings.value.may[power] === 'no') {
        return { say: [...said, l(`You have switched off ${power === 'web' ? 'web pages' : power === 'apps' ? 'opening apps' : 'files'} for me. You can change that in Settings.`, '設定でこの操作がオフになっています。設定から変更できます。')].join(' ') };
      }
      if (power && settings.value.may[power] === 'ask') {
        const text = power === 'web' ? l('May I open and work on web pages when you ask me to?', '頼まれたときに、ウェブページを開いて操作してもいいですか？')
          : power === 'apps' ? l('May I open apps on this laptop when you ask me to?', '頼まれたときに、このパソコンのアプリを開いてもいいですか？')
            : l('May I find, read and save files when you ask me to? I never delete or replace any.', '頼まれたときに、ファイルを探したり、読んだり、保存したりしてもいいですか？削除や上書きはしません。');
        return this.ask([...said, text].join(' '), lang, async () => { set('may', { ...settings.value.may, [power]: 'yes' }); return this.run(commands.slice(i), lang); });
      }
      try {
        const r = await this.one(c, lang, l, once.risky, power);
        if ('risky' in r) return this.ask([...said, r.risky].join(' '), lang, () => this.run(commands.slice(i), lang, { risky: r.key }));
        once = {};
        if (r.say) said.push(r.say);
        if (r.then) then = r.then;
        addActivity(r.log ?? r.say, true);
      } catch (e) {
        const say = e instanceof Stop ? e.say : l('Something went wrong while I was doing that.', '操作の途中で問題が起きました。');
        if (!(e instanceof Stop)) console.error(e);
        addActivity(say, false);
        return { say: [...said, say].join(lang === 'ja' ? '' : ' ') };
      }
    }
    // "Opened Wikipedia. Searched Wikipedia for black holes." reads better as its last step alone when there is a follow-up.
    return { say: said.join(lang === 'ja' ? '' : ' '), then };
  }

  private ask(text: string, lang: string, go: Approval['go']): Outcome {
    approval.value = { text, lang, yes: lang === 'ja' ? 'はい' : 'Yes', no: lang === 'ja' ? 'いいえ' : 'No', go };
    return { say: text };
  }

  /** "Open Spotify" may mean an app or a site. The laptop knows which it has. */
  private async power(c: Command, l: L): Promise<Power | null> {
    if (c.do !== 'open') return POWER[c.do] ?? null;
    if (desktop && !(c.site && /\./.test(c.name))) {
      const r = await desktop.do('app.find', { name: c.name });
      if (r.ok && (!c.site || r.sure === true)) return 'apps';
      if (!r.ok && r.why !== 'not-found' && !c.site) throw new Stop(l('The laptop did not tell me in time which apps it has. Please ask me again.', 'アプリの一覧を時間内に取得できませんでした。もう一度言ってください。'));
    }
    return c.site ? 'web' : null; // a name that is neither an app nor a site needs no permission, because nothing is opened
  }
  /** The last check, right where it happens. It only fails if something above is wrong. */
  private must(power: Power): void { if (settings.value.may[power] !== 'yes') throw new Error(`no permission for ${power}`); }

  private why(r: Extract<Result, { ok: false }>, l: L): Stop {
    const say: Record<string, [string, string]> = {
      'no-page': ['There is no web page open. Ask me to open one first.', '開いているウェブページがありません。先にページを開くように言ってください。'],
      'no-link': ['To work inside web pages from here, I need the Tada Link add-on, or the desktop app. Press Work together to set it up.', 'ここからウェブページを操作するには、アドオン「Tada Link」かデスクトップ版が必要です。「一緒に作業」から準備できます。'],
      'link-off': ['Tada Link is switched off. Press its button in your browser toolbar, then ask me again.', 'Tada Linkがオフです。ブラウザのツールバーのボタンを押してから、もう一度言ってください。'],
      'not-found': ["I can't find that.", '見つかりませんでした。'],
      'no-number': ['That number is not on the page. Say "show numbers" to see them.', 'その番号は見当たりません。「番号を表示して」と言ってください。'],
      'no-field': ["I can't find a box to type in.", '入力できる欄が見つかりません。'],
      secret: ['That looks like a password or card box. For your safety, please type that one yourself.', 'パスワードやカード番号の欄のようです。安全のため、ご自分で入力してください。'],
      'no-more': ['There is no other page to go to.', 'これ以上、移動できるページはありません。'],
      offline: ["I couldn't reach that site. Check the internet connection. I work without it, but web pages don't.", 'サイトに接続できませんでした。インターネット接続を確認してください。'],
      slow: ['The page did not answer in time.', 'ページの応答がありませんでした。'], moved: ['The page changed before I could do that. Please ask again.', 'ページが変わってしまいました。もう一度言ってください。'],
      'closed-page': ['The browser does not let me work on this page.', 'このページはブラウザの制限で操作できません。'], program: ['That is a program file. For safety I only open installed apps, by name.', 'プログラムファイルなので、安全のため開きません。'],
      'too-big': ['That file is too big for me to read.', 'ファイルが大きすぎて読めません。'], screen: ['The computer did not let me see the screen. You can allow it in the system privacy settings.', '画面を取得できませんでした。システムのプライバシー設定で許可できます。'],
      address: ['That does not look like a web address I can open.', '開けるアドレスではないようです。'],
    };
    return new Stop(l(...(say[r.why] ?? ["That didn't work.", 'うまくいきませんでした。'])));
  }
  private async need(p: Promise<Result>, l: L): Promise<Extract<Result, { ok: true }>> { const r = await p; if (!r.ok) throw this.why(r, l); return r; }

  private async openUrl(url: string, name: string, l: L): Promise<void> {
    const r = await inBrowser('browser.open', { url });
    if (r.ok) { if (desktop) workspace.value = 'browser'; return; }
    if (r.why !== 'no-link' && r.why !== 'link-off') throw this.why(r, l);
    // No hands in this browser: open it the ordinary way, or offer a button if the browser blocks that.
    const w = window.open(url, '_blank', 'noopener=no');
    if (w) w.opener = null;
    else { offer.value = { url, name }; throw new Stop(l(`Your browser wants you to open ${name} yourself. Press the button on the screen.`, `${name}を開くには、画面のボタンを押してください。`)); }
  }

  private async one(c: Command, lang: string, l: L, sure?: string, as: Power | null = POWER[c.do] ?? null): Promise<{ say: string; log?: string; then?: Outcome['then'] } | { risky: string; key: string }> {
    const ja = lang === 'ja';
    switch (c.do) {
      case 'open': {
        if (as === 'apps') { this.must('apps'); const r = await this.need(desktop!.do('app.open', { name: c.name }), l); return { say: l(`Opening ${r.name}.`, `${r.name}を開きます。`) }; }
        if (as === 'web' && c.site) { this.must('web'); await this.openUrl(c.site.url, c.site.name, l); return { say: l(`Here is ${c.site.name}.`, `${c.site.name}を開きました。`), log: l(`Opened ${c.site.name}`, `${c.site.name}を開いた`) }; }
        if (desktop && settings.value.may.files === 'yes') {
          const r = await desktop.do('file.find', { q: c.name });
          if (r.ok) { files.value = r.list as Found[]; return this.one({ do: 'open-file', n: 1 }, lang, l, sure); }
        }
        throw new Stop(desktop ? l(`I can't find an app or site called ${c.name}. I could search the web for it instead.`, `「${c.name}」というアプリやサイトは見つかりません。ウェブで検索することもできます。`)
          : l(`I don't know a site called ${c.name}. From a web page I can't open apps, but the desktop version of me can.`, `「${c.name}」というサイトは見つかりません。アプリを開くにはデスクトップ版が必要です。`));
      }
      case 'search': {
        const on = c.on?.search ? c.on : null;
        await this.openUrl(searchUrl(c.q, on), on?.name ?? 'Google', l);
        return { say: l(`Here are results for ${c.q}${on ? ` on ${on.name}` : ''}.`, `${on ? `${on.name}で` : ''}「${c.q}」を検索しました。`), log: l(`Searched ${on?.name ?? 'the web'} for "${c.q}"`, `${on?.name ?? 'ウェブ'}で「${c.q}」を検索`) };
      }
      case 'go': { const r = await this.need(inBrowser('browser.go', { to: c.to }), l); return { say: c.to === 'reload' ? l('Reloaded.', '更新しました。') : r.title ? l(`This is ${short(r.title)}.`, `${short(r.title)}です。`) : l('Done.', '移動しました。') }; }
      case 'scroll': { const r = await this.need(inBrowser('browser.page', { op: 'scroll', args: { to: c.to } }), l); return { say: r.moved ? '' : l('The page does not scroll any further.', 'これ以上スクロールできません。'), log: l(`Scrolled ${c.to}`, 'スクロール') }; }
      case 'numbers': { const r = await this.need(inBrowser('browser.page', { op: 'numbers', args: { on: c.on } }), l); return { say: c.on ? (r.count ? l('Say click, and a number.', '番号を言って、クリックしてと頼んでください。') : l('There is nothing to click here.', 'クリックできるものがありません。')) : '', log: l('Showed numbers', '番号を表示') }; }
      case 'click': {
        const r = await inBrowser('browser.page', { op: 'aim', args: { label: c.label, n: c.n } });
        if (!r.ok) throw r.why === 'not-found' && c.label ? new Stop(l(`I can't find "${c.label}" on this page. Say "show numbers" to see what I can press.`, `このページに「${c.label}」は見つかりません。「番号を表示して」と言うと、押せるものが分かります。`)) : this.why(r, l);
        // A yes is for this button on this site. If the page has changed since, ask again.
        const key = `${r.label}@${host()}`;
        if (r.risky && sure !== key) return { key, risky: l(`This will press "${r.label}" on ${host()}. Shall I?`, `${host()}で「${r.label}」を押します。いいですか？`) };
        const done = await this.need(inBrowser('browser.page', { op: 'press', args: { label: r.label } }), l);
        return { say: done.moved && done.title ? l(`This is ${short(done.title)}.`, `${short(done.title)}です。`) : l('Done.', '押しました。'), log: l(`Pressed "${r.label}" on ${host()}`, `${host()}で「${r.label}」を押した`) };
      }
      case 'fill': {
        const r = await this.need(inBrowser('browser.page', { op: 'fill', args: { text: c.text, field: c.field } }), l);
        if (c.enter) { const e = await this.one({ do: 'enter' }, lang, l, r.search === true ? `enter@${host()}` : sure); if ('risky' in e) return e; return { ...e, log: l(`Typed "${c.text}" and pressed Enter`, `「${c.text}」を入力して送信`) }; }
        return { say: l('Typed.', '入力しました。'), log: l(`Typed "${c.text}" in ${r.field}`, `「${c.text}」を入力`) };
      }
      case 'enter': {
        const r = await this.need(inBrowser('browser.page', { op: 'enterAim' }), l);
        const key = `enter@${host()}`;
        if (r.risky && sure !== key) return { key, risky: l(`This will send the form on ${host()}. Shall I?`, `${host()}のフォームを送信します。いいですか？`) };
        const d = await this.need(inBrowser('browser.page', { op: 'enter' }), l);
        return { say: d.moved && d.title ? l(`This is ${short(d.title)}.`, `${short(d.title)}です。`) : l('Done.', '送信しました。') };
      }
      case 'find-text': { const r = await this.need(inBrowser('browser.page', { op: 'findText', args: { q: c.q } }), l); return { say: r.count ? l(`"${c.q}" is on this page ${r.count === 1 ? 'once' : `in ${r.count} places`}. Here is the first.`, `「${c.q}」は${r.count}か所にあります。最初の場所を表示します。`) : l(`"${c.q}" is not on this page.`, `「${c.q}」はこのページにありません。`) }; }
      case 'page': {
        const d = await this.current();
        if (!d) throw this.why({ ok: false, why: 'no-page' }, l);
        return { say: '', log: l(`Read "${d.title}"`, `「${d.title}」を読んだ`), then: { how: c.how, doc: d } };
      }
      case 'own-browser': await this.need(desktop ? desktop.do('browser.external') : Promise.resolve({ ok: false, why: 'no-page' }), l); return { say: l('I opened it in your own browser.', 'いつものブラウザで開きました。') };
      case 'close': {
        if (workspace.value === 'document' && doc.value) { doc.value = null; workspace.value = null; return { say: l('Closed.', '閉じました。') }; }
        await inBrowser('browser.close'); workspace.value = null;
        return { say: l('Closed.', '閉じました。') };
      }
      case 'copy': {
        const { reply } = this.last();
        if (desktop) await desktop.do('copy', { text: reply }); else await navigator.clipboard.writeText(reply).catch(() => { throw new Stop(l('The browser only lets me copy when you press the Copy button.', 'ブラウザの制限で、コピーはボタンを押したときだけできます。')); });
        return { say: l('Copied.', 'コピーしました。') };
      }
      case 'status': return { say: await this.status(c.what, l) };
      case 'screenshot': { if (!desktop) throw new Stop(l('Only the desktop version of me can take screenshots.', 'スクリーンショットはデスクトップ版だけで使えます。')); const r = await this.need(desktop.do('screen.shot'), l); files.value = [r as unknown as Found]; return { say: l('I saved a screenshot in Pictures, in the Tada folder.', 'スクリーンショットを、ピクチャの中の「Tada」フォルダに保存しました。') }; }
      case 'folder': { if (!desktop) throw new Stop(l('Only the desktop version of me can open folders.', 'フォルダを開けるのはデスクトップ版だけです。')); await this.need(desktop.do('file.folder', { name: c.name }), l); return { say: l(`Here is your ${c.name === 'home' ? 'home' : c.name[0].toUpperCase() + c.name.slice(1)} folder.`, 'フォルダを開きました。') }; }
      case 'find-file': {
        const list = await this.find(c.q, l);
        workspace.value = 'files';
        return { say: list.length === 1 ? l(`I found ${list[0].name}.`, `${list[0].name}が見つかりました。`) : l(`I found ${list.length} files. The closest is ${list[0].name}. Say "open the first one", or "summarize the second one".`, `${list.length}件見つかりました。一番近いのは${list[0].name}です。「1番目を開いて」のように言ってください。`) };
      }
      case 'open-file': {
        const f = await this.pick(c, l);
        if (desktop && f.id !== undefined) { await this.need(desktop.do('file.open', { id: f.id }), l); return { say: l(`Opening ${f.name}.`, `${f.name}を開きます。`) }; }
        await this.read(f, l); workspace.value = 'document';
        return { say: l(`Here is ${f.name}.`, `${f.name}を表示しました。`) };
      }
      case 'use-file': { const f = await this.pick(c, l); return { say: '', log: l(`Read "${f.name}"`, `「${f.name}」を読んだ`), then: { how: c.how, doc: await this.read(f, l) } }; }
      case 'save': {
        const { reply, chat, title } = this.last();
        let text = c.text ?? (c.what === 'chat' ? chat : reply); let name = c.name ?? (c.what === 'chat' ? title : '');
        if (c.what === 'page') { const d = await this.current(); if (!d) throw this.why({ ok: false, why: 'no-page' }, l); text = `${d.title}\n${d.url ?? ''}\n\n${d.text}`; name ||= d.title; }
        if (!text) throw new Stop(l('There is nothing to save yet.', 'まだ保存するものがありません。'));
        name ||= text.split(/\s+/).slice(0, 6).join(' ').slice(0, 40);
        if (desktop) { const r = await this.need(desktop.do('file.save', { name, text }), l); files.value = [r as unknown as Found]; return { say: l(`Saved as ${r.name}, in Documents, in the Tada folder.`, `「${r.name}」として、ドキュメントの「Tada」フォルダに保存しました。`) }; }
        if (folderName.value && await allowed()) { const n = await saveHere(name, text); return { say: l(`Saved as ${n} in ${folderName.value}.`, `「${n}」として${folderName.value}に保存しました。`) }; }
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); a.download = `${name.replace(/[\\/:*?"<>|]/g, ' ')}.txt`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
        return { say: ja ? 'ダウンロードに保存しました。' : 'Saved to your downloads.' };
      }
    }
  }

  private async find(q: string, l: L): Promise<Found[]> {
    if (desktop) { const r = await desktop.do('file.find', { q }); if (!r.ok) throw new Stop(l(`I can't find a file called ${q} in your main folders.`, `「${q}」というファイルは見つかりませんでした。`)); return (files.value = r.list as Found[]); }
    if (!canPick) throw new Stop(l('This browser does not let me look through folders. You can press Work together and choose a file instead.', 'このブラウザではフォルダを探せません。「一緒に作業」を押して、ファイルを選んでください。'));
    if (!(await allowed()) && !(await pickFolder())) { workspace.value = 'files'; throw new Stop(l('First choose a folder I may use. The button is on the screen.', 'まず、使ってよいフォルダを選んでください。画面にボタンがあります。')); }
    const found = await findHere(q);
    if (!found.length) throw new Stop(l(`I can't find a file called ${q} in ${folderName.value}.`, `${folderName.value}に「${q}」は見つかりませんでした。`));
    return (files.value = found.map((f) => ({ name: f.name, folder: folderName.value, size: f.size, when: f.lastModified, file: f })));
  }
  private async pick(c: { q?: string; n?: number }, l: L): Promise<Found> {
    const list = c.q ? await this.find(c.q, l) : files.value;
    const f = c.n === undefined ? list[0] : c.n < 0 ? list.at(-1) : list[c.n - 1];
    if (!f) throw new Stop(l('Ask me to find a file first.', '先にファイルを探すように言ってください。'));
    return f;
  }
  async read(f: Found, l: L = (en) => en): Promise<Doc> {
    try {
      const bytes = f.file ? new Uint8Array(await f.file.arrayBuffer()) : new Uint8Array((await this.need(desktop!.do('file.read', { id: f.id }), l)).bytes as Uint8Array<ArrayBuffer>);
      return (doc.value = await readDocument(f.name, bytes));
    } catch (e) { if (e instanceof Stop) throw e; throw new Stop(l(`I can't read ${f.name}. I can read text, PDF, Word and PowerPoint files that contain text.`, `${f.name}は読めません。文字の入ったテキスト、PDF、Word、PowerPointに対応しています。`)); }
  }

  /** What "this" means right now: the document on show, or the page in the browser. */
  async current(): Promise<Doc | null> {
    if (workspace.value === 'document' && doc.value) return doc.value;
    if (desktop ? page.value : link.value === 'on') {
      const r = await inBrowser('browser.page', { op: 'read' });
      if (r.ok && r.text) return { kind: 'page', title: String(r.title), url: String(r.url), text: String(r.text) };
    }
    return doc.value;
  }

  private async status(what: 'battery' | 'storage' | 'memory', l: L): Promise<string> {
    if (what === 'battery') {
      const b = await (navigator as Navigator & { getBattery?(): Promise<{ level: number; charging: boolean }> }).getBattery?.().catch(() => null);
      if (!b) return l('This device does not tell me about its battery.', 'この端末のバッテリー残量は分かりません。');
      const p = Math.round(b.level * 100);
      return l(`The battery is at ${p} percent${b.charging ? ' and charging' : ''}.`, `バッテリーは${p}パーセント${b.charging ? 'で、充電中' : ''}です。`);
    }
    if (!desktop) return l('Only the desktop version of me can check that.', 'それを確認できるのはデスクトップ版だけです。');
    const r = await this.need(desktop.do('laptop.status'), l);
    return what === 'storage' ? l(`You have ${num(r.disk)} free out of ${num(r.diskAll)}.`, `空き容量は${num(r.diskAll)}中、${num(r.disk)}です。`) : l(`${num(r.memory)} of ${num(r.memoryAll)} memory is free.`, `メモリは${num(r.memoryAll)}中、${num(r.memory)}空いています。`);
  }
}
/** The part of a page title worth saying out loud. */
export const short = (title: unknown) => String(title).replace(/\p{Extended_Pictographic}\uFE0F?/gu, '').split(/\s[·|–—]\s|:\s/)[0].trim().slice(0, 70) || String(title);
function host(): string { try { return new URL(page.value?.url ?? '').hostname.replace(/^www\./, ''); } catch { return 'this page'; } }
