import {counties} from './counties';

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
const validText=(x:unknown):x is WarningText=>typeof x==='object'&&x!==null&&typeof (x as WarningText).event==='string';
/** Every field the page reads: a record missing one (no area list, no English text, no times) would break the map or the
 *  Today card, so it can never be shown. Mirrors validWarning in public/sw.js. */
export function validWarning(w:unknown):w is Warning{
  if(typeof w!=='object'||w===null)return false;
  const x=w as Warning;
  return typeof x.id==='string'&&[2,3,4].includes(x.level)&&finite(x.type)&&finite(x.sent)&&finite(x.onset)&&finite(x.expires)
    &&Array.isArray(x.areas)&&x.areas.every(a=>typeof a==='string')&&validText(x.en)&&(x.lt===undefined||validText(x.lt));
}
/** A whole snapshot is accepted or rejected: dropping one bad record would turn "1 warning" into a clean "no warnings".
 *  `warnings: []` stays a valid answer. */
export function validWarningSet(data:unknown):data is WarningSet{
  if(typeof data!=='object'||data===null)return false;
  const x=data as WarningSet;
  return finite(x.fetched)&&Array.isArray(x.warnings)&&x.warnings.every(validWarning);
}
export async function fetchWarnings(signal:AbortSignal):Promise<WarningSet>{
  const response=await fetch('./data/warnings.json',{signal,cache:'no-cache'});
  if(!response.ok)throw new Error('Warnings unavailable');
  const data:unknown=await response.json();
  if(!validWarningSet(data))throw new Error('Warnings unavailable');
  return response.headers.get('X-Skyline-Fallback')==='last-good'?{...data,fallback:true}:data;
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

/** Warnings for an area that are in force now or start within `ahead` seconds, most severe first. */
export function warningsFor(set:WarningSet|undefined,area:string|undefined,now:number,ahead=36*3600){
  if(!set||!area)return [];
  return set.warnings.filter(w=>w.areas.includes(area)&&w.expires>now&&w.onset<now+ahead).sort((a,b)=>b.level-a.level||a.onset-b.onset);
}
/** Highest active level per county, for the map tint. */
export function countyLevels(set:WarningSet|undefined,now:number,ahead=24*3600){
  const levels:Record<string,number>={};
  for(const w of set?.warnings??[])if(w.expires>now&&w.onset<now+ahead)for(const a of w.areas)levels[a]=Math.max(levels[a]??0,w.level);
  return levels;
}
