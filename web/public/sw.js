/* Keeps Tada working with no internet, and adds the two headers that
   WebAssembly threads need on hosts that cannot send them. */
const VERSION = "__VERSION__";
const FILES = ["__FILES__"];
const SHELL = `tada-app-${VERSION}`;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    for (const f of FILES) await cache.add(new Request(f, { cache: 'reload' }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('tada-app-') && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

function isolate(res) {
  if (res.status === 0) return res;
  const h = new Headers(res.headers);
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Embedder-Policy', 'require-corp');
  h.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (/\/models\/.*\.bin$/.test(url.pathname)) return; // the page stores these itself
  e.respondWith((async () => {
    const cache = await caches.open(SHELL);
    const hit = await cache.match(e.request, { ignoreSearch: true })
      || (e.request.mode === 'navigate' && await cache.match('./'));
    return isolate(hit || await fetch(e.request));
  })());
});
