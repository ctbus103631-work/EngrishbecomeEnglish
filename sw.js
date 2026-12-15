// 離線快取：先用快取秒開（搭車沒訊號也能用），背景再抓新版，下次打開就是新的。
// 修改任何檔案後，把 VERSION 加 1，手機才會確實換新。
const VERSION = 'v4';
const CACHE = 'eng-' + VERSION;
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/content.js',
  './js/data.js',
  './js/data-toeic.js',
  './js/data-listening.js',
  './js/data-world.js',
  './js/words/index.js',
  './js/words/l2a.js',
  './js/words/l2b.js',
  './js/words/l3a.js',
  './js/words/l3b.js',
  './js/words/l3c.js',
  './js/words/l4a.js',
  './js/words/l4b.js',
  './js/words/l4c.js',
  './js/words/l5a.js',
  './js/words/l5b.js',
  './js/store.js',
  './js/srs.js',
  './js/quiz.js',
  './js/tests.js',
  './js/speech.js',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('eng-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const key = req.mode === 'navigate' ? './index.html' : req;
      const cached = await cache.match(key, { ignoreSearch: true });
      const network = fetch(req)
        .then((res) => {
          if (res.ok) cache.put(key, res.clone());
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
