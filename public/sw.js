const CACHE = 'skyline-shell-v3';
const shell = ['./','./manifest.webmanifest','./icon.svg','./icon-192.png','./icon-512.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(async cache => {
    await cache.addAll(shell);
    const html = await (await cache.match('./')).text();
    const assets = [...html.matchAll(/(?:src|href)="([^"]*\/assets\/[^"]+)"/g)].map(match=>new URL(match[1],self.registration.scope).href);
    if(assets.length)await cache.addAll(assets);
    await self.skipWaiting();
  }));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('skyline-shell-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('message', event => {
  if(event.data?.type!=='CACHE_ASSETS'||!Array.isArray(event.data.urls))return;
  const urls=event.data.urls.filter(url=>typeof url==='string'&&url.startsWith(self.registration.scope));
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(urls)));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if(request.method!=='GET'||!request.url.startsWith(self.registration.scope))return;
  // Data snapshots (station observations) change hourly: network first, cached copy only when offline.
  if(new URL(request.url).pathname.includes('/data/')){
    event.respondWith(fetch(request).then(response=>{
      if(response.ok){const copy=response.clone();void caches.open(CACHE).then(cache=>cache.put(request,copy));}
      return response;
    }).catch(async()=>await caches.match(request)??Response.error()));
    return;
  }
  if(request.mode==='navigate'){
    event.respondWith(fetch(request).catch(async()=>await caches.match('./')??Response.error()));
    return;
  }
  event.respondWith(caches.match(request).then(cached=>cached??fetch(request).then(response=>{
    if(response.ok){const copy=response.clone();void caches.open(CACHE).then(cache=>cache.put(request,copy));}
    return response;
  })));
});
