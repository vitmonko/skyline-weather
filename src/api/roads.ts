/**
 * Road weather stations on national roads (Lithuanian Transport Administration, eismoinfo.lt),
 * published hourly with the site by scripts/fetch-roads.mjs.
 */
export type RoadCategory='ice'|'snow'|'frost'|'freezing'|'wet'|'dry'|'unknown';
export interface RoadStation {
  id:string; name:string; lat:number; lon:number; t:number;
  air:number|null; surface:number|null; dew:number|null; status:string|null; cat:RoadCategory;
  friction:number|null; precip:string|null; wind:number|null; gust:number|null;
}
export interface RoadSet { fetched:number; stations:RoadStation[]; }

const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const categories:RoadCategory[]=['ice','snow','frost','freezing','wet','dry','unknown'];
const orNull=(v:unknown)=>finite(v)?v:null;
/** Only stations with a name, a position and a finite observation time can be drawn or dated; unreadable values become
 *  null and an unknown category "No surface data". A snapshot with no usable station is no road data at all, so the
 *  layer reads "unavailable" instead of an empty map with a broken time. */
export function usableRoads(data:unknown):RoadSet|null{
  if(typeof data!=='object'||data===null)return null;
  const x=data as {fetched?:unknown;stations?:unknown};
  if(!finite(x.fetched)||!Array.isArray(x.stations))return null;
  const stations=x.stations.flatMap((s:Partial<RoadStation>|null):RoadStation[]=>{
    if(typeof s!=='object'||s===null||typeof s.id!=='string'||typeof s.name!=='string'||!finite(s.lat)||!finite(s.lon)||!finite(s.t))return [];
    return [{...s,id:s.id,name:s.name,lat:s.lat,lon:s.lon,t:s.t,air:orNull(s.air),surface:orNull(s.surface),dew:orNull(s.dew),friction:orNull(s.friction),wind:orNull(s.wind),gust:orNull(s.gust),
      status:typeof s.status==='string'?s.status:null,precip:typeof s.precip==='string'?s.precip:null,cat:categories.includes(s.cat as RoadCategory)?s.cat as RoadCategory:'unknown'}];
  });
  return stations.length?{fetched:x.fetched,stations}:null;
}
export async function fetchRoads(signal:AbortSignal):Promise<RoadSet>{
  const response=await fetch('./data/roads.json',{signal,cache:'no-cache'});
  if(!response.ok)throw new Error('Road stations unavailable');
  const data=usableRoads(await response.json());
  if(!data)throw new Error('Road stations unavailable');
  return data;
}
/** The newest observation time in a set (sets from usableRoads are never empty). */
export const roadsLatest=(set:RoadSet)=>set.stations.reduce((max,s)=>Math.max(max,s.t),-Infinity);
/** When the stations in a set reported: the earliest and newest reading among stations within `window` seconds of the
 *  newest one (the observation range), plus how many stations lag further behind it. `stale` counts readings more than
 *  `window` seconds older than `now`: the present clock, so a feed that aged as a whole never looks fresher than a
 *  partly refreshed one. */
export function roadsSpan(set:RoadSet,window=3*3600,now?:number){
  const to=roadsLatest(set);
  const recent=set.stations.filter(s=>to-s.t<=window);
  const stale=now===undefined?set.stations.length-recent.length:set.stations.filter(s=>now-s.t>window).length;
  return {from:recent.reduce((min,s)=>Math.min(min,s.t),to),to,older:set.stations.length-recent.length,stale,count:set.stations.length};
}

/** Worst first: the order used for colours, legends and summaries. */
// Road surfaces use a cool "winter" scale (violet ice → white snow → cyan freezing → blue wet), so they never
// borrow the yellow/orange/red reserved for official weather warnings. Hazards are also drawn as diamonds.
export const roadCategories:{id:RoadCategory;label:string;color:string}[]=[
  {id:'ice',label:'Ice',color:'#a78bfa'},
  {id:'snow',label:'Snow or slush',color:'#f1f5fb'},
  {id:'frost',label:'Frost',color:'#d9c9ff'},
  {id:'freezing',label:'Wet, at or below 0°',color:'#5fd3ec'},
  {id:'wet',label:'Wet',color:'#3d8fe0'},
  {id:'dry',label:'Dry|road',color:'#7cc79a'},
  {id:'unknown',label:'No surface data',color:'#8a9aa3'},
];
export const roadColor=(cat:RoadCategory)=>roadCategories.find(c=>c.id===cat)?.color??'#9aa9b1';
export const roadLabel=(cat:RoadCategory)=>roadCategories.find(c=>c.id===cat)?.label??'No surface data';
export const hazardous=(cat:RoadCategory)=>cat==='ice'||cat==='snow'||cat==='frost'||cat==='freezing';

const km=(a:{lat:number;lon:number},b:{lat:number;lon:number})=>{const r=Math.PI/180,dLat=(b.lat-a.lat)*r,dLon=(b.lon-a.lon)*r;return 12742*Math.asin(Math.sqrt(Math.sin(dLat/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dLon/2)**2));};
/** The nearest road station within `limit` km, with its distance. */
export function nearestRoad(set:RoadSet|undefined,place:{lat:number;lon:number},limit=35){
  let best:{station:RoadStation;distance:number}|undefined;
  // Prefer stations that report a surface temperature.
  for(const station of (set?.stations??[]).filter(s=>s.surface!==null)){const d=km(place,station);if(d<=limit&&(!best||d<best.distance))best={station,distance:d};}
  return best;
}
/** Stations within `radius` km, worst condition first. */
export function roadsAround(set:RoadSet|undefined,place:{lat:number;lon:number},radius=30){
  const order=roadCategories.map(c=>c.id);
  return (set?.stations??[]).map(station=>({station,distance:km(place,station)})).filter(x=>x.distance<=radius)
    .sort((a,b)=>order.indexOf(a.station.cat)-order.indexOf(b.station.cat)||a.distance-b.distance);
}
/** Friction coefficient → Good / Fair / Poor wording used on eismoinfo (≥0.6, ≥0.4, below). */
export const gripLabel=(f:number)=>f>=0.6?'Good grip':f>=0.4?'Reduced grip':'Poor grip';
