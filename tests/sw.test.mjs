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
  const good={fetched:1765440000,warnings:[{id:'a'}]};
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
}
