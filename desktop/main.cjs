/**
 * Tada for Windows, macOS and Linux. Everything it needs is inside the app, and
 * this file makes sure it stays that way: Tada's own page cannot reach the
 * internet at all. Only the separate browser view can (see hands.cjs), and only
 * once the person asks for a web page.
 */
const { app, BrowserWindow, Menu, net, protocol, session, shell, systemPreferences } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const hands = require('./hands.cjs');

const ROOT = app.isPackaged ? path.join(process.resourcesPath, 'web') : path.join(__dirname, '..', 'dist');
const HOME = 'app://tada/index.html';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json',
};

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);

// Chromium has errands of its own (spelling dictionaries, component updates). They
// are switched off here, and NOWHERE below catches whatever is left.
const NOWHERE = { mode: 'fixed_servers', proxyRules: 'http=127.0.0.1:9;https=127.0.0.1:9;socks=127.0.0.1:9', proxyBypassRules: '<-loopback>' };
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-domain-reliability');

if (!app.requestSingleInstanceLock()) app.quit();
let win;
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

async function serve(request) {
  const url = new URL(request.url);
  const file = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname)));
  if (url.host !== 'tada' || !file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return new Response('Not found', { status: 404 });
  const res = await net.fetch(pathToFileURL(file).href, { bypassCustomProtocolHandlers: true });
  return new Response(res.body, {
    headers: {
      'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Content-Length': String(fs.statSync(file).size),
      'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'same-origin',
    },
  });
}

function open() {
  win = new BrowserWindow({
    width: 1320, height: 840, minWidth: 380, minHeight: 560, backgroundColor: '#07202a', title: 'Tada', autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false, preload: path.join(__dirname, 'preload.cjs') },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('app://tada/')) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, width: 760, height: 760 } };
    if (url.startsWith('https://')) void shell.openExternal(url); // a source link the person clicked: their own browser opens it
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://tada/')) e.preventDefault(); });
  hands.attach(win);
  win.on('closed', () => { win = undefined; });
  void win.loadURL(HOME);
}

app.whenReady().then(async () => {
  protocol.handle('app', serve);
  const s = session.defaultSession;
  await app.setProxy(NOWHERE);
  await s.setProxy(NOWHERE);
  hands.start();
  s.setSpellCheckerEnabled(false);
  s.setSpellCheckerDictionaryDownloadURL('app://tada/none/');
  s.webRequest.onBeforeRequest((d, done) => done({ cancel: !/^(app|blob|data|devtools|file|chrome-extension):/.test(d.url) }));
  const allowed = (permission, details) => permission === 'clipboard-sanitized-write' || permission === 'persistent-storage'
    || (permission === 'media' && !(details?.mediaTypes ?? [details?.mediaType]).includes('video'));
  s.setPermissionRequestHandler((_, permission, done, details) => done(allowed(permission, details)));
  s.setPermissionCheckHandler((_, permission, __, details) => allowed(permission, details));
  if (process.platform === 'darwin') await systemPreferences.askForMediaAccess('microphone').catch(() => false);
  else Menu.setApplicationMenu(null);
  open();
  app.on('activate', () => { if (!win) open(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
