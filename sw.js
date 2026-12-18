const version = "091ce7b093817d57";
const cacheName = 'asset-note-shell-'+version;
const files = ["./.nojekyll","./apple-touch-icon.png","./choice-order.js","./choices.js","./client.js","./demo.js","./domain-browser.js","./fold-motion.js","./forecast.js","./history.js","./icon-192.png","./icon-512.png","./icon.svg","./index.html","./local.js","./logos.js","./logos/README.md","./logos/amazon.ico","./logos/apple.ico","./logos/cash.svg","./logos/costco.svg","./logos/google.ico","./logos/institutions.png","./logos/jre.ico","./logos/meta.ico","./logos/microsoft.ico","./logos/mufg.ico","./logos/nissay.ico","./logos/nomura.ico","./logos/nri.ico","./logos/nvidia.ico","./logos/paypay.png","./logos/rakuten-point.png","./logos/sbi.svg","./logos/smbc.ico","./logos/toyota.ico","./logos/v-point.svg","./logos/vanguard.ico","./manifest.webmanifest","./page-motion.js","./projection.js","./quotes.js","./style.css","./update.js"];
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(files.map(file => new Request(file+'?shell='+version,{cache:'reload'})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('asset-note-shell-') && key !== cacheName).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  const scope = self.registration.scope;
  if (event.request.method !== 'GET' || !url.href.startsWith(scope)) return;
  const asset = './'+url.href.slice(scope.length).split('?')[0];
  const key = event.request.mode === 'navigate' && ['./','./index.html'].includes(asset) ? './index.html' : asset;
  if (!files.includes(key)) return;
  event.respondWith(caches.open(cacheName).then(cache => cache.match(key+'?shell='+version)).then(hit => hit || fetch(event.request)));
});
