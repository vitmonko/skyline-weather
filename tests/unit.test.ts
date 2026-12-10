import {plan} from '../src/api/plan';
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
console.log(fails?fails+' FAILED':'ALL PASSED');process.exit(fails?1:0);
