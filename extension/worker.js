/**
 * Tada Link: the hands of the web version. Tada's page sends one small job at a
 * time, and this carries it out in the tab Tada is working in. It is off until
 * you press the button, it only listens to Tada's own page, and it has no
 * server to send anything to.
 */
const HOME = [/^https:\/\/saifami5678\.github\.io\/tada-voice-assistant\//i, /^http:\/\/(localhost|127\.0\.0\.1):4173\//];
const isHome = (u) => HOME.some((re) => re.test(u ?? ''));
const isWeb = (u) => /^https?:\/\//i.test(u ?? '') && !isHome(u) && !/^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore|microsoftedge\.microsoft\.com\/addons)/.test(u);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const isOn = async () => (await chrome.storage.local.get('on')).on === true;
async function badge() {
  const on = await isOn();
  await chrome.action.setBadgeText({ text: on ? 'ON' : '' });
  await chrome.action.setBadgeBackgroundColor({ color: '#a6f3da' });
  await chrome.action.setBadgeTextColor({ color: '#07202a' });
  await chrome.action.setTitle({ title: on ? 'Tada Link is on. Press to switch it off.' : 'Tada Link is off. Press to let Tada work in this browser.' });
}
chrome.action.onClicked.addListener(async () => { await chrome.storage.local.set({ on: !(await isOn()) }); await badge(); });
chrome.runtime.onInstalled.addListener(badge);
chrome.runtime.onStartup.addListener(badge);

/** The page you looked at last, so "summarize this page" means the one you mean. */
const note = async (id) => { const t = await chrome.tabs.get(id).catch(() => null); if (t && isWeb(t.url)) await chrome.storage.session.set({ tab: id }); };
chrome.tabs.onActivated.addListener(({ tabId }) => void note(tabId));
chrome.tabs.onUpdated.addListener((id, c, t) => { if (c.status === 'complete' && t.active) void note(id); });

async function workTab() {
  const { tab } = await chrome.storage.session.get('tab');
  const t = tab === undefined ? null : await chrome.tabs.get(tab).catch(() => null);
  return t && isWeb(t.url || t.pendingUrl) ? t : null;
}
async function loaded(id, ms = 15000) {
  const end = Date.now() + ms;
  let calm = 0;
  while (Date.now() < end && calm < 3) { const t = await chrome.tabs.get(id).catch(() => null); if (!t) return null; calm = t.status === 'complete' ? calm + 1 : 0; await wait(120); }
  return chrome.tabs.get(id).catch(() => null);
}
const about = (t) => ({ url: t?.url ?? '', title: t?.title ?? '' });

async function beside(tada, url, area) {
  const left = Math.round(area.width * 0.36);
  const w = await chrome.windows.create({ url, left: area.left + left, top: area.top, width: area.width - left, height: area.height, focused: true });
  await chrome.windows.update(tada, { state: 'normal' }).then(() => chrome.windows.update(tada, { left: area.left, top: area.top, width: left, height: area.height })).catch(() => {});
  return w.tabs[0];
}

const jobs = {
  async 'browser.state'() { const t = await workTab(); return { ok: true, open: !!t, ...about(t) }; },
  async 'browser.open'({ url, area }, sender) {
    if (!isWeb(url)) return { ok: false, why: 'address' };
    let t = await workTab();
    if (t) await chrome.tabs.update(t.id, { url, active: true });
    else {
      // Side by side: Tada on the left, the page on the right. Where the screen does not allow it, an ordinary tab.
      t = area && await beside(sender.tab.windowId, url, area).catch((e) => { console.warn('Tada Link: side by side is not possible here.', e.message); return null; });
      t ??= await chrome.tabs.create({ url, index: sender.tab.index + 1, active: true });
    }
    await chrome.storage.session.set({ tab: t.id });
    await wait(200);
    return { ok: true, ...about(await loaded(t.id)) };
  },
  async 'browser.go'({ to }) {
    const t = await workTab();
    if (!t) return { ok: false, why: 'no-page' };
    try { if (to === 'back') await chrome.tabs.goBack(t.id); else if (to === 'forward') await chrome.tabs.goForward(t.id); else await chrome.tabs.reload(t.id); } catch { return { ok: false, why: 'no-more' }; }
    await wait(250);
    return { ok: true, ...about(await loaded(t.id)) };
  },
  async 'browser.page'({ op, args }) {
    const t = await workTab();
    if (!t) return { ok: false, why: 'no-page' };
    const target = { tabId: t.id };
    try {
      await chrome.scripting.executeScript({ target, files: ['page-agent.js'] });
      const [{ result }] = await chrome.scripting.executeScript({ target, func: (o, a) => globalThis.__tadaPage(o, a), args: [String(op), args ?? {}] });
      if (result?.ok && /^(press|enter)$/.test(op)) { await wait(350); const now = await loaded(t.id, 12000); return { ...result, moved: now?.url !== t.url, ...about(now) }; }
      return result ?? { ok: false, why: 'failed' };
    } catch (e) { return { ok: false, why: /cannot access|cannot be scripted/i.test(e.message) ? 'closed-page' : 'failed' }; }
  },
  async 'browser.close'() { const t = await workTab(); if (t) await chrome.tabs.remove(t.id); await chrome.storage.session.remove('tab'); return { ok: true }; },
};

chrome.runtime.onMessageExternal.addListener((m, sender, reply) => {
  (async () => {
    if (!sender.tab || sender.frameId !== 0 || !isHome(sender.url)) return { ok: false, why: 'refused' };
    if (m?.job === 'hello') return { ok: true, on: await isOn(), version: chrome.runtime.getManifest().version };
    if (!(await isOn())) return { ok: false, why: 'off' };
    return Object.hasOwn(jobs, m?.job) ? jobs[m.job](m.args ?? {}, sender) : { ok: false, why: 'refused' };
  })().then(reply, (e) => reply({ ok: false, why: 'failed', detail: String(e.message) }));
  return true;
});
