// 離線與秒開：頁面一律先從快取拿，再到背景把整組檔案換新，下次開啟生效。
// 改完程式直接 push 就好，不用改版本號。新增檔案時，記得加進 SHELL。
const CACHE = 'toolhub-shell';
const SHELL = ['./', 'style.css', 'manifest.json',
  'js/app.js', 'js/store.js', 'js/config.js', 'js/icons.js', 'js/manage.js', 'js/cloud.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/apple-touch-icon.png'].map(p => new URL(p, self.location).href);

async function refresh(mode) {
  const got = await Promise.all(SHELL.map(u => fetch(u, { cache: mode })));
  if (!got.every(r => r.ok)) throw new Error('incomplete');   // 少一個就全部不換，避免新舊混搭
  const cache = await caches.open(CACHE);
  await Promise.all(got.map((r, i) => cache.put(SHELL[i], r)));
}

self.addEventListener('install', e => e.waitUntil(refresh('reload').then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = e.request.url.split(/[?#]/)[0].replace(/\/index\.html$/, '/');
  if (e.request.method !== 'GET' || !SHELL.includes(url)) return;  // 其他請求（含 Firebase）完全不碰
  e.respondWith(caches.open(CACHE).then(c => c.match(url)).then(hit => hit || fetch(e.request)));
  if (e.request.mode === 'navigate')
    e.waitUntil(new Promise(r => setTimeout(r, 3000)).then(() => refresh('no-cache')).catch(() => {}));
});
