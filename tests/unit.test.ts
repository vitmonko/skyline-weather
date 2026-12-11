import {decision,plan} from '../src/api/plan';
import {agreement} from '../src/api/ensemble';
import {canonicalZone,clock,setZone,zoneOffset,date} from '../src/format';
import type {Forecast,Hour} from '../src/api/forecast';
let fails=0;const ok=(c:boolean,m:string)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)fails++;};
setZone('Europe/Vilnius');
// 10 Dec 2026 10:40 Vilnius = 08:40 UTC
const day0=Date.UTC(2026,11,9,22)/1000; // local midnight 10 Dec
const now=day0+10*3600+40*60;
const mkHour=(t:number,o:Partial<Hour>={}):Hour=>({time:t,temp:8,rain:0,snow:0,pop:5,code:2,wind:8,gust:12,...o});
const mk=(hours:Hour[]):Forecast=>({current:{time:day0+10*3600,temp:8,feels:7,code:2,day:true,wind:8,direction:0,humidity:70,pressure:1015,visibility:20000},hours,days:[0,1,2].map(i=>({time:day0+i*86400,min:2,max:9,pop:10,code:2,sunrise:day0+i*86400+8.5*3600,sunset:day0+i*86400+16*3600,uv:1}))});
const all=Array.from({length:60},(_,i)=>mkHour(day0+i*3600));
let p=plan(mk(all),now,'walk');
ok(!!p.best&&p.best.from>=day0+11*3600,'10:40: best full window starts at 11:00 or later ('+(p.best&&clock(p.best.from,'24'))+')');
ok(!!p.best&&p.best.to-p.best.from===7200,'window is exactly two hours');
ok(!!p.fromNow&&p.fromNow.minutes===80,'from now: 80 min left in current good window ('+p.fromNow?.minutes+')');
// gap: remove 12:00 and make everything else after 13:00 poor; 11:00 alone good
const gap=all.filter(h=>h.time!==day0+12*3600).map(h=>h.time>=day0+13*3600||h.time<day0+11*3600?{...h,rain:3,pop:90,code:63}:h);
p=plan(mk(gap),now,'walk');
ok(!p.best||!(p.best.from===day0+11*3600),'missing 12:00 cannot make an 11:00 window');
// all poor
const wet=all.map(h=>({...h,rain:4,pop:95,code:63}));
p=plan(mk(wet),now,'walk');
ok(!p.best&&!!p.noGood&&p.noGood.why==='wet','all poor → no good window, because of rain ('+p.noGood?.why+')');
// zones
ok(canonicalZone('Not/AZone')===undefined,'malformed zone rejected');
ok(/^Asia\/Kat(h)?mandu$/.test(canonicalZone('asia/kathmandu')??''),'zone canonicalised ('+canonicalZone('asia/kathmandu')+')');
setZone('Bogus/Zone');ok(clock(now,'24')==='10:40','invalid zone falls back to Vilnius');
setZone('Asia/Kathmandu');ok(zoneOffset(now)==='UTC+5:45'&&clock(now,'24')==='14:25','Kathmandu UTC+5:45 → 14:25 ('+zoneOffset(now)+' '+clock(now,'24')+')');
ok(clock(now,'24','Europe/Vilnius')==='10:40','explicit zone pins Lithuanian time while display zone is Kathmandu');
setZone('Europe/Vilnius');
const dst=Date.UTC(2026,2,29,0,30)/1000; // 02:30 EET → after 01:00 UTC switch to EEST
ok(clock(dst,'24')==='02:30'&&clock(dst+3600,'24')==='04:30','DST: 02:30 then 04:30 an hour later ('+clock(dst,'24')+','+clock(dst+3600,'24')+')');
ok(date(day0,{day:'numeric',month:'numeric'})!=='','date formatting works');
// agreement: incomplete precip excluded, same intervals
const hrs=(n:number,f:(i:number)=>{temp:number;precip:number})=>Array.from({length:n},(_,i)=>({time:day0+11*3600+i*3600,...f(i)}));
const a=agreement({models:[{id:'ecmwf_ifs025',hours:hrs(24,()=>({temp:5,precip:0.01}))},{id:'icon_eu',hours:hrs(24,()=>({temp:6,precip:0.1}))},{id:'gfs_seamless',hours:hrs(24,i=>({temp:5.5,precip:i===3?NaN:1}))}]} as any,day0+11*3600);
ok(!!a&&a.rainModels===2&&a.wetModels===1,'rain: incomplete model excluded → 1 of 2 wet ('+a?.wetModels+'/'+a?.rainModels+')');
ok(!!a&&a.summaries.find(s=>s.id==='gfs_seamless')!.precip===null,'incomplete precipitation shown as missing');
// Release D fixtures (Release C review): sub-minute, fractional-hour grid, truncated and gapped feeds, short model overlap.
p=plan(mk(all),day0+10*3600+30,'walk');
ok(!!p.best&&p.best.from>=day0+11*3600,'30 s into 10:00: the elapsed hour cannot start a full window ('+(p.best&&clock(p.best.from,'24'))+')');
ok(!!p.fromNow&&p.fromNow.minutes===120,'30 s into 10:00: good from now, 120 min left ('+p.fromNow?.minutes+')');
// Kathmandu: samples on local hours = :15 UTC. 14:20 local is 5 min into the 14:00 sample.
const ktmHour=Date.UTC(2026,11,10,8,15)/1000;
const ktm=Array.from({length:40},(_,i)=>mkHour(ktmHour-6*3600+i*3600));
const ktmF:Forecast={...mk(ktm),current:{...mk(ktm).current,time:ktmHour}};
setZone('Asia/Kathmandu');
p=plan(ktmF,ktmHour+5*60,'walk');
ok(!!p.fromNow&&p.fromNow.minutes===115,'Kathmandu grid: from now found 20 min into the local hour ('+p.fromNow?.minutes+')');
ok(!!p.best&&p.best.from===ktmHour+3600,'Kathmandu grid: first full window starts at the next local hour');
p=plan(ktmF,ktmHour+50*60,'walk');
ok(!!p.hours.length&&p.hours[0].time===ktmHour,'Kathmandu grid: 14:50 still counts the 14:00 sample as under way');
setZone('Europe/Vilnius');
// Six dry samples must not become a 24-hour dry claim.
const six=all.filter(h=>h.time>=day0+10*3600&&h.time<day0+16*3600);
let d=decision(mk(six),now);
ok(!!d&&d.sky.key==='Dry until {time} · later hours unavailable'&&d.sky.vars?.time===day0+16*3600,'6 dry samples → dry until 16:00, later hours unavailable ('+d?.sky.key+')');
d=decision(mk(all),now);
ok(!!d&&d.sky.key==='Dry for the next 24 hours','full feed → dry for the next 24 hours');
// A gap ends the claim, even with data after it.
d=decision(mk(all.filter(h=>h.time!==day0+14*3600)),now);
ok(!!d&&d.sky.vars?.time===day0+14*3600,'gap at 14:00 → claim ends at 14:00');
// Only the hour under way: no full window is a data gap, not bad weather.
p=plan(mk(all.filter(h=>h.time<=day0+11*3600)),day0+11*3600+600,'walk');
ok(!p.best&&!!p.noData&&!p.noGood,'one sample left → no data, not "no good window"');
p=plan(mk(six),now,'walk');
ok(p.until===day0+16*3600,'planner reports where the forecast ends');
// Models: 12 shared hours are labelled 12 h, with totals over the same hours.
const b=agreement({models:[{id:'ecmwf_ifs025',hours:hrs(24,()=>({temp:5,precip:0.03}))},{id:'icon_eu',hours:hrs(12,()=>({temp:6,precip:0.03}))}]} as any,day0+11*3600);
ok(!!b&&b.hours===12&&b.to-b.from===12*3600,'12 common model hours → 12 h window ('+b?.hours+')');
ok(!!b&&b.summaries.every(s=>Math.abs((s.precip??0)-0.36)<1e-9),'both totals use the same 12 hours (0.36 mm)');
console.log(fails?fails+' FAILED':'ALL PASSED');process.exit(fails?1:0);
