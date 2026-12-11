import {decision,plan} from '../src/api/plan';
import {agreement,decodeEnsemble} from '../src/api/ensemble';
import {canonicalZone,clock,setZone,zoneOffset,date} from '../src/format';
import {decode,outlook,precipOver,upgradeEndStamped,upgradeLegacy,upgradeLegacyCountry,type Forecast,type Hour,type RawForecast} from '../src/api/forecast';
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

// Release E fixtures (Release D review): missing precipitation, sub-hour horizon, visibility on a fractional grid.
const rawFrom=(times:number[],cur:number,o:{rain?:(number|null)[];pop?:(number|null)[];vis?:number[]}={}):RawForecast=>({
  current:{time:cur,temperature_2m:8,apparent_temperature:7,weather_code:2,is_day:1,wind_speed_10m:8,wind_direction_10m:0,relative_humidity_2m:70,pressure_msl:1015},
  hourly:{time:times,temperature_2m:times.map(()=>8),rain:o.rain as number[]??times.map(()=>0),showers:times.map(()=>0),snowfall:times.map(()=>0),precipitation_probability:o.pop as number[]??times.map(()=>5),weather_code:times.map(()=>2),visibility:o.vis??times.map(()=>20000)},
  daily:{time:[0,1,2].map(i=>day0+i*86400),temperature_2m_min:[2,2,2],temperature_2m_max:[9,9,9],precipitation_probability_max:[10,10,10],weather_code:[2,2,2],sunrise:[0,1,2].map(i=>day0+i*86400+8.5*3600),sunset:[0,1,2].map(i=>day0+i*86400+16*3600),uv_index_max:[1,1,1]}});
const times=Array.from({length:60},(_,i)=>day0+i*3600);
// Nulls from 16:00 on: the claim ends at 16:00, not "dry".
const nulls=times.map(t=>t>=day0+16*3600?null:0);
let f=decode(rawFrom(times,day0+10*3600,{rain:nulls,pop:nulls}));
// (Release G: buckets are end-stamped, so a null stamped 16:00 is the 15:00–16:00 hour; slots from 15:00 are unknown.)
ok(f.hours.filter(h=>h.unknown).length===45,'null precipitation decoded as unknown, not zero');
d=decision(f,now);
ok(!!d&&d.sky.key==='Dry until {time} · later hours unavailable'&&d.sky.vars?.time===day0+15*3600,'nulls stamped from 16:00 → dry until 15:00 only ('+d?.sky.key+')');
p=plan(f,now,'walk');
ok(p.until===day0+15*3600&&p.hours.every(h=>!h.hour.unknown),'planner stops at the first unknown hour');
// All nulls: no claim at all.
f=decode(rawFrom(times,day0+10*3600,{rain:times.map(()=>null),pop:times.map(()=>null)}));
ok(decision(f,now)===null,'all precipitation unknown → no decision line');
ok(outlook(f.hours.slice(10),u=>clock(u,'24'))==='','all unknown → no "no precipitation expected" outlook');
// All-zero complete feed stays a 24-hour dry claim.
f=decode(rawFrom(times,day0+10*3600));
d=decision(f,now);ok(!!d&&d.sky.key==='Dry for the next 24 hours','complete all-zero feed → dry for the next 24 hours');
// Exactly 24 samples from the hour under way, 40 min in: only 23 h 20 min covered → not a 24-hour claim.
d=decision(mk(all.filter(h=>h.time>=day0+10*3600&&h.time<day0+34*3600)),now);
ok(!!d&&d.sky.key==='Dry until {time} · later hours unavailable','24 samples at 10:40 cover 23 h 20 min → no 24-hour claim ('+d?.sky.key+')');
// Visibility: Kathmandu grid (:15 UTC), current 20 min into the 14:00 local sample, which is index 6.
const kt=Array.from({length:12},(_,i)=>ktmHour-6*3600+i*3600);
f=decode(rawFrom(kt,ktmHour+5*60,{vis:kt.map((_,i)=>i===6?3100:100)}));
ok(f.current.visibility===3100,'visibility from the containing hour on a :15 grid ('+f.current.visibility+')');
f=decode(rawFrom(kt.slice(8),ktmHour+5*60));
ok(Number.isNaN(f.current.visibility),'no containing hour → visibility unavailable');
// Release F fixtures (Release E review): saved pre-E forecasts, 24-hour totals and the Skyline model row.
// A pre-E save stored missing precipitation as 0 with no flag: the upgrade keeps temperatures but drops every dry claim.
const legacy=mk(all.map(({unknown,...h})=>h));
const up=upgradeLegacy(legacy);
ok(up.hours.every(h=>h.unknown)&&up.hours[3].temp===legacy.hours[3].temp,'pre-E cache: temperatures kept, precipitation unknown');
ok(decision(up,now)===null&&!!plan(up,now,'walk').noData,'pre-E cache: no dry headline and no best window until refreshed');
ok(precipOver(up,now)===null,'pre-E cache: no 24 h total');
ok(upgradeLegacyCountry({vilnius:legacy}).vilnius.hours.every(h=>h.unknown),'pre-E country cache upgraded per city');
// 24 h total: complete feed, short feed, one unknown hour, one missing hour.
const tot=precipOver(mk(all.map(h=>({...h,rain:0.5}))),now);
ok(!!tot&&Math.abs(tot.rain-12)<1e-9,'complete 24 h at 10:40: partial first and last hours prorated → 12 mm ('+tot?.rain+')');
ok(precipOver(mk(all.filter(h=>h.time<day0+30*3600)),now)===null,'feed ending at 06:00 tomorrow → no 24 h total');
ok(precipOver(mk(all.map(h=>h.time===day0+20*3600?{...h,unknown:true as const}:h)),now)===null,'one unknown hour → no 24 h total');
ok(precipOver(mk(all.filter(h=>h.time!==day0+15*3600)),now)===null,'one missing hour → no 24 h total');
ok(precipOver(mk(all),day0+11*3600)!==null,'on the hour, exactly 24 samples are enough');

// Release G fixtures (Release F review): Open-Meteo stamps hourly precipitation at the END of the hour it covers.
// Raw bucket k (stamped times[k]) covers times[k]-1h → times[k]; after decoding, slot t carries the hour t → t+1h.
const rawRain=(times:number[],rain:(number|null)[],cur=day0+10*3600)=>decode(rawFrom(times,cur,{rain}));
// The review's fixture: 12 mm in the bucket stamped 10:00 tomorrow, zero elsewhere; 24 h from 10:00 today must hold it.
f=rawRain(times,times.map(t=>t===day0+34*3600?12:0));
let g=precipOver(f,day0+10*3600);
ok(!!g&&Math.abs(g.rain-12)<1e-9,'12 mm ending 10:00 tomorrow counts in the 24 h from 10:00 today ('+g?.rain+')');
ok(!!g&&g.from===day0+10*3600&&g.to===day0+34*3600,'24 h total reports its whole-hour period 10:00–10:00');
ok(f.hours.find(h=>h.time===day0+33*3600)?.rain===12&&f.hours.find(h=>h.time===day0+34*3600)?.rain===0,'that rain sits on the 09:00 slot tomorrow, not 10:00');
// Unequal edges: 5 mm stamped 10:00 today fell 09–10 (elapsed), 3 mm stamped 11:00 falls 10–11 (ahead), 7 mm stamped 11:00 tomorrow is beyond.
f=rawRain(times,times.map(t=>t===day0+10*3600?5:t===day0+11*3600?3:t===day0+35*3600?7:0));
g=precipOver(f,day0+10*3600);
ok(!!g&&Math.abs(g.rain-3)<1e-9,'edges: elapsed 5 mm excluded, 3 mm ahead included, 7 mm beyond excluded ('+g?.rain+')');
// Partial-hour start (10:40): the hour under way is counted whole and the period says so.
g=precipOver(f,now);
ok(!!g&&Math.abs(g.rain-3)<1e-9&&g.from===day0+10*3600,'10:40: whole hours from 10:00 → 3 mm, period from 10:00');
// The headline and planner see the same hour: rain 10–11 makes "now" wet, not 09–10.
d=decision(decode(rawFrom(times,day0+10*3600,{rain:times.map(t=>t===day0+11*3600||t===day0+12*3600?2:0),pop:times.map(t=>t===day0+11*3600||t===day0+12*3600?90:5)})),now);
ok(!!d&&d.sky.key==='Rain until about {time}'&&d.sky.vars?.time===day0+12*3600,'2 mm stamped 11:00 and 12:00 (rain 10–12) → rain now, easing at 12:00 ('+d?.sky.key+')');
// Missing terminal bucket: the last slot has no bucket to read, so it is unknown, not dry.
f=rawRain(times,times.map(()=>0));
ok(f.hours[f.hours.length-1].unknown===true&&f.hours.slice(0,-1).every(h=>!h.unknown),'last slot (no later bucket) is unknown');
// A gap in the provider grid leaves the slot before it unknown.
f=rawRain(times.filter(t=>t!==day0+15*3600),times.filter(t=>t!==day0+15*3600).map(()=>0));
ok(f.hours.find(h=>h.time===day0+14*3600)?.unknown===true,'missing 15:00 bucket → 14:00 slot unknown');
// Kathmandu :15 UTC grid: the same one-hour shift.
f=decode(rawFrom(kt,ktmHour,{rain:kt.map((_,i)=>i===7?4:0)}));
ok(f.hours[6].rain===4&&f.hours[7].rain===0,'Kathmandu grid: bucket stamped 15:00 local sits on the 14:00 slot');
// Model comparison reads the same intervals.
const et=Array.from({length:30},(_,i)=>day0+10*3600+i*3600);
const ens=decodeEnsemble({hourly:{time:et,temperature_2m_ecmwf_ifs025:et.map(()=>5),precipitation_ecmwf_ifs025:et.map((_,i)=>i===0?9:i===1?1:0),temperature_2m_icon_eu:et.map(()=>6),precipitation_icon_eu:et.map(()=>0)} as any});
const ea=agreement(ens,day0+10*3600+600,24);
ok(!!ea&&ea.summaries.find(s=>s.id==='ecmwf_ifs025')!.precip===1,'models: bucket ending 10:00 (elapsed) excluded, ending 11:00 included ('+ea?.summaries[0].precip+')');
ok(Number.isNaN(ens.models[0].hours[29].precip),'models: last sample has no bucket → NaN, not 0');
// Saves from Release F and earlier: shifted on read.
const saved=mk(all.map(h=>h.time===day0+12*3600?{...h,rain:6}:h));
const shifted=upgradeEndStamped(saved);
ok(shifted.hours.find(h=>h.time===day0+11*3600)?.rain===6&&shifted.hours.find(h=>h.time===day0+12*3600)?.rain===0,'end-stamped save: 6 mm at 12:00 moves to the 11:00 slot');
ok(shifted.hours[shifted.hours.length-1].unknown===true&&shifted.hours[5].temp===saved.hours[5].temp,'end-stamped save: last slot unknown, temperatures kept');
console.log(fails?fails+' FAILED':'ALL PASSED');process.exit(fails?1:0);
