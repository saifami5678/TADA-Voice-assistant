/*
 * What Tada can do inside a web page. The desktop app and the Chrome add-on both
 * run this one file, in a world of its own that the page's scripts cannot reach.
 * It only ever does the single thing it is asked, and it refuses to touch
 * passwords and card numbers.
 */
(() => {
  if (globalThis.__tadaPage) return;
  const GLOW = '#a6f3da';
  const CLICKABLE = 'a[href],button,input,select,summary,textarea,label,[role=button],[role=link],[role=tab],[role=menuitem],[role=option],[role=checkbox],[role=radio],[role=switch],[onclick],[contenteditable=""],[contenteditable=true]';
  const EDITABLE = 'input,textarea,[contenteditable=""],[contenteditable=true],[role=textbox],[role=searchbox],[role=combobox]';
  const RISKY = /\b(buy|pay|purchase|order|check ?out|book|reserve|subscribe|donate|transfer|send|submit|post|publish|tweet|share|comment|reply|delete|remove|erase|discard|deactivate|confirm|accept|agree|allow|approve|sign ?up|register|join|install|download|log ?out|sign ?out|unfollow|block|report)\b|購入|注文|支払|決済|送信|投稿|公開|削除|登録|同意|承認|許可|予約|申し込|申込|確定|退会|ログアウト|ダウンロード/i;
  const SECRET = /pass(word|code|wd)|\bpin\b|cvv|cvc|card.?(num|no)|cc-?(num|csc|exp)|security.?code|ssn|passport|暗証|パスワード|カード番号/i;

  const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const fold = (s) => clean(s).normalize('NFKC').toLowerCase();
  function* deep(root, sel) {
    for (const el of root.querySelectorAll('*')) {
      if (el.matches(sel)) yield el;
      if (el.shadowRoot && el !== layer) yield* deep(el.shadowRoot, sel);
    }
  }
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return false;
    const c = getComputedStyle(el);
    return c.visibility !== 'hidden' && c.display !== 'none' && Number(c.opacity) > 0.05 && !el.disabled && !el.closest('[inert],[aria-hidden=true]');
  };
  const onScreen = (el) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
  const typed = (el) => el.matches(EDITABLE) && !(el.tagName === 'INPUT' && /^(button|submit|reset|checkbox|radio|image|file|range|color|hidden)$/.test(el.type));
  const named = (el) => {
    const by = el.getAttribute('aria-labelledby');
    const own = by && by.split(/\s+/).map((i) => el.getRootNode().getElementById?.(i)?.textContent ?? '').join(' ');
    const lab = el.labels?.[0]?.innerText;
    const inside = typed(el) ? '' : el.innerText || (el.tagName === 'INPUT' ? el.value : '');
    return clean(own || el.getAttribute('aria-label') || lab || inside || el.placeholder || el.title || el.querySelector?.('img[alt]')?.alt || el.querySelector?.('title')?.textContent || el.name || '').slice(0, 120);
  };
  const secret = (el) => el.type === 'password' || /^cc-|password/.test(el.autocomplete ?? '') || SECRET.test(`${el.name} ${el.id} ${named(el)}`);

  function score(label, want) {
    const a = fold(label); const b = fold(want);
    if (!a || !b) return 0;
    if (a === b) return 100;
    if (a.startsWith(b)) return 82 - Math.min(20, (a.length - b.length) / 6);
    if (a.includes(b)) return 64 - Math.min(20, (a.length - b.length) / 6);
    const ws = b.split(' ').filter((w) => w.length > 1);
    return ws.length > 1 && ws.every((w) => a.includes(w)) ? 42 : 0;
  }
  const clickables = () => [...deep(document, CLICKABLE)].filter((el) => visible(el) && !(el.tagName === 'LABEL' && !el.control) && !(el.tagName === 'INPUT' && el.type === 'hidden'));

  // ---- marks the person can see: numbers on links, and a ring around whatever Tada touches ----
  let layer; let shadow; let marks = [];
  function paint() {
    if (!layer?.isConnected) {
      layer = document.createElement('div');
      layer.style.cssText = 'all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647';
      shadow = layer.attachShadow({ mode: 'closed' });
      document.documentElement.append(layer);
    }
    return shadow;
  }
  function ring(el) {
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const r = el.getBoundingClientRect();
    const d = document.createElement('div');
    d.style.cssText = `position:fixed;left:${r.left - 6}px;top:${r.top - 6}px;width:${r.width + 12}px;height:${r.height + 12}px;border:3px solid ${GLOW};border-radius:6px;box-shadow:0 0 0 3px #07202a,0 0 26px 4px ${GLOW};box-sizing:border-box`;
    paint().append(d);
    d.animate([{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], 1500).onfinish = () => d.remove();
  }
  function number() {
    const s = paint();
    s.querySelectorAll('b').forEach((x) => x.remove());
    const seen = new Set();
    marks = clickables().filter((el) => onScreen(el) && named(el) && ![...seen].some((o) => o !== el && o.contains(el)) && seen.add(el)).slice(0, 99);
    marks.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      const b = document.createElement('b');
      b.textContent = String(i + 1);
      b.style.cssText = `position:fixed;left:${Math.max(0, r.left - 4)}px;top:${Math.max(0, r.top - 9)}px;font:700 13px/18px system-ui,sans-serif;padding:0 5px;border-radius:3px;background:${GLOW};color:#07202a;box-shadow:0 0 0 1.5px #07202a`;
      s.append(b);
    });
    return marks.length;
  }
  const unnumber = () => { marks = []; shadow?.querySelectorAll('b').forEach((x) => x.remove()); };
  let soon;
  addEventListener('scroll', () => { if (marks.length) { clearTimeout(soon); soon = setTimeout(number, 160); } }, { passive: true, capture: true });

  const main = () => {
    const best = [...document.querySelectorAll('article,main,[role=main],#content,#mw-content-text')].map((el) => [el, el.innerText?.length ?? 0]).sort((a, b) => b[1] - a[1])[0];
    return best && best[1] > 300 ? best[0] : document.body;
  };
  function readable() {
    const chosen = clean(getSelection()?.toString());
    if (chosen.length > 60) return { text: chosen.slice(0, 60000), part: true };
    const skip = 'nav,footer,aside,header nav,script,style,noscript,[aria-hidden=true],[role=navigation],[role=banner],[role=contentinfo],.reference,.mw-editsection,sup';
    const out = []; let size = 0;
    for (const el of main().querySelectorAll('h1,h2,h3,h4,p,li,blockquote,pre,td,dd,figcaption')) {
      if (size > 60000) break;
      if (el.closest(skip) || !visible(el) || el.querySelector('p,li,blockquote')) continue;
      const t = clean(el.innerText).replace(/\[\d+\]/g, '');
      if (t.length < 2 || (/^(LI|TD)$/.test(el.tagName) && t.length < 25)) continue;
      out.push(/^H/.test(el.tagName) ? `\n${t}\n` : t); size += t.length;
    }
    const text = out.join('\n').trim();
    return { text: text.length > 200 ? text : clean(document.body.innerText).slice(0, 60000), part: false };
  }

  let pending;
  const risky = (el, label) => {
    const form = el.form ?? el.closest?.('form');
    const sends = /^(submit|image)$/.test(el.type ?? '') || (el.tagName === 'BUTTON' && el.type === 'submit');
    return RISKY.test(label) || (!!form && sends && [...form.elements].some((f) => secret(f)));
  };
  const aim = (el) => {
    const label = named(el) || el.tagName.toLowerCase();
    pending = { el, label };
    return { label, risky: risky(el, label), link: el.closest('a[href]')?.href ?? '' };
  };

  const ops = {
    read: () => ({ title: clean(document.title), url: location.href, ...readable() }),
    numbers: ({ on }) => { if (!on) { unnumber(); return { count: 0 }; } return { count: number() }; },
    /** Finds what a click would hit, without clicking. */
    aim: ({ label, n }) => {
      if (n !== undefined) {
        if (marks.length) { const el = n < 0 ? marks.at(-1) : marks[n - 1]; if (!el?.isConnected) throw new Error('no-number'); return aim(el); }
        const links = [...deep(main(), 'a[href]')].filter((el) => visible(el) && named(el).length > 11 && !el.closest('nav,footer,[role=navigation]'));
        const el = n < 0 ? links.at(-1) : links[n - 1];
        if (!el) throw new Error('not-found');
        return aim(el);
      }
      const all = clickables().map((el) => ({ el, s: score(named(el), label) + (onScreen(el) ? 4 : 0) })).filter((x) => x.s >= 30).sort((a, b) => b.s - a.s);
      if (!all.length) throw new Error('not-found');
      return aim(all[0].el);
    },
    press: ({ label }) => {
      if (!pending?.el.isConnected || pending.label !== label) throw new Error('moved');
      const { el } = pending; pending = undefined;
      ring(el); unnumber();
      if (typed(el)) el.focus(); else { el.focus?.({ preventScroll: true }); el.click(); }
      return { label };
    },
    fill: ({ text, field }) => {
      const all = [...deep(document, EDITABLE)].filter((el) => typed(el) && visible(el) && !el.readOnly);
      const isSearch = (el) => el.type === 'search' || /search|combobox/.test(el.getAttribute('role') ?? '') || /^(q|s|query|search.*|keyword|k)$/i.test(el.name ?? '') || /search|検索/i.test(named(el));
      const active = document.activeElement?.shadowRoot?.activeElement ?? document.activeElement;
      let el;
      if (field && !/^(search|検索|it|page)$/i.test(field)) el = all.map((x) => ({ x, s: Math.max(score(named(x), field), score(x.name ?? '', field), score(x.placeholder ?? '', field)) })).filter((x) => x.s >= 30).sort((a, b) => b.s - a.s)[0]?.x;
      else if (field) el = all.find(isSearch);
      else el = all.includes(active) ? active : all.find(isSearch) ?? all.find((x) => !secret(x));
      if (!el) throw new Error('no-field');
      if (secret(el)) throw new Error('secret');
      ring(el); el.focus();
      if (el.isContentEditable) { getSelection().selectAllChildren(el); document.execCommand('insertText', false, text); } else {
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, text);
        el.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
      return { field: named(el) || 'the box', search: isSearch(el) };
    },
    /** What would pressing Enter do here? */
    enterAim: () => {
      const el = document.activeElement;
      if (!el || el === document.body) throw new Error('no-field');
      const form = el.form ?? el.closest?.('form');
      const search = /search|^q$|query|検索/i.test(`${el.type} ${el.name} ${el.getAttribute('role')} ${form?.role ?? ''} ${form?.action ?? ''} ${named(el)}`);
      return { label: named(el), risky: !search && (!!form || el.isContentEditable || el.tagName === 'TEXTAREA') };
    },
    enter: () => {
      const el = document.activeElement;
      const key = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true, composed: true };
      const go = el.dispatchEvent(new KeyboardEvent('keydown', key));
      el.dispatchEvent(new KeyboardEvent('keypress', key)); el.dispatchEvent(new KeyboardEvent('keyup', key));
      const form = el.form ?? el.closest?.('form');
      if (go && form) form.requestSubmit();
      return {};
    },
    scroll: ({ to }) => {
      const big = [document.scrollingElement, ...document.querySelectorAll('main,[role=main],div,section')].find((e) => e && e.scrollHeight > e.clientHeight + 80 && (e === document.scrollingElement || /auto|scroll/.test(getComputedStyle(e).overflowY)) && e.clientHeight > innerHeight * 0.5) ?? document.scrollingElement;
      const was = big.scrollTop;
      if (to === 'top') big.scrollTo({ top: 0, behavior: 'instant' }); else if (to === 'bottom') big.scrollTo({ top: big.scrollHeight, behavior: 'instant' });
      else big.scrollBy({ top: (to === 'up' ? -0.8 : 0.8) * innerHeight, behavior: 'instant' });
      return { moved: Math.abs(big.scrollTop - was) > 2, end: big.scrollTop + big.clientHeight >= big.scrollHeight - 4 };
    },
    findText: ({ q }) => {
      const want = fold(q); let count = 0; let first;
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const at = n.data.toLowerCase().indexOf(want);
        if (at < 0 || !n.parentElement || !visible(n.parentElement)) continue;
        count++;
        first ??= [n, at];
      }
      if (first) {
        const r = document.createRange(); r.setStart(first[0], first[1]); r.setEnd(first[0], Math.min(first[0].length, first[1] + q.length));
        getSelection().removeAllRanges(); getSelection().addRange(r); ring(first[0].parentElement);
      }
      return { count };
    },
  };
  globalThis.__tadaPage = (op, args) => {
    try { return { ok: true, ...ops[op](args ?? {}) }; } catch (e) { return { ok: false, why: e.message }; }
  };
})();
