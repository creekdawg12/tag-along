// Vet Rounds service worker: lets the app open, log hours and build the PDF with no signal.
// Bump VERSION with every release so phones pick up the new files.
const VERSION = '1.0.0';
const CACHE = `vet-rounds-${VERSION}`;
const SHELL = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'ui.js',
  'core.js',
  'report.js',
  'sample.js',
  'manifest.webmanifest',
  'vendor/jspdf.umd.min.js',
  'fonts/besley-latin-700-normal.woff2',
  'fonts/libre-franklin-latin-400-normal.woff2',
  'fonts/libre-franklin-latin-500-normal.woff2',
  'fonts/libre-franklin-latin-600-normal.woff2',
  'fonts/libre-franklin-latin-700-normal.woff2',
  'fonts/Besley-Bold.ttf',
  'fonts/LibreFranklin-Regular.ttf',
  'fonts/LibreFranklin-SemiBold.ttf',
  'fonts/LibreFranklin-Italic.ttf',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/favicon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

// Every app on this site shares one cache area, so only this app's old caches are removed.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('vet-rounds-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// The page itself: network first, so a new release shows up, with the saved copy as the fallback.
async function pageFromNetworkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = await Promise.race([fetch(request), new Promise((_, reject) => setTimeout(() => reject(new Error('slow')), 3000))]);
    if (fresh.ok) cache.put('./', fresh.clone());
    return fresh;
  } catch {
    return (await cache.match('./')) || (await cache.match('index.html')) || Response.error();
  }
}

// Everything else: answer from the saved copy at once, refresh it in the background.
async function savedThenRefresh(request, event) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request, { ignoreSearch: true });
  const fresh = fetch(request)
    .then((res) => {
      if (res.ok) cache.put(request, res.clone());
      return res;
    })
    .catch(() => null);
  if (hit) {
    event.waitUntil(fresh);
    return hit;
  }
  return (await fresh) || Response.error();
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return; // GitHub API calls go straight to the network
  if (!url.pathname.startsWith(new URL('./', self.location).pathname)) return; // leave the other apps on this site alone
  event.respondWith(request.mode === 'navigate' ? pageFromNetworkFirst(request) : savedThenRefresh(request, event));
});
