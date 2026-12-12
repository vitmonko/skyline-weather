// Service-worker snapshot fallback (Release F review): valid → wrong-shape 200 → 503 → recovery, cold cache, empty warnings.
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8');
export async function runSwTests(ok){
  const store=new Map();
  const cache={put:async(req,res)=>{store.set(req.url,await res.clone().text());},match:async req=>store.has(req.url)?new Response(store.get(req.url),{status:200}):undefined,addAll:async()=>{}};
  const handlers={};
  const self={registration:{scope:'https://x.test/app/'},addEventListener:(type,fn)=>{handlers[type]=fn;},skipWaiting:()=>{},clients:{claim:()=>{}}};
  const caches={open:async()=>cache,match:req=>cache.match(req),keys:async()=>[]};
  let next;const fetch=async()=>{const n=next;if(n instanceof Error)throw n;return n;};
  new Function('self','caches','fetch',source)(self,caches,fetch);
  const get=async(file,response)=>{
    next=response;let out;const pending=[];
    handlers.fetch({request:{method:'GET',url:'https://x.test/app/data/'+file,mode:'cors'},respondWith:p=>{out=p;},waitUntil:p=>pending.push(p)});
    const res=await out;await Promise.all(pending);return res;
  };
  const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
  const good={fetched:1765440000,warnings:[{id:'a',level:2,type:1,sent:1,onset:1,expires:2,areas:['LT001'],en:{event:'Wind'}}]};
  let r=await get('warnings.json',json({fetched:1,warnings:[]}));
  ok(r.status===200&&!r.headers.get('X-Skyline-Fallback')&&store.has('https://x.test/app/data/warnings.json'),'sw: empty valid warnings feed is accepted and kept');
  await get('warnings.json',json(good));
  r=await get('warnings.json',json({error:'maintenance'}));
  ok(r.headers.get('X-Skyline-Fallback')==='last-good'&&(await r.json()).fetched===good.fetched,'sw: wrong-shape 200 served from the last good copy');
  r=await get('warnings.json',json({},503));
  ok(r.headers.get('X-Skyline-Fallback')==='last-good'&&(await r.json()).warnings.length===1,'sw: following 503 still serves the original good copy');
  r=await get('warnings.json',new Error('offline'));
  ok(r.headers.get('X-Skyline-Fallback')==='last-good','sw: dropped connection serves the last good copy');
  r=await get('warnings.json',json({fetched:1765443600,warnings:[]}));
  ok(!r.headers.get('X-Skyline-Fallback')&&JSON.parse(store.get('https://x.test/app/data/warnings.json')).fetched===1765443600,'sw: valid response recovers and replaces the copy');
  r=await get('metar.json',json({fetched:'soon',reports:[]}));
  ok(r.status===200&&!store.has('https://x.test/app/data/metar.json'),'sw: cold cache, invalid fetched time → passed through, not cached');
  r=await get('roads.json',json({},404));
  ok(r.status===404,'sw: a real 404 is not masked');
  // Release H (12 Dec reviews): record-level checks, so a broken record or an empty road list never becomes the last good copy.
  await get('warnings.json',json(good));
  r=await get('warnings.json',json({fetched:1765447200,warnings:[{...good.warnings[0],areas:undefined}]}));
  ok(r.headers.get('X-Skyline-Fallback')==='last-good'&&(await r.json()).warnings[0].areas.length===1,'sw: warning without areas → last good copy served, not cached');
  r=await get('warnings.json',json({},503));
  ok((await r.json()).warnings[0].areas[0]==='LT001','sw: following 503 serves the complete copy, never the broken one');
  const road={id:'r',name:'R',lat:55,lon:24,t:1765440000,cat:'dry'};
  await get('roads.json',json({fetched:1765440000,stations:[road]}));
  r=await get('roads.json',json({fetched:1765443600,stations:[]}));
  ok(r.headers.get('X-Skyline-Fallback')==='last-good'&&(await r.json()).stations.length===1,'sw: empty road list → last good stations served');
  r=await get('roads.json',json({fetched:1765443600,stations:[{...road,t:null}]}));
  ok(r.headers.get('X-Skyline-Fallback')==='last-good','sw: road list with no datable station → last good copy');
  // A copy an older worker saved without these checks is not served as last good.
  store.set('https://x.test/app/data/warnings.json',JSON.stringify({fetched:1,warnings:[{id:'x'}]}));
  r=await get('warnings.json',json({},503));
  ok(r.status===503&&!r.headers.get('X-Skyline-Fallback'),'sw: invalid saved copy is not served; the 503 passes through');
  // App navigation: a temporary 5xx opens the installed app; a 404 does not.
  const nav=async response=>{next=response;let out;handlers.fetch({request:{method:'GET',url:'https://x.test/app/?city=vilnius',mode:'navigate'},respondWith:p=>{out=p;},waitUntil:()=>{}});return out;};
  r=await nav(new Response('down',{status:503}));
  ok(r.status===503,'sw: navigation 503 with no installed shell → server answer stands');
  store.set('https://x.test/app/',' <html>shell</html>');
  const shellCache={...cache,match:async req=>{const url=typeof req==='string'?new URL(req,'https://x.test/app/').href:req.url;return store.has(url)?new Response(store.get(url),{status:200}):undefined;}};
  caches.match=req=>shellCache.match(req);
  r=await nav(new Response('down',{status:503}));
  ok(r.status===200&&(await r.text()).includes('shell'),'sw: navigation 503 → installed app shell');
  r=await nav(new Response('missing',{status:404}));
  ok(r.status===404,'sw: navigation 404 is not masked');
  // Release I: optional warning text never rejects a snapshot (the page cleans it); required fields still do.
  store.delete('https://x.test/app/data/warnings.json');
  const odd={fetched:1765450800,warnings:[{...good.warnings[0],en:{event:'Wind',description:{text:'x'}},lt:{description:'y'}}]};
  r=await get('warnings.json',json(odd));
  ok(!r.headers.get('X-Skyline-Fallback')&&JSON.parse(store.get('https://x.test/app/data/warnings.json')).fetched===odd.fetched,'sw: object description / Lithuanian text without event → accepted and kept (page cleans the text)');
  r=await get('warnings.json',json({fetched:1765454400,warnings:[{...good.warnings[0],onset:9,expires:2}]}));
  ok(r.headers.get('X-Skyline-Fallback')==='last-good'&&(await r.json()).fetched===odd.fetched,'sw: onset after expiry → last good copy');
  r=await get('warnings.json',json({fetched:1765454400,warnings:[{...good.warnings[0],en:{event:'  '}}]}));
  ok(r.headers.get('X-Skyline-Fallback')==='last-good','sw: blank event name → last good copy');
}
