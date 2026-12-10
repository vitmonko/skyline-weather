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

export async function fetchRoads(signal:AbortSignal):Promise<RoadSet>{
  const response=await fetch('./data/roads.json',{signal,cache:'no-cache'});
  if(!response.ok)throw new Error('Road stations unavailable');
  const data=await response.json() as RoadSet;
  if(!Array.isArray(data.stations))throw new Error('Road stations unavailable');
  return data;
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
