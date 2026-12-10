/**
 * "When should I go out?" Simple, explainable scores per hour and activity, the best window in the
 * next 36 hours, and the one-line decision shown on the map's place card.
 */
import {nextHours,snowWater,waterTotal,type Forecast,type Hour} from './forecast';
import {feelsLike} from './advice';
import type {ObservationSet} from './observations';
import {latest,nearestStation} from './observations';
import type {Place} from './places';
import {date} from '../format';
const dayKey=(u:number)=>date(u,{year:'numeric',month:'numeric',day:'numeric'});

export type Activity='walk'|'run'|'bike'|'drive';
export const activities:Activity[]=['walk','run','bike','drive'];
export type Level='good'|'fair'|'poor';
export const level=(score:number):Level=>score>=70?'good':score>=45?'fair':'poor';

const isSnow=(h:Hour)=>snowWater(h.snow)>=h.rain&&h.snow>=0.02;
const freezing=(h:Hour)=>[56,57,66,67].includes(h.code);
const foggy=(h:Hour)=>h.code===45||h.code===48;
function dark(forecast:Forecast,time:number){
  // Calendar days in the display zone, which is the place's own.
  const key=dayKey(time);
  const day=forecast.days.find(d=>dayKey(d.time)===key);
  return day?time+1800<day.sunrise||time+1800>day.sunset:false;
}

/** 0–100 for one hour; lower when wet, cold, hot, windy, icy or dark, weighted by activity. */
export function hourScore(h:Hour,activity:Activity,isDark:boolean,iceRisk:boolean){
  const wet=waterTotal(h),f=feelsLike(h.temp,h.wind),wind=h.wind??0,gust=h.gust??wind;
  let s=100;
  const pop=Math.max(0,h.pop-40)*0.4;
  if(h.code>=95)s-=80;
  if(activity==='drive'){
    if(h.snow>=0.1)s-=30+h.snow*20;
    if(freezing(h))s-=70;
    if(iceRisk)s-=40;
    if(foggy(h))s-=30;
    if(h.rain>=3)s-=25;
    if(gust>=60)s-=20;
    if(isDark)s-=10;
    return Math.max(0,Math.min(100,s));
  }
  const w={walk:{wet:35,per:12,dark:25,cold:-5,hot:27,wind:25,windK:1.2,ice:10},run:{wet:30,per:10,dark:20,cold:2,hot:18,wind:22,windK:1.5,ice:15},bike:{wet:45,per:15,dark:30,cold:3,hot:26,wind:15,windK:2,ice:40}}[activity];
  if(wet>=0.1)s-=w.wet+wet*w.per;
  s-=pop;
  if(f<w.cold)s-=(w.cold-f)*(activity==='walk'?3:2.5);
  if(f>w.hot)s-=(f-w.hot)*3.5;
  if(wind>w.wind)s-=(wind-w.wind)*w.windK;
  if(gust>=50)s-=20;
  if(iceRisk)s-=w.ice;
  if(isDark)s-=w.dark;
  return Math.max(0,Math.min(100,s));
}

export interface PlanHour { time:number; score:number; dark:boolean; hour:Hour; }
export interface Plan { hours:PlanHour[]; best?:{from:number;to:number;score:number}; avoid?:{from:number;to:number}; }
/** Best two-hour window in the next 36 hours (earliest wins a tie) and the longest poor stretch to avoid. */
export function plan(forecast:Forecast,now:number,activity:Activity,span=36):Plan{
  const raw=nextHours(forecast,span,now);
  const hours=raw.map((h,i)=>{
    const recentWet=raw.slice(Math.max(0,i-3),i+1).some(x=>waterTotal(x)>=0.1);
    const ice=h.temp<=1&&(recentWet||(h.snowDepth??0)>=0.01);
    const d=dark(forecast,h.time);
    return {time:h.time,score:hourScore(h,activity,d,ice),dark:d,hour:h};
  });
  let best:Plan['best'];
  for(let i=0;i+1<hours.length;i++){
    const score=(hours[i].score+hours[i+1].score)/2;
    if(!best||score>best.score+1)best={from:hours[i].time,to:hours[i+1].time+3600,score};
  }
  let avoid:Plan['avoid'],run:number[]=[];
  const flush=()=>{if(run.length>=2&&(!avoid||run.length>(avoid.to-avoid.from)/3600))avoid={from:hours[run[0]].time,to:hours[run[run.length-1]].time+3600};run=[];};
  hours.forEach((h,i)=>{if(h.score<45&&!h.dark&&waterTotal(h.hour)>=0.1)run.push(i);else flush();});flush();
  return {hours,best,avoid};
}

/** The one-line answer for the map card: what the sky does next, and the best time to go out. */
export function decision(forecast:Forecast,now:number){
  const hours=nextHours(forecast,24,now);
  if(hours.length<3)return null;
  const wet=(h:Hour)=>waterTotal(h)>=0.2&&h.pop>=40;
  let sky:{key:string;vars?:Record<string,string|number>};
  if(wet(hours[0])){
    const end=hours.findIndex(h=>!wet(h));
    sky=end<0?{key:isSnow(hours[0])?'Snow for the next hours':'Rain for the next hours'}:{key:isSnow(hours[0])?'Snow until about {time}':'Rain until about {time}',vars:{time:hours[end].time}};
  }else{
    const start=hours.findIndex(wet);
    sky=start<0?{key:'Dry for the next 24 hours'}:{key:isSnow(hours[start])?'Snow likely from {time}':'Rain likely from {time}',vars:{time:hours[start].time}};
  }
  const p=plan(forecast,now,'walk',24);
  return {sky,best:p.best&&p.best.score>=45?p.best:undefined};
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
