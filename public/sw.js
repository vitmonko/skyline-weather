const CACHE = 'skyline-shell-v4';
// The collection each published snapshot must carry. A 200 that parses but lacks it (a maintenance page, an error object)
// must never replace the last good copy. An empty collection is valid: no warnings is an answer.
const SNAPSHOTS = {'lhmt-observations.json':'stations','metar.json':'reports','warnings.json':'warnings','roads.json':'stations'};
const finite = v => typeof v==='number'&&Number.isFinite(v);
const text = x => x!==null&&typeof x==='object'&&typeof x.event==='string'&&x.event.trim()!=='';
// Record checks for the required fields the page reads (mirrors validWarning in src/api/warnings.ts and usableRoads in
// src/api/roads.ts). A warnings snapshot with one bad record is rejected whole, so "no warnings" keeps its meaning;
// optional texts (description, instruction, the Lithuanian version) are cleaned by the page, never a reason to reject.
// A road snapshot needs at least one station that can be drawn and dated.
const RECORDS = {
  'warnings.json': list => list.every(w => typeof w.id==='string'&&[2,3,4].includes(w.level)&&finite(w.type)&&finite(w.sent)&&finite(w.onset)&&finite(w.expires)&&w.onset<=w.expires
    &&Array.isArray(w.areas)&&w.areas.every(a=>typeof a==='string')&&text(w.en)),
  'roads.json': list => list.some(r => typeof r.id==='string'&&typeof r.name==='string'&&finite(r.lat)&&finite(r.lon)&&finite(r.t)),
};
const validSnapshot = (url, data) => {
  const file = new URL(url).pathname.split('/').pop(), key = SNAPSHOTS[file];
  if(!key)return data!==null&&typeof data==='object';
  return data!==null&&typeof data==='object'&&Number.isFinite(data.fetched)&&Array.isArray(data[key])&&data[key].every(item=>item!==null&&typeof item==='object')
    &&(!RECORDS[file]||RECORDS[file](data[key]));
};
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
      // A copy saved by an older worker is checked again before it stands in for the network.
      let valid=false;if(cached)try{valid=validSnapshot(request.url,await cached.clone().json());}catch{valid=false;}
      if(!cached||!valid)return fallback??Response.error();
      const headers=new Headers(cached.headers);headers.set('X-Skyline-Fallback','last-good');
      return new Response(cached.body,{status:200,statusText:'OK',headers});
    };
    event.respondWith(fetch(request).then(async response=>{
      if(response.ok){
        // Only a snapshot that parses and has the expected shape is kept as the last good copy; anything else is served
        // from that copy when there is one (the page then shows the copy's own fetch time).
        let data;try{data=await response.clone().json();}catch{return lastGood(response);}
        if(!validSnapshot(request.url,data))return lastGood(response);
        const copy=response.clone();
        event.waitUntil(caches.open(CACHE).then(cache=>cache.put(request,copy)));
        return response;
      }
      return response.status>=500||response.status===408||response.status===429?lastGood(response):response;
    },()=>lastGood()));
    return;
  }
  if(request.mode==='navigate'){
    // No connection, or a temporary server failure (5xx, 408, 429): open the installed app, which shows its saved
    // forecasts with their age. A real 404 passes through; with no installed shell, the server's answer stands.
    const temporary=status=>status>=500||status===408||status===429;
    event.respondWith(fetch(request).then(async response=>temporary(response.status)?await caches.match('./')??response:response,async()=>await caches.match('./')??Response.error()));
    return;
  }
  event.respondWith(caches.match(request).then(cached=>cached??fetch(request).then(response=>{
    if(response.ok){const copy=response.clone();void caches.open(CACHE).then(cache=>cache.put(request,copy));}
    return response;
  })));
});
