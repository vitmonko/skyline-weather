/**
 * "When should I go out?" Simple, explainable scores per hour and activity, the best window in the
 * next 36 hours, and the one-line decision shown on the map's place card.
 */
import {known,nextHours,snowWater,todayIndex,waterTotal,type Forecast,type Hour} from './forecast';
import {feelsLike} from './advice';
import type {ObservationSet} from './observations';
import {latest,nearestStation} from './observations';
import type {Place} from './places';
import {warningsInWindow,type WarningWindow} from './advice';

export type Activity='walk'|'run'|'bike'|'drive';
export const activities:Activity[]=['walk','run','bike','drive'];
export type Level='good'|'fair'|'poor';
export const level=(score:number):Level=>score>=70?'good':score>=45?'fair':'poor';
export const factorText:Record<Factor,string>={warning:'an official warning',wet:'rain or snow',cold:'cold',heat:'heat',wind:'wind',ice:'ice risk',dark:'darkness',storm:'thunderstorms',fog:'fog',snow:'snow on the road'};

const isSnow=(h:Hour)=>snowWater(h.snow)>=h.rain&&h.snow>=0.02;
const freezing=(h:Hour)=>[56,57,66,67].includes(h.code);
const foggy=(h:Hour)=>h.code===45||h.code===48;
function dark(forecast:Forecast,time:number){
  // The daily row whose interval (its midnight to the next row's) contains the hour, by timestamps alone: the
  // forecast's own calendar, never the display zone, so the Vilnius overview scores the same with Paris selected.
  const day=forecast.days[todayIndex(forecast,time)];
  return day?time+1800<day.sunrise||time+1800>day.sunset:false;
}

export type Factor='warning'|'wet'|'cold'|'heat'|'wind'|'ice'|'dark'|'storm'|'fog'|'snow';
/** 0–100 for one hour, plus the factor that cost the most points (for "why not"). */
export function hourScore(h:Hour,activity:Activity,isDark:boolean,iceRisk:boolean):{score:number;main?:Factor}{
  const wet=waterTotal(h),f=feelsLike(h.temp,h.wind),wind=h.wind??0,gust=h.gust??wind;
  const p:Partial<Record<Factor,number>>={};
  const add=(k:Factor,v:number)=>{if(v>0)p[k]=(p[k]??0)+v;};
  if(h.code>=95)add('storm',80);
  if(activity==='drive'){
    if(h.snow>=0.1)add('snow',30+h.snow*20);
    if(freezing(h))add('ice',70);
    if(iceRisk)add('ice',40);
    if(foggy(h))add('fog',30);
    if(h.rain>=3)add('wet',25);
    if(gust>=60)add('wind',20);
    if(isDark)add('dark',10);
  }else{
    const w={walk:{wet:35,per:12,dark:25,cold:-5,hot:27,wind:25,windK:1.2,ice:10},run:{wet:30,per:10,dark:20,cold:2,hot:18,wind:22,windK:1.5,ice:15},bike:{wet:45,per:15,dark:30,cold:3,hot:26,wind:15,windK:2,ice:40}}[activity];
    if(wet>=0.1)add('wet',w.wet+wet*w.per);
    add('wet',Math.max(0,h.pop-40)*0.4);
    if(f<w.cold)add('cold',(w.cold-f)*(activity==='walk'?3:2.5));
    if(f>w.hot)add('heat',(f-w.hot)*3.5);
    if(wind>w.wind)add('wind',(wind-w.wind)*w.windK);
    if(gust>=50)add('wind',20);
    if(iceRisk)add('ice',w.ice);
    if(isDark)add('dark',w.dark);
  }
  const total=Object.values(p).reduce((a,v)=>a+(v??0),0);
  const main=(Object.entries(p) as [Factor,number][]).sort((x,y)=>y[1]-x[1])[0]?.[0];
  return {score:Math.max(0,Math.min(100,100-total)),main};
}

export interface PlanHour { time:number; score:number; dark:boolean; main?:Factor; hour:Hour;
  /** Level of the most severe official warning overlapping this hour (2 yellow, 3 orange, 4 red). */
  warning?:number;
  /** The weather-only score, when a warning capped it: the part of the hour before a warning's onset is judged by this. */
  base?:number; }
/** An official warning caps an hour the same way it caps Recommendations: yellow → at best fair, orange/red → poor.
 *  The forecast alone cannot see what the warning is for, so the hour is never scored above that cap. */
export function capByWarning(score:number,level:number|undefined){
  if(!level)return score;
  return Math.min(score,level>=3?44:69);
}
/** Official warnings that overlap [from, to), most severe first: what the planner and the map card name. */
export const warningsOver=<W extends WarningWindow>(list:W[],from:number,to:number)=>warningsInWindow(list,from,to).during;
export interface Plan {
  hours:PlanHour[];
  /** Best full two-hour window: two consecutive hourly samples, the first not yet begun. */
  best?:{from:number;to:number;score:number};
  /** The hour already under way and the next are both good: go now, with this much time left. */
  fromNow?:{to:number;minutes:number};
  /** Every full window scores poor; `why` is the factor that most often pulled hours down. `blocked` is set when an
   *  orange or red warning left no window outside it: its level, so the planner and the map card say so the same way. */
  noGood?:{why?:Factor;blocked?:number};
  /** Too few consecutive forecast hours ahead for any full two-hour window: a data gap, not bad weather. */
  noData?:boolean;
  /** End of the unbroken run with known precipitation (unix seconds); later hours are not judged. */
  until?:number;
  avoid?:{from:number;to:number};
  /** The forecast goes on inside the horizon, but its hours stop having precipitation (or skip an hour) at this time:
   *  the answer is cut short by missing estimates, not by the end of the forecast (12 Dec 01:41 review). */
  incomplete?:number;
  /** With every full window blocked by an orange or red warning and no "from now": the stretch from now (or the next hour)
   *  to the warning's onset, when it is fair or better. `level` is the warning whose onset ends it; `minutes` its length.
   *  It can reach two hours or more (now 10:10, orange from 12:30: the hour-aligned windows all touch the warning), so
   *  the view calls it a short slot only when it is under two hours (see fullSlot). `minutes` is rounded for display only. */
  beforeWarning?:{from:number;to:number;score:number;level:number;minutes:number};
}
/** Whether a slot before a warning is a full two-hour option, judged on the exact seconds it covers. The rounded `minutes`
 *  would call 119 min 40 s "2 h 00 min" and present it as a full-length answer (14 Dec 19:41 review); Best time and the
 *  map card both decide with this one rule. */
export const fullSlot=(slot:{from:number;to:number})=>slot.to-slot.from>=7200;
export function plan(forecast:Forecast,now:number,activity:Activity,span=36,warnings:WarningWindow[]=[]):Plan{
  // Only the unbroken run of hourly samples with known precipitation counts: a gap, a missing value or a short feed must not stretch the answer.
  const ahead=nextHours(forecast,span+1,now);
  const raw=known(ahead);
  const hours:PlanHour[]=raw.map((h,i)=>{
    const recentWet=raw.slice(Math.max(0,i-3),i+1).some(x=>waterTotal(x)>=0.1);
    const ice=h.temp<=1&&(recentWet||(h.snowDepth??0)>=0.01);
    const d=dark(forecast,h.time);
    const r=hourScore(h,activity,d,ice);
    const level=warningsOver(warnings,h.time,h.time+3600)[0]?.level;
    const score=capByWarning(r.score,level);
    return {time:h.time,score,main:score<r.score?'warning':r.main,dark:d,hour:h,...(level?{warning:level}:{}),...(score<r.score?{base:r.score}:{})};
  });
  // One horizon for everything the planner says: the hours drawn, the windows offered and the warnings looked up all end
  // at the earlier of the last drawn hour and now + span. The place's warnings are fetched for exactly that span, so a
  // window reaching past it could run into a warning nobody checked (13 Dec 13:38 review: "Good 21:00–23:00" with a red
  // warning from 22:05 that the 36-hour lookup had dropped).
  const shown=hours.filter(h=>h.time<now+span*3600).slice(0,span);
  const end=Math.min(now+span*3600,shown.length?shown[shown.length-1].time+3600:now);
  // The sample under way (its start has passed) can only offer "from now"; full windows start at a sample still ahead.
  const cur=hours[0]&&hours[0].time<now&&now<hours[0].time+3600?hours[0]:undefined;
  let best:Plan['best'],candidates=0,blocked=0;
  for(let i=0;i+1<hours.length;i++){
    if(hours[i].time<now||hours[i+1].time+3600>end)continue;
    candidates++;
    // A window is judged as a whole: a clear first hour must not average away a warning in the second. Any overlap
    // with an orange or red warning rules the window out; a yellow one caps the whole window at fair.
    const worst=Math.max(hours[i].warning??0,hours[i+1].warning??0);
    if(worst>=3){blocked=Math.max(blocked,worst);continue;}
    const score=capByWarning((hours[i].score+hours[i+1].score)/2,worst||undefined);
    if(!best||score>best.score+1)best={from:hours[i].time,to:hours[i+1].time+3600,score};
  }
  let fromNow:Plan['fromNow'];
  const next=cur&&hours[1];
  if(cur&&next&&cur.score>=70&&next.score>=70)fromNow={to:next.time+3600,minutes:Math.round((next.time+3600-now)/60)};
  let noGood:Plan['noGood'];
  const noData=!candidates;
  if(!noData&&!best)noGood={why:'warning',blocked};
  else if(!noData&&best!.score<45){
    const counts=new Map<Factor,number>();
    hours.filter(h=>h.time>=now&&h.time+3600<=end&&h.score<45&&h.main).forEach(h=>counts.set(h.main!,(counts.get(h.main!)??0)+1));
    noGood={why:[...counts.entries()].sort((a,b)=>b[1]-a[1])[0]?.[0]};
  }
  // A short slot before an orange or red warning: from the hour under way (or the next) up to the first hour it touches.
  let beforeWarning:Plan['beforeWarning'];
  // When the hour under way and the next are both good, "from now" already says it (and runs to the same onset).
  if(noGood?.blocked&&!fromNow){
    const first=hours.findIndex(h=>h.time+3600>now);
    let j=first;
    while(j>=0&&j<hours.length&&(hours[j].warning??0)<3&&hours[j].time+3600<=end)j++;
    const from=first>=0?Math.max(now,hours[first].time):now;
    const hit=first>=0&&j<hours.length&&(hours[j].warning??0)>=3?hours[j]:undefined;
    // The slot ends at the warning's onset, which can fall inside the hour it touches (orange from 11:30 leaves 11:00–11:30).
    // One record sets both the cutoff and the name: the earliest orange or red onset, ties to the more severe. With orange
    // from 12:30 and red from 12:45 in the same hour, the slot ends at 12:30 and names the orange warning (14 Dec 07:42 review).
    const cutoff=hit?warningsOver(warnings,hit.time,hit.time+3600).filter(w=>w.level>=3).sort((a,b)=>a.onset-b.onset||b.level-a.level)[0]:undefined;
    const to=hit?Math.max(hit.time,Math.min(cutoff?.onset??hit.time,hit.time+3600)):0;
    // Each hour is graded on the part the slot actually covers: its weather-only score, capped by the most severe warning
    // overlapping that part. A yellow 11:00–11:25 inside the slot's last partial hour (orange from 11:30) caps the slot at
    // fair; the orange onset at the very end sets the cutoff but overlaps nothing; a yellow that ended before the slot
    // began no longer counts against it (14 Dec 13:35 review).
    const exact=(h:PlanHour)=>{
      const a=Math.max(from,h.time),b=Math.min(to,h.time+3600);
      return capByWarning(h.base??h.score,warningsOver(warnings,a,b)[0]?.level);
    };
    const part=hit?[...hours.slice(first,j),...(to>hit.time?[hit]:[])].map(exact):[];
    if(hit&&part.length&&to-from>=1800){
      const score=Math.min(...part);
      if(score>=45)beforeWarning={from,to,score,level:cutoff?.level??hit.warning!,minutes:Math.round((to-from)/60)};
    }
  }
  let avoid:Plan['avoid'],run:number[]=[];
  const flush=()=>{if(run.length>=2&&(!avoid||run.length>(avoid.to-avoid.from)/3600))avoid={from:hours[run[0]].time,to:hours[run[run.length-1]].time+3600};run=[];};
  hours.forEach((h,i)=>{if(h.time>=now&&h.time+3600<=end&&h.score<45&&!h.dark&&waterTotal(h.hour)>=0.1)run.push(i);else flush();});flush();
  const until=shown.length?shown[shown.length-1].time+3600:undefined;
  // Missing estimates, not the end of the feed: samples after `until` still fall inside the horizon. A feed's very last
  // sample has no following bucket and is unknown by construction, so one trailing unknown sample alone is just the end.
  const knownEnd=raw.length?raw[raw.length-1].time+3600:undefined;
  const later=knownEnd===undefined||knownEnd>=now+span*3600?[]:ahead.filter(h=>h.time>=knownEnd&&h.time<now+span*3600);
  const incomplete=knownEnd!==undefined&&(later.length>=2||later.some(h=>!h.unknown))?knownEnd:undefined;
  return {hours:shown,best:noGood||noData?undefined:best,fromNow,noGood,noData:noData||undefined,until,avoid,
    ...(incomplete!==undefined?{incomplete}:{}),...(beforeWarning?{beforeWarning}:{})};
}

/** The one-line answer for the map card: what the sky does next, and the best time to go out. */
export function decision(forecast:Forecast,now:number,warnings:WarningWindow[]=[],activity:Activity='walk'){
  // 25 samples: at 10:40 the 24 hours ahead end inside the 25th. Missing precipitation ends the claim like a gap does.
  const hours=known(nextHours(forecast,25,now));
  if(hours.length<3)return null;
  const until=hours[hours.length-1].time+3600;
  const wet=(h:Hour)=>waterTotal(h)>=0.2&&h.pop>=40;
  let sky:{key:string;vars?:Record<string,string|number>};
  if(wet(hours[0])){
    const end=hours.findIndex(h=>!wet(h));
    sky=end<0?{key:isSnow(hours[0])?'Snow until at least {time}':'Rain until at least {time}',vars:{time:until}}:{key:isSnow(hours[0])?'Snow until about {time}':'Rain until about {time}',vars:{time:hours[end].time}};
  }else{
    const start=hours.findIndex(wet);
    // "24 hours" only when the forecast really covers them; otherwise say where the data ends.
    sky=start<0?(until-now>=24*3600?{key:'Dry for the next 24 hours'}:{key:'Dry until {time} · later hours unavailable',vars:{time:until}}):{key:isSnow(hours[start])?'Snow likely from {time}':'Rain likely from {time}',vars:{time:hours[start].time}};
  }
  // Scored for the activity chosen in Plan, so the card and Plan one tap away give the same time (15 Dec 01:42 review).
  const p=plan(forecast,now,activity,24,warnings);
  // The most severe official warning over the same 24 hours, named after the answer it shaped.
  const warning=warningsOver(warnings,now,until)[0];
  // The time before an orange or red warning that Plan offers is previewed here too, so the map and Plan agree (14 Dec 13:35 review).
  // When the warning blocks every window in these 24 hours and leaves no slot before it, Plan still looks 36 hours ahead and
  // can offer a window after the warning ends (tomorrow 16:00–18:00). Name Plan's best window there instead of "no window",
  // so the card never contradicts Plan one tap away. It is the best-scoring window, not necessarily the earliest one, and
  // the card's wording says so (14 Dec 19:41 review). The place's warnings are looked up for the same 36 hours.
  const after=p.noGood?.blocked&&!p.beforeWarning&&!p.fromNow?plan(forecast,now,activity,36,warnings).best:undefined;
  // The card answers for the next 24 hours, Plan for 36: the horizon travels with the answer so the card can say how far it
  // looked, and a card window can never pass as Plan's when the two differ (15 Dec 13:37 review).
  return {sky,activity,horizon:24,best:p.best,fromNow:p.fromNow,...(p.noGood?.blocked?{blocked:p.noGood.blocked}:{}),...(p.beforeWarning?{beforeWarning:p.beforeWarning}:{}),...(after?{after}:{}),...(warning?{warning:{level:warning.level,onset:warning.onset,expires:warning.expires}}:{})};
}

/** Up to three short notes on what is changing: against this time yesterday, then the days ahead. */
export function changes(forecast:Forecast,observations:ObservationSet|undefined,place:Place){
  const notes:{key:string;vars?:Record<string,string|number>}[]=[];
  if(observations){
    const near=nearestStation(observations,place);
    const now=near&&near.distance<=25?latest(near.station):null;
    const then=now&&near!.station.obs.find(o=>Math.abs(o.t-(now.t-86400))<=1800&&o.temp!==null);
    if(now&&then&&now.temp!==null&&then.temp!==null){
      const d=Math.round(now.temp-then.temp);
      if(Math.abs(d)>=2)notes.push({key:d>0?'{n}° warmer than this time yesterday':'{n}° colder than this time yesterday',vars:{n:Math.abs(d)}});
    }
  }
  const days=forecast.days;
  if(days.length>=3){
    const today=days[0],tomorrow=days[1];
    const dMax=Math.round(tomorrow.max-today.max);
    if(Math.abs(dMax)>=3)notes.push({key:dMax>0?'Tomorrow {n}° warmer':'Tomorrow {n}° colder',vars:{n:Math.abs(dMax)}});
    const snowDay=days.slice(1,7).find(d=>[71,73,75,77,85,86].includes(d.code));
    if(snowDay&&![71,73,75,77,85,86].includes(today.code))notes.push({key:'Snow on {day}',vars:{day:snowDay.time}});
    const frost=days.slice(1,7).find(d=>d.min<=-5);
    if(frost&&today.min>-3)notes.push({key:'Frost from {day} ({temp})',vars:{day:frost.time,temp:frost.min}});
    const mild=days.slice(2,8).find(d=>d.max>=today.max+5);
    if(mild&&notes.length<3)notes.push({key:'Milder from {day} ({temp})',vars:{day:mild.time,temp:mild.max}});
  }
  return notes.slice(0,3);
}
