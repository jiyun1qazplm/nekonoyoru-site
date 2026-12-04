/* 夜の小箱 · Service Worker
   - 站点文件走「网络优先、失败回退缓存」：始终拿最新版本，离线也能打开
   - 绝不缓存任何 API 请求，AI Key 与对话内容都不会被写进缓存
   - 本地导入模型写在 webllm/* 作用域里，由页面自己管理，这里不碰
*/
const CACHE = 'yoru-kobako-v2';
const SHELL = [
  './',
  './index.html',
  './app.css',
  './app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // 只处理同源静态资源；API、CDN 一律不碰
  if (url.origin !== self.location.origin) return;
  if (/\/v1\/models|\/chat\/completions|\/completions$/.test(url.pathname)) return;

  e.respondWith(
    fetch(req)
      .then(res => {
        if (res && res.ok && res.type === 'basic'){
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then(hit => hit || caches.match('./index.html')))
  );
});
