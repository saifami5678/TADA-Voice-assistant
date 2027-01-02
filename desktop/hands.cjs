/**
 * What the desktop app may do outside its own window, and nothing more. The page
 * can only name one of the jobs below. It never gets a file path, a shell or the
 * internet: files are referred to by number, and the web lives in a separate
 * browser view that knows nothing about Tada.
 */
const { app, clipboard, desktopCapturer, ipcMain, nativeImage, screen, session, shell, WebContentsView } = require('electron');
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { findFiles, freshName, pickApp, PROGRAM } = require('./files.cjs');

const AGENT = fs.readFileSync(path.join(__dirname, 'page-agent.js'), 'utf8');
const WORLD = 1017;
const isWeb = (u) => /^https?:\/\//i.test(u);

// ---------- the browser ----------

// Chromium skips pages that were opened by a script when it goes back. Every page here was asked for, so none are skipped.
const steps = (h) => ({ back: h.getActiveIndex() > 0, forward: h.getActiveIndex() < h.length() - 1 });
let win; let view; let rect = null; let shown = false;
const tell = (name, data) => { if (win && !win.isDestroyed()) win.webContents.send('tada:event', name, data); };
function report() {
  if (!view) { tell('browser', null); return; }
  const c = view.webContents; const h = c.navigationHistory;
  tell('browser', { url: c.getURL(), title: c.getTitle(), loading: c.isLoadingMainFrame(), ...steps(h) });
}
function place() {
  if (!view) return;
  const on = shown && rect && rect.width > 40 && rect.height > 40;
  view.setVisible(!!on);
  if (on) view.setBounds(rect);
}
function webSession() {
  const s = session.fromPartition('persist:web');
  if (s.tadaReady) return s;
  s.tadaReady = true;
  s.setSpellCheckerEnabled(false);
  void s.setProxy({ mode: 'system' });
  // Sites get no microphone, camera, location or notifications here.
  s.setPermissionRequestHandler((_, permission, done) => done(permission === 'fullscreen' || permission === 'clipboard-sanitized-write'));
  s.setPermissionCheckHandler((_, permission) => permission === 'fullscreen' || permission === 'clipboard-sanitized-write');
  s.webRequest.onBeforeRequest((d, done) => done({ cancel: !/^(https?|wss?|data|blob|about|devtools):/i.test(d.url) }));
  return s;
}
function browser() {
  if (view) return view;
  view = new WebContentsView({ webPreferences: { session: webSession(), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false } });
  const c = view.webContents;
  view.setBackgroundColor('#ffffff');
  c.setWindowOpenHandler(({ url }) => { if (isWeb(url)) void c.loadURL(url).catch(() => {}); return { action: 'deny' }; });
  for (const e of ['will-navigate', 'will-redirect']) c.on(e, (ev, url) => { if (!isWeb(url)) ev.preventDefault(); });
  for (const e of ['did-navigate', 'did-navigate-in-page', 'page-title-updated', 'did-start-loading', 'did-stop-loading']) c.on(e, report);
  c.on('render-process-gone', () => { closeBrowser(); });
  win.contentView.addChildView(view);
  place();
  return view;
}
function closeBrowser() {
  if (!view) return;
  const old = view; view = undefined;
  if (!win.isDestroyed()) win.contentView.removeChildView(old);
  old.webContents.close();
  report();
}
/** Waits for the page to be usable, but never for ever: many sites never quite finish. */
function loaded(c, ms = 15000) {
  return new Promise((done) => {
    const end = () => { clearTimeout(slow); clearInterval(look); done(); };
    const slow = setTimeout(end, ms);
    let calm = 0;
    const look = setInterval(() => { calm = c.isDestroyed() || !c.isLoadingMainFrame() ? calm + 1 : 0; if (calm >= 3) end(); }, 120);
  });
}
async function inPage(op, args) {
  if (!view || !isWeb(view.webContents.getURL())) return { ok: false, why: 'no-page' };
  const c = view.webContents;
  const r = await Promise.race([
    c.executeJavaScriptInIsolatedWorld(WORLD, [{ code: `${AGENT};__tadaPage(${JSON.stringify(op)}, ${JSON.stringify(args ?? {})})` }], /^(press|enter)$/.test(op)),
    new Promise((ok) => setTimeout(() => ok({ ok: false, why: 'slow' }), 8000)),
  ]);
  return r ?? { ok: false, why: 'slow' };
}

// ---------- apps ----------

const run = (file, args) => new Promise((ok, no) => execFile(file, args, { windowsHide: true, maxBuffer: 16e6, timeout: 60000 }, (e, out) => (e ? no(e) : ok(out))));
let known; let knownAt = 0; let looking;
/** Windows can need half a minute for this the first time, so several askers share one look. */
function listApps() {
  if (known && Date.now() - knownAt < 300000) return Promise.resolve(known);
  looking ??= readApps().finally(() => { looking = undefined; });
  return looking;
}
async function readApps() {
  let apps = [];
  if (process.platform === 'win32') {
    const out = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | ConvertTo-Json -Compress']);
    apps = [].concat(JSON.parse(out)).map((a) => ({ name: a.Name, id: a.AppID }));
  } else if (process.platform === 'darwin') {
    for (const dir of ['/Applications', '/Applications/Utilities', '/System/Applications', '/System/Applications/Utilities', path.join(os.homedir(), 'Applications')]) {
      try { for (const f of fs.readdirSync(dir)) if (f.endsWith('.app')) apps.push({ name: f.slice(0, -4), id: path.join(dir, f) }); } catch { /* not on this Mac */ }
    }
    if (fs.existsSync('/System/Library/CoreServices/Finder.app')) apps.push({ name: 'Finder', id: '/System/Library/CoreServices/Finder.app' });
  } else {
    const dirs = [path.join(os.homedir(), '.local/share'), ...(process.env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':'), '/var/lib/flatpak/exports/share', '/var/lib/snapd/desktop'];
    for (const d of dirs) {
      let files = [];
      try { files = fs.readdirSync(path.join(d, 'applications')); } catch { continue; }
      for (const f of files.filter((x) => x.endsWith('.desktop'))) {
        const text = fs.readFileSync(path.join(d, 'applications', f), 'utf8').split(/\n\[/)[0];
        const get = (k) => new RegExp(`^${k}=(.*)$`, 'm').exec(text)?.[1].trim();
        if (get('NoDisplay') === 'true' || get('Hidden') === 'true' || get('Type') !== 'Application' || !get('Exec')) continue;
        apps.push({ name: get('Name'), id: f, exec: get('Exec') });
      }
    }
  }
  known = apps.filter((a) => a.name && a.id); knownAt = Date.now();
  return known;
}
function launch(a) {
  const free = (file, args) => new Promise((ok, no) => { const p = spawn(file, args, { detached: true, stdio: 'ignore' }); p.on('error', no); p.on('spawn', () => { p.unref(); ok(); }); });
  if (process.platform === 'win32') return free('explorer.exe', [`shell:AppsFolder\\${a.id}`]);
  if (process.platform === 'darwin') return free('open', ['-a', a.id]);
  const words = (a.exec.match(/"[^"]*"|\S+/g) ?? []).map((w) => w.replace(/^"|"$/g, '')).filter((w) => !/^%[a-zA-Z]$/.test(w));
  return free(words[0], words.slice(1));
}

// ---------- files ----------

const FOLDERS = { downloads: 'downloads', documents: 'documents', desktop: 'desktop', pictures: 'pictures', music: 'music', videos: 'videos', home: 'home' };
const place_ = (n) => { try { return app.getPath(FOLDERS[n]); } catch { return null; } };
const roots = () => [...new Set(['desktop', 'documents', 'downloads', 'pictures', 'music', 'videos'].map(place_))].filter((d) => d && d !== app.getPath('home') && fs.existsSync(d));
/** number -> path. The page only ever sees the number. */
const handed = new Map(); let nextFile = 1;
const hand = (f) => { const id = nextFile++; handed.set(id, f.path); return { id, name: f.name, folder: path.basename(path.dirname(f.path)), size: f.size, when: f.when }; };
const tadaFolder = (base) => { const d = path.join(place_(base) ?? app.getPath('home'), 'Tada'); fs.mkdirSync(d, { recursive: true }); return d; };

const jobs = {
  async 'browser.open'({ url }) {
    if (!isWeb(url)) return { ok: false, why: 'address' };
    const c = browser().webContents;
    let bad = '';
    await Promise.race([c.loadURL(url).catch((e) => { if (e.code !== 'ERR_ABORTED') bad = e.code ?? 'failed'; }), loaded(c)]);
    return bad ? { ok: false, why: /INTERNET|NAME_NOT|ADDRESS_UN|CONNECTION|TIMED/.test(bad) ? 'offline' : 'failed' } : { ok: true, url: c.getURL(), title: c.getTitle() };
  },
  async 'browser.go'({ to }) {
    if (!view) return { ok: false, why: 'no-page' };
    const c = view.webContents; const h = c.navigationHistory;
    if (to === 'back') { if (!steps(h).back) return { ok: false, why: 'no-more' }; h.goToIndex(h.getActiveIndex() - 1); } else if (to === 'forward') { if (!steps(h).forward) return { ok: false, why: 'no-more' }; h.goToIndex(h.getActiveIndex() + 1); } else c.reload();
    await loaded(c);
    return { ok: true, title: c.getTitle(), url: c.getURL() };
  },
  async 'browser.page'({ op, args }) {
    const before = view?.webContents.getURL();
    const r = await inPage(op, args);
    if (r.ok && /^(press|enter)$/.test(op)) {
      await new Promise((ok) => setTimeout(ok, 350));
      if (view) { await loaded(view.webContents, 12000); r.moved = view.webContents.getURL() !== before; r.title = view.webContents.getTitle(); r.url = view.webContents.getURL(); }
    }
    return r;
  },
  async 'browser.show'({ bounds }) {
    shown = !!bounds;
    if (bounds) rect = Object.fromEntries(['x', 'y', 'width', 'height'].map((k) => [k, Math.max(0, Math.round(Number(bounds[k]) || 0))]));
    place();
    return { ok: true };
  },
  async 'browser.state'() { report(); return { ok: true, open: !!view }; },
  async 'browser.close'() { closeBrowser(); return { ok: true }; },
  async 'browser.external'() { const u = view?.webContents.getURL() ?? ''; if (!isWeb(u)) return { ok: false, why: 'no-page' }; await shell.openExternal(u); return { ok: true }; },
  async 'browser.forget'() { closeBrowser(); await webSession().clearStorageData(); await webSession().clearCache(); return { ok: true }; },

  async 'app.find'({ name }) { const { app: a, sure } = pickApp(await listApps(), String(name)); return a ? { ok: true, name: a.name, sure } : { ok: false, why: 'not-found' }; },
  async 'app.open'({ name }) {
    const { app: a } = pickApp(await listApps(), String(name));
    if (!a) return { ok: false, why: 'not-found' };
    await launch(a);
    return { ok: true, name: a.name };
  },

  async 'file.folder'({ name }) { const d = Object.hasOwn(FOLDERS, name) ? place_(name) : null; if (!d) return { ok: false, why: 'not-found' }; const bad = await shell.openPath(d); return bad ? { ok: false, why: 'failed' } : { ok: true }; },
  async 'file.find'({ q }) { const list = (await findFiles(roots(), String(q))).map(hand); return list.length ? { ok: true, list } : { ok: false, why: 'not-found' }; },
  async 'file.open'({ id }) { const f = handed.get(id); if (!f || PROGRAM.test(f)) return { ok: false, why: 'program' }; const bad = await shell.openPath(f); return bad ? { ok: false, why: 'failed' } : { ok: true, name: path.basename(f) }; },
  async 'file.reveal'({ id }) { const f = handed.get(id); if (!f) return { ok: false, why: 'not-found' }; shell.showItemInFolder(f); return { ok: true }; },
  async 'file.read'({ id }) {
    const f = handed.get(id);
    if (!f) return { ok: false, why: 'not-found' };
    if (fs.statSync(f).size > 60e6) return { ok: false, why: 'too-big' };
    return { ok: true, name: path.basename(f), bytes: await fs.promises.readFile(f) };
  },
  async 'file.save'({ name, text }) {
    if (typeof text !== 'string' || text.length > 5e6) return { ok: false, why: 'failed' };
    const f = freshName(tadaFolder('documents'), String(name), '.txt');
    await fs.promises.writeFile(f, text, { encoding: 'utf8', flag: 'wx' });
    return { ok: true, ...hand({ path: f, name: path.basename(f), size: Buffer.byteLength(text), when: Date.now() }) };
  },
  async 'screen.shot'() {
    const d = screen.getDisplayMatching(win.getBounds());
    const k = d.scaleFactor;
    const all = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(d.size.width * k), height: Math.round(d.size.height * k) } });
    const shot = (all.find((s) => s.display_id === String(d.id)) ?? all[0])?.thumbnail ?? nativeImage.createEmpty();
    if (shot.isEmpty()) return { ok: false, why: 'screen' };
    const f = freshName(tadaFolder('pictures'), `Screenshot ${new Date().toLocaleString('sv-SE').replaceAll(':', '.')}`, '.png');
    await fs.promises.writeFile(f, shot.toPNG(), { flag: 'wx' });
    return { ok: true, ...hand({ path: f, name: path.basename(f), size: fs.statSync(f).size, when: Date.now() }) };
  },
  async 'laptop.status'() { const s = await fs.promises.statfs(app.getPath('home')); return { ok: true, disk: s.bavail * s.bsize, diskAll: s.blocks * s.bsize, memory: os.freemem(), memoryAll: os.totalmem() }; },
  async copy({ text }) { clipboard.writeText(String(text).slice(0, 1e6)); return { ok: true }; },
};

exports.start = () => {
  ipcMain.handle('tada:do', async (e, job, args) => {
    // Only Tada's own page, in its own main frame, may ask.
    if (!win || e.sender !== win.webContents || e.senderFrame !== win.webContents.mainFrame || !e.senderFrame.url.startsWith('app://tada/')) return { ok: false, why: 'refused' };
    if (!Object.hasOwn(jobs, job)) return { ok: false, why: 'refused' };
    try { return await jobs[job](args ?? {}); } catch (err) { console.error(`tada: ${job}:`, err.message); return { ok: false, why: 'failed' }; }
  });
};
exports.attach = (w) => {
  win = w;
  w.on('closed', () => { win = undefined; view = undefined; });
  w.webContents.on('did-start-navigation', (d) => { if (d.isMainFrame && !d.isSameDocument) { shown = false; place(); } });
};
