// Keeps a copy of the app on the device, so it opens without a connection. publish.mjs replaces VERSION with a fingerprint
// of the files, which is how phones notice a new version.
const VERSION = 'cbb309af48b5';
const CACHE = `dev-bets-${VERSION}`;
/** The slip reader is large, so it's kept the first time it's used. It has its own number so that app updates don't fetch it again. */
const READER = 'dev-slip-reader-1';
const FILES = [
  './', 'style.css', 'look.js', 'app.js', 'ui.js', 'header.js', 'charts.js', 'form.js', 'domain.js', 'store.js', 'photo.js', 'slip.js', 'join.js', 'manifest.webmanifest',
  'fonts/barlow_regular.ttf', 'fonts/barlow_semibold.ttf', 'fonts/barlowcondensed_bold.ttf', 'icons/slip-192.png',
];

self.addEventListener('install', (event) => {
  // "reload" skips the browser's own cache, which could still hold the old files.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (/^dev-(bets|slip-reader)-/.test(name) && name !== CACHE && name !== READER) await caches.delete(name);
    await self.clients.claim();
  })());
});

// The page asks for this once the person taps Update, so files from two versions are never mixed.
self.addEventListener('message', (event) => {
  if (event.data === 'update') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.includes('/reader/')) {
    event.respondWith((async () => {
      const cache = await caches.open(READER);
      const saved = await cache.match(event.request);
      if (saved) return saved;
      const reply = await fetch(event.request);
      // Still works when the device has no room to keep it.
      if (reply.ok) event.waitUntil(cache.put(event.request, reply.clone()).catch(() => {}));
      return reply;
    })());
    return;
  }
  event.respondWith(caches.open(CACHE).then((cache) => cache.match(event.request, { ignoreSearch: true })).then((saved) => saved ?? fetch(event.request)));
});
