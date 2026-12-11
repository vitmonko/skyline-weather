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
  // Data snapshots change hourly: network first. On a temporary server failure (5xx, 408, 429) or no connection, the last
  // good copy is served instead; it carries its own fetch time, so the page shows its real age, never a fresh-looking empty answer.
  if(new URL(request.url).pathname.includes('/data/')){
    const lastGood=async fallback=>{
      const cached=await caches.match(request);
      if(!cached)return fallback??Response.error();
      const headers=new Headers(cached.headers);headers.set('X-Skyline-Fallback','last-good');
      return new Response(cached.body,{status:200,statusText:'OK',headers});
    };
    event.respondWith(fetch(request).then(async response=>{
      if(response.ok){
        // Only a snapshot that parses is kept as the last good copy.
        try{await response.clone().json();const copy=response.clone();void caches.open(CACHE).then(cache=>cache.put(request,copy));}catch{return lastGood(response);}
        return response;
      }
      return response.status>=500||response.status===408||response.status===429?lastGood(response):response;
    },()=>lastGood()));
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
