/* Ilyos AI — service worker
 * - Sahifalar (HTML): avval tarmoq, internet yo'q bo'lsa keshdan.
 * - Statik fayllar (css/js/rasm/shrift): keshdan darrov, orqada yangilanadi.
 * - /api/*, Netlify funksiyalari, Google kirish va POST so'rovlar HECH QACHON keshlanmaydi.
 * Yangilanganda CACHE_VERSION ni o'zgartiring.
 */
const CACHE_VERSION = 'ilyos-v7';
const CACHE = CACHE_VERSION;

const PRECACHE = [
  './',
  './index.html',
  './home.html',
  './AI.html',
  './language.js',
  './font-preferences.js',
  './cursor.js',
  './cursor.css',
  './main.css',
  './main.js',
  './favicon.svg',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

// Tashqi domenlardan faqat shular keshlanadi (shrift va AOS animatsiya kutubxonasi)
const CACHEABLE_CROSS_ORIGIN = ['fonts.googleapis.com', 'fonts.gstatic.com', 'unpkg.com'];

// Redirect qilingan javobni navigatsiyada ishlatib bo'lmaydi — toza nusxa yasaymiz
async function clean(res) {
  if (!res.redirected) return res;
  const body = await res.blob();
  return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Bitta fayl topilmasa ham o'rnatish to'xtab qolmasin
    await Promise.allSettled(PRECACHE.map(async (url) => {
      const res = await fetch(url, { cache: 'reload' });
      if (res.ok) await cache.put(url, await clean(res));
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;

  // API va serverless funksiyalar — doim tarmoqdan
  if (sameOrigin && (url.pathname.startsWith('/api/') || url.pathname.startsWith('/.netlify/'))) return;

  // Ruxsat berilmagan tashqi domenlar (Google kirish va h.k.) — tegmaymiz
  if (!sameOrigin && !CACHEABLE_CROSS_ORIGIN.includes(url.hostname)) return;

  // Sahifa ochilishi: tarmoq birinchi
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) {
          const copy = await clean(res.clone());
          const cache = await caches.open(CACHE);
          cache.put(req, copy);
        }
        return res;
      } catch (err) {
        const cached = await caches.match(req, { ignoreSearch: true });
        return cached || (await caches.match('./index.html')) || (await caches.match('./')) || Response.error();
      }
    })());
    return;
  }

  // Statik fayllar: keshdan, orqada yangilash
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(req);
    const network = fetch(req).then((res) => {
      if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
      return res;
    }).catch(() => null);
    return cached || (await network) || Response.error();
  })());
});
