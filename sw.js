const cacheName = 'asset-note-shell-'+"92758de901fb3815";
const files = ["./.nojekyll","./apple-touch-icon.png","./choices.js","./client.js","./domain-browser.js","./icon-192.png","./icon-512.png","./icon.svg","./index.html","./local.js","./logos/README.md","./logos/apple.ico","./logos/costco.svg","./logos/jre.ico","./logos/microsoft.ico","./logos/mufg.ico","./logos/nomura.ico","./logos/nri.ico","./logos/nvidia.ico","./logos/paypay.png","./logos/sbi.svg","./logos/smbc.ico","./logos/vanguard.ico","./manifest.webmanifest","./projection.js","./quotes.js","./style.css"];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files)));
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
  event.respondWith(caches.open(cacheName).then(cache => cache.match(key)).then(hit => hit || fetch(event.request)));
});
