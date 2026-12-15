import {counties} from './counties';
import {capital,genitive,t} from '../i18n';
import {clock,date,STALE_FEED} from '../format';
import type {Settings} from '../hooks/useSettings';

/**
 * Weather warnings issued by LHMT, via MeteoAlarm. feeds.meteoalarm.org does not allow browser requests,
 * so the hourly Pages workflow (scripts/fetch-warnings.mjs) publishes the active ones with the site.
 */
export interface WarningText { event:string; headline?:string; description?:string; instruction?:string; }
export interface Warning {
  id:string; level:2|3|4; type:number; sent:number; onset:number; expires:number;
  /** MeteoAlarm EMMA_IDs: LT001–LT010 counties, LT801 the south-eastern Baltic and Curonian Lagoon. */
  areas:string[]; en:WarningText; lt?:WarningText;
}
export interface WarningSet { fetched:number; warnings:Warning[];
  /** The service worker could not refresh and served the last good copy (header X-Skyline-Fallback). */
  fallback?:boolean; }
export const SEA_AREA='LT801';

const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
/** Text the page can print: a non-empty string, trimmed. Anything else (an object, a number, blank) is unusable. */
const words=(v:unknown)=>typeof v==='string'&&v.trim()?v.trim():undefined;
/** The headline needs an event name; headline, description and instruction are optional details. */
const usableText=(x:unknown)=>typeof x==='object'&&x!==null&&words((x as WarningText).event)!==undefined;
/** Required fields: identity, level, kind, a real time range, an area list and an English event name. A record missing
 *  one would break the map or the Today card, so it can never be shown. Optional text is cleaned by normalizeWarningSet
 *  instead of rejecting the warning. Mirrors the warnings check in public/sw.js. */
export function validWarning(w:unknown):w is Warning{
  if(typeof w!=='object'||w===null)return false;
  const x=w as Warning;
  return typeof x.id==='string'&&[2,3,4].includes(x.level)&&finite(x.type)&&finite(x.sent)&&finite(x.onset)&&finite(x.expires)&&x.onset<=x.expires
    &&Array.isArray(x.areas)&&x.areas.every(a=>typeof a==='string')&&usableText(x.en);
}
/** A whole snapshot is accepted or rejected: dropping one bad record would turn "1 warning" into a clean "no warnings".
 *  `warnings: []` stays a valid answer. */
export function validWarningSet(data:unknown):data is WarningSet{
  if(typeof data!=='object'||data===null)return false;
  const x=data as WarningSet;
  return finite(x.fetched)&&Array.isArray(x.warnings)&&x.warnings.every(validWarning);
}
function cleanText(x:unknown):WarningText|undefined{
  if(!usableText(x))return undefined;
  const o=x as Record<string,unknown>,out:WarningText={event:words(o.event)!};
  for(const key of ['headline','description','instruction'] as const){const v=words(o[key]);if(v)out[key]=v;}
  return out;
}
/** A valid snapshot with every text field made printable: an unusable optional detail (an object description, a blank
 *  instruction, a Lithuanian text without an event) is dropped, and the warning itself stays. Throws on an invalid
 *  snapshot so the last good copy stands. */
export function normalizeWarningSet(data:unknown):WarningSet{
  if(!validWarningSet(data))throw new Error('Warnings unavailable');
  return {fetched:data.fetched,...(data.fallback?{fallback:true}:{}),warnings:data.warnings.map(w=>{
    const lt=cleanText(w.lt);
    return {id:w.id,level:w.level,type:w.type,sent:w.sent,onset:w.onset,expires:w.expires,areas:[...w.areas],en:cleanText(w.en)!,...(lt?{lt}:{})};
  })};
}
export async function fetchWarnings(signal:AbortSignal):Promise<WarningSet>{
  const response=await fetch('./data/warnings.json',{signal,cache:'no-cache'});
  if(!response.ok)throw new Error('Warnings unavailable');
  const data=normalizeWarningSet(await response.json());
  return response.headers.get('X-Skyline-Fallback')==='last-good'?{...data,fallback:true}:data;
}

const dayKey=(unix:number,tz?:string)=>date(unix,{weekday:'short',day:'numeric'},tz);
/** A time, with its weekday when it is not on `now`'s day, in the display zone or in `tz` when given (the Lithuania map
 *  keeps Lithuanian time while a place abroad is selected). */
export const atDay=(unix:number,now:number,setting:Settings['clock'],tz?:string)=>(dayKey(unix,tz)===dayKey(now,tz)?'':capital(date(unix,{weekday:'short'},tz))+' ')+clock(unix,setting,tz);
/** "In force until 18:00" or "From Sat 05:00 to 11:00": a warning's recorded validity, the same wording everywhere. */
export function validity(w:Pick<Warning,'onset'|'expires'>,now:number,setting:Settings['clock']){
  const at=(unix:number)=>atDay(unix,now,setting);
  return w.onset<=now?t('In force until {time}',{time:at(w.expires)}):t('From {from} to {to}',{from:at(w.onset),to:at(w.expires)});
}

/** MeteoAlarm awareness types → the icon and short label used in the UI. */
export const warningKinds:Record<number,{icon:string;label:string}>={
  1:{icon:'wind',label:'Wind'},2:{icon:'snow',label:'Snow and ice'},3:{icon:'storm',label:'Thunderstorms'},4:{icon:'fog',label:'Fog'},
  5:{icon:'clear',label:'Heat'},6:{icon:'temp',label:'Cold'},7:{icon:'wave',label:'Coastal'},8:{icon:'spark',label:'Forest fire'},
  10:{icon:'rain',label:'Rain'},12:{icon:'rain',label:'Flooding'},13:{icon:'rain',label:'Rain and flooding'},
};
export const levelName:Record<number,string>={2:'Yellow',3:'Orange',4:'Red'};

function inside(lon:number,lat:number,ring:[number,number][]){
  let hit=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [xi,yi]=ring[i],[xj,yj]=ring[j];
    if((yi>lat)!==(yj>lat)&&lon<(xj-xi)*(lat-yi)/(yj-yi)+xi)hit=!hit;
  }
  return hit;
}
/** The county (EMMA_ID) containing a point; points just outside the simplified borders snap to the nearest county. */
export function countyAt(lat:number,lon:number):string|undefined{
  const found=counties.find(c=>c.rings.some(r=>inside(lon,lat,r)));
  if(found)return found.id;
  let best:{id:string;d:number}|undefined;
  for(const c of counties)for(const r of c.rings)for(const [x,y] of r){
    const d=(x-lon)**2*0.32+(y-lat)**2;
    if(!best||d<best.d)best={id:c.id,d};
  }
  return best&&best.d<0.04?best.id:undefined;
}
export const countyName=(id:string)=>counties.find(c=>c.id===id)?.name;
/** "Klaipėda county", "South-eastern Baltic and Curonian Lagoon": MeteoAlarm areas in words. */
export function areaLabel(id:string){
  if(id===SEA_AREA)return t('South-eastern Baltic and Curonian Lagoon');
  const name=countyName(id);
  return name?t('{county} county',{county:genitive(name)}):id;
}
/** Warnings in force now or starting within `ahead` seconds anywhere in Lithuania, most severe first: the national list. */
export function activeWarnings(set:WarningSet|undefined,now:number,ahead=24*3600){
  return (set?.warnings??[]).filter(w=>w.expires>now&&w.onset<now+ahead).sort((a,b)=>b.level-a.level||a.onset-b.onset);
}

/** Warnings for an area that are in force now or start within `ahead` seconds, most severe first. */
export function warningsFor(set:WarningSet|undefined,area:string|undefined,now:number,ahead=36*3600){
  if(!set||!area)return [];
  return set.warnings.filter(w=>w.areas.includes(area)&&w.expires>now&&w.onset<now+ahead).sort((a,b)=>b.level-a.level||a.onset-b.onset);
}
/** A place's warnings: its county's, plus the Baltic Sea and Curonian Lagoon ones for Klaipėda county, each once. */
export function warningsForPlace(set:WarningSet|undefined,county:string|undefined,now:number){
  const list=[...warningsFor(set,county,now),...(county==='LT003'?warningsFor(set,SEA_AREA,now):[])];
  return list.filter((w,i)=>list.findIndex(x=>x.id===w.id)===i).sort((a,b)=>b.level-a.level||a.onset-b.onset);
}
/** Highest active level per county, for the map tint. */
export function countyLevels(set:WarningSet|undefined,now:number,ahead=24*3600){
  const levels:Record<string,number>={};
  for(const w of set?.warnings??[])if(w.expires>now&&w.onset<now+ahead)for(const a of w.areas)levels[a]=Math.max(levels[a]??0,w.level);
  return levels;
}

/** Whether a score that claims to follow official warnings can trust them. 'unknown' while the first check is still
 *  under way, 'unavailable' when the feed failed with nothing saved, 'stale' when the copy is over three hours old or the
 *  service worker could not refresh it, 'unrefreshed' when the latest request failed and an earlier copy stands in.
 *  The planner and the map card say so beside the grade, so a good score never reads as warning-checked when the check
 *  is pending, failed or old. */
export type WarningFeedState='ok'|'unknown'|'unavailable'|'stale'|'unrefreshed';
export function warningFeed(set:Pick<WarningSet,'fetched'|'fallback'>|undefined,failed:boolean,now:number):WarningFeedState{
  if(!set)return failed?'unavailable':'unknown';
  if(set.fallback||now-set.fetched>STALE_FEED)return 'stale';
  return failed?'unrefreshed':'ok';
}
/** What an empty warning list for a place may claim, by the feed's state: the one wording for Today and Recommendations.
 *  null when the feed is current, so the caller's own all-clear stands. A copy that is old, a service-worker fallback or
 *  stands in for a failed refresh only says what it listed when checked, never that there are no warnings now. */
export function emptyWarningsText(state:WarningFeedState,at:number|undefined,now:number,setting:Settings['clock']):{text:string;tone:'pending'|'muted'|'stale'}|null{
  if(state==='unknown')return {text:t('Checking official warnings…'),tone:'pending'};
  if(state==='unavailable'||at===undefined)return {text:t('Weather warnings unavailable'),tone:'muted'};
  if(state==='stale'||state==='unrefreshed')return {text:t('No warnings were listed for this place when checked at {time}. New or updated warnings may be missing.',{time:atDay(at,now,setting)}),tone:'stale'};
  return null;
}
/** The one status line shared by Best time and the map card, or null when the warnings are current. */
export function warningFeedNote(state:WarningFeedState,at:number|undefined,now:number,setting:Settings['clock'],tz?:string){
  if(state==='unknown')return t('Checking official warnings…');
  if(state==='unavailable')return t('Forecast-only score · official warnings unavailable');
  if(state==='stale'&&at!==undefined)return t('Official warnings checked {time} · may be out of date',{time:atDay(at,now,setting,tz)});
  if(state==='unrefreshed'&&at!==undefined)return t('Official warnings checked {time} · couldn’t refresh',{time:atDay(at,now,setting,tz)});
  return null;
}
