import {decision,fullSlot,plan} from '../src/api/plan';
import {agreement,decodeEnsemble} from '../src/api/ensemble';
import {canonicalZone,clock,setZone,zoneOffset,date,temp,speed,percent} from '../src/format';
import {castMode,castVisible,decode,waterTotal,fromToday,isHourNow,todayIndex,wetCell,nowcastClaim,outlook,precipOver,slotCode,upgradeCodes,upgradeEndStamped,upgradeLegacy,upgradeLegacyCountry,usableRaw,type Forecast,type Hour,type NowcastStep,type RawForecast} from '../src/api/forecast';
import {emptyWarningsText,activeWarnings,areaLabel,normalizeWarningSet,validWarning,validWarningSet,warningFeed,warningFeedNote,warningsForPlace,type Warning} from '../src/api/warnings';
import {BestTime,firstLoad} from '../src/components/BestTime';
import {withDeadline} from '../src/hooks/useForecast';
import {decisionText,homeOffset,WarningList,warningAge,warningBadgeLabel} from '../src/components/WeatherMap';
import {roadsLatest,roadsSpan,usableRoads} from '../src/api/roads';
import {summarizePrecip} from '../src/api/mapSummary';
import {setLang} from '../src/i18n';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Today} from '../src/components/Today';
import {HourlyStrip} from '../src/components/ForecastPanels';
import {AdvicePopup} from '../src/components/AdvicePopup';
import {buildAdvice,warningsInWindow,withWarnings} from '../src/api/advice';
import {cities} from '../src/api/places';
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

// Release H fixtures (12 Dec reviews): bad or incomplete feeds can neither crash the page nor read as dry, mild or icy now.
// Missing core values read "—", never 0.
ok(temp(null,'C')==='—'&&temp(undefined,'F')==='—'&&temp(NaN,'C')==='—','missing temperature → "—", not 0° ('+temp(null,'C')+')');
ok(temp(0,'C')==='0°'&&temp(-3,'C')==='−3°','a real 0° still reads 0°, −3° keeps its sign');
ok(speed(null,'km/h')==='—'&&percent(null)==='—','missing wind and percentages → "—"');
// Warnings: every record the page reads must be complete; one bad record rejects the snapshot, an empty list is valid.
const goodW={id:'a',level:2,type:1,sent:1,onset:1,expires:2,areas:['LT001'],en:{event:'Wind'}};
ok(validWarning(goodW)&&!validWarning({...goodW,areas:undefined})&&!validWarning({...goodW,en:undefined})&&!validWarning({...goodW,level:5})&&!validWarning({...goodW,expires:'soon'}),'warning records: missing areas, text, level or time rejected');
ok(validWarningSet({fetched:1,warnings:[]})&&!validWarningSet({fetched:1,warnings:[goodW,{...goodW,areas:null}]})&&!validWarningSet({fetched:NaN,warnings:[]}),'warning snapshot: empty valid, one bad record or bad time rejects it');
// Roads: zero usable stations is no data (the layer reads "unavailable"), malformed rows are dropped, not drawn.
ok(usableRoads({fetched:1,stations:[]})===null,'roads: empty station list → unavailable, not an empty map');
const rs=usableRoads({fetched:1,stations:[{id:'a',name:'A',lat:55,lon:24,t:100,cat:'ice',surface:-2},{id:'b',name:'B',lat:55,lon:24,t:'late'},{id:'c',name:'C',lat:55,lon:24,t:300,cat:'lava',surface:null}]});
ok(!!rs&&rs.stations.length===2&&roadsLatest(rs)===300&&rs.stations[1].cat==='unknown','roads: row with a bad time dropped, unknown category → no surface data, latest 300');
ok(usableRoads({fetched:1,stations:[{id:'b',name:'B',lat:55,lon:24,t:null}]})===null,'roads: no row with a finite time → unavailable');
// Road summary dates every count: the range of recent readings, with lagging stations counted apart, never one time for all.
const st=(id:string,t:number)=>({id,name:id,lat:55,lon:24,t,cat:'dry'});
const span=roadsSpan(usableRoads({fetched:1,stations:[st('a',day0+10*3600),st('b',day0+12*3600+900),st('c',day0+11*3600),st('d',day0+3*3600)]})!,3*3600);
ok(span.from===day0+10*3600&&span.to===day0+12*3600+900&&span.older===1&&span.count===4,'roads: observations 10:00–12:15, one station older than 3 h counted apart ('+clock(span.from,'24')+'–'+clock(span.to,'24')+', older '+span.older+')');
const one=roadsSpan(usableRoads({fetched:1,stations:[st('a',day0+3600),st('b',day0+3600)]})!);
ok(one.from===one.to&&one.older===0,'roads: readings sharing one time → a single time, nothing older');
// Forecast responses without a usable timeline are rejected (the last saved forecast stays, not marked fresh).
ok(!usableRaw({...rawFrom(times,day0),hourly:{...rawFrom(times,day0).hourly,time:[]}})&&!usableRaw({...rawFrom(times,day0),hourly:null})&&usableRaw(rawFrom(times,day0)),'forecast: empty or missing hourly timeline rejected');
// Condition codes: a wet code describes the hour before its stamp, like the amounts (the 13:41 review's fixture).
const rc=(codes:number[],rain:number[],pop:number[])=>{const r=rawFrom(times,day0+8*3600,{rain,pop});r.hourly.weather_code=codes;return decode(r);};
const codes=times.map(t=>t===day0+9*3600?61:2),rain09=times.map(t=>t===day0+9*3600?2:0),pop09=times.map(t=>t===day0+9*3600?100:5);
f=rc(codes,rain09,pop09);
const h08=f.hours.find(h=>h.time===day0+8*3600)!,h09=f.hours.find(h=>h.time===day0+9*3600)!;
ok(h08.code===61&&h08.rain===2&&h08.pop===100,'2 mm, 100% and rain code stamped 09:00 all sit on the 08:00 slot (code '+h08.code+')');
ok(h09.code===2&&h09.rain===0,'09:00 slot: dry amounts and the sky code, not the rain code ('+h09.code+')');
ok(/likely now/.test(outlook(f.hours.filter(h=>h.time>=day0+8*3600),u=>clock(u,'24'))),'outlook from 08:00 agrees: rain likely now, not "no precipitation expected"');
ok(slotCode([3,45,2],0,1)===3&&slotCode([3,63],0,1)===63&&slotCode([61,2],0,-1)===61&&slotCode([null as any,2],0,-1)===0,'slotCode: sky stays at its instant, wet codes move back, missing → clear');
const savedG=mk(all.map(h=>h.time===day0+12*3600?{...h,code:63}:h));
const cu=upgradeCodes(savedG);
ok(cu.hours.find(h=>h.time===day0+11*3600)?.code===63&&cu.hours.find(h=>h.time===day0+12*3600)?.code===2,'Release G save: wet code at 12:00 moves to the 11:00 slot on read');
// Two-hour nowcast: claims rest only on known, unbroken 15-minute steps from now.
const q0=day0+10*3600+30*60; // 10:30, quarter under way 10:30–10:45
const steps=(n:number,o:(i:number)=>Partial<NowcastStep>=()=>({})):NowcastStep[]=>Array.from({length:n},(_,i)=>({time:q0+i*900,precip:0,snow:0,code:2,...o(i)}));
let nc=nowcastClaim(steps(9),q0+300);
ok(nc?.kind==='dry'&&nc.until===undefined,'nowcast: complete dry feed → no rain or snow in the next 2 hours');
nc=nowcastClaim(steps(2,()=>({unknown:true})),q0+300);
ok(nc?.kind==='unavailable','nowcast: two null quarters → unavailable, not "dry for 2 hours" ('+nc?.kind+')');
nc=nowcastClaim(steps(9,i=>i===3?{unknown:true}:{}),q0+300);
ok(nc?.kind==='dry'&&nc.until===q0+3*900,'nowcast: missing 11:15 quarter → dry until 11:15 only');
nc=nowcastClaim(steps(9).filter((_,i)=>i!==4),q0+300);
ok(nc?.kind==='dry'&&nc.until===q0+4*900,'nowcast: gap in the grid ends the claim');
nc=nowcastClaim(steps(9).slice(1),q0+300);
ok(nc?.kind==='unavailable','nowcast: first step starts after now → no claim about now');
nc=nowcastClaim(steps(3,()=>({precip:0.4})),q0+300);
ok(nc?.kind==='wetNow'&&nc.limited&&nc.easing===undefined,'nowcast: rain in all 3 known quarters → rain now, later estimates unavailable');
nc=nowcastClaim(steps(9,i=>i===2?{precip:0.5}:{}),q0+300);
ok(nc?.kind==='wetLater'&&nc.from===q0+1800,'nowcast: rain from 11:00 on a complete feed');
// Map summary: unknown precipitation is never "dry".
setLang('en');
const sm=summarizePrecip([{name:'Vilnius',rain:0,snow:0,precipKnown:false},{name:'Kaunas',rain:0,snow:0,precipKnown:true}]);
ok(!/all 2/.test(sm)&&/Dry at 1 of 2/.test(sm)&&/unavailable at 1 of 2/.test(sm),'map: one dry and one unknown city → "Dry at 1 of 2 … unavailable at 1 of 2" ('+sm+')');
ok(/unavailable at all 2/.test(summarizePrecip([{name:'A',rain:0,snow:0,precipKnown:false},{name:'B',rain:0,snow:0,precipKnown:false}])),'map: all unknown → unavailable everywhere');
ok(/Rain at 1 of 2/.test(summarizePrecip([{name:'A',rain:2,snow:0,precipKnown:true},{name:'B',rain:0,snow:0,precipKnown:false}])),'map: rain counted against every location, the unknown one named');
setLang('lt');
ok(/Be kritulių 1 iš 2/.test(summarizePrecip([{name:'Vilnius',rain:0,snow:0,precipKnown:false},{name:'Kaunas',rain:0,snow:0,precipKnown:true}])),'map (LT): partial dry summary translated');
setLang('en');
// Release I fixtures (12 Dec 13:36 review): optional warning text can't take down Today; the badge's national list;
// a failed 2-hour request is a terminal state.
const objDesc={...goodW,en:{event:'  Wind ',headline:'Yellow wind',description:{text:'object'},instruction:'  '},lt:{description:'Gūsiai'}};
ok(validWarning(objDesc),'warning: an object description does not reject an otherwise valid record');
const norm=normalizeWarningSet({fetched:1,warnings:[objDesc]});
ok(norm.warnings[0].en.event==='Wind'&&norm.warnings[0].en.headline==='Yellow wind'&&!('description' in norm.warnings[0].en)&&!('instruction' in norm.warnings[0].en),'warning: event and headline kept, object description and blank instruction dropped');
ok(norm.warnings[0].lt===undefined&&norm.warnings[0].en.event==='Wind','warning: a Lithuanian text without an event is dropped, the English warning stays');
ok(Object.values(norm.warnings[0].en).every(v=>typeof v==='string'),'warning: every text the page prints is a string');
ok(!validWarning({...goodW,en:{event:'   '}})&&!validWarning({...goodW,onset:5,expires:2}),'warning: blank event or an onset after expiry is invalid (required fields)');
let threw=false;try{normalizeWarningSet({fetched:1,warnings:[goodW,{...goodW,onset:9,expires:2}]});}catch{threw=true;}
ok(threw,'warning snapshot: an invalid required field rejects the whole snapshot (the last good copy stays)');
const nat={fetched:now,warnings:[
  {...goodW,id:'coast',level:2 as const,onset:now-3600,expires:now+20*3600,areas:['LT003']},
  {...goodW,id:'sea',level:3 as const,onset:now+3600,expires:now+30*3600,areas:['LT801']},
  {...goodW,id:'late',onset:now+25*3600,expires:now+40*3600,areas:['LT011']},
  {...goodW,id:'gone',onset:now-9000,expires:now-60,areas:['LT011']}]};
const natList=activeWarnings(nat,now);
ok(natList.map(w=>w.id).join()==='sea,coast','national list: in force or within 24 h, most severe first, regardless of the selected place ('+natList.map(w=>w.id)+')');
ok(areaLabel('LT003')==='Klaipėda county'&&areaLabel('LT801')==='South-eastern Baltic and Curonian Lagoon'&&areaLabel('XX9')==='XX9','areas in words (EN)');
setLang('lt');
ok(areaLabel('LT003')==='Klaipėdos apskritis'&&areaLabel('LT010')==='Vilniaus apskritis'&&areaLabel('LT801')==='Pietryčių Baltijos jūra ir Kuršių marios','areas in words (LT): '+areaLabel('LT003')+', '+areaLabel('LT010'));
setLang('en');
const castSteps=(from:number,n:number)=>Array.from({length:n},(_,i)=>({time:from+i*900,precip:0,snow:0,code:3}));
ok(castMode(true,null)==='down','2-hour line: failed first request with nothing saved → unavailable, not "checking"');
ok(castMode(true,nowcastClaim(castSteps(now-7200,4),now))==='down','2-hour line: failed request with only expired saved quarters → unavailable');
ok(castMode(true,nowcastClaim(castSteps(now-300,9),now))==='saved'&&castMode(false,null)==='live','2-hour line: usable saved quarters show with their age; no failure → normal line');
// Days by the place's calendar (Release K): a forecast saved on 10 Dec and shown at 00:40 on 11 Dec.
{
  const saved=mk(all);const after=day0+86400+40*60;
  const f=fromToday(saved,after);
  ok(todayIndex(saved,after)===1&&f.days[0].time===day0+86400&&f.days.length===2,'after midnight: yesterday dropped, days[0] is 11 Dec ('+date(f.days[0].time,{day:'numeric',month:'short'},'Europe/Vilnius')+')');
  ok(fromToday(saved,now)===saved,'same day: forecast returned unchanged (no new object)');
  ok(fromToday(saved,day0+3*86400+60).days.length===0,'every daily row ended: no day is called today');
  ok(fromToday(saved,day0-3600)===saved,'before the first row (sample scenes): unchanged');
  // DST end: 25 Oct 2026 is a 25-hour day in Vilnius; 23:30 that night is still 25 Oct.
  const o0=Date.UTC(2026,9,24,21)/1000,o1=Date.UTC(2026,9,25,22)/1000;
  const dst={...saved,days:[{...saved.days[0],time:o0},{...saved.days[1],time:o1}]};
  ok(todayIndex(dst,o0+24.5*3600)===0&&todayIndex(dst,o1+60)===1,'25-hour DST day: 23:30 stays on 25 Oct, 00:01 is 26 Oct');
  ok(isHourNow({time:day0+10*3600},now)&&!isHourNow({time:day0+11*3600},now)&&!isHourNow(undefined,now),'"Now" only on the hour under way');
  const m=wetCell({rain:2,snow:0.6});
  ok(m.kind==='mixed'&&m.rain===2&&m.snow===0.6,'mixed hour keeps both amounts (2 mm + 0.6 cm), rain not hidden behind snow');
  ok(wetCell({rain:0,snow:1}).kind==='snow'&&wetCell({rain:1.2,snow:0}).kind==='rain'&&wetCell({rain:0.03,snow:0.02}).kind==='dry'&&wetCell({rain:0,snow:0,unknown:true}).kind==='unknown','single-kind, dry and unknown hours read as before');
}

// Release L (19:43 review): rendered Today and hourly table, not only the pure helpers.
{
  const S={temperature:'C' as const,wind:'km/h' as const,clock:'24' as const,theme:'auto' as const};
  const render=(o:Record<string,unknown>)=>renderToStaticMarkup(createElement(Today,{place:cities[0],warnings:[],warningsReady:true,settings:S,now,onAdvice(){},saved:false,toggleSave(){},onRetry(){},...o} as Parameters<typeof Today>[0]));
  // Dry 12 hours + a failed 2-hour request whose saved quarters cover now but are all unknown: terminal state with Retry.
  const dryF=mk(all);
  const unknownQuarters=Array.from({length:8},(_,i)=>({time:now-300+i*900,precip:0,snow:0,code:3,unknown:true as const}));
  ok(castMode(true,nowcastClaim(unknownQuarters,now))==='down','2-hour line: current but unknown saved quarters → unavailable');
  const down=render({forecast:dryF,nowcast:unknownQuarters,nowcastFailed:true,nowcastAt:(now-600)*1000});
  ok(down.includes('Two-hour rain and snow forecast unavailable')&&down.includes('cast-retry'),'Today: unknown saved quarters + dry hourly forecast still show "unavailable" with Retry');
  const dryCast=Array.from({length:8},(_,i)=>({time:now-300+i*900,precip:0,snow:0,code:3}));
  ok(!render({forecast:dryF,nowcast:dryCast}).includes('today-cast'),'Today: a live dry 2-hour forecast under a dry 12-hour outlook stays quiet');
  ok(castVisible('down',true,false,true)&&castVisible('saved',true,false,true)&&!castVisible('live',true,false,true),'2-hour line: any failure state is visible; only a live dry line hides');
  // After midnight: yesterday's saved model value is dated even when the cache counts as fresh.
  const late={...dryF,current:{...dryF.current,time:day0-900,temp:-8}};
  const atMidnight=day0+600;
  const r1=render({forecast:late,now:atMidnight});
  ok(r1.includes('Forecast estimate · Wed 23:45'),'Today: previous-day current value labelled "Forecast estimate · Wed 23:45"');
  ok(!render({forecast:dryF}).includes('Forecast estimate'),'Today: a same-day value carries no extra label');
  ok(render({forecast:late,now:atMidnight,stale:true}).includes('last reported Wed 23:45'),'Today: a stale cache keeps "last reported"');
  setLang('lt');
  const r2=render({forecast:late,now:atMidnight});
  ok(/Prognozuota · \S+ 23:45/.test(r2),'Today (LT): previous-day value dated ('+(r2.match(/Prognozuota · [^<]+/)?.[0])+')');
  setLang('en');
  // Hourly bar: one quantity (water equivalent); every wet cell names its kind and unit for screen readers.
  ok(Math.abs(waterTotal({rain:0,snow:7})-10)<1e-9&&waterTotal({rain:2,snow:0})===2,'liquid equivalent: 7 cm snow = 10 mm, rain unchanged');
  const wetHours=all.map(h=>h.time===day0+11*3600?{...h,rain:0.4,snow:0.5}:h.time===day0+12*3600?{...h,rain:0,snow:1.4}:h.time===day0+13*3600?{...h,rain:2}:h);
  const strip=renderToStaticMarkup(createElement(HourlyStrip,{forecast:mk(wetHours),settings:S,now}));
  ok(strip.includes('Rain 0.4 mm, snowfall 0.5 cm')&&strip.includes('Snowfall 1.4 cm')&&strip.includes('Rain 2 mm'),'hourly: wet cells spoken with kind and unit');
  const hs=[...strip.matchAll(/height:([\d.]+)px/g)].map(m=>Number(m[1]));
  ok(hs.length===3&&hs[1]===hs[2]&&hs[0]<hs[1],'hourly: 1.4 cm snow and 2 mm rain draw equal bars (same water), mixed 0.4 mm + 0.5 cm smaller ('+hs.join(', ')+')');
  ok(/linear-gradient\(#9fb8cc 64%,#4b9bd1 64%\)/.test(strip),'hourly: mixed bar split by water share (snow 64%)');
}
// Road staleness against the present clock (19:43 review): a feed that aged as a whole counts every reading.
{
  const aged=usableRoads({fetched:1,stations:[st('a',day0+10*3600),st('b',day0+10*3600+600),st('c',day0+9*3600)]})!;
  const later=roadsSpan(aged,3*3600,day0+14*3600);
  ok(later.stale===3&&later.count===3&&later.from===day0+9*3600,'roads: four hours on, all 3 readings counted as older than 3 h, range kept');
  const mixed=roadsSpan(aged,3*3600,day0+12*3600+300);
  ok(mixed.stale===1,'roads: mixed ages → 1 of 3 older than 3 h by the clock ('+mixed.stale+')');
}
// Warning timing in Recommendations (13 Dec 01:37 review): only warnings that overlap the 12-hour period grade it, an
// upcoming one says when it starts, and the forecast's "no hazards" line never sits under an official warning.
{
  const S2={temperature:'C' as const,wind:'km/h' as const,clock:'24' as const,theme:'auto' as const};
  const W=(id:string,level:2|3|4,onset:number,expires:number)=>({id,level,type:1,sent:now-7200,onset,expires,areas:['LT010'],en:{event:'strong wind'},lt:{event:'stiprus vėjas'}});
  const soon=W('soon',3,now+4*3600,now+10*3600),late=W('late',4,day0+23*3600,day0+30*3600),active=W('act',2,now-3600,now+3600),gone=W('gone',3,now-7200,now-3600);
  const base=buildAdvice(mk(all),now)!;
  ok(base.driving.level==='good'&&base.driving.tips.some(x=>x.text==='No weather hazards expected'),'advice fixture: dry day grades driving good');
  const split=warningsInWindow([late,soon,gone],base.from,base.to);
  ok(split.during.map(w=>w.id).join()==='soon'&&split.later.map(w=>w.id).join()==='late','advice: upcoming orange overlaps the period, a warning after it is "later", an expired one is dropped');
  const up=withWarnings(base,[soon,late],now);
  ok(up.driving.level==='poor'&&up.driving.headline==='Official warning from {time} — drive with extra care'&&up.driving.vars?.time===soon.onset,'advice: upcoming orange → poor, headline names its start, not "in force"');
  ok(!up.driving.tips.some(x=>x.text==='No weather hazards expected'),'advice: no "No weather hazards expected" under an overlapping warning');
  ok(up.outdoor.level==='poor','advice: outdoor capped by the overlapping orange');
  ok(withWarnings(base,[late],now)===base,'advice: a warning starting after the period leaves every grade unchanged');
  const y=withWarnings(base,[active],now);
  ok(y.driving.level==='fair'&&y.driving.headline==='Official warning in force — drive with care','advice: active yellow → fair with a matching headline (not "Good driving conditions")');
  const pop=(o:Record<string,unknown>)=>renderToStaticMarkup(createElement(AdvicePopup,{place:cities[0],forecast:mk(all),now,settings:S2,covered:true,close(){},...o} as Parameters<typeof AdvicePopup>[0]));
  const m=pop({warnings:[soon,late],warningsAt:now-4*3600});
  ok(m.includes('From 14:40 to 20:40')&&m.includes('Official warning from 14:40 — drive with extra care'),'Recommendations: upcoming warning shows its validity and start time');
  ok(m.includes('Later warnings')&&m.includes('From 23:00 to Fri 06:00'),'Recommendations: a warning after the period is listed under "Later warnings" with its validity');
  ok(m.includes('checked 06:40')&&m.includes('may be out of date')&&m.includes('meteoalarm.org'),'Recommendations: warning source, check time and staleness as text');
  ok(!m.includes('No weather hazards expected')&&!m.includes('in force'),'Recommendations: no reassurance or "in force" for a future warning');
  const none=pop({warnings:[],warningsAt:now-600});
  ok(none.includes('No official warnings for this place.')&&!none.includes('may be out of date'),'Recommendations: a fresh empty snapshot says so, with its source');
  ok(!pop({warnings:[],warningsAt:now-600,covered:false}).includes('Warnings: LHMT'),'Recommendations: no LHMT line abroad');
  setLang('lt');
  const lt=pop({warnings:[soon,late],warningsAt:now-4*3600});
  ok(lt.includes('Oficialus įspėjimas nuo 14:40 – vairuokite itin atsargiai')&&lt.includes('Vėlesni įspėjimai')&&lt.includes('gali būti pasenę'),'Recommendations (LT): start time, later list and staleness in Lithuanian');
  setLang('en');
  // Hourly bars scale from the bars drawn: a hidden (unknown) hour with a large amount cannot compress them.
  const wetA=all.map(h=>h.time===day0+11*3600?{...h,rain:2}:h);
  const wetB=wetA.map(h=>h.time===day0+12*3600?{...h,rain:30,unknown:true as const}:h);
  const bars=(f:Forecast)=>[...renderToStaticMarkup(createElement(HourlyStrip,{forecast:f,settings:S2,now})).matchAll(/height:([\d.]+)px/g)].map(x=>x[1]).join();
  ok(bars(mk(wetA))===bars(mk(wetB))&&bars(mk(wetA))!=='','hourly: an unknown hour cannot set the bar scale ('+bars(mk(wetB))+')');
}

{
  // Release N: official warnings cap the planner's hours, Best time names them, the map card's answer follows.
  const S3={temperature:'C' as const,wind:'km/h' as const,clock:'24' as const,theme:'auto' as const};
  const ww=(level:2|3|4,from:number,to:number,o:Partial<Warning>={}):Warning=>({id:'w'+level+from,level,type:1,sent:now-3600,onset:from,expires:to,areas:['LT010'],en:{event:'strong wind'},lt:{event:'stiprus vėjas'},...o});
  const f=mk(all);
  const orange=ww(3,day0+10*3600,day0+14*3600);
  const pw=plan(f,now,'walk',36,[orange]);
  ok(!pw.fromNow,'planner: no "good from now" while an orange warning is in force');
  ok(!!pw.best&&pw.best.from>=day0+14*3600,'planner: best window starts after the orange warning ends ('+(pw.best&&clock(pw.best.from,'24'))+')');
  ok(pw.hours.filter(h=>h.time<day0+14*3600).every(h=>h.score<45&&h.main==='warning'&&h.warning===3),'planner: hours under orange are poor, because of the warning');
  ok(pw.hours.filter(h=>h.time>=day0+14*3600).every(h=>h.warning===undefined),'planner: hours after the warning are not marked');
  const py=plan(f,now,'walk',36,[ww(2,day0,day0+3*86400)]);
  ok(!!py.best&&py.best.score<=69&&py.best.score>=45,'planner: a yellow warning over every hour caps the best window at fair ('+py.best?.score+')');
  const pr=plan(f,now,'walk',36,[ww(4,day0,day0+3*86400)]);
  ok(!pr.best&&pr.noGood?.why==='warning','planner: red over every hour → no good window, mostly because of the warning');
  const pl=plan(f,now,'walk',36,[ww(4,day0+3*86400,day0+4*86400)]);
  ok(JSON.stringify(pl)===JSON.stringify(plan(f,now,'walk')),'planner: a warning after the horizon changes nothing');
  const d=decision(f,now,[orange]);
  ok(!d?.fromNow&&d?.warning?.level===3&&d.warning.expires===day0+14*3600,'decision: orange in force drops "go now" and is reported');
  ok(decisionText(f,now,S3,[orange])?.endsWith('orange warning in force until 14:00')===true,'map card: names the warning in force ('+decisionText(f,now,S3,[orange])+')');
  const later=ww(2,day0+20*3600,day0+23*3600);
  ok(decisionText(f,now,S3,[later])?.includes('good to go now')===true&&decisionText(f,now,S3,[later])?.endsWith('yellow warning from 20:00')===true,'map card: a later warning keeps "go now" and says when it starts');
  ok(decisionText(f,now,S3,[])?.includes('warning')===false,'map card: no warning text without warnings');
  const bt=(o:Record<string,unknown>)=>renderToStaticMarkup(createElement(BestTime,{forecast:f,now,settings:S3,...o} as Parameters<typeof BestTime>[0]));
  const b=bt({warnings:[orange]});
  ok(b.includes('Orange warning · Wind</strong> · In force until 14:00')&&b.includes('A window under a yellow warning'),'Best time: names the warning with its validity');
  ok(!b.includes('Good from now'),'Best time: no "Good from now" under orange');
  ok(!bt({warnings:[]}).includes('bt-warning')&&bt({warnings:[]}).includes('Good from now'),'Best time: no warning note without warnings');
  ok(!bt({warnings:[ww(3,day0+4*86400,day0+5*86400)]}).includes('bt-warning'),'Best time: a warning beyond the 36 hours is not named');
  setLang('lt');
  ok(decisionText(f,now,S3,[orange])?.endsWith('galioja oranžinis įspėjimas iki 14:00')===true,'map card (LT): galioja oranžinis įspėjimas iki 14:00');
  ok(bt({warnings:[orange]}).includes('Oranžinis įspėjimas · Vėjas'),'Best time (LT): warning named in Lithuanian');
  setLang('en');
  // A coastal place gets its county's and the sea's warnings, once each, most severe first.
  const sea=ww(3,now,now+3600,{id:'sea',areas:['LT801']}),both=ww(2,now,now+3600,{id:'both',areas:['LT003','LT801']});
  const set={fetched:now,warnings:[both,sea]};
  const kl=warningsForPlace(set,'LT003',now);
  ok(kl.length===2&&kl[0].id==='sea','place warnings: Klaipėda county adds sea warnings, deduplicated, severe first');
  ok(warningsForPlace(set,'LT010',now).length===0,'place warnings: inland county gets no sea warnings');
}
{
  // Release O: a window is judged whole. A clear first hour cannot average away an orange warning in the second
  // (13 Dec 07:42 review: "Good 10:00–12:00" beside "orange warning from 11:00"), and the score says when the
  // official warnings behind it are missing or old.
  const S4={temperature:'C' as const,wind:'km/h' as const,clock:'24' as const,theme:'auto' as const};
  const ww=(level:2|3|4,from:number,to:number):Warning=>({id:'o'+level+from,level,type:1,sent:now-3600,onset:from,expires:to,areas:['LT010'],en:{event:'strong wind'}});
  const f=mk(all),H=(h:number)=>day0+h*3600;
  ok(plan(f,now,'walk').best?.from===H(11),'window rule: baseline best window is 11:00–13:00');
  const p1=plan(f,now,'walk',36,[ww(3,H(12),H(14))]);
  ok(p1.best?.from===H(14),'window rule: orange from 12:00 rules out 11:00–13:00, best starts 14:00 ('+(p1.best&&clock(p1.best.from,'24'))+')');
  ok(plan(f,now,'walk',36,[ww(3,H(13),H(15))]).best?.from===H(11),'window rule: a window ending exactly at onset stays');
  ok(plan(f,now,'walk',36,[ww(3,H(12)+1800,H(14))]).best?.from===H(14),'window rule: a warning starting partway through an hour rules that hour out');
  const p2=plan(f,now,'walk',36,[ww(4,H(12),H(13))]);
  ok(!!p2.best&&p2.best.to<=H(12)||!!p2.best&&p2.best.from>=H(13),'window rule: no best window touches a red hour');
  const y=plan(f,now,'walk',36,[ww(2,H(12),H(13))]);
  ok(!!y.best&&y.best.from===H(13)&&y.best.score>=70,'window rule: a yellow hour caps its windows at fair, so a clear window wins ('+(y.best&&clock(y.best.from,'24'))+')');
  const yAll=plan(f,now,'walk',36,[ww(2,H(11),H(12))].concat(Array.from({length:40},(_,i)=>ww(2,H(12+i),H(13+i)))));
  ok(!!yAll.best&&yAll.best.score<=69,'window rule: windows that mix a clear and a yellow hour are fair at best ('+yAll.best?.score+')');
  // The reviewed case: a short forecast whose only full window is 11:00–13:00, orange from 12:00. Averaging said "Good".
  const short=mk(all.filter(h=>h.time<H(13)));
  const ps=plan(short,now,'walk',36,[ww(3,H(12),H(14))]);
  ok(!ps.best&&ps.noGood?.blocked===3,'window rule: the only window runs into orange → none suggested (was "Good 11:00–13:00")');
  ok(decisionText(short,now,S4,[ww(3,H(12),H(14))])?.includes('best time out')===false,'map card: no best time into an orange warning ('+decisionText(short,now,S4,[ww(3,H(12),H(14))])+')');
  const py2=plan(short,now,'walk',36,[ww(2,H(12),H(14))]);
  ok(!!py2.best&&py2.best.score<=69,'window rule: the only window touches yellow → fair at best ('+py2.best?.score+')');
  const blocked=plan(f,now,'walk',36,[ww(3,H(10),H(60))]);
  ok(!blocked.best&&blocked.noGood?.blocked===3&&blocked.noGood.why==='warning','window rule: orange over every window → blocked, with its level');
  ok(decisionText(f,now,S4,[ww(3,H(11),H(13))])?.includes('best time out today 13:00–15:00 (next 24 h)')===true,'map card: best window after the orange warning ('+decisionText(f,now,S4,[ww(3,H(11),H(13))])+')');
  ok(decisionText(f,now,S4,[ww(3,H(10),H(60))])?.includes('no two-hour window outside the warning')===true,'map card: says no window outside the warning');
  const bt=(o:Record<string,unknown>)=>renderToStaticMarkup(createElement(BestTime,{forecast:f,now,settings:S4,...o} as Parameters<typeof BestTime>[0]));
  const bb=bt({warnings:[ww(3,H(10),H(60))]});
  ok(bb.includes('No two-hour window outside the official warning')&&bb.includes('overlaps an orange or red warning'),'Best time: blocked by the warning, said in words');
  ok(!bt({warnings:[ww(3,H(12),H(14))]}).includes('11:00–13:00'),'Best time: never suggests the window that runs into an orange warning');
  // Warning feed status beside the score.
  ok(warningFeed(undefined,false,now)==='unknown'&&warningFeed(undefined,true,now)==='unavailable','feed: loading vs failed with nothing saved');
  ok(warningFeed({fetched:now-600},false,now)==='ok'&&warningFeed({fetched:now-600,fallback:true},false,now)==='stale'&&warningFeed({fetched:now-4*3600},false,now)==='stale','feed: fresh, fallback copy, over three hours old');
  ok(warningFeedNote('ok',now,now,'24')===null,'feed: no note when current');
  ok(bt({warningState:'unavailable'}).includes('Forecast-only score · official warnings unavailable'),'Best time: forecast-only score said when warnings are unavailable');
  ok(bt({warningState:'stale',warningsAt:now-4*3600}).includes('Official warnings checked 06:40 · may be out of date'),'Best time: old warnings dated beside the score');
  ok(!bt({}).includes('bt-feed'),'Best time: no feed note when warnings are current (or abroad)');
  setLang('lt');
  ok(bt({warningState:'stale',warningsAt:now-4*3600}).includes('Oficialūs įspėjimai tikrinti 06:40 · gali būti pasenę'),'Best time (LT): stale warnings note');
  ok(bt({warnings:[ww(3,H(10),H(60))]}).includes('be oficialaus įspėjimo nėra'),'Best time (LT): blocked by the warning');
  ok(decisionText(f,now,S4,[ww(3,H(10),H(60))])?.includes('dviejų valandų laiko be įspėjimo nėra')===true,'map card (LT): no window outside the warning');
  setLang('en');
}
{
  // Release P: one horizon for the windows offered, the hours drawn and the warnings looked up (13 Dec 13:38 review:
  // at 10:00 the planner offered "Good 21:00–23:00" tomorrow, past its 36 hours, while a red warning from 22:05 that the
  // 36-hour lookup had dropped covered its last hour).
  const S5={temperature:'C' as const,wind:'km/h' as const,clock:'24' as const,theme:'auto' as const};
  const H=(h:number)=>day0+h*3600,f=mk(all),at10=H(10);
  const wk=(id:string,level:2|3|4,from:number,to:number):Warning=>({id,level,type:1,sent:at10-3600,onset:from,expires:to,areas:['LT003'],en:{event:'strong wind'}});
  const set={fetched:at10,warnings:[wk('or',3,at10,H(45)),wk('red',4,H(46)+300,H(50))]};
  const place=warningsForPlace(set,'LT003',at10);
  ok(place.length===1&&place[0].id==='or','horizon: the 36-hour lookup drops the red warning from 22:05 tomorrow');
  const ph=plan(f,at10,'walk',36,place);
  ok(!ph.best&&ph.noGood?.blocked===3,'horizon: no window past the 36 hours (was "Good 21:00–23:00" into a red warning) ('+(ph.best&&clock(ph.best.from,'24'))+')');
  ok(ph.hours.length===36&&ph.until===H(46),'horizon: 36 hours drawn, ending at 22:00 tomorrow');
  const ph2=plan(f,at10,'walk',36,[wk('or2',3,at10,H(44))]);
  ok(ph2.best?.from===H(44)&&ph2.best.to===H(46),'horizon: a window ending exactly at the horizon is still offered');
  const ph3=plan(f,now,'walk',36,[wk('or3',3,now,H(44))]);
  ok(ph3.best?.from===H(44)&&ph3.best.to===ph3.until&&ph3.until!<=now+36*3600,'horizon at 10:40: the last window ends with the drawn hours, within 36 hours');
  const anyBest=plan(f,now,'walk');
  ok(!!anyBest.best&&anyBest.best.to<=anyBest.until!,'horizon: the best window never ends after the drawn hours');
  const bt=(o:Record<string,unknown>)=>renderToStaticMarkup(createElement(BestTime,{forecast:f,now:at10,settings:S5,...o} as Parameters<typeof BestTime>[0]));
  const bh=bt({warnings:place});
  ok(!bh.includes('21:00–23:00')&&bh.includes('No two-hour window outside the official warning'),'Best time: no slot past the horizon, says no window outside the warning');
  ok(decisionText(f,at10,S5,place)?.includes('best time out')===false,'map card: no slot past its horizon');
  // The warning check pending, or a refresh failing with an earlier copy, is said beside the score.
  ok(warningFeed(undefined,false,now)==='unknown','feed: first check pending');
  ok(warningFeed({fetched:now-3600},true,now)==='unrefreshed'&&warningFeed({fetched:now-3600},false,now)==='ok','feed: recent copy + failed refresh → unrefreshed; same copy, no failure → ok');
  ok(warningFeed({fetched:now-4*3600},true,now)==='stale'&&warningFeed({fetched:now-600,fallback:true},true,now)==='stale','feed: an old or fallback copy stays "may be out of date" when the refresh fails');
  ok(warningFeedNote('unknown',undefined,now,'24')==='Checking official warnings…','feed: pending note');
  ok(warningFeedNote('unrefreshed',now-3600,now,'24')==='Official warnings checked 09:40 · couldn’t refresh','feed: failed refresh note dated');
  const pend=bt({warningState:'unknown'});
  ok(pend.includes('Checking official warnings…')&&/class="bt-feed"/.test(pend),'Best time: pending check said, in neutral style');
  ok(bt({warningState:'unrefreshed',warningsAt:at10-3600}).includes('Official warnings checked 09:00 · couldn’t refresh'),'Best time: failed refresh said beside the score');
  setLang('lt');
  ok(warningFeedNote('unknown',undefined,now,'24')==='Tikrinami oficialūs įspėjimai…','feed (LT): pending note');
  ok(bt({warningState:'unrefreshed',warningsAt:at10-3600}).includes('Oficialūs įspėjimai tikrinti 09:00 · atnaujinti nepavyko'),'Best time (LT): failed refresh note');
  setLang('en');
}

// Release Q: the map's national warnings badge and list say when the copy is old or could not be refreshed, and the list
// says so when its warnings end while it is open (13 Dec roadmap "Now": stale warnings on the map badge).
{
  const S5={temperature:'C' as const,wind:'km/h' as const,clock:'24' as const,theme:'auto' as const};
  const orange:Warning={id:'q1',level:3,type:1,sent:now-7200,onset:now-3600,expires:now+3600,areas:['LT003'],en:{event:'strong wind'}};
  const list=(o:{list?:Warning[];fetched?:number;fallback?:boolean;feed:Parameters<typeof warningAge>[0]})=>renderToStaticMarkup(createElement(WarningList,{list:o.list??[orange],set:{fetched:o.fetched??now-600,warnings:[orange],...(o.fallback?{fallback:true}:{})},feed:o.feed,settings:S5,now,close:()=>{}}));
  ok(warningAge('ok')===''&&warningAge('unknown')===''&&warningAge('unavailable')==='','badge: a current copy adds no age words');
  ok(warningAge('stale')==='may be out of date'&&warningAge('unrefreshed')==='couldn’t refresh','badge: old and unrefreshed copies are said in words');
  ok(warningBadgeLabel(2,null)==='2 weather warnings in Lithuania, in force or in the next 24 hours. Show affected areas','badge label: current copy unchanged');
  ok(warningBadgeLabel(1,warningFeedNote('stale',now-5*3600,now,'24'))==='1 weather warning in Lithuania, in force or in the next 24 hours. Show affected areas. Official warnings checked 05:40 · may be out of date','badge label: old copy spoken with its check time');
  const fresh=list({feed:'ok'});
  ok(!fresh.includes('may be out of date')&&!fresh.includes('Couldn’t refresh')&&fresh.includes('checked 10:30'),'list: current copy shows only its check time');
  ok(list({feed:'unrefreshed',fetched:now-3600}).includes('Couldn’t refresh'),'list: a failed refresh with a recent saved copy is said (it was silent before)');
  const old=list({feed:'stale',fetched:now-5*3600});
  ok(old.includes('may be out of date')&&!old.includes('Couldn’t refresh'),'list: old copy says may be out of date');
  ok(list({feed:'stale',fallback:true}).includes('Couldn’t refresh'),'list: service-worker fallback says couldn’t refresh');
  const ended=list({list:[],feed:'ok'});
  ok(ended.includes('The latest feed lists no warnings in force or starting in the next 24 hours.')&&!ended.includes('<ul'),'list: warnings that end while open leave a status, not an empty box');
  ok(/role="status"[^>]*><\/p>/.test(fresh),'list: the status region is present (empty) before it is needed, so the change is announced');
  setLang('lt');
  ok(warningAge('unrefreshed')==='atnaujinti nepavyko'&&warningAge('stale')==='gali būti pasenę','badge (LT): age words');
  ok(list({list:[],feed:'ok'}).includes('Naujausiuose duomenyse galiojančių ar per 24 val. įsigaliosiančių įspėjimų nėra.'),'list (LT): empty status from a current feed');
  ok(list({feed:'unrefreshed',fetched:now-3600}).includes('Nepavyko atnaujinti'),'list (LT): failed refresh');
  setLang('en');
}

// Release R: the national list's empty status says only what its copy can confirm, and Best time has a terminal state
// when the first forecast request fails (13 Dec 19:37 review, P1 and P2).
{
  const S6={temperature:'C' as const,wind:'km/h' as const,clock:'24' as const,theme:'auto' as const};
  const gone:Warning={id:'r1',level:3,type:1,sent:now-7200,onset:now-3600,expires:now-60,areas:['LT003'],en:{event:'strong wind'}};
  const empty=(o:{fetched:number;fallback?:boolean;feed:Parameters<typeof warningAge>[0]})=>renderToStaticMarkup(createElement(WarningList,{list:[],set:{fetched:o.fetched,warnings:[gone],...(o.fallback?{fallback:true}:{})},feed:o.feed,settings:S6,now,close:()=>{}}));
  const status=(html:string)=>/<p class="warn-list-empty" role="status">([^<]*)<\/p>/.exec(html)?.[1]??'';
  for(const [name,o] of [['old copy',{fetched:now-4*3600,feed:'stale'}],['failed refresh',{fetched:now-3600,feed:'unrefreshed'}],['worker fallback',{fetched:now-600,fallback:true,feed:'stale'}]] as const){
    const s=status(empty(o));
    ok(s.includes('listed in the copy checked')&&s.includes('New or updated warnings may be missing.')&&!/ended|No other/.test(s),'list: empty status ('+name+') is qualified, not an all-clear');
  }
  ok(status(empty({fetched:now-4*3600,feed:'stale'})).includes('checked 06:40'),'list: the qualified status names the check time');
  const fresh=status(empty({fetched:now-300,feed:'ok'}));
  ok(fresh==='The latest feed lists no warnings in force or starting in the next 24 hours.','list: a fresh empty feed says what the feed lists, without claiming why a warning left');
  setLang('lt');
  ok(status(empty({fetched:now-3600,feed:'unrefreshed'})).startsWith('Kopijoje, tikrintoje 09:40, galiojančių'),'list (LT): qualified empty status');
  setLang('en');

  const bt=(o:Record<string,unknown>)=>renderToStaticMarkup(createElement(BestTime,{now,settings:S6,...o} as Parameters<typeof BestTime>[0]));
  ok(bt({pending:true}).includes('skeleton')&&!bt({pending:true}).includes('Forecast unavailable'),'Best time: skeleton while the first request is loading');
  const cold=bt({failed:true,onRetry(){}});
  ok(!cold.includes('skeleton')&&cold.includes('Forecast unavailable')&&cold.includes('Couldn’t load the forecast')&&cold.includes('>Retry</button>')&&cold.includes('role="status"'),'Best time: a failed first request shows a status with Retry, not a skeleton');
  ok(!cold.includes('Next 36 hours'),'Best time: no horizon promised when there is no forecast');
  const off=bt({failed:true,offline:true,onRetry(){}});
  ok(off.includes('Reconnect')&&!off.includes('skeleton'),'Best time: offline with nothing saved says reconnect');
  ok(bt({failed:true,pending:true}).includes('skeleton'),'Best time: a retry under way shows the skeleton again');
  setLang('lt');
  ok(bt({failed:true,onRetry(){}}).includes('Prognozė nepasiekiama')&&bt({failed:true,onRetry(){}}).includes('Bandyti dar kartą'),'Best time (LT): failed first request');
  setLang('en');
}

// Release S: Today and Recommendations take their empty-warnings wording from the shared feed state (14 Dec 01:35 review, P1),
// and Best time never leaves a first load as a bare skeleton (P2).
{
  const S7={temperature:'C' as const,wind:'km/h' as const,clock:'24' as const,theme:'auto' as const};
  ok(emptyWarningsText('ok',now-600,now,'24')===null,'empty warnings: a current feed leaves the all-clear to the view');
  ok(emptyWarningsText('unknown',undefined,now,'24')?.text==='Checking official warnings…','empty warnings: first check under way says so');
  ok(emptyWarningsText('unavailable',undefined,now,'24')?.text==='Weather warnings unavailable','empty warnings: failed with nothing saved');
  ok(emptyWarningsText('unrefreshed',now-3600,now,'24')?.text==='No warnings were listed for this place when checked at 09:40. New or updated warnings may be missing.','empty warnings: unrefreshed copy names its check time, same day without a weekday');
  ok((emptyWarningsText('stale',now-20*3600,now,'24')?.text??'').includes('checked at Wed 14:40'),'empty warnings: an older copy names its day');
  const today=(o:Record<string,unknown>)=>renderToStaticMarkup(createElement(Today,{place:cities[0],forecast:mk(all),warnings:[],warningsReady:true,settings:S7,now,onAdvice(){},saved:false,toggleSave(){},...o} as Parameters<typeof Today>[0]));
  const fb=today({warningsAt:now-3600,warningsFallback:true});
  ok(!fb.includes('No weather warnings for')&&fb.includes('when checked at 09:40')&&fb.includes('may be missing'),'Today: a recent fallback copy is not an all-clear (it said "No weather warnings for this place")');
  const ur=today({warningsAt:now-1800,warningState:'unrefreshed'});
  ok(!ur.includes('No weather warnings for')&&ur.includes('when checked at 10:10')&&ur.includes('Couldn’t refresh'),'Today: a failed refresh with a recent copy is qualified in the main line and the source line');
  ok(today({warningsAt:now-600,warningState:'ok'}).includes('No weather warnings for this place'),'Today: a current empty feed keeps the plain all-clear');
  const pend=today({warningsReady:false,warningState:'unknown'});
  ok(pend.includes('Checking official warnings…')&&!pend.includes('unavailable'),'Today: the first warning check under way says "Checking", not "unavailable"');
  ok(today({warningsReady:false,warningState:'unavailable'}).includes('Weather warnings unavailable'),'Today: a failed check with nothing saved says unavailable');
  const advice=(o:Record<string,unknown>)=>renderToStaticMarkup(createElement(AdvicePopup,{place:cities[0],forecast:mk(all),now,settings:S7,covered:true,close(){},warnings:[],...o} as Parameters<typeof AdvicePopup>[0]));
  const afb=advice({warningsAt:now-3600,warningsFallback:true});
  ok(!afb.includes('No official warnings for this place.')&&afb.includes('when checked at 09:40')&&afb.includes('Couldn’t refresh'),'Recommendations: a recent fallback copy is not an all-clear');
  const aur=advice({warningsAt:now-1800,warningState:'unrefreshed'});
  ok(!aur.includes('No official warnings for this place.')&&aur.includes('Couldn’t refresh'),'Recommendations: a failed refresh is said');
  ok(advice({warningState:'unavailable'}).includes('Weather warnings unavailable')&&advice({warningState:'unavailable'}).includes('meteoalarm.org'),'Recommendations: warnings unavailable is said, with the source link');
  ok(advice({warningsAt:now-600,warningState:'ok'}).includes('No official warnings for this place.'),'Recommendations: current empty feed keeps the all-clear');
  setLang('lt');
  const ltT=today({warningsAt:now-3600,warningsFallback:true}),ltA=advice({warningsAt:now-3600,warningsFallback:true});
  ok(ltT.includes('Duomenyse, tikrintuose 09:40, šiai vietai įspėjimų nebuvo.')&&!ltT.includes('orų įspėjimų nėra'),'Today (LT): qualified empty status');
  ok(ltA.includes('Naujų ar atnaujintų įspėjimų gali trūkti.')&&!ltA.includes('oficialių įspėjimų nėra'),'Recommendations (LT): qualified empty status');
  setLang('en');
  ok(firstLoad({pending:true,offline:true})==='offline','first load: offline with a request still open shows reconnect at once');
  ok(firstLoad({pending:true})==='loading'&&firstLoad({pending:true,slow:true})==='slow','first load: a slow request turns into "taking longer"');
  ok(firstLoad({failed:true})==='failed'&&firstLoad({failed:true,pending:true})==='loading','first load: failure after the request, loading on retry');
  const bt7=(o:Record<string,unknown>)=>renderToStaticMarkup(createElement(BestTime,{now,settings:S7,...o} as Parameters<typeof BestTime>[0]));
  const slowBt=bt7({pending:true,slowAfter:0,onRetry(){}});
  ok(slowBt.includes('Still loading the forecast')&&slowBt.includes('>Retry</button>')&&!slowBt.includes('skeleton')&&!slowBt.includes('Next 36 hours'),'Best time: a long first load offers Retry instead of only a skeleton');
  const offBt=bt7({pending:true,offline:true,onRetry(){}});
  ok(offBt.includes('Reconnect')&&!offBt.includes('skeleton'),'Best time: offline with a request still pending says reconnect at once');
  setLang('lt');
  ok(bt7({pending:true,slowAfter:0,onRetry(){}}).includes('Prognozė vis dar įkeliama'),'Best time (LT): slow first load');
  setLang('en');
}
{
  // Release T: Best time says when missing precipitation estimates, not the end of the forecast, cut its answer short
  // (12 Dec 01:41 review), and offers the short slot before an orange warning without calling it a plan (13 Dec 07:42 review).
  const S8={temperature:'C' as const,wind:'km/h' as const,clock:'24' as const,theme:'auto' as const};
  const H=(h:number)=>day0+h*3600;
  const ww=(level:2|3|4,from:number,to:number):Warning=>({id:'t'+level+from,level,type:1,sent:now-3600,onset:from,expires:to,areas:['LT010'],en:{event:'strong wind'}});
  const bt=(f:Forecast,o:Record<string,unknown>={})=>renderToStaticMarkup(createElement(BestTime,{forecast:f,now,settings:S8,...o} as Parameters<typeof BestTime>[0]));
  const holes=mk(all.map(h=>h.time>=H(15)?{...h,unknown:true as const}:h));
  const ph=plan(holes,now,'walk');
  ok(ph.incomplete===H(15)&&!!ph.best,'incomplete: unknown precipitation from 15:00 inside the horizon is flagged ('+(ph.incomplete&&clock(ph.incomplete,'24'))+')');
  ok(bt(holes).includes('Precipitation estimates are incomplete from today 15:00, so later hours are not judged.'),'Best time: says the estimates end, beside the answer');
  const gapped=mk(all.filter(h=>h.time!==H(14)));
  ok(plan(gapped,now,'walk').incomplete===H(14),'incomplete: a missing 14:00 sample is a data gap, not the end of the forecast');
  const ends=mk(all.filter(h=>h.time<=H(20)).map(h=>h.time===H(20)?{...h,unknown:true as const}:h));
  ok(plan(ends,now,'walk').incomplete===undefined&&!bt(ends).includes('incomplete'),'incomplete: a feed that simply ends (last bucket unknown) is not flagged');
  ok(plan(mk(all),now,'walk').incomplete===undefined,'incomplete: a full forecast is not flagged');
  const early=mk(all.map(h=>h.time>=H(12)?{...h,unknown:true as const}:h));
  const pe=plan(early,now,'walk'),be=bt(early,{onRetry(){}});
  ok(!!pe.noData&&pe.incomplete===H(12)&&be.includes('Precipitation estimates are incomplete from today 12:00. Try again later')&&!be.includes('The forecast ends at')&&be.includes('>Retry</button>'),'Best time: too few judged hours from missing estimates no longer says "the forecast ends", and offers Retry');
  const f=mk(all);
  // Orange from 11:30: the 11:00 hour touches it, so no "from now" and no full window; before, nothing said 10:40–11:30 was fine.
  const pb=plan(f,now,'walk',36,[ww(3,H(11)+1800,H(60))]);
  ok(!pb.best&&!pb.fromNow&&pb.beforeWarning?.from===now&&pb.beforeWarning.to===H(11)+1800&&pb.beforeWarning.level===3,'short slot: good now until the orange warning at 11:30');
  const bb=bt(f,{warnings:[ww(3,H(11)+1800,H(60))]});
  ok(bb.includes('No two-hour window outside the official warning')&&bb.includes('Short slot: now until 11:30, before the orange warning starts.')&&bb.includes('only for a short trip'),'Best time: short slot before the warning, beside the "no two-hour window" answer');
  const dup=plan(f,now,'walk',36,[ww(3,H(12),H(60))]);
  ok(!!dup.fromNow&&dup.beforeWarning===undefined,'short slot: not repeated when "good from now" already runs to the onset');
  ok(plan(f,now,'walk',36,[ww(3,H(10),H(60))]).beforeWarning===undefined,'short slot: none while the warning is already in force');
  ok(plan(f,now,'walk',36,[ww(3,H(11),H(60))]).beforeWarning===undefined,'short slot: none when under 30 minutes remain before onset');
  const wetNow=mk(all.map(h=>h.time<H(12)?{...h,rain:4,pop:95,code:63}:h));
  ok(plan(wetNow,now,'walk',36,[ww(3,H(12),H(60))]).beforeWarning===undefined,'short slot: not offered when the time before the warning is poor');
  ok(plan(f,now,'walk',36,[ww(3,H(12),H(14))]).beforeWarning===undefined,'short slot: not offered when a full window exists after the warning');
  setLang('lt');
  ok(bt(f,{warnings:[ww(3,H(11)+1800,H(60))]}).includes('Trumpas tarpas: dabar iki 11:30, kol prasidės oranžinis įspėjimas.'),'Best time (LT): short slot');
  ok(bt(holes).includes('Kritulių įverčiai neišsamūs nuo šiandien 15:00, tad vėlesnės valandos nevertinamos.'),'Best time (LT): incomplete estimates');
  setLang('en');
}
{
  // Release U (14 Dec 07:42 review): the short slot's cutoff and its warning name come from one record, and its length is
  // checked before it is called "under two hours". Klaipėda at 10:10, yellow until 11:00, orange from 12:30, red from 12:45.
  const S9={temperature:'C' as const,wind:'km/h' as const,clock:'24' as const,theme:'auto' as const};
  const H=(h:number)=>day0+h*3600,t0=day0+10*3600+600;
  const ww=(level:2|3|4,from:number,to:number):Warning=>({id:'u'+level+from,level,type:1,sent:t0-3600,onset:from,expires:to,areas:['LT023'],en:{event:'strong wind'}});
  const f=mk(all);
  const bt=(o:Record<string,unknown>,at=t0)=>renderToStaticMarkup(createElement(BestTime,{forecast:f,now:at,settings:S9,...o} as Parameters<typeof BestTime>[0]));
  const yellow=ww(2,H(9),H(11)),orange=ww(3,H(12)+1800,H(60)),red=ww(4,H(12)+2700,H(60));
  const ps=plan(f,t0,'walk',36,[yellow,orange,red]);
  ok(!ps.best&&!ps.fromNow&&ps.beforeWarning?.to===H(12)+1800&&ps.beforeWarning.level===3&&ps.beforeWarning.minutes===140,'slot: ends at the earliest severe onset and names that warning (orange, 140 min), not the red one later in the hour');
  const tie=plan(f,t0,'walk',36,[yellow,ww(3,H(12)+1800,H(60)),ww(4,H(12)+1800,H(60))]).beforeWarning;
  ok(tie?.level===4&&tie.to===H(12)+1800,'slot: two warnings starting together name the more severe');
  const long=bt({warnings:[yellow,orange,red]});
  ok(long.includes('Now until 12:30 (2 h 20 min)')&&long.includes('Then the orange warning starts.')&&!long.includes('Under two hours')&&!long.includes('red warning starts')&&!long.includes('Short slot'),'Best time: a 140-minute slot is the answer with its length, never "under two hours"');
  const at=(m:number)=>bt({warnings:[yellow,ww(3,t0+m*60,H(60))]});
  ok(plan(f,t0,'walk',36,[yellow,ww(3,t0+119*60,H(60))]).beforeWarning?.minutes===119&&at(119).includes('Short slot: now until 12:09')&&at(119).includes('Under two hours'),'Best time: 119 minutes is a short slot');
  ok(at(120).includes('Now until 12:10 (2 h 00 min)')&&!at(120).includes('Under two hours'),'Best time: 120 minutes is not called under two hours');
  // A fresh reply whose next hour has no precipitation estimate is not called saved.
  const lead=mk(all.map(h=>h.time<=H(12)?{...h,unknown:true as const}:h));
  const fresh=renderToStaticMarkup(createElement(BestTime,{forecast:lead,now:t0,settings:S9,onRetry(){}} as Parameters<typeof BestTime>[0]));
  const kept=renderToStaticMarkup(createElement(BestTime,{forecast:lead,now:t0,settings:S9,saved:true,onRetry(){}} as Parameters<typeof BestTime>[0]));
  ok(fresh.includes('the next hour has no precipitation estimate')&&!fresh.includes('Saved')&&fresh.includes('>Retry</button>'),'Best time: a fresh forecast missing the next hour is not called saved, and keeps Retry');
  ok(kept.includes('Saved temperatures are available. Try again'),'Best time: a saved copy whose refresh failed is still called saved');
  setLang('lt');
  ok(bt({warnings:[yellow,orange,red]}).includes('Dabar iki 12:30 (2 val. 20 min.)')&&bt({warnings:[yellow,orange,red]}).includes('Tada prasidės oranžinis įspėjimas.'),'Best time (LT): long slot with its length');
  ok(renderToStaticMarkup(createElement(BestTime,{forecast:lead,now:t0,settings:S9} as Parameters<typeof BestTime>[0])).includes('artimiausiai valandai nėra kritulių įverčio'),'Best time (LT): fresh forecast missing the next hour');
  setLang('en');
}
{
  // Release V (14 Dec 13:35 review): the slot before a warning is graded on exactly the time it covers, and the map card
  // previews the same slot Plan offers instead of saying there is no time. Klaipėda at 10:10.
  const S10={temperature:'C' as const,wind:'km/h' as const,clock:'24' as const,theme:'auto' as const};
  const H=(h:number)=>day0+h*3600,t0=day0+10*3600+600;
  const ww=(level:2|3|4,from:number,to:number):Warning=>({id:'v'+level+from+to,level,type:1,sent:t0-3600,onset:from,expires:to,areas:['LT023'],en:{event:'strong wind'}});
  const f=mk(all);
  const slotOf=(ws:Warning[])=>plan(f,t0,'walk',36,ws).beforeWarning;
  const orange=ww(3,H(11)+1800,H(60));
  const tail=slotOf([ww(2,H(11),H(11)+1500),orange]);
  ok(!!tail&&tail.to===H(11)+1800&&tail.score<70&&tail.score>=45,'slot: a yellow warning inside the last partial hour caps the slot at fair ('+tail?.score+')');
  ok((slotOf([orange])?.score??0)>=70,'slot: an orange onset exactly at the end sets the cutoff but does not grade the slot');
  ok((slotOf([ww(2,H(9),H(10)+300),orange])?.score??0)>=70,'slot: a yellow that ended before the slot began does not cap it');
  ok((slotOf([ww(2,H(9),H(10)+660),orange])?.score??100)<70,'slot: a yellow overlapping the slot by a minute caps it at fair');
  const bt=(ws:Warning[])=>renderToStaticMarkup(createElement(BestTime,{forecast:f,now:t0,settings:S10,warnings:ws} as Parameters<typeof BestTime>[0]));
  const tailHtml=bt([ww(2,H(11),H(11)+1500),orange]);
  ok(tailHtml.includes('adv-chip fair')&&tailHtml.includes('Short slot: now until 11:30')&&!/bt-short"><span class="adv-chip good/.test(tailHtml),'Best time: the partial-hour yellow shows the slot as Fair, not Good');
  // The bars outline the slot, and the 22:00 tick no longer collides with the next day's label two bars later.
  ok((tailHtml.match(/bt-bar [a-z]+ on/g)??[]).length===2,'Best time: the bars outline the slot before the warning (10:00 and 11:00)');
  ok(!tailHtml.includes('<b>22:00</b>')&&tailHtml.includes('<b>16:00</b>'),'Best time: a tick next to a day label is skipped, others stay');
  // The map card and Plan agree (yellow until 11:00, orange from 12:30, red from 12:45).
  const morning=[ww(2,H(9),H(11)),ww(3,H(12)+1800,H(60)),ww(4,H(12)+2700,H(60))];
  const card=decisionText(f,t0,S10,morning)??'';
  ok(card.includes('time out now until 12:30 (2 h 20 min), before the orange warning starts')&&card.endsWith(' · red warning from 12:45')&&!card.includes('no two-hour window'),'map card: previews Plan\'s 2 h 20 min before the orange warning, and still names the later red one ('+card+')');
  const short=decisionText(f,t0,S10,[orange])??'';
  ok(short.endsWith('short slot now until 11:30, before the orange warning starts'),'map card: a short slot is previewed and the warning ending it is not named twice ('+short+')');
  ok(decisionText(f,t0,S10,[ww(3,H(10),H(60))])?.includes('no two-hour window outside the warning')===true,'map card: no slot while the warning is in force');
  setLang('lt');
  const lt=decisionText(f,t0,S10,morning)??'';
  ok(lt.includes('laikas išeiti dabar iki 12:30 (2 val. 20 min.), kol prasidės oranžinis įspėjimas')&&lt.endsWith('raudonas įspėjimas nuo 12:45'),'map card (LT): slot before the warning ('+lt+')');
  ok((decisionText(f,t0,S10,[orange])??'').endsWith('trumpas tarpas dabar iki 11:30, kol prasidės oranžinis įspėjimas'),'map card (LT): short slot');
  setLang('en');
}
{
  // Release W (roadmap, 14 Dec mocked run): the map card judged 24 hours and said "no two-hour window outside the warning"
  // while Plan, judging 36, offered "Tomorrow 09:00–11:00" after the warning ends. The card now names that first window.
  const S11={temperature:'C' as const,wind:'km/h' as const,clock:'24' as const,theme:'auto' as const};
  const H=(h:number)=>day0+h*3600,at10=H(10),f=mk(all);
  const ww=(level:2|3|4,from:number,to:number):Warning=>({id:'w'+level+from+to,level,type:1,sent:at10-3600,onset:from,expires:to,areas:['LT023'],en:{event:'strong wind'}});
  const orange=ww(3,at10-1800,H(33));
  const p36=plan(f,at10,'walk',36,[orange]);
  ok(!plan(f,at10,'walk',24,[orange]).best&&p36.best?.from===H(33),'horizon: blocked for 24 h, Plan\'s 36 h hold a window from 09:00 tomorrow ('+(p36.best&&clock(p36.best.from,'24'))+')');
  const card=decisionText(f,at10,S11,[orange])??'';
  ok(card.includes('best window outside the warning Fri 09:00–11:00')&&!card.includes('no two-hour window'),'map card: names Plan\'s best window after the warning instead of "no window" ('+card+')');
  ok(card.endsWith(' · orange warning in force until Fri 09:00'),'map card: still names the warning in force, dated like the window ('+card+')');
  const bh=renderToStaticMarkup(createElement(BestTime,{forecast:f,now:at10,settings:S11,warnings:[orange]} as Parameters<typeof BestTime>[0]));
  ok(bh.includes('09:00–11:00'),'Best time: offers the same window the map card names');
  // Late evening: 36 hours reach the day after tomorrow, named by its weekday.
  const at22=H(22)+600,late=ww(3,at22-1800,H(50));
  const lateCard=decisionText(f,at22,S11,[late])??'';
  ok(lateCard.includes('best window outside the warning Sat ')&&!lateCard.includes('tomorrow'),'map card: a window two calendar days ahead carries its weekday ('+lateCard+')');
  // Nothing in 36 hours either: the card keeps saying there is no window.
  ok(decisionText(f,at10,S11,[ww(3,at10-1800,H(60))])?.includes('no two-hour window outside the warning')===true,'map card: still "no window" when Plan has none either');
  // A slot before the warning wins over a window after it, as in Plan.
  const slot=decisionText(f,H(10)+600,S11,[ww(3,H(11)+1800,H(33))])??'';
  ok(slot.includes('short slot now until 11:30')&&!slot.includes('window outside the warning'),'map card: the slot before the warning still comes first ('+slot+')');
  setLang('lt');
  const lt=decisionText(f,at10,S11,[orange])??'';
  ok(lt.includes('geriausias laikas be įspėjimo Pn 09:00–11:00'),'map card (LT): best window after the warning ('+lt+')');
  setLang('en');
}
{
  // Release X (14 Dec 19:41 review). P2: the map card named Plan's best-scoring window after a warning "the first" window,
  // although an earlier, calmer-than-poor pair already qualified. P3: a slot of 119 min 40 s rounded to 120 minutes and was
  // presented as the full two-hour answer. Klaipėda at 10:10, orange in force until 12:00 tomorrow.
  const S12={temperature:'C' as const,wind:'km/h' as const,clock:'24' as const,theme:'auto' as const};
  const H=(h:number)=>day0+h*3600,t0=H(10)+600;
  const ww=(level:2|3|4,from:number,to:number):Warning=>({id:'x'+level+from+to,level,type:1,sent:t0-3600,onset:from,expires:to,areas:['LT023'],en:{event:'strong wind'}});
  // Tomorrow 12:00–14:00 is windy but fair; 14:00–16:00 is calm and scores higher.
  const f=mk(all.map(h=>h.time===H(36)||h.time===H(37)?{...h,wind:30,gust:45}:h));
  const orange=ww(3,t0-1800,H(36));
  const p36=plan(f,t0,'walk',36,[orange]);
  ok(p36.best?.from===H(38),'fixture: Plan\'s best window after the warning is 14:00–16:00, not the first eligible 12:00–14:00 ('+(p36.best&&clock(p36.best.from,'24'))+')');
  const card=decisionText(f,t0,S12,[orange])??'';
  ok(card.includes('best window outside the warning Fri 14:00–16:00')&&!/first window/.test(card),'map card: Plan\'s best window is called the best, never the first ('+card+')');
  setLang('lt');
  const lt=decisionText(f,t0,S12,[orange])??'';
  ok(lt.includes('geriausias laikas be įspėjimo Pn 14:00–16:00')&&!lt.includes('pirmas'),'map card (LT): best window, not "pirmas" ('+lt+')');
  setLang('en');
  // Full length is judged on exact seconds: 7,180 s is short in Plan and on the map; 7,200 s and 7,201 s are full.
  // A yellow until 11:00 keeps "good from now" out of the way, as in the Release U fixture.
  const g=mk(all),at=(s:number)=>[ww(2,H(9),H(11)),ww(3,t0+s,H(60))];
  const bt=(s:number)=>renderToStaticMarkup(createElement(BestTime,{forecast:g,now:t0,settings:S12,warnings:at(s)} as Parameters<typeof BestTime>[0]));
  const s7180=plan(g,t0,'walk',36,at(7180)).beforeWarning;
  ok(!!s7180&&s7180.minutes===120&&!fullSlot(s7180),'slot: 119 min 40 s rounds to 120 for display but is not full length');
  ok(bt(7180).includes('Short slot: now until 12:09')&&bt(7180).includes('Under two hours')&&!bt(7180).includes('2 h 00 min'),'Best time: 7,180 s is a short slot, not "2 h 00 min"');
  ok((decisionText(g,t0,S12,at(7180))??'').includes('short slot now until 12:09'),'map card: 7,180 s is a short slot');
  for(const s of [7200,7201]){
    ok(bt(s).includes('Now until 12:10 (2 h 00 min)')&&!bt(s).includes('Under two hours'),'Best time: '+s+' s is the full-length answer');
    ok((decisionText(g,t0,S12,at(s))??'').includes('time out now until 12:10 (2 h 00 min)'),'map card: '+s+' s is the full-length answer');
  }
}
{
  // Release Y (15 Dec 01:42 review): the map card always scored walking, while Plan used the saved activity. With Drive
  // saved, the card advertised 14:00–16:00 and Plan, one tap away, 12:00–14:00. The card and Today's line abroad now score
  // the activity chosen in Plan and name it. Same fixture as Release X: windy 12:00–14:00 tomorrow, orange until 12:00.
  const S13={temperature:'C' as const,wind:'km/h' as const,clock:'24' as const,theme:'auto' as const};
  const H=(h:number)=>day0+h*3600,t0=H(10)+600;
  const ww=(level:2|3|4,from:number,to:number):Warning=>({id:'y'+level+from+to,level,type:1,sent:t0-3600,onset:from,expires:to,areas:['LT023'],en:{event:'strong wind'}});
  const f=mk(all.map(h=>h.time===H(36)||h.time===H(37)?{...h,wind:30,gust:45}:h));
  const orange=ww(3,t0-1800,H(36));
  ok(plan(f,t0,'drive',36,[orange]).best?.from===H(36)&&plan(f,t0,'walk',36,[orange]).best?.from===H(38),'fixture: driving and walking diverge after the warning (12:00 vs 14:00)');
  const walk=decisionText(f,t0,S13,[orange],'walk')??'',drive=decisionText(f,t0,S13,[orange],'drive')??'';
  ok(walk.includes('Walking: best window outside the warning Fri 14:00–16:00'),'map card: the walking answer says it is for walking ('+walk+')');
  ok(drive.includes('Driving: best window outside the warning Fri 12:00–14:00'),'map card: a saved Drive choice gets the driving window, named ('+drive+')');
  ok((decisionText(f,t0,S13,[orange])??'').includes('Walking: '),'map card: walking is the default and is still named');
  const bt=(a:string)=>renderToStaticMarkup(createElement(BestTime,{forecast:f,now:t0,settings:S13,warnings:[orange],activity:a,onActivity(){}} as Parameters<typeof BestTime>[0]));
  ok(bt('drive').includes('12:00–14:00')&&/aria-pressed="true"[^>]*>(<[^>]+>)*[^<]*Drive/.test(bt('drive')),'Best time: the shared Drive choice is pressed and offers the window the card names');
  ok(bt('walk').includes('14:00–16:00'),'Best time: the shared Walk choice offers the walking window the card names');
  for(const a of ['run','bike'] as const){const c=decisionText(f,t0,S13,[orange],a)??'';ok(c.includes((a==='run'?'Running':'Cycling')+': ')&&c.includes(clock(plan(f,t0,a,36,[orange]).best!.from,'24')+'–'),'map card: '+a+' is named and matches Plan ('+c+')');}
  // Abroad (no LHMT coverage) Today leads with the same line, scored and named the same way.
  const today=(a:string)=>renderToStaticMarkup(createElement(Today,{place:cities[0],forecast:f,warnings:[],warningsReady:true,settings:S13,now:t0,onAdvice(){},saved:false,toggleSave(){},onRetry(){},covered:false,activity:a} as Parameters<typeof Today>[0]));
  ok(today('drive').includes('Driving: ')&&!today('drive').includes('Walking: '),'Today abroad: the decision line names the shared activity');
  setLang('lt');
  const lt=decisionText(f,t0,S13,[orange],'drive')??'';
  ok(lt.includes('Vairavimui: geriausias laikas be įspėjimo Pn 12:00–14:00'),'map card (LT): names the activity ('+lt+')');
  ok((decisionText(f,t0,S13,[orange],'walk')??'').includes('Pasivaikščiojimui: '),'map card (LT): walking named');
  setLang('en');
}
// 15 Dec run: Today's line abroad shares the map card's wording (#43) but must read in the place's own clock, like Plan
// and the hourly table beside it; the map card stays in Lithuanian time even while a place abroad sets the display zone.
{
  const S14={temperature:'C' as const,wind:'km/h' as const,clock:'24' as const,theme:'auto' as const};
  const H=(h:number)=>day0+h*3600;
  // Estimates stop at 16:00 Vilnius = 15:00 Paris.
  const f=mk(Array.from({length:40},(_,i)=>mkHour(H(i),i>=16?{unknown:true}:{})));
  setZone('Europe/Paris');
  const local=decisionText(f,now,S14,[],'walk','Europe/Paris')??'';
  ok(local.startsWith('Dry until 15:00')&&local.includes('until 15:00'),'Today abroad: the decision line reads in the place\'s clock ('+local+')');
  const map=decisionText(f,now,S14,[],'walk')??'';
  ok(map.startsWith('Dry until 16:00'),'map card: stays in Lithuanian time while Paris is selected ('+map+')');
  const today=renderToStaticMarkup(createElement(Today,{place:{...cities[0],id:'paris',name:'Paris',lat:48.85,lon:2.35,tz:'Europe/Paris',country:'FR'},forecast:f,warnings:[],warningsReady:true,settings:S14,now,onAdvice(){},saved:false,toggleSave(){},onRetry(){},covered:false} as Parameters<typeof Today>[0]));
  ok(today.includes('Dry until 15:00')&&!today.includes('Dry until 16:00'),'Today abroad: renders Paris time, not Vilnius time');
  setLang('lt');
  ok((decisionText(f,now,S14,[],'walk','Europe/Paris')??'').startsWith('Iki 15:00 be kritulių'),'Today abroad (LT): Iki 15:00 be kritulių');
  setLang('en');
  // A place in Tokyo sets the display zone to UTC+9; the map card's warning and feed note keep Lithuanian time.
  setZone('Asia/Tokyo');
  const g=mk(Array.from({length:60},(_,i)=>mkHour(H(i))));
  const orange={id:'o',level:3,type:1,onset:H(8),expires:H(14),areas:['LT001'],en:{event:'wind'}} as unknown as Warning;
  const card=decisionText(g,now,S14,[orange])??'';
  ok(card.endsWith('orange warning in force until 14:00'),'map card: warning time in Lithuanian time while Tokyo is selected ('+card+')');
  const note=warningFeedNote('stale',H(9),now,'24','Europe/Vilnius')??'';
  ok(note.includes('checked 09:00'),'map card: feed note in Lithuanian time while Tokyo is selected ('+note+')');
  ok((warningFeedNote('stale',H(9),now,'24')??'').includes('checked 16:00'),'Plan: feed note in the display zone (Tokyo 16:00)');
  setZone('Europe/Vilnius');
}
// 15 Dec 07:39 review (P2): the planner's daylight lookup must follow the forecast's own calendar, not the display zone.
// The Vilnius overview scored 09:00–11:00 with Vilnius selected but 07:00–09:00 with Paris selected, from the same data.
{
  const S15={temperature:'C' as const,wind:'km/h' as const,clock:'24' as const,theme:'auto' as const};
  const m0=Date.UTC(2026,11,14,22)/1000; // Vilnius midnight 15 Dec
  const f:Forecast={...mk(Array.from({length:48},(_,i)=>mkHour(m0+i*3600))),
    days:[0,1,2].map(i=>({time:m0+i*86400,min:2,max:9,pop:5,code:2,sunrise:m0+i*86400+9*3600,sunset:m0+i*86400+16*3600,uv:1}))};
  const t0=m0+6*3600+10*60; // 06:10 Vilnius
  const run=(zone:string)=>{setZone(zone);const r=plan(f,t0,'walk');return {best:r.best?.from,dark:r.hours.map(h=>h.dark).join(''),text:decisionText(f,t0,S15,[],'walk')??''};};
  const home=run('Europe/Vilnius');
  ok(home.best===m0+9*3600,'overview: best walk 09:00 with Vilnius selected ('+(home.best&&clock(home.best,'24','Europe/Vilnius'))+')');
  for(const z of ['Europe/Paris','Asia/Kathmandu','America/New_York','Pacific/Auckland']){
    const r=run(z);
    ok(r.best===home.best&&r.dark===home.dark&&r.text===home.text,'overview: '+z+' selected leaves the Vilnius score, darkness and slot unchanged ('+r.text+')');
  }
  ok(home.text.includes('good to go now, until 08:00'),'map card: the same text in every case ('+home.text+')');
  // DST: Vilnius springs forward on 29 Mar 2026 (a 23-hour day). Darkness follows each row's own midnight-to-midnight.
  const d0=Date.UTC(2026,2,28,22)/1000,d1=Date.UTC(2026,2,29,21)/1000; // midnights 29 and 30 Mar (EET → EEST)
  const gb=mk(Array.from({length:40},(_,i)=>mkHour(d0+i*3600)));
  const g:Forecast={...gb,current:{...gb.current,time:d0},days:[
    {time:d0,min:2,max:9,pop:5,code:2,sunrise:d0+7*3600,sunset:d0+19*3600,uv:1},
    {time:d1,min:2,max:9,pop:5,code:2,sunrise:d1+7*3600,sunset:d1+20*3600,uv:1}]};
  const flags=(zone:string)=>{setZone(zone);return plan(g,d0+1800,'walk').hours.map(h=>h.dark).join('');};
  const vil=flags('Europe/Vilnius');
  ok(['America/New_York','Asia/Kathmandu','Europe/London'].every(z=>flags(z)===vil),'DST day: darkness identical whatever place is selected');
  setZone('Europe/Vilnius');
  const ph=plan(g,d0+1800,'walk').hours;
  const at=(u:number)=>ph.find(h=>h.time===u)?.dark;
  ok(at(d1-3600)===true&&at(d1+6*3600)===true&&at(d1+8*3600)===false,'DST day: 23:00 and 06:00 next day dark, 08:00 light (30 Mar row)');
}
// 15 Dec 13:37 review (P2): the card looks 24 hours ahead and Plan 36, so the same clock interval can fall on different days.
// Windy (45 km/h) for the next 24 hours, calm from 07:00 tomorrow: the card picks today 07:00–09:00, Plan tomorrow 07:00–09:00.
// Both must name their day, and the card must say how far it looked.
{
  const S16={temperature:'C' as const,wind:'km/h' as const,clock:'24' as const,theme:'auto' as const};
  const m0=Date.UTC(2026,11,14,22)/1000; // Vilnius midnight 15 Dec
  const t0=m0+7*3600; // 07:00
  const hrs=Array.from({length:60},(_,i)=>mkHour(m0+i*3600,m0+i*3600>=t0+24*3600?{wind:6,gust:10}:{wind:45,gust:60}));
  const f:Forecast={...mk(hrs),days:[0,1,2].map(i=>({time:m0+i*86400,min:2,max:9,pop:5,code:2,sunrise:m0+i*86400+6.5*3600,sunset:m0+i*86400+16*3600,uv:1}))};
  const d=decision(f,t0,[],'walk'),p36=plan(f,t0,'walk',36,[]);
  ok(d?.horizon===24&&!!d.best&&!!p36.best&&p36.best.from-d.best.from===86400,'horizons: card (24 h) and Plan (36 h) pick the same clock on successive days ('+(d?.best&&clock(d.best.from,'24'))+' / '+(p36.best&&clock(p36.best.from,'24'))+')');
  const card=decisionText(f,t0,S16,[],'walk')??'';
  ok(card.includes('best time out today '+clock(d!.best!.from,'24')+'–')&&card.includes('(next 24 h)'),'map card: names today and its 24-hour horizon ('+card+')');
  const bt=renderToStaticMarkup(createElement(BestTime,{forecast:f,now:t0,settings:S16,warnings:[]} as Parameters<typeof BestTime>[0]));
  ok(/tomorrow 0?7:00/i.test(bt)&&!/today 0?7:00/i.test(bt),'Plan: the same clock is named tomorrow');
  // Tomorrow inside the card's own 24 hours is named too, and a weather-only "no window" says how far the card looked.
  const late=decisionText(f,m0+22*3600,S16,[],'walk')??'';
  ok(/best time out tomorrow \d\d:00–\d\d:00 \(next 24 h\)/.test(late),'map card: a window after midnight says tomorrow ('+late+')');
  const wet=mk(Array.from({length:60},(_,i)=>mkHour(m0+i*3600,{rain:4,pop:95,code:63})));
  ok((decisionText(wet,t0,S16,[],'walk')??'').includes('no good two-hour window in the next 24 h'),'map card: "no window" names its 24-hour horizon');
  setLang('lt');
  ok((decisionText(f,t0,S16,[],'walk')??'').includes('geriausia išeiti šiandien 07:00–09:00 (per artimiausias 24 val.)'),'map card (LT): šiandien and the horizon ('+decisionText(f,t0,S16,[],'walk')+')');
  ok((decisionText(wet,t0,S16,[],'walk')??'').includes('per artimiausias 24 val. tinkamo dviejų valandų laiko nėra'),'map card (LT): no window within 24 val.');
  setLang('en');
}
// The overview card names its clock beside its answer, whatever place sets the display zone (15 Dec 07:39 review, P2).
setZone('Asia/Kathmandu');
ok(homeOffset(now)==='UTC+2'&&homeOffset(Date.UTC(2026,6,1,12)/1000)==='UTC+3','overview: Lithuanian time labelled UTC+2 in winter, UTC+3 in summer, with Kathmandu selected');
setZone('Europe/Vilnius');
async function deadlineTests(){
  const hang=(signal:AbortSignal)=>new Promise<string>((_,reject)=>signal.addEventListener('abort',()=>reject(new Error('aborted'))));
  let innerAborted=false;
  const watched=(signal:AbortSignal)=>{signal.addEventListener('abort',()=>{innerAborted=true;});return hang(signal);};
  const outer=new AbortController();
  const err=await withDeadline(watched,30)(outer.signal).then(()=>null,(e:Error)=>e);
  ok(err?.name==='TimeoutError'&&innerAborted&&!outer.signal.aborted,'deadline: a stalled request ends as a TimeoutError and is aborted (the hook records a failure)');
  const quick=await withDeadline(async()=>'ok',1000)(new AbortController().signal);
  ok(quick==='ok','deadline: a quick answer passes through');
  innerAborted=false;
  const c=new AbortController();
  const pending=withDeadline(watched,1000)(c.signal).then(()=>null,(e:Error)=>e);
  c.abort();
  const cancelled=await pending;
  ok(innerAborted&&c.signal.aborted&&cancelled?.name!=='TimeoutError','deadline: a caller abort (retry, new place) cancels without a timeout error');
}
void deadlineTests().then(()=>{console.log(fails?fails+' FAILED':'ALL PASSED');process.exit(fails?1:0);});
